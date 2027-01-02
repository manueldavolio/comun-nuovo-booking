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

// null eredita il giorno del centro. Una lista vuota chiude il campo.
// Due fasce contigue con prezzi diversi non interrompono la disponibilità.
export function normalizeFieldWeek(week,sports){
  if(week===null||week===undefined)return null;
  if(!Array.isArray(week)||week.length!==7)throw Error("Verifica i sette giorni del campo.");
  const days=Array.from(week,(day,index)=>{
    if(day===null)return null;
    const label=["Lunedì","Martedì","Mercoledì","Giovedì","Venerdì","Sabato","Domenica"][index];
    if(!Array.isArray(day)||day.length>12)throw Error(label+" · Sono ammesse fino a 12 fasce per campo.");
    const bands=Array.from(day,b=>{
      if(!validRange(b?.start,b?.end)||minutes(b.start)%30||minutes(b.end)%30)
        throw Error(label+" · Scegli orari in ordine a intervalli di mezz’ora.");
      const prices=b.rates===undefined?{}:b.rates;
      if(!prices||typeof prices!=="object"||Array.isArray(prices))throw Error(label+" · Tariffe non valide.");
      const rates=Object.fromEntries(Object.entries(prices).map(([sport,value])=>{
        if(!sports.includes(sport)||!Number.isSafeInteger(value)||value<0||value>1000000)
          throw Error(label+" · Verifica sport e tariffe personalizzate.");
        return [sport,value];
      }));
      return {start:b.start,end:b.end,rates};
    }).sort((a,b)=>a.start.localeCompare(b.start));
    if(bands.some((b,i)=>i>0&&bands[i-1].end>b.start))throw Error(label+" · Le fasce del campo si sovrappongono.");
    return bands;
  });
  return days.every(d=>d===null)?null:days;
}

export function fieldWindows(windows,bands){
  if(bands==null)return windows;
  const result=[];
  for(const w of windows)for(const b of bands){
    const start=w.start>b.start?w.start:b.start,end=w.end<b.end?w.end:b.end;
    if(start>=end)continue;
    const last=result.at(-1);
    if(last?.end===start)last.end=end;
    else result.push({start,end});
  }
  return result;
}

const weekday=date=>(new Date(date+"T00:00:00Z").getUTCDay()+6)%7;
// Ripartizione al minuto, con un solo arrotondamento a fine prenotazione.
// Gli sconti validi per l'intera partita si applicano solo dove migliorativi.
export function fieldPrice(r,sport,date,start,end,cap=Infinity){
  const from=minutes(start),until=minutes(end),base=Math.min(cap,r.rates[sport]);
  let sum=base*(until-from);
  if(r.weekly)for(const band of r.weekly[weekday(date)]||[]){
    if(!Object.hasOwn(band.rates,sport))continue;
    const overlap=Math.min(until,minutes(band.end))-Math.max(from,minutes(band.start));
    if(overlap>0)sum+=overlap*(Math.min(cap,band.rates[sport])-base);
  }
  return Math.round(sum/60);
}

export function dayWindows(c,date,resourceId) {
  if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date)) return [];
  const day = new Date(date+"T00:00:00Z");
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10) !== date) return [];
  const index=(day.getUTCDay()+6)%7;
  const windows=c.schedule===undefined?defaultDay():c.schedule?.[index];
  if(!Array.isArray(windows))return [];
  const r=resourceId&&c.resources?.find(r=>r.id===resourceId);
  return fieldWindows(windows,r?.weekly?.[index]);
}

export function scheduled(c,date,start,end,resourceId) {
  // Gli impegni importati possono avere orari al minuto. Per i nuovi
  // inserimenti la griglia a mezz'ora viene verificata in fase di creazione.
  if (!validRange(start,end) || !dayWindows(c,date,resourceId).some(w => w.start <= start && end <= w.end)) return false;
  // Al passaggio all'ora legale a Roma l'orologio salta dalle 02 alle 03.
  if (start < "03:00" && end > "02:00") {
    const midnight = Date.parse(date+"T00:00:00Z");
    if (romeHour.format(midnight) === "01" && romeHour.format(midnight+3600000) === "03") return false;
  }
  return true;
}
