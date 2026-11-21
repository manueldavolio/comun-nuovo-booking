export type Sport = "CALCETTO" | "TENNIS" | null;

export const CENTER_TIME_ZONE = "Europe/Rome";

/**
 * Tariffe standard fisse 7 giorni su 7 (nessuna distinzione feriale/weekend):
 * - Palazzetto: 60 €/ora
 * - Sintetico / Tendone calcetto: 55 €/ora
 * - Tendone tennis: 20 €/ora
 * - Altre risorse: 50 €/ora (default)
 *
 * Il totale salvato in bookings.total_amount_cents non viene ricalcolato
 * sulle prenotazioni già esistenti: vale solo al create/update che lo scrive.
 * L'admin può comunque impostare un prezzo personalizzato in create-booking.
 */
const DEFAULT_HOUR_CENTS = 5000;
const TENDONE_TENNIS_HOUR_CENTS = 2000;
const PALAZZETTO_HOUR_CENTS = 6000;
const SINTETICO_HOUR_CENTS = 5500;

function normalizeSport(sport?: Sport | string | null): Sport {
  if (sport === "TENNIS") return "TENNIS";
  if (sport === "CALCETTO") return "CALCETTO";
  return null;
}

export function isTendoneOrSintetico(resourceName: string): boolean {
  const lower = (resourceName || "").trim().toLowerCase();
  return lower.includes("tendone") || lower === "sintetico";
}

export function getBookingDateKey(bookingDate: string | Date): string {
  const date =
    typeof bookingDate === "string" ? new Date(bookingDate) : bookingDate;

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CENTER_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Prezzo orario in centesimi (tariffe fisse, indipendenti dal giorno). */
export function getHourlyPrice(
  resourceName: string,
  _bookingDate: string | Date,
  sport?: Sport | string | null
): number {
  const name = (resourceName || "").trim();
  const normalizedSport = normalizeSport(sport);

  if (isTendoneOrSintetico(name)) {
    if (normalizedSport === "TENNIS") return TENDONE_TENNIS_HOUR_CENTS;
    return SINTETICO_HOUR_CENTS;
  }

  if (name === "Palazzetto") {
    return PALAZZETTO_HOUR_CENTS;
  }

  return DEFAULT_HOUR_CENTS;
}

export function calcTotalCents(
  resourceName: string,
  minutes: number,
  bookingDate: string | Date,
  sport?: Sport | string | null
): number {
  const perHour = getHourlyPrice(resourceName, bookingDate, sport);
  return Math.round(perHour * (minutes / 60));
}

/** Converte input euro ("45", "45,50", "45.5") in centesimi interi. */
export function eurosToCents(value: string | number): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(value * 100);
  }
  const normalized = value.replace(/\s/g, "").replace(",", ".").trim();
  if (!normalized) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export function formatEuroInputFromCents(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function formatHourlyPriceLabel(
  resourceName: string,
  bookingDate: string | Date,
  sport: "CALCETTO" | "TENNIS"
): string {
  const euros = getHourlyPrice(resourceName, bookingDate, sport) / 100;
  const sportLabel = sport === "TENNIS" ? "Tennis" : "Calcetto";
  return `${sportLabel} - ${euros} €/ora`;
}

/** Preserve the agreed BGT rate when an administrator moves a reservation. */
export function rescheduledTotal(previous: {source?:string|null;resource_id:string;start_ts:string;end_ts:string;total_amount_cents:number}|null, resourceId:string, resourceName:string, minutes:number, start:string, sport?:Sport) {
 if(previous?.source?.startsWith('BGT_MATCH:')){
  const oldMinutes=(Date.parse(previous.end_ts)-Date.parse(previous.start_ts))/60000;
  if(previous.resource_id===resourceId&&oldMinutes>0)return Math.round(previous.total_amount_cents*minutes/oldMinutes);
  if(resourceName==='Palazzetto')return Math.round(5000*minutes/60);
  if(resourceName==='Tendone')return Math.round(4000*minutes/60);
 }
 return calcTotalCents(resourceName,minutes,start,sport);
}
