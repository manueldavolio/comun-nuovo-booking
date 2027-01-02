import {practiceId} from "./venues.mjs";
import {closureOn} from "../centri/book.mjs";
import {scheduled} from "../../public/centri/schedule.mjs";
import {startsAt} from "../../public/centri/cancellation.mjs";
import {paymentRules} from "../../public/centri/payment-place.mjs";

const check=(ok,message)=>{if(!ok)throw Error(message)};
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const sum=(list,field)=>list.reduce((v,row)=>v+row[field],0);
const serial=name=>name.normalize("NFKC").trim().toUpperCase();
const ms=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const length=b=>ms(b.end)-ms(b.start);
const log=p=>p.uses.filter(x=>!x.voided);
const credit=p=>({left:p.minutes-sum(log(p),"minutes"),value:p.price-sum(log(p),"allocated")});
const checked=(c,b)=>c.visits?.some(v=>v.checkedAt&&v.bookingId===b.id&&v.date===b.date&&v.start===b.start&&v.resourceId===b.resourceId);
const first=(c,b,clock)=>b.date>=clock.today&&startsAt(b)>Date.parse(clock.now)&&!checked(c,b);
const cents=v=>integer(v,1,10_000_000);
const day=(value,today)=>typeof value==="string"&&/^20\d\d-\d\d-\d\d$/.test(value)&&value>=today&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
function label(s,min,max){
  check(typeof s==="string"&&s.trim().length>=min&&s.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(s),
    "Verifica intestatario, riferimento o causale.");
  return s.trim();
}
function eligible(c,b,clock){
  return b&&b.status==="confirmed"&&b.paid===0&&cents(b.total)&&!b.paused&&!b.deletedAt&&!b.originTable&&
    !b.courseId&&!b.networkRedemption&&!b.reward&&!b.bgtSync&&!b.bgtFixture&&!b.noShowAt&&!b.noShow&&!b.hold&&
    !b.refunded&&!b.extension30&&!Object.values(b.extras||{}).some(Boolean)&&
    b.shares?.length&&b.shares.every(s=>s.paid===0&&cents(s.amount))&&sum(b.shares,"amount")===b.total&&
    c.resources.some(r=>r.active&&r.id===b.resourceId)&&!closureOn(c,b.date)&&scheduled(c,b.date,b.start,b.end,b.resourceId)&&
    integer(length(b),30,600)&&length(b)%30===0&&first(c,b,clock)&&
    !c.checkouts?.some(x=>x.status==="open"&&x.bookingId===b.id)&&!c.payments.some(p=>p.bookingId===b.id);
}
function canReverse(c,b,p,use,clock,practice){
  const rehearsal=practice===true&&practiceId(c.id)&&c.listed===false;
  const link=b?.networkRedemption;
  return !!(link&&use&&!use.voided&&link.passId===p.id&&link.useId===use.id&&link.issuerId===p.issuerId&&
    use.siteId===c.id&&b.id===use.bookingId&&b.start===use.start&&b.end===use.end&&b.resourceId===use.resourceId&&
    b.date===use.date&&b.paid===use.amount&&b.total===use.amount&&b.status==="confirmed"&&(rehearsal||first(c,b,clock))&&
    b.shares.every(s=>s.paid===s.amount)&&!c.payments.some(x=>x.bookingId===b.id)&&
    !c.checkouts?.some(x=>x.status==="open"&&x.bookingId===b.id));
}
function report(sites,c,date,clock,practice){
  const hosts=new Map(sites.map(s=>[s.id,{id:s.id,name:s.name,minutes:0,allocated:0,amount:0}]));
  const passes=[],bookings=[];
  for(const s of sites){
    for(const p of s.networkPass||[]){
      const balance=credit(p);
      const uses=p.uses.map(u=>{
        const target=sites.find(t=>t.id===u.siteId),host=hosts.get(u.siteId);
        if(!u.voided&&host)for(const k of ["minutes","allocated","amount"])host[k]+=u[k];
        if(!target)return {restricted:true,minutes:u.minutes,allocated:u.allocated,voided:!!u.voided};
        const b=target.bookings.find(item=>item.id===u.bookingId);
        const {id,siteId,start,end,minutes,allocated,amount,date,field}=u;
        return {id,siteId,site:host.name,start,end,minutes,allocated,amount,date,field,
          voided:!!u.voided,reversible:canReverse(target,b,p,u,clock,practice)};
      });
      const {id,issuerId,reference,society,minutes,price,method,issued,until,at,paymentId}=p;
      passes.push({id,issuerId,issuer:s.name,reference,society,minutes,price,method,issued,until,at,paymentId,
        ...balance,uses,voided:p.voided?{at:p.voided.at,reason:p.voided.reason,paymentId:p.voided.paymentId}:null,
        available:!p.voided&&balance.left>0&&p.until>=clock.today,reversible:!p.voided&&!log(p).length});
    }
    for(const b of s.bookings){
      if(b.date!==date||!eligible(s,b,clock))continue;
      bookings.push({siteId:s.id,site:s.name,id:b.id,name:b.name,field:s.resources.find(r=>r.id===b.resourceId)?.name,
        start:b.start,end:b.end,minutes:length(b),total:b.total});
    }
  }
  return {id:c.id,venue:c.name,today:clock.today,methods:["cash","card"].filter(method=>paymentRules(c)[method]),
    passes:passes.sort((a,b)=>b.at.localeCompare(a.at)),hosts:[...hosts.values()],bookings:bookings.sort((a,b)=>a.start.localeCompare(b.start))};
}

// The issuer records the actual sale once. A use clears the booking without
// a second cash movement. The host allocation is internal, not a payment.
export async function networkPass({rows,c,input,clock,account,practice,save}){
  const sites=rows.map(r=>r.data);
  check(account?.id&&!account.desk&&sites.some(s=>s.id===c.id),"Gestione riservata alla direzione della rete.");
  const i=input;
  if(i.op==="load")return report(sites,c,i.date,clock,practice);
  check(i.confirmed===true,"Verifica i dati e conferma l’operazione.");
  const actor=account.name||"Direzione";
  function movement(pass,amount,extra={}){
    return {id:clock.id(),bookingId:null,passId:pass.id,passKind:"network",amount,method:pass.method,part:null,
      at:clock.now,date:clock.today,actor,actorId:account.id,ref:"",...(practice?{simulated:true}:{}),...extra};
  }
  if(i.op==="issue"){
    const reference=label(i.reference,2,48),society=label(i.society,2,80);
    check(/^[\p{L}\p{N}][\p{L}\p{N} /._-]*$/u.test(reference),"Riferimento non valido.");
    check(!sites.some(s=>s.networkPass?.some(p=>serial(p.reference)===serial(reference))),"Riferimento già registrato. Controlla il registro.");
    check(cents(i.price)&&integer(i.minutes,30,60000)&&i.minutes%30===0&&i.price>=i.minutes/30,"Controlla prezzo e ore del carnet.");
    check(day(i.until,clock.today),"Indica una scadenza valida da oggi in poi.");
    check(i.received===true&&["cash","card"].includes(i.method)&&paymentRules(c)[i.method],"Conferma l’incasso in sede e scegli un metodo abilitato.");
    const pass={id:clock.id(),issuerId:c.id,society,reference,minutes:i.minutes,price:i.price,method:i.method,issued:clock.today,
      at:clock.now,actorId:account.id,until:i.until,uses:[]};
    const sale=movement(pass,i.price);
    pass.paymentId=sale.id;
    await save({...c,networkPass:[...(c.networkPass||[]),pass],payments:[...c.payments,sale]});
    return {ok:true,passId:pass.id};
  }
  const issuer=sites.find(s=>s.id===i.issuerId),p=issuer?.networkPass?.find(p=>p.id===i.passId);
  check(p&&!p.voided&&p.issuerId===issuer.id&&issuer.payments.some(x=>x.id===p.paymentId&&x.passId===p.id&&x.amount===p.price),
    "Carnet non disponibile o vendita da verificare.");
  const updateIssuer=patch=>({...issuer,networkPass:issuer.networkPass.map(item=>item===p?{...p,...patch}:item)});
  const stamp=()=>({at:clock.now,actorId:account.id,reason:label(i.reason,3,120)});
  if(i.op==="refund"){
    check(issuer.id===c.id&&i.returned===true&&i.expectedPrice===p.price&&!log(p).length,
      "Registra il rimborso nella sede di emissione dopo aver stornato gli eventuali utilizzi.");
    check(!issuer.payments.some(x=>x.refundOf===p.paymentId),"Vendita già stornata.");
    const refund=movement(p,-p.price,{refundOf:p.paymentId,reason:label(i.reason,3,120)});
    await save({...updateIssuer({voided:{...stamp(),paymentId:refund.id}}),payments:[...issuer.payments,refund]});
    return {ok:true};
  }
  let uses,host,booking,updated;
  if(i.op==="redeem"){
    host=sites.find(s=>s.id===i.siteId);
    booking=host?.bookings.find(b=>b.id===i.bookingId);
    check(i.authorized===true&&booking?.date===i.date&&eligible(host,booking,clock),"Verifica la società e scegli un turno futuro interamente da saldare, senza extra.");
    const {left,value}=credit(p),minutes=length(booking);
    check(day(booking.date,p.issued)&&booking.date<=p.until&&minutes<=left&&i.expectedLeft===left&&
      i.expectedTotal===booking.total&&i.expectedMinutes===minutes,"Verifica saldo, ore disponibili e scadenza del carnet.");
    // Distribute the residual cents on each operation, including after a reversal.
    const allocated=Math.round(value*minutes/left);
    check(allocated>0&&allocated===i.expectedAllocation,"Ripartizione cambiata. Riapri la proposta.");
    const use={id:clock.id(),at:clock.now,actorId:account.id,siteId:host.id,bookingId:booking.id,date:booking.date,
      start:booking.start,end:booking.end,resourceId:booking.resourceId,field:host.resources.find(r=>r.id===booking.resourceId).name,
      amount:booking.total,minutes,allocated};
    uses=[...p.uses,use];
    updated={...booking,paid:booking.total,shares:booking.shares.map(s=>({...s,paid:s.amount})),
      networkRedemption:{passId:p.id,issuerId:issuer.id,at:clock.now,minutes,allocated,amount:booking.total,useId:use.id}};
  }else if(i.op==="reverse"){
    const use=p.uses.find(x=>x.id===i.useId);
    host=sites.find(s=>s.id===use?.siteId);
    booking=host?.bookings.find(b=>b.id===use.bookingId);
    check(booking&&canReverse(host,booking,p,use,clock,practice),"Storno non disponibile. Controlla inizio, check-in e saldo della prenotazione.");
    uses=p.uses.map(x=>x===use?{...x,voided:stamp()}:x);
    updated={...booking,paid:0,shares:booking.shares.map(s=>({...s,paid:0}))};
    delete updated.networkRedemption;
  }else throw Error("Operazione carnet non valida.");
  const source=updateIssuer({uses}),bookings=host.bookings.map(b=>b===booking?updated:b);
  if(host.id===issuer.id){
    check(c.id===issuer.id,"Seleziona la sede di emissione per operare su un turno della stessa sede.");
    await save({...source,bookings});
  }
  else await save(source,{...host,bookings});
  return {ok:true};
}
