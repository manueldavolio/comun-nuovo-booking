import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { transformSync } from "esbuild";
import { context } from "../../lib/centri/hub.mjs";
import * as catalog from "../../lib/portale/catalog.mjs";

const now = context(new Date("2026-12-24T23:15:00Z"));
const day = "2027-01-02";
const field = { id: "pal", name: "Palazzetto", indoor: true, active: true,
  sports: ["Calcetto", "Tennis"], rates: { Calcetto: 5000, Tennis: 2000 } };
const slot = { resourceId: "pal", sport: "Calcetto", date: day, start: "19:00", end: "20:00" };
function setup() {
  const c = {
    id: "comun-nuovo", name: "Centro", city: "Comun Nuovo", address: "Via Azzurri", listed: true,
    resources: [field, { ...field, id: "private", name: "segreto", public: false },
      { ...field, id: "unused", name: "segreto", active: false }],
    settings: { discounts: [] }, publicMinutes: [60, 90], members: [{ name: "segreto" }],
    closures: [{ from: "2026-12-25", until: "2026-12-30", reason: "segreto" },
      { from: "2026-12-31", until: "2027-01-01", reason: "segreto" }],
    bookings: [{ ...slot, id: "booking", userId: "host", status: "confirmed", name: "segreto" }],
    waitlist: [{ ...slot, status: "offered", start: "20:00", end: "21:00", expiresAt: "2027-01-01T10:00:00Z" }],
    studio: [{ ...slot, type: "offer", status: "live", start: "17:00", end: "18:00", price: 3500 }],
    games: [{ ...slot, id: "game", bookingId: "booking", hostId: "host", capacity: 2,
      players: [{ uid: "u", name: "segreto" }], level: "Intermedio" }]
  };
  const store = { async load(id) { assert.equal(id, "comun-nuovo"); return { data: c }; } };
  return { c, read: (date, minutes = 60, ctx = now) => catalog.readCatalog(store, date, minutes, ctx) };
}

test("Solo informazioni pubbliche, tariffe e orari reali senza modificare il calendario", async () => {
  const { c, read } = setup();
  const before = structuredClone(c);
  const result = await read();
  assert.equal(result.today, "2026-12-25");
  assert.equal(result.date, day);
  assert.equal(result.closedUntil, "2027-01-01");
  assert.equal(result.venues.length, 1);
  const { fields, games, until, reopens } = result.venues[0];
  assert.equal(until, null);
  assert.equal(reopens, null);
  assert.equal(fields.length, 1);
  assert.deepEqual(fields[0].options.filter(x => x.start === "17:00"), [
    { sport: "Calcetto", start: "17:00", end: "18:00", total: 3500 },
    { sport: "Tennis", start: "17:00", end: "18:00", total: 2000 }
  ]);
  assert.ok(!fields[0].options.some(x => x.start >= "18:30" && x.start < "21:00"));
  assert.deepEqual(games, [{ id: "game", date: day, sport: "Calcetto", start: "19:00",
    end: "20:00", level: "Intermedio", field: "Palazzetto", remaining: 1 }]);
  assert.doesNotMatch(JSON.stringify(result), /segreto|booking|host|players|rates|private|revision|members/);
  assert.deepEqual(c, before);
});

test("Data esplicita, chiusure consecutive, partite di altri giorni e ultima fascia italiana", async () => {
  const { c, read } = setup();
  const closed = (await read("2026-12-28")).venues[0];
  assert.equal(closed.until, "2027-01-01");
  assert.equal(closed.reopens, day);
  assert.deepEqual(closed.fields[0].options, []);
  assert.equal(closed.games.length, 1);
  const evening = context(new Date("2027-01-02T20:30:00Z"));
  const oneHour = await read(undefined, 60, evening);
  assert.equal(oneHour.date, day);
  assert.equal(oneHour.closedUntil, null);
  assert.deepEqual(oneHour.venues[0].fields[0].options.map(x => x.start), ["22:00", "22:00"]);
  const longer = await read(undefined, 90, evening);
  assert.equal(longer.date, "2027-01-03");
  assert.equal(longer.venues[0].fields[0].options[0].total, 7500);
  c.publicMinutes = [60];
  assert.deepEqual((await read(day, 90)).venues[0].fields[0].options, []);
});

test("Esclusi centri privati, simulazioni e partite non prenotabili", async () => {
  for (const change of [{ id: "altra" }, { listed: false }, { demo: true }, { readOnly: true }, { market: true }]) {
    const { c, read } = setup();
    Object.assign(c, change);
    const result = await read();
    assert.deepEqual(result.venues, []);
    assert.equal(result.closedUntil, null);
  }
  for (const change of [{ cancelled: true }, { closed: true }, { capacity: 1 }, { bookingId: "missing" }]) {
    const { c, read } = setup();
    Object.assign(c.games[0], change);
    assert.deepEqual((await read()).venues[0].games, []);
  }
});

test("Parametri limitati e date civili valide prima della lettura", async () => {
  const store = { async load() { assert.fail("non deve consultare il database"); } };
  for (const date of ["", "2026-12-24", "2027-02-29", "2027-12-26", "2026-13-01", "2026-12-26Z"]) {
    await assert.rejects(catalog.readCatalog(store, date, 60, now), catalog.PortalInputError);
  }
  await assert.rejects(catalog.readCatalog(store, day, 120, now), catalog.PortalInputError);
  assert.equal((await setup().read("2027-12-25")).date, "2027-12-25");
});

test("GET senza cache, validazione e nessuna esposizione di errori interni", async () => {
  const { code } = transformSync(readFileSync(new URL("../../app/api/portale/route.js", import.meta.url), "utf8"),
    { format: "cjs" });
  let readPortal = setup().read;
  const mod = { exports: {} };
  const modules = { "@/lib/portale/catalog.mjs": catalog, "@/lib/portale/server": { readPortal: (...a) => readPortal(...a) } };
  new Function("require", "module", "exports", code)(id => modules[id], mod, mod.exports);
  assert.equal(mod.exports.dynamic, "force-dynamic");
  const get = qs => mod.exports.GET(new Request("https://example.test/api/portale" + qs));
  const ok = await get("?minutes=90");
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).minutes, 90);
  assert.match(ok.headers.get("cache-control"), /private, no-store/);
  for (const qs of ["?minutes=90.0", "?minutes=60&minutes=90", "?date=2026-12-01", "?date=", "?date=x&date=y"]) {
    assert.equal((await get(qs)).status, 400);
  }
  readPortal = async () => { throw Error("segreto"); };
  const failure = await get("");
  assert.equal(failure.status, 503);
  assert.doesNotMatch(await failure.text(), /segreto/);
});
