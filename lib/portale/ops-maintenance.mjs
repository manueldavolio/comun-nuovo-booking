import {bookAction,closureOn,fieldsConflict,slotOverlap,slots} from "../centri/book.mjs";
import {startsAt} from "../../public/centri/cancellation.mjs";

const check=(ok,message)=>{if(!ok)throw Error(message)};
const day=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const valid=d=>typeof d==="string"&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&day(d,0)===d;
const time=t=>typeof t==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const add=(start,minutes)=>{
  const t=Number(start.slice(0,2))*60+Number(start.slice(-2))+minutes;
  return String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
};
const key=s=>s.trim().replace(/ +/g," ").toLocaleLowerCase("it-IT");
const jobs=c=>c.maintenance?.jobs||[];
const rules=c=>c.maintenance?.rules||[];
const sameSlot=(a,b)=>a&&["date","start","end","resourceId"].every(k=>a[k]===b[k]);
const blockFor=(c,j)=>c.bookings.find(b=>b.id===j.blockId&&b.status==="block"&&!b.courseId&&b.maintenanceId===j.id);
const tasks=["Controllo superficie","Pulizia approfondita","Manutenzione ordinaria","Verifica impianti"];

// Each part also wears when the entire surface is used. On the whole field,
// simultaneous bookings on two parts count as one interval, not two.
function activity(c,clock){
  const lessons=new Map((c.courses?.lessons||[]).filter(l=>!l.cancelledAt).map(l=>[l.bookingId,l]));
  const until=day(clock.today,30),horizon=startsAt({date:until,start:clock.time});
  const uses=[];
  for(const b of c.bookings){
    if(b.date>until||b.paused||b.cancelled||b.deletedAt||b.noShow||b.noShowAt||b.hold||b.refunded||b.refundedAt)continue;
    const l=lessons.get(b.id);
    if(b.status!=="confirmed"&&!(b.status==="block"&&b.courseId&&l?.id===b.courseId&&sameSlot(l,b)))continue;
    if(!valid(b.date)||!time(b.start)||!(time(b.end)||b.end==="24:00")||b.start>=b.end||closureOn(c,b.date))continue;
    const start=startsAt(b),end=Math.min(horizon,startsAt({date:b.date,start:b.end}));
    if(end>start)uses.push({field:b.resourceId,date:b.date,start,end});
  }
  return uses.sort((a,b)=>a.start-b.start);
}

function stats(c,r,uses,clock){
  const rule=rules(c).find(x=>x.resourceId===r.id);
  const hours=rule?.hours||null,now=Date.parse(clock.now);
  const last=jobs(c).find(j=>j.resourceId===r.id&&j.done);
  let cursor=last?Date.parse(last.done):0,elapsed=0,future=0,due="";
  for(const u of uses){
    if(u.end<=cursor||!fieldsConflict(c,r.id,u.field))continue;
    const left=Math.max(cursor,u.start);
    elapsed+=Math.max(0,Math.min(u.end,now)-left);
    future+=Math.max(0,u.end-Math.max(left,now));
    if(hours&&!due&&elapsed+future>=hours*3600000)due=u.date;
    cursor=u.end;
  }
  const planned=jobs(c).filter(j=>j.resourceId===r.id&&j.status==="planned");
  return {id:r.id,name:r.name,hours,last:last?.done||null,minutes:Math.floor(elapsed/60000),
    future:Math.floor(future/60000),due,planned:planned.length,active:r.active!==false};
}

function technician(text){
  const v=typeof text==="string"?text.trim().replace(/ +/g," "):"";
  check(/^[\p{L}][\p{L}\d .&’'()-]{1,54}$/u.test(v)&&!/(?:\d[ -]*){6}/.test(v),"Inserisci il nome o la squadra tecnica, senza contatti.");
  return v;
}

function available(c,r,clock,date,duration){
  // Staff availability includes non-public surfaces. Never use a customer id
  // here: a reserved waitlist offer must also keep the slot unavailable.
  const dayView={...c,bookings:c.bookings.filter(b=>b.date===date),waitlist:(c.waitlist||[]).filter(w=>w.date===date)};
  return slots(dayView,{role:"manager"},{resourceId:r.id,date,minutes:duration},clock)
    .filter(start=>startsAt({date,start})>Date.parse(clock.now)&&!dayView.waitlist.some(w=>w.status==="waiting"&&
      slotOverlap(c,w,{date,resourceId:r.id,start,end:add(start,duration)})));
}

export async function maintenance({rows,c,input,clock,account,save}){
  const {op,field,date,minutes}=input;
  const now=Date.parse(clock.now);
  if(op==="load"){
    const uses=activity(c,clock),history=[];
    for(const j of jobs(c)){
      const block=blockFor(c,j);
      const review=j.status==="planned"&&!sameSlot(block,j);
      history.push({id:j.id,field:j.resourceId,date:j.date,start:j.start,end:j.end,
        task:j.task,technician:j.technician,status:j.status,done:j.done,review,
        canComplete:j.status==="planned"&&!review&&startsAt(j)<=now});
    }
    return {id:c.id,today:clock.today,tasks,
      fields:c.resources.filter(r=>r.active!==false||history.some(j=>j.field===r.id)).map(r=>stats(c,r,uses,clock)),
      jobs:history};
  }
  const r=c.resources.find(r=>r.id===field);
  check(r&&(r.active!==false||op==="cancel"||op==="complete"),"Seleziona un campo disponibile in questa sede.");
  if(op==="previewSlots"||op==="plan"){
    check(valid(date)&&date<=day(clock.today,366)&&[30,60,90,120,180].includes(minutes),"Controlla la data e la durata dell’intervento.");
    if(op==="previewSlots"){
      const from=date<clock.today?clock.today:date,days=[];
      for(let i=0;i<7;i++){
        const d=day(from,i);
        const starts=available(c,r,clock,d,minutes);
        if(starts.length)days.push({date:d,starts});
      }
      return {from,days};
    }
  }
  check(input.confirmed===true,"Conferma la modifica prima di salvare.");
  const draft=structuredClone(c);
  const archive=draft.maintenance={rules:rules(draft),jobs:jobs(draft)};
  const user={role:"manager",id:account.id,name:account.name};
  if(op==="set"){
    check(Number.isSafeInteger(input.hours)&&input.hours>=1&&input.hours<=10000,"Scegli una soglia intera tra 1 e 10.000 ore.");
    archive.rules=[...archive.rules.filter(x=>x.resourceId!==field),{resourceId:field,hours:input.hours}];
  }else if(op==="plan"||op==="register"){
    const tech=technician(input.technician);
    check(tasks.includes(input.task),"Scegli il tipo di intervento.");
    const j={id:clock.id(),resourceId:field,task:input.task,technician:tech,createdAt:clock.now};
    if(op==="register"){
      Object.assign(j,{date:clock.today,start:clock.time,status:"completed",done:clock.now});
    }else{
      const {when,start}=input,from=date<clock.today?clock.today:date;
      check(valid(when)&&when>=from&&when<=day(from,6)&&time(start)&&available(c,r,clock,when,minutes).includes(start),
        "Fascia non più disponibile. Cerca un altro orario.");
      Object.assign(j,{date:when,start,end:add(start,minutes),status:"planned"});
      for(const row of rows)for(const other of jobs(row.data)){
        if(other.status!=="planned"||key(other.technician)!==key(tech))continue;
        const b=blockFor(row.data,other);
        check(!b||b.date!==when||b.end<=j.start||b.start>=j.end,"Tecnico già impegnato in quella fascia.");
      }
      const result=bookAction(draft,user,{type:"block",resourceId:field,date:when,start,end:j.end,note:"Manutenzione · "+j.task},clock);
      j.blockId=result.id;
      draft.bookings.find(b=>b.id===result.id).maintenanceId=j.id;
    }
    archive.jobs.unshift(j);
  }else if(op==="complete"||op==="cancel"){
    const j=archive.jobs.find(x=>x.id===input.job&&x.resourceId===field&&x.status==="planned");
    check(j,"Intervento non disponibile o già chiuso.");
    const b=blockFor(draft,j);
    if(op==="complete"){
      check(sameSlot(b,j)&&startsAt(j)<=now,"Verifica l’orario del blocco. Potrai chiuderlo a intervento iniziato.");
      j.status="completed";j.done=clock.now;
      // Preserve the booked time even if work was completed early.
      archive.jobs=[j,...archive.jobs.filter(x=>x!==j)];
    }else{
      // Do not cancel a manually moved or unrelated slot.
      if(sameSlot(b,j))bookAction(draft,user,{type:"cancel",id:b.id,reason:"Manutenzione annullata"},clock);
      j.status="cancelled";j.cancelledAt=clock.now;
    }
  }else throw Error("Operazione non disponibile.");
  await save(draft);
  return {ok:true};
}
