import {bookAction,closureOn} from "../centri/book.mjs";
import {normalizeSchedule,scheduled} from "../../public/centri/schedule.mjs";

const check=(condition,message)=>{if(!condition)throw Error(message)};
const events=c=>[
  ...c.bookings.filter(b=>b.status==="confirmed"&&!b.paused),
  ...(c.food?.reservations||[]).filter(r=>["reserved","seated"].includes(r.status)),
  ...(c.studio||[]).filter(i=>i.status==="live")
];
export function calendarSettings(c,clock){
  return {
    schedule:normalizeSchedule(c.schedule),
    closures:(c.closures||[]).filter(x=>x.until>=clock.today).map(({id,from,until,reason})=>({id,from,until,reason})),
    today:clock.today
  };
}

// A single compare-and-swap in the directory commits the whole change, including
// a multi-day closure that overlaps existing bookings. No booking is cancelled.
export function setupCalendar(c,input,clock,account,initial=false){
  const before={schedule:c.schedule,resources:c.resources,closures:structuredClone(c.closures||[])};
  const removed=input.removeClosures??[],add=input.closures??[];
  check(Array.isArray(removed)&&removed.length<=366&&Array.isArray(add)&&add.length<=366,"Controlla le chiusure.");
  const who={id:account.id,name:account.name,role:"manager"};
  const schedule=normalizeSchedule(input.schedule);
  const items=events(c);
  c.schedule=schedule;
  for(const id of removed){
    check(typeof id==="string"&&!initial,"Chiusura non valida.");
    bookAction(c,who,{type:"closure.remove",id},clock);
  }
  for(const entry of add){
    const {from,until=from,reason=""}=entry||{};
    check(typeof from==="string"&&typeof until==="string"&&typeof reason==="string","Controlla le date della chiusura.");
    const reviewedCount=items.filter(x=>x.date>=from&&x.date<=until).length;
    bookAction(c,who,{type:"closure.add",from,until,reason,reviewedCount},clock);
  }
  if(initial)return;
  const affected=items.filter(x=>x.date>=clock.today&&(
    (!closureOn(before,x.date)&&closureOn(c,x.date))||
    (x.start&&x.end&&scheduled(before,x.date,x.start,x.end,x.resourceId)&&!scheduled(c,x.date,x.start,x.end,x.resourceId))
  ));
  if(affected.length&&input.reviewedCount!==affected.length){
    return {review:affected.length,dates:[...new Set(affected.map(x=>x.date))].sort().slice(0,5)};
  }
  bookAction(c,who,{type:"schedule",schedule},clock);
  c.audit.unshift({id:clock.id(),at:clock.now,actor:account.name||"Direzione",actorId:account.id,
    action:"Orari e chiusure",detail:"Chiusure aggiunte "+add.length+", revocate "+removed.length+". Impegni da verificare "+affected.length+"."});
}
