import {dayWindows} from "../../public/centri/schedule.mjs";
import {paymentRules} from "../../public/centri/payment-place.mjs";
import {defaultNotice} from "../../public/centri/cancellation.mjs";
import {reply} from "../centri/api.mjs";
import {bookAction,closureOn,onlineSlot,quote,slots} from "../centri/book.mjs";
import {assigned,deskLogin,eligible,localClub,managesOperators,operatorInvite,venueId} from "./venues.mjs";

const deny=(error="Operazione non autorizzata",code=403)=>reply({error},code);
const invalid=message=>deny(message,400);
const stale=()=>deny("L’agenda è cambiata. Aggiorna i dati e riprova.",409);
const normalize=s=>typeof s==="string"?s.trim().toLowerCase():"";
const pending=(c,email)=>c?.operators?.find(o=>!o.userId&&!o.inviteUntil&&o.email===email);

// Called only for a server-verified player. An email grant is bound to the first
// verified user ID and is never transferred to a different account automatically.
export async function bindOperator(store,account,entries){
  const email=normalize(account.email);
  if(!email||account.desk||account.role==="admin"||email===deskLogin)return;
  const entry=(entries||await store.all()).find(c=>c.id===localClub);
  if(!pending(entry,email))return;
  for(let i=0;i<3;i++){
    const row=await store.load(localClub),c=row?.data;
    const grant=pending(c,email);
    if(!eligible(c)||!grant||assigned(c,account))return;
    grant.userId=account.id;
    if(await store.save(c,row.revision)){
      entry.operators=c.operators;
      return;
    }
  }
  throw Error("Centro in aggiornamento");
}

export async function changeOperator(store,account,input,clock,users){
  if(account.desk||!venueId(input.id))return deny();
  const row=await store.load(input.id),c=row?.data;
  const role=assigned(c,account);
  if(!managesOperators(role))return deny();
  if(input.revision!==row.revision)return stale();
  const list=c.operators??=[];
  let entry;
  if(input.type==="operator.add"){
    const email=normalize(input.email);
    const name=typeof input.name==="string"?input.name.trim():"";
    if(!name||name.length>70||/[<>\x00-\x1f]/.test(name))return invalid("Controlla il nome.");
    if(email.length>254||!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email))return invalid("Controlla l’email.");
    if(email===deskLogin||email===normalize(account.email)||list.some(o=>o.email===email)||c.members.some(m=>normalize(m.email)===email))
      return invalid("Questo indirizzo è già associato al centro.");
    entry={id:clock.id(),name,email,userId:null};
    if(role==="admin"&&c.id===localClub){
      // Preserve direct grants at the original venue for the platform administrator.
      const matches=(await users()).filter(u=>normalize(u.email)===email);
      if(matches.length>1||matches.some(u=>u.role==="admin"||assigned(c,u)))return invalid("Questo utente ha già un ruolo.");
      entry.userId=matches[0]?.id||null;
    }else{
      // Never query or expose the account directory to a venue manager.
      entry.inviteUntil=new Date(Date.parse(clock.now)+7*86400000).toISOString();
    }
    list.push(entry);
  }else if(input.type==="operator.remove"){
    const i=list.findIndex(o=>o.id===input.operatorId);
    if(i===-1)return invalid("Operatore non trovato.");
    [entry]=list.splice(i,1);
  }else return deny();
  c.audit.unshift({id:clock.id(),at:clock.now,actor:account.name||"Direzione",actorId:account.id,
    action:input.type==="operator.remove"?"Operatore rimosso":entry.inviteUntil?"Invito operatore creato":"Operatore aggiunto",detail:entry.name});
  if(!await store.save(c,row.revision))return stale();
  return reply({ok:true,...(input.type==="operator.add"&&entry.inviteUntil?{invited:true}:{})});
}

export async function replyToOperatorInvite(store,account,input,clock){
  if(!venueId(input.id)||!["operator.accept","operator.decline"].includes(input.type))return deny();
  const row=await store.load(input.id),c=row?.data;
  const entry=operatorInvite(c,account,clock.now);
  if(!entry||entry.id!==input.operatorId)return deny("Invito scaduto o non disponibile. Ricarica l’elenco dei centri.");
  const accepted=input.type==="operator.accept";
  if(accepted){
    entry.userId=account.id;
    delete entry.inviteUntil;
  }else c.operators.splice(c.operators.indexOf(entry),1);
  c.audit.unshift({id:clock.id(),at:clock.now,actor:entry.name,actorId:account.id,
    action:accepted?"Invito operatore accettato":"Invito operatore rifiutato",detail:entry.name});
  return await store.save(c,row.revision)?reply({ok:true}):stale();
}

function validDay(date,today){
  if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const ms=Date.parse(date);
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===date&&date>=today&&ms-Date.parse(today)<=365*86400000;
}

function agenda(c,date,revision,clock,id){
  const resources=c.resources.filter(r=>r.active).map(({id,name,sports,weekly})=>({
    id,name,sports:sports||[],
    ...(weekly?{weekly:weekly.map(bands=>bands?.map(({start,end})=>({start,end}))??null)}:{})
  }));
  const counts=new Map();
  for(const v of c.visits||[])if(v.checkedAt&&v.date===date)
    counts.set(v.bookingId,(counts.get(v.bookingId)||0)+1);
  const arrivals=b=>counts.has(b.id)?{arrivals:counts.get(b.id)}:{};
  const occupied=b=>({id:b.id,resourceId:b.resourceId,start:b.start,end:b.end,status:"block"});
  const bookings=c.bookings.filter(b=>b.date===date&&b.status!=="cancelled"&&!b.paused).map(b=>
    b.status!=="confirmed"?{...occupied(b),...arrivals(b)}:{...arrivals(b),
      id:b.id,resourceId:b.resourceId,start:b.start,end:b.end,status:"confirmed",
      name:b.name,hasPhone:!!b.phone,sport:b.sport,total:b.total,paid:b.paid,needsCheck:!!b.originTable
    });
  for(const w of c.waitlist){
    if(w.date===date&&w.status==="offered"&&w.expiresAt>clock.now&&onlineSlot(c,w))
      bookings.push({...occupied(w),id:"reserved-"+bookings.length});
  }
  const closed=closureOn(c,date);
  return reply({...((c.settings?.paymentRules)?{paymentRules:paymentRules(c)}:{}),name:c.name,date,today:clock.today,time:clock.time,revision,resources,bookings,schedule:c.schedule,
    ...(c.fieldGroups?.length?{fieldGroups:c.fieldGroups}:{}),
    closure:closed?(closed.reason||"Giornata di chiusura"):dayWindows(c,date).length?null:"Riposo settimanale",...(id?{result:{id}}:{})});
}
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));

// Operator permissions never confer staff membership. Re-read the venue grant
// for every request and forward only the individual fields allowed at the desk.
export async function operatorAction(store,account,input,clock){
  const a=input.action;
  if(!venueId(input.centerId)||!["day","quote","book","pay","contact"].includes(a?.type))return deny();
  const row=await store.load(input.centerId),c=row?.data;
  const role=assigned(c,account);
  if(role!=="operator"&&!managesOperators(role))return deny();
  const date=a.type==="day"&&a.date===undefined?clock.today:a.date;
  if(!validDay(date,clock.today))return invalid("Seleziona una data da oggi ai prossimi 365 giorni.");
  if(a.type==="day")return agenda(c,date,row.revision,clock);
  if(a.type!=="quote"&&input.revision!==row.revision)return stale();
  if(a.type==="contact"){
    const b=c.bookings.find(item=>item.id===a.id&&item.date===date&&item.status==="confirmed"&&!item.paused);
    if(!b||typeof b.phone!=="string"||!b.phone)return invalid("Recapito non disponibile.");
    return reply({phone:b.phone,revision:row.revision});
  }
  const name=account.desk?"Bar Comun Nuovo":managesOperators(role)?account.name||"Direzione":c.operators.find(o=>o.userId===account.id&&o.email===normalize(account.email)).name;
  const user={role:"staff",id:account.id,name};
  let id;
  try{
    if(a.type==="pay"){
      const b=c.bookings.find(item=>item.id===a.id&&item.date===date&&item.status==="confirmed"&&!item.paused);
      if(!b||!["cash","card"].includes(a.method)||!paymentRules(c)[a.method])return invalid("Controlla prenotazione e metodo di pagamento.");
      const due=b.total-b.paid;
      if(!Number.isSafeInteger(due)||due<=0||a.expectedDue!==due)return invalid("Saldo non valido o già registrato.");
      bookAction(c,user,{type:"pay",id:b.id,method:a.method,amount:due},clock);
      id=b.id;
    }else{
      const {start,end,sport,resourceId}=a;
      const slot={date,start,end,sport,resourceId};
      if(date===clock.today&&start<clock.time)return invalid("Scegli un orario futuro.");
      const {total}=quote(c,user,slot,clock);
      if(!slots(c,user,{date,resourceId,minutes:minutes(end)-minutes(start)},clock).includes(start))
        return invalid("Orario non disponibile. Controlla la giornata e scegli un altro orario.");
      if(a.type==="quote")return reply({total,revision:row.revision,cancellationHours:c.cancellationHours??defaultNotice});
      if(a.expectedTotal!==total)return stale();
      if(typeof a.name!=="string"||!a.name.trim()||a.phone!=null&&typeof a.phone!=="string")return invalid("Controlla nome e telefono.");
      id=bookAction(c,user,{type:"book",...slot,name:a.name.trim(),phone:a.phone||""},clock).id;
    }
  }catch(e){
    return invalid(e.name==="Error"&&!e.message.startsWith("Campo occupato")?e.message:"Controlla la disponibilità e i dati inseriti.");
  }
  c.audit.unshift({id:clock.id(),at:clock.now,actor:name,actorId:account.id,
    action:a.type==="book"?"Prenotazione al banco":"Saldo al banco",detail:id});
  if(!await store.save(c,row.revision))return stale();
  return agenda(c,date,row.revision+1,clock,id);
}
