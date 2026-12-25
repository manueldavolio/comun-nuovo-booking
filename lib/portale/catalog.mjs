import { actor, context } from "../centri/hub.mjs";
import { closureOn, quote, slots } from "../centri/book.mjs";
import { gamesView } from "../centri/games.mjs";

// La pubblicazione nel portale è esplicita, anche per le sedi già elencate.
const venueId = "comun-nuovo";
const addDays = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const clock = n => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");

export class PortalInputError extends Error {}

function validDay(day, today, limit) {
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && day >= today && day <= limit && Number.isFinite(Date.parse(day)) && addDays(day, 0) === day;
}

// Più chiusure consecutive formano una singola pausa. Nessun motivo è pubblico qui.
function lastClosedDay(c, day) {
  let until = null;
  for (let range = closureOn(c, day); range; range = closureOn(c, addDays(until, 1))) {
    until = range.until;
  }
  return until;
}

function fieldOptions(c, player, field, date, minutes, ctx) {
  const { id, name, indoor, sports } = field;
  const options = [];
  for (const start of slots(c, player, { resourceId: id, date, minutes }, ctx)) {
    const [hour, minute] = start.split(":").map(Number);
    const end = clock(hour * 60 + minute + minutes);
    for (const sport of sports) {
      const { total } = quote(c, player, { resourceId: id, sport, date, start, end }, ctx);
      options.push({ sport, start, end, total });
    }
  }
  return { id, name, indoor: Boolean(indoor), sports: [...sports], options };
}

export async function readCatalog(store, day, minutes = 60, ctx = context()) {
  const { today, time } = ctx;
  const limit = addDays(today, 365);
  if (day != null && !validDay(day, today, limit)) {
    throw new PortalInputError("Scegli una data da oggi ai prossimi 365 giorni.");
  }
  if (minutes !== 60 && minutes !== 90) throw new PortalInputError("Scegli una durata di 60 o 90 minuti.");

  // Nessun tick, aggiornamento o accesso alle altre sedi. Il navigatore è sempre anonimo.
  const c = (await store.load(venueId))?.data;
  const first = time >= clock(23 * 60 - minutes) ? addDays(today, 1) : today;
  if (!c || c.id !== venueId || c.listed !== true || c.market || c.demo || c.readOnly) {
    return { today, date: day ?? first, minutes, closedUntil: null, venues: [] };
  }
  const player = actor(c, null, true);
  const closedUntil = lastClosedDay(c, today);
  const pause = first === today ? closedUntil : lastClosedDay(c, first);
  const opening = pause ? addDays(pause, 1) : first;
  const date = day ?? (opening <= limit ? opening : first);
  const until = lastClosedDay(c, date);
  const fields = c.resources
    .filter(r => r.active && r.public !== false && r.sports.length)
    .map(r => fieldOptions(c, player, r, date, minutes, ctx));
  const games = gamesView(c, player, ctx).games
    .filter(g => !g.closed && !g.paused && g.remaining > 0)
    .map(({ id, date, start, end, sport, level, remaining, field }) =>
      ({ id, date, start, end, sport, level, remaining, field }));
  const { id, name, city, address } = c;
  const reopens = until ? addDays(until, 1) : null;
  return { today, date, minutes, closedUntil, venues: [{ id, name, city, address, until, reopens, fields, games }] };
}
