import { buildRomeIso, CENTER_TIME_ZONE } from "@/lib/datetime-rome";
import { supabase } from "@/lib/supabase";

type Slot = { startISO: string; endISO: string };
type Calendar = { name: string; slots: Slot[] };
type Field = { id: string; public?: boolean; active?: boolean };
type Closure = { from: string; until: string };

export function isCalendarDay(value: string) {
  const ms = Date.parse(value + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(ms) &&
    new Date(ms).toISOString().slice(0, 10) === value;
}

// A single public timetable for the legacy site, Stripe and BGT Match.
// The database checks collisions again at insertion, including concurrent requests.
export async function cnCalendar(resourceId: string, date: string, minutes: number): Promise<Calendar> {
  const unavailable: Calendar = { name: "", slots: [] };
  if (!isCalendarDay(date) || ![60, 90].includes(minutes)) return unavailable;

  const start = buildRomeIso(date, "09:00");
  const end = buildRomeIso(date, "23:00");
  if (Date.parse(end) <= Date.now()) return unavailable;

  // Fetch only public scheduling rules, never contacts, payments or the full venue.
  const [resource, venue] = await Promise.all([
    supabase.from("resources").select("name,is_public,is_active").eq("id", resourceId).maybeSingle(),
    supabase.from("ca_venues")
      .select("resources:data->resources,closures:data->closures,durations:data->publicMinutes")
      .eq("id", "comun-nuovo").single(),
  ]);
  if (resource.error || venue.error || !venue.data || !Array.isArray(venue.data.resources)) {
    throw new Error("Calendario non disponibile");
  }
  if (!resource.data?.is_active || !resource.data.is_public) return unavailable;
  const { resources, closures, durations } = venue.data;
  const field = resources.find((r: Field) => r.id === resourceId);
  if (!field || field.active === false || field.public === false) return unavailable;
  if (durations != null && (!Array.isArray(durations) || !durations.includes(minutes))) return unavailable;
  if (closures != null && (!Array.isArray(closures) ||
    closures.some((c: Closure) => c.from <= date && date <= c.until))) return unavailable;

  const [bookings, blocks] = await Promise.all([
    supabase.from("bookings").select("start_ts,end_ts").eq("resource_id", resourceId)
      .in("status", ["PENDING_PAYMENT", "CONFIRMED"]).lt("start_ts", end).gt("end_ts", start),
    supabase.from("admin_blocks").select("start_ts,end_ts").eq("resource_id", resourceId)
      .lt("start_ts", end).gt("end_ts", start),
  ]);
  if (bookings.error || blocks.error || !bookings.data || !blocks.data) {
    throw new Error("Impossibile verificare gli impegni");
  }
  const occupied = [...bookings.data, ...blocks.data].map(row => ({
    from: Date.parse(row.start_ts), until: Date.parse(row.end_ts),
  }));
  const slots: Slot[] = [];
  const duration = minutes * 60_000;
  const close = Date.parse(end);
  const now = Date.now();
  for (let t = Date.parse(start); t + duration <= close; t += 30 * 60_000) {
    const until = t + duration;
    if (t <= now || occupied.some(x => x.from < until && x.until > t)) continue;
    slots.push({ startISO: new Date(t).toISOString(), endISO: new Date(until).toISOString() });
  }
  return { name: resource.data.name, slots };
}

// Check the submitted pair against a freshly generated slot in Rome. Persist
// canonical UTC timestamps, even when the caller supplied an explicit offset.
export async function cnSelection(input: Slot & { resourceId: string; minutes: number }) {
  const { resourceId, startISO, endISO, minutes } = input;
  const instant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
  if (typeof resourceId !== "string" ||
      ![startISO, endISO].every(v => typeof v === "string" && instant.test(v) && isCalendarDay(v.slice(0, 10)))) return null;
  const from = Date.parse(startISO), until = Date.parse(endISO);
  if (!Number.isFinite(from) || from <= Date.now() || until - from !== minutes * 60_000) return null;
  const date = new Date(from).toLocaleDateString("sv-SE", { timeZone: CENTER_TIME_ZONE });
  const calendar = await cnCalendar(resourceId, date, minutes);
  const slot = calendar.slots.find(s => Date.parse(s.startISO) === from && Date.parse(s.endISO) === until);
  return slot ? { ...slot, name: calendar.name } : null;
}
