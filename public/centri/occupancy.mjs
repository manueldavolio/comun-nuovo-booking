import {dayWindows,scheduled} from "./schedule.mjs";

const minutes = time => time === "24:00" ? 1440 :
  typeof time === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
    ? Number(time.slice(0,2))*60 + Number(time.slice(3)) : NaN;

// Un minuto civile per campo, anche per gli orari importati fuori griglia.
const closed = 0, open = 1, booked = 2;
function opening(center,date,id) {
  const mask = new Uint8Array(1440);
  for (const {start,end} of dayWindows(center,date,id)) {
    const from = minutes(start), to = minutes(end);
    if (!(from < to)) continue;
    mask.fill(open,from,to);
    // Come nell'agenda, a Roma le 02:00–03:00 non esistono al cambio di marzo.
    if (from < 180 && to > 120 && !scheduled(center,date,start,end)) mask.fill(closed,120,180);
  }
  return mask;
}

// La capacità comprende anche i minuti già prenotati. Le opzioni temporanee
// della lista d'attesa non sono né conferme né chiusure del campo.
export function occupancy(center,days,rows) {
  const active = new Set(center.resources.filter(r=>r.active).map(r=>r.id));
  const byDay = new Map();
  let occupiedMinutes = 0, availableMinutes = 0;
  for (const date of new Set(days)) {
    if (center.closures?.some(c=>c.from<=date && date<=c.until)) continue;
    const mask = opening(center,date),fields=new Map();
    const capacity = mask.reduce((sum,n)=>sum+n,0);
    if (!capacity) continue;
    byDay.set(date,{mask,fields});
    availableMinutes += capacity * active.size;
    for(const r of center.resources)if(r.active&&r.weekly){
      const adjusted=opening(center,date,r.id);
      fields.set(r.id,adjusted);
      availableMinutes+=adjusted.reduce((sum,n)=>sum+n,0)-capacity;
    }
  }
  for (const row of rows) {
    const day = byDay.get(row.date);
    if (!day || !active.has(row.resourceId) || row.hold) continue;
    if (row.status !== "confirmed" && row.status !== "block") continue;
    const from = minutes(row.start), to = minutes(row.end);
    if (!(from < to)) continue;
    const {fields,mask} = day;
    if (!fields.has(row.resourceId)) fields.set(row.resourceId,mask.slice());
    const field = fields.get(row.resourceId);
    // Un blocco prevale sempre, anche se le righe arrivano in ordine inverso.
    for (let i=from; i<to; i++) {
      if (field[i] === closed) continue;
      if (row.status === "block") {
        if (field[i] === booked) occupiedMinutes--;
        field[i] = closed;
        availableMinutes--;
      } else if (field[i] === open) {
        field[i] = booked;
        occupiedMinutes++;
      }
    }
  }
  const percent = availableMinutes ? Math.round(100 * occupiedMinutes / availableMinutes) : null;
  return {percent,occupiedMinutes,availableMinutes};
}
