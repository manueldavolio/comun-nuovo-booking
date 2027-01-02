import {isDeepStrictEqual} from "node:util";
import {bookAction,closureOn,slotOverlap,quote} from "../centri/book.mjs";
import {scheduled} from "../../public/centri/schedule.mjs";
import {startsAt} from "../../public/centri/cancellation.mjs";
import {paymentRules,paymentLabel,paymentPlace} from "../../public/centri/payment-place.mjs";
import {assigned,managesOperators,practiceId,status} from "./venues.mjs";
import {sameNetwork} from "./ops-network.mjs";

const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const time=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(-2));
const valid=t=>typeof t==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000;
const bookable=r=>r.active===true&&r.public!==false&&r.sports?.length;
const links=(c,key)=>[c.visits,c.receipts,c.food?.reservations,c.games,c.matches,c.courses?.lessons,c.notifications].some(list=>
  list?.some(x=>x.bookingId===key));
const financial=(c,key)=>[c.payments,c.checkouts].some(list=>list?.some(x=>x.bookingId===key))||
  [c.networkPass,c.passes].some(list=>list?.some(pass=>pass.uses?.some(x=>x.bookingId===key)));
const guard=(site,account,practice)=>site&&!account.desk&&practiceId(site.id)===practice&&(practice?
  account.role==="admin"&&site.listed===false&&status(site)==="practice":
  status(site)==="approved"&&managesOperators(assigned(site,account)));
const unsupported="Verifica i vincoli con la segreteria prima di modificare questa prenotazione.";
const manual="La prenotazione è collegata ad altri servizi. Gestiscila con la segreteria.";

function reason(c,b){
  if(b.paid!==0||b.deposit||b.networkRedemption||b.reward||b.rewardAlreadyUsed||b.refunded||b.refund||b.refundedAt||
    b.extension30||financial(c,b.id)||b.shares?.some(s=>s.paid!==0))return "Presente un pagamento, una caparra o un credito. Verifica prima il saldo in segreteria.";
  if(b.seriesId||b.originTable||b.seasonRequest||b.courseId||b.seasonCategory||b.bgtSync||b.bgtFixture||b.csv||
    b.parts!==1||b.shares?.length!==1||b.shares[0].amount!==b.total||b.userId||b.customerEmail||b.whatsapp||
    Object.values(b.extras||{}).some(Boolean)||links(c,b.id)||c.opsSeason?.tags?.some(t=>t.key===b.id))return manual;
  if(!b.name||closureOn(c,b.date)||!scheduled(c,b.date,b.start,b.end,b.resourceId))return unsupported;
  return "";
}

function transferReason(c,target,b){
  if(target.id===c.id)return "";
  if(b.phone||b.note)return "La scheda ha contatti o note riservate. Trasferimento da concordare in segreteria.";
  if(paymentRules(target).deposit||paymentRules(c).cash!==paymentRules(target).cash||paymentRules(c).card!==paymentRules(target).card)
    return "Le condizioni di pagamento sono diverse. Verifica la proposta con la segreteria.";
  if(links(target,b.id)||financial(target,b.id)||target.bookings.some(x=>x.id===b.id||x.shares?.some(s=>s.id===b.shares[0].id)))return unsupported;
  return "";
}

// A change of sport is never a substitute in the matching-sport list. Even
// with an outdoor booking, inspect the court configuration, not its name.
function available(c,sites,b,clock){
  const commonReason=reason(c,b);
  const from=minutes(b.start),length=minutes(b.end)-from;
  const results=[];
  if(length<60||length>600||from%30||length%30)return results;
  for(const s of sites){
    const why=commonReason||transferReason(c,s,b);
    for(const r of s.indoor){
      for(const sport of [b.sport,...(b.sport==="Calcio a 7"?["Calcetto"]:[])]){
        if(!r.sports.includes(sport))continue;
        for(const offset of [0,-30,30,-60,60,-90,90,-120,120]){
          const m=from+offset;
          if(m<0||m+length>1440)continue;
          const slot={date:b.date,start:time(m),end:time(m+length),resourceId:r.id,sport};
          if(!scheduled(s,slot.date,slot.start,slot.end,r.id)||startsAt(slot)<=Date.parse(clock.now))continue;
          if(s.occupied.some(w=>slotOverlap(s,slot,w)))continue;
          const price=quote(s,{role:"manager"},slot,clock).total;
          results.push({...slot,offset,siteId:s.id,venue:s.name,field:r.name,local:s.id===c.id,
            changed:b.sport!==sport,price,at:paymentLabel(s),reason:why});
        }
      }
    }
  }
  return results.sort((a,b)=>Number(a.changed)-Number(b.changed)||Number(b.local)-Number(a.local)||
    Math.abs(a.offset)-Math.abs(b.offset)||a.venue.localeCompare(b.venue,"it")||a.start.localeCompare(b.start,"it"));
}

function outdoor(c,date,clock){
  return c.bookings.filter(b=>b.date===date&&b.status==="confirmed"&&b.id&&b.sport&&!b.deletedAt&&!b.noShowAt&&
    !b.noShow&&!b.cancelled&&!b.paused&&!b.hold&&integer(b.total)&&integer(b.paid)&&valid(b.start)&&
    (valid(b.end)||b.end==="24:00")&&b.start<b.end&&startsAt(b)>Date.parse(clock.now)&&
    c.resources.some(r=>r.id===b.resourceId&&bookable(r)&&r.indoor===false));
}

function covered(s,date,clock){
  if(closureOn(s,date))return null;
  const indoor=s.resources.filter(r=>bookable(r)&&r.indoor===true);
  if(!indoor.length)return null;
  const occupied=[...s.bookings.filter(b=>b.date===date&&b.status!=="cancelled"),
    ...(s.waitlist||[]).filter(w=>w.date===date&&(w.status==="waiting"||w.status==="offered"&&w.expiresAt>clock.now))];
  return {...s,indoor,occupied};
}

const origin=b=>({id:b.id,date:b.date,start:b.start,end:b.end,sport:b.sport,resourceId:b.resourceId,total:b.total});
const same=(a,b)=>Object.keys(a).every(k=>a[k]===b?.[k]);
function log(site,move){
  return {...site,rainHistory:[move,...(site.rainHistory||[])].filter((m,i)=>i<300||m.original||m.moved)};
}

// Only the private demo records paired before/after snapshots. Never send
// either snapshot to the browser or overwrite a later edit to an agenda.
function reversal(sites,h,clock){
  if(!h?.id||h.from===h.to||h.reversedAt)return null;
  const from=sites.find(s=>s.id===h.from),to=sites.find(s=>s.id===h.to);
  const event=s=>s?.rainHistory?.find(x=>x.id===h.id&&!x.reversedAt&&x.from===h.from&&x.to===h.to&&x.booking===h.booking);
  const before=event(from),after=event(to),old=before?.original,current=to?.bookings.find(b=>b.id===h.booking);
  if(!old||old.id!==h.booking||!current||!isDeepStrictEqual(current,after?.moved)||
    current.status!=="confirmed"||reason(to,current)||reason(from,old)||transferReason(to,from,current)||
    !from.resources.some(r=>r.id===old.resourceId&&bookable(r)&&r.sports.includes(old.sport))||
    from.bookings.some(b=>b.status!=="cancelled"&&slotOverlap(from,b,old))||
    from.waitlist?.some(w=>(w.status==="waiting"||w.status==="offered"&&w.expiresAt>clock.now)&&slotOverlap(from,w,old)))return null;
  return {from,to,old,index:before.index};
}
function restored(site,bookings,id,clock){
  const rainHistory=site.rainHistory.map(m=>{
    if(m.id!==id)return m;
    const {original,moved,...meta}=m;
    return {...meta,reversedAt:clock.now};
  });
  return {...site,bookings,rainHistory};
}
export async function rain({rows,c,input,account,clock,practice=false,save}){
  const {date,op}=input;
  check(account?.id&&c?.id===input.id&&rows.some(r=>r.data?.id===c.id)&&guard(c,account,practice),"Seleziona un centro autorizzato.");
  check(typeof date==="string"&&/^20\d\d-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date,
    "Controlla la data.");
  const managed=rows.map(r=>r.data).filter(s=>guard(s,account,practice)&&sameNetwork(c,s,practice));
  const sites=managed.map(s=>covered(s,date,clock)).filter(Boolean);
  const bookings=outdoor(c,date,clock);
  if(op==="load"){
    return {id:c.id,venue:c.name,covered:sites.length,
      bookings:bookings.map(b=>({...origin(b),field:c.resources.find(r=>r.id===b.resourceId).name,paid:b.paid,
        reason:reason(c,b),options:available(c,sites,b,clock)})).sort((a,b)=>a.start.localeCompare(b.start)),
      history:(c.rainHistory||[]).filter(m=>!m.reversedAt&&(m.date===date||practice&&m.from!==m.to)&&
        managed.some(s=>s.id===m.from)&&managed.some(s=>s.id===m.to)).map(m=>{
          const {id,date,fromName,toName,start,nextStart,sport,nextSport}=m;
          return {id,date,fromName,toName,start,nextStart,sport,nextSport,
            paired:practice&&m.from!==m.to,reversible:practice&&!!reversal(managed,m,clock)};
        })};
  }
  if(op==="reverse"){
    check(practice&&input.confirmed===true,"Ripristino riservato alla demo.");
    const h=c.rainHistory?.find(m=>m.id===input.moveId&&(m.from===c.id||m.to===c.id));
    const data=reversal(managed,h,clock);
    check(data,"Verifica l’orario di origine e i vincoli sulla prenotazione spostata.");
    const {from,to,old,index}=data;
    const bookings=from.bookings.slice();
    bookings.splice(index,0,old);
    const a=restored(from,bookings,h.id,clock),b=restored(to,to.bookings.filter(x=>x.id!==h.booking),h.id,clock);
    if(c.id===a.id)await save(a,b);else await save(b,a);
    return {ok:true};
  }
  check(op==="move"&&input.confirmed===true&&input.accepted===true,"Verifica l’accettazione del cliente prima di spostare.");
  const b=bookings.find(x=>x.id===input.original?.id);
  check(b&&same(origin(b),input.original)&&!reason(c,b),"La prenotazione non è più trasferibile. Controlla l’agenda.");
  const next=available(c,sites,b,clock).find(x=>same(x,input.option));
  check(next&&!next.reason,"Opzione cambiata o non più disponibile. Ricarica le alternative.");
  check(!next.changed||input.acceptedChange===true,"Verifica con il gruppo la formula di gioco a cinque.");
  const target=managed.find(s=>s.id===next.siteId);
  const history={id:clock.id(),at:clock.now,by:account.id,date,from:c.id,to:target.id,fromName:c.name,toName:target.name,booking:b.id,
    start:b.start,nextStart:next.start,sport:b.sport,nextSport:next.sport,accepted:true};
  const action={type:"move",id:b.id,date,start:next.start,end:next.end,resourceId:next.resourceId,sport:next.sport,total:b.total};
  // Isolate the agenda core's waiting-list sweep. Carry forward exactly one
  // unpaid, manual reservation. Contacts, notes and unrelated data never move.
  const source=target.id===c.id?structuredClone(b):{
    ...origin(b),name:b.name,paid:0,phone:"",whatsapp:false,userId:null,status:"confirmed",extras:{},note:"",
    createdAt:b.createdAt,parts:1,shares:[{id:b.shares[0].id,index:1,paid:0,amount:b.total}],custom:true,reward:0,
    cancellationHours:b.cancellationHours??c.cancellationHours??24,paymentPlace:paymentPlace(target)};
  const scratch={...target,waitlist:structuredClone(target.waitlist||[]),notifications:[],
    bookings:target.id===c.id?target.bookings.map(x=>x.id===b.id?source:x):[...target.bookings,source]};
  bookAction(scratch,{role:"manager",id:account.id},action,clock);
  check(source.resourceId===next.resourceId&&source.status==="confirmed"&&source.total===b.total&&source.paid===0,
    "Spostamento da ricontrollare. Nessuna modifica salvata.");
  if(next.local)await save(log({...target,bookings:scratch.bookings},history));
  else{
    const before=log({...c,bookings:c.bookings.filter(x=>x.id!==b.id)},
      practice?{...history,index:c.bookings.indexOf(b),original:structuredClone(b)}:history);
    const after=log({...target,bookings:scratch.bookings},practice?{...history,moved:structuredClone(source)}:history);
    await save(before,after);
  }
  return {ok:true};
}
