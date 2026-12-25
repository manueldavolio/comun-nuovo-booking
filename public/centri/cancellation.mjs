// Stessa scadenza per agenda, modulo del giocatore e convalida sul server.
// Le ore sono effettive anche nei fine settimana in cui cambia l'ora.
const hour = 3600000;
const romeHour = new Intl.DateTimeFormat("en-GB",{
  timeZone:"Europe/Rome",hourCycle:"h23",hour:"2-digit"
});
const display = new Intl.DateTimeFormat("it-IT",{
  timeZone:"Europe/Rome",dateStyle:"short",timeStyle:"short"
});
export const defaultNotice = 24;
export const maxNotice = 168;
export const hoursLabel = n => n===1 ? "1 ora" : n+" ore";

// Prima delle 03 usiamo il fuso di inizio giornata. Nell'ora duplicata
// d'autunno il calendario propone una sola fascia, alla prima occorrenza.
export function romeSlotTime(day,minutes) {
  const offset = minutes<180 ? Number(romeHour.format(day)) : Number(romeHour.format(day+12*hour))-12;
  return day + (minutes-offset*60)*60000;
}
export function startsAt(b) {
  const [hours,minutes]=b.start.split(":").map(Number);
  return romeSlotTime(Date.parse(b.date+"T00:00:00Z"),hours*60+minutes);
}
const deadline = b => startsAt(b)-b.cancellationHours*hour;
export const isLate = (b,now) => b.cancellationHours>0 && Date.parse(now)>deadline(b);

export function cancellationText(b,now,series=false) {
  if(!b.cancellationHours)return "Puoi disdire fino all’inizio della partita, senza preavviso.";
  const hours=hoursLabel(b.cancellationHours);
  if(series)return "Per ogni data, una disdetta con meno di "+hours+" di preavviso viene registrata come tardiva.";
  const due=display.format(deadline(b));
  const rule="Preavviso di "+hours+" · Termine "+due+" (ora italiana).";
  return rule+(isLate(b,now)
    ?" Una disdetta adesso verrà registrata come tardiva."
    :" Dopo il termine puoi ancora disdire fino all’inizio. La disdetta verrà registrata come tardiva.");
}
