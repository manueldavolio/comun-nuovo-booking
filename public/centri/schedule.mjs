// Orari civili del centro, da lunedì a domenica. Le chiusure datate sono
// separate per poterle revocare senza alterare la settimana ordinaria.
const time = value => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const validRange = (start,end) => time(start) && (time(end) || end === "24:00") && start < end;
const minutes = value => Number(value.slice(0,2))*60 + Number(value.slice(-2));
const defaultDay = () => [{start:"09:00",end:"23:00"}];
const romeHour = new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Rome",hourCycle:"h23",hour:"2-digit"});

export function normalizeSchedule(schedule) {
  if (schedule === undefined) return Array.from({length:7},defaultDay);
  if (!Array.isArray(schedule) || schedule.length !== 7) throw new Error("Imposta gli orari dei sette giorni della settimana");
  const week = Array.from(schedule,day => {
    if (!Array.isArray(day) || day.length > 2) throw new Error("Imposta al massimo due fasce orarie per giorno");
    const windows = Array.from(day,window => {
      if (!validRange(window?.start,window?.end) || minutes(window.start)%30 || minutes(window.end)%30)
        throw new Error("Controlla apertura e chiusura, a intervalli di 30 minuti tra le 00:00 e le 24:00");
      return {start:window.start,end:window.end};
    }).sort((a,b) => a.start.localeCompare(b.start));
    if (windows.length === 2) {
      if (windows[0].end > windows[1].start) throw new Error("Le fasce orarie non possono sovrapporsi");
      if (windows[0].end === windows[1].start) return [{start:windows[0].start,end:windows[1].end}];
    }
    return windows;
  });
  if (!week.some(day => day.some(w => minutes(w.end)-minutes(w.start) >= 60)))
    throw new Error("Imposta almeno una fascia di 60 minuti nella settimana. Per sospendere le prenotazioni usa le chiusure datate.");
  return week;
}

export function dayWindows(c,date) {
  if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date)) return [];
  const day = new Date(date+"T00:00:00Z");
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10) !== date) return [];
  if (c.schedule === undefined) return defaultDay();
  const windows = c.schedule?.[(day.getUTCDay()+6)%7];
  return Array.isArray(windows) ? windows : [];
}

export function scheduled(c,date,start,end) {
  // Gli impegni importati possono avere orari al minuto. Per i nuovi
  // inserimenti la griglia a mezz'ora viene verificata in fase di creazione.
  if (!validRange(start,end) || !dayWindows(c,date).some(w => w.start <= start && end <= w.end)) return false;
  // Al passaggio all'ora legale a Roma l'orologio salta dalle 02 alle 03.
  if (start < "03:00" && end > "02:00") {
    const midnight = Date.parse(date+"T00:00:00Z");
    if (romeHour.format(midnight) === "01" && romeHour.format(midnight+3600000) === "03") return false;
  }
  return true;
}
