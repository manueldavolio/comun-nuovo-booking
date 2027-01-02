import {assigned,managesOperators,practiceId,venueId} from "./venues.mjs";
import {reply} from "../centri/api.mjs";
import {closureOn} from "../centri/book.mjs";
import {dayWindows,scheduled} from "../../public/centri/schedule.mjs";
import {defaultMargins} from "../../public/centri/facilities.mjs";

const deny=()=>reply({error:"Piano non disponibile per questo account."},403);
const min=t=>Number(t.slice(0,2))*60+Number(t.slice(-2));
const time=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const margin=n=>Number.isSafeInteger(n)&&n>=0&&n<=180;
const range=b=>typeof b?.start==="string"&&typeof b.end==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(b.start)&&
  /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(b.end)&&b.start<b.end;
const windowOf=(service,start,end)=>({service,start:time(start),end:time(end),minutes:end-start});
function merged(list,service){
  const result=[];
  for(const {start,end} of list.sort((a,b)=>a.start-b.start)){
    const last=result.at(-1);
    if(last&&start<=last.end)last.end=Math.max(last.end,end);
    else result.push({start,end});
  }
  return result.map(({start,end})=>windowOf(service,start,end));
}

// Only the private simulator needs the limits for moving an example booking.
// The mask counts civil minutes once, like the calendar, even in October.
function demoOpenings(c,id,date,hours,blocks){
  if(!hours.length||!blocks.every(range))return [];
  const mask=new Uint8Array(1440);
  for(const w of hours){
    if(!range(w))continue;
    mask.fill(1,min(w.start),min(w.end));
    if(w.start<"03:00"&&w.end>"02:00"&&!scheduled(c,date,w.start,w.end,id))mask.fill(0,120,180);
  }
  for(const b of blocks)mask.fill(0,min(b.start),min(b.end));
  const openings=[];
  for(let i=0;i<mask.length;){
    if(!mask[i]){i++;continue}
    const start=i;
    while(mask[i])i++;
    openings.push({start:time(start),end:time(i)});
  }
  return openings;
}

function plan(c,r,number,date,day,closed,margins,practice){
  const rows=day.filter(b=>b.resourceId===r.id);
  const blocks=rows.filter(b=>b.status==="block"&&!b.paused);
  const bookings=rows.filter(b=>b.status==="confirmed"&&!b.paused&&!b.noShowAt&&(!practice||!b.noShow&&!b.hold));
  const hours=closed?[]:dayWindows(c,date,r.id);
  const openings=practice?demoOpenings(c,r.id,date,hours,blocks):hours;
  const sessions=[];
  const services=Object.keys(margins).filter(key=>key!=="heating"||r.indoor===true);
  const bands=Object.fromEntries(services.map(s=>[s,[]]));
  let count=0;
  for(const b of bookings){
    const opening=openings.find(w=>w.start<=b.start&&b.end<=w.end);
    if(!opening||!range(b)||!scheduled(c,date,b.start,b.end,r.id)||
      blocks.some(v=>!range(v)||v.start<b.end&&v.end>b.start))continue;
    let left=min(opening.start),right=min(opening.end);
    for(const block of blocks){
      if(block.end<=b.start)left=Math.max(left,min(block.end));
      if(block.start>=b.end)right=Math.min(right,min(block.start));
    }
    count++;
    const session=practice?{start:b.start,end:b.end,windows:[]}:null;
    for(const service of services){
      const {before,after}=margins[service];
      let start=Math.max(left,min(b.start)-before),end=Math.min(right,min(b.end)+after);
      // Do not propose nonexistent Rome civil times during the spring transition.
      if(!scheduled(c,date,time(start),b.end,r.id))start=min(b.start);
      if(!scheduled(c,date,b.start,time(end),r.id))end=min(b.end);
      bands[service].push({start,end});
      if(session)session.windows.push(windowOf(service,start,end));
    }
    if(session)sessions.push(session);
  }
  const windows=services.flatMap(service=>merged(bands[service],service)).sort((a,b)=>a.start.localeCompare(b.start));
  const field={number,name:r.name,indoor:r.indoor===true,count,review:bookings.length-count,windows};
  if(practice){
    field.openings=openings;
    field.sessions=sessions.sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
  }
  return field;
}

// Read exactly one venue and re-check the assignment on its current revision.
// Only anonymous time ranges leave this module, individual slots only in the demo.
export async function facilities(store,account,input,clock,practice=false){
  const id=input?.id;
  if(!account?.id||account.desk||!venueId(id)||practiceId(id)!==practice||
    (practice&&account.role!=="admin"))return deny();
  const c=(await store.load(id))?.data;
  if(c?.id!==id||!managesOperators(assigned(c,account))||
    (practice&&(c.application?.status!=="practice"||c.listed!==false)))return deny();
  const date=input.date??clock.today;
  if(typeof date!=="string"||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date||Math.abs(Date.parse(date)-Date.parse(clock.today))>366*86400000)
    return reply({error:"Seleziona un giorno entro un anno da oggi."},400);
  const margins={};
  for(const key of Object.keys(defaultMargins)){
    const item=input.margins===undefined?defaultMargins[key]:input.margins?.[key];
    if(!margin(item?.before)||!margin(item?.after))return reply({error:"Inserisci da 0 a 180 minuti interi per ciascun margine."},400);
    margins[key]={before:item.before,after:item.after};
  }
  const closed=!!closureOn(c,date)||!dayWindows(c,date).length;
  const day=c.bookings.filter(b=>b.date===date);
  const fields=c.resources.filter(r=>r.active===true).map((r,i)=>plan(c,r,i+1,date,day,closed,margins,practice===true));
  return reply({simulation:true,practice,venue:c.name,date,timezone:"Europe/Rome",asOf:clock.now,closed,margins,fields});
}
