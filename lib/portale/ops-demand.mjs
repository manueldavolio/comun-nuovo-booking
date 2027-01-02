import {bookAction,closureOn,slots} from "../centri/book.mjs";
import {reply} from "../centri/api.mjs";
import {assigned,practiceId,published,venueId} from "./venues.mjs";
import {startsAt} from "../../public/centri/cancellation.mjs";
import {dayWindows,scheduled} from "../../public/centri/schedule.mjs";

const day=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const valid=d=>typeof d==="string"&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&day(d,0)===d;
const time=t=>typeof t==="string"&&/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(t);
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const label=t=>String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
const key=x=>JSON.stringify([x.date,x.start,x.sport]);
const supported=r=>r.active&&r.public!==false&&r.sports?.length;
const sports=c=>[...new Set(c.resources.filter(supported).flatMap(r=>r.sports))].sort();
const tracked=(c,today)=>{const from=day(today,-365);return (c.lostDemand||[]).filter(x=>x.date>=from)};
const check=(ok,message)=>{if(!ok)throw Error(message)};

// One aggregate per venue / date / kick-off / sport. Calls are an editable
// absolute count. A web flag only indicates demand, never a count of people.
function merge(c,today,slot,values){
  const all=tracked(c,today),id=key(slot),old=all.find(x=>key(x)===id);
  const next=all.filter(x=>key(x)!==id);
  const row={...slot,calls:old?.calls||0,web:!!old?.web,...values};
  if(row.calls||row.web)next.push(row);
  return {...c,lostDemand:next};
}
const bands=new Map([["","24:00"],["00:00","12:00"],["12:00","16:00"],["16:00","24:00"],["19:00","24:00"],["21:00","24:00"]]);

// Only explicit requests by signed-in players. Re-check the active public
// calendar at submission, including modular surfaces, closures and held slots.
export async function playerDemand(store,account,input,clock){
  const {id,date,sport,minutes,when,type,start}=input;
  const deny=()=>reply({error:"Segnalazione non disponibile."},403);
  const invalid=()=>reply({error:"Ricontrolla data, orario e disponibilità del centro."},400);
  if(!account?.id||account.role!=="player"||account.desk||account.managed||account.operatorOnly||
    !venueId(id)||practiceId(id)||input.practice||!["demand.choices","demand.signal"].includes(type))return deny();
  if(!valid(date)||date<clock.today||date>day(clock.today,365)||!bands.has(when)||![60,90].includes(minutes))return invalid();
  const row=await store.load(id),c=row?.data;
  if(c?.id!==id||!published(c)||assigned(c,account))return deny();
  if(!sports(c).includes(sport)||closureOn(c,date)||Array.isArray(c.publicMinutes)&&!c.publicMinutes.includes(minutes))return invalid();
  const candidate={...c,bookings:c.bookings.filter(b=>b.date===date).map(b=>({...b,remindedAt:true})),
    waitlist:(c.waitlist||[]).filter(w=>w.date===date).map(w=>({...w})),notifications:[]};
  bookAction(candidate,{role:"system"},{type:"tick"},{...clock,id:()=>"temporary"});
  const options=new Set(),inBand=t=>t>=when&&t<bands.get(when);
  for(const field of c.resources.filter(r=>supported(r)&&r.sports.includes(sport))){
    const free=slots(candidate,account,{date,resourceId:field.id,minutes},clock);
    if(free.some(inBand))return invalid();
    for(const window of dayWindows(c,date,field.id)){
      for(let n=minute(window.start);n+minutes<=minute(window.end);n+=30){
        const t=label(n),end=label(n+minutes);
        if(!inBand(t)||startsAt({date,start:t})<=Date.parse(clock.now)||!scheduled(c,date,t,end,field.id))continue;
        const own=b=>b.userId===account.id&&b.start<end&&b.end>t;
        if(candidate.bookings.some(b=>own(b)&&b.status==="confirmed")||
          candidate.waitlist.some(w=>own(w)&&["waiting","offered"].includes(w.status)))continue;
        options.add(t);
      }
    }
  }
  if(type==="demand.choices")return reply({starts:[...options].sort()});
  if(input.consent!==true||!options.has(start))return invalid();
  const slot={date,start,sport};
  if(c.lostDemand?.some(x=>x.web&&key(x)===key(slot)))return reply({ok:true});
  if(tracked(c,clock.today).length>=5000)return reply({error:"Segnalazioni al momento non disponibili."},429);
  return await store.save(merge(c,clock.today,slot,{web:true}),row.revision)?reply({ok:true}):
    reply({error:"Disponibilità cambiate. Ripeti la ricerca."},409);
}

function aggregate(c,from,until,today){
  const cells=new Map(),seen=new Set(),publicIds=new Set(c.resources.filter(supported).map(r=>r.id));
  const inside=v=>v.date>=from&&v.date<=until&&time(v.start)&&typeof v.sport==="string"&&v.sport;
  const cell=x=>{
    const id=key(x);
    if(!cells.has(id))cells.set(id,{date:x.date,start:x.start,sport:x.sport,calls:0,waiting:0,web:false});
    return cells.get(id);
  };
  for(const x of tracked(c,today))if(inside(x))Object.assign(cell(x),{calls:x.calls,web:x.web});
  const booked=new Set(c.bookings.filter(b=>inside(b)&&b.userId&&b.status==="confirmed"&&!b.paused)
    .map(b=>JSON.stringify([b.userId,key(b)])));
  for(const w of c.waitlist||[]){
    if(!inside(w)||!publicIds.has(w.resourceId)||!w.userId||!["waiting","offered","expired"].includes(w.status))continue;
    const id=JSON.stringify([w.userId,key(w)]);
    if(seen.has(id)||booked.has(id))continue;
    seen.add(id);cell(w).waiting++;
  }
  return {id:c.id,name:c.name,city:c.city,cells:[...cells.values()].sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start))};
}

export async function demand({rows,c,input,clock,save}){
  const {op,date,start,sport,when,calls}=input;
  check(valid(date)&&date>=day(clock.today,-365)&&date<=day(clock.today,365),"Scegli una data entro un anno da oggi.");
  const until=day(date,6);
  if(op==="load")return {id:c.id,name:c.name,city:c.city,from:date,until,sports:sports(c),
    sites:rows.map(r=>aggregate(r.data,date,until,clock.today))};
  check(op==="calls"&&input.confirmed===true,"Conferma il totale delle richieste telefoniche.");
  check(valid(when)&&when>=date&&when<=until&&time(start)&&sports(c).includes(sport),"Seleziona giorno, ora e sport del centro.");
  check(Number.isSafeInteger(calls)&&calls>=0&&calls<=999,"Inserisci il totale da 0 a 999.");
  const next=merge(c,clock.today,{date:when,start,sport},{calls});
  check(next.lostDemand.length<=5100,"Archivio pieno. Verifica le richieste precedenti.");
  await save(next);
  return {ok:true};
}
