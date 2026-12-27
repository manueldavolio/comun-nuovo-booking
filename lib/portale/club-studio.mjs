import {closureOn, quote, slots} from "../centri/book.mjs";
import {bgtReport} from "./bgt-report.mjs";
import {studioAction as editBoard} from "../centri/studio.mjs";
import {dayWindows} from "../../public/centri/schedule.mjs";
import {startsAt} from "../../public/centri/cancellation.mjs";

const player={role:"player",id:""};
const check=(condition,text)=>{if(!condition)throw Error(text)};
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const time=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const daysBefore=(date,n)=>new Date(Date.parse(date)-n*86400000).toISOString().slice(0,10);
const fields=c=>c.resources.filter(r=>r.active&&r.public!==false&&r.sports?.length);
const sports=c=>[...new Set(fields(c).flatMap(f=>f.sports))];
const sum=(list,fn)=>list.reduce((v,r)=>v+(fn(r)||0),0);
const valid=b=>b.status==="confirmed"&&!b.noShowAt&&!b.noShow&&!b.paused&&!b.deletedAt&&
  !b.cancelled&&!b.refunded&&!b.refundedAt&&!b.refund;
const money=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000;
const clockPattern=/^(?:(?:[01]\d|2[0-3]):(?:00|30)|24:00)$/;
const spec=o=>JSON.stringify([o.resourceId,o.start||"00:00",o.end||"24:00",o.hours,o.price]);
const match=(a,b)=>a.date===b.date&&a.resourceId===b.resourceId&&a.sport===b.sport&&a.start===b.start&&a.end===b.end;
const published=c=>(c.studio||[]).filter(i=>i.type==="offer"&&i.status==="live");
const periods=["Mattina","Pomeriggio","Sera"];
const period=t=>t<"12:00"?0:t<"17:00"?1:2;

// A push is eligible only from the actual publication or automatic price
// change, never from the moment a user refreshes the list. Older drafts
// without a publication timestamp stay visible without backdated pushes.
function activeSince(c,interval,voucher,total,duration,clock){
  const now=Date.parse(clock.now),start=startsAt(interval);
  const candidates=[];
  if(voucher?.price===total)candidates.push(Date.parse(voucher.createdAt));
  for(const d of c.settings.discounts||[]){
    if(d.resourceId!==interval.resourceId||interval.start<(d.start||"00:00")||
      interval.end>(d.end||"24:00")||Math.round(d.price*duration/60)!==total)continue;
    const begins=start-d.hours*3600000;
    candidates.push(Math.max(begins,d.clubCreatedAt?Date.parse(d.clubCreatedAt):begins));
  }
  const eligible=candidates.filter(t=>Number.isFinite(t)&&t<=now);
  return eligible.length?new Date(Math.min(...eligible)).toISOString():null;
}

// Quote the exact public interval. This also handles competing discounts, live
// waitlist holds, blocks, closures, excluded sports and the switch to summer time.
function availability(c,clock){
  const day={...c,bookings:c.bookings.filter(b=>b.date===clock.today),
    waitlist:(c.waitlist||[]).filter(w=>w.date===clock.today)};
  const live=published(day);
  const items=[];
  for(const field of fields(c)){
    for(const duration of [60,90]){
      const date=clock.today,resourceId=field.id;
      for(const start of slots(day,player,{date,minutes:duration,resourceId},clock)){
        const end=time(minutes(start)+duration);
        const adjacent=day.bookings.filter(b=>valid(b)&&b.resourceId===resourceId&&(b.start===end||b.end===start)).length;
        for(const sport of field.sports){
          const interval={date,start,end,sport,resourceId};
          const {standard,total}=quote(day,player,interval,clock);
          const voucher=live.find(o=>match(o,interval));
          const key=JSON.stringify([c.id,date,resourceId,sport,start,end]);
          items.push({...interval,key,duration,centerId:c.id,center:c.name,city:c.city,field:field.name,
            price:total,standard,adjacent,issued:!!voucher,
            at:total<standard?activeSince(c,interval,voucher,total,duration,clock):null});
        }
      }
    }
  }
  return items.sort((a,b)=>a.start.localeCompare(b.start)||a.duration-b.duration);
}

// One resource can provide several sports and overlapping starting times.
// Count available minutes only once, without totalising hypothetical bookings.
function capacity(list){
  const halfHours=new Map();
  for(const row of list){
    for(let n=minutes(row.start);n<minutes(row.end);n+=30){
      const key=row.resourceId+"/"+n;
      halfHours.set(key,Math.max(halfHours.get(key)||0,row.price/(row.duration/30)));
    }
  }
  return {minutes:halfHours.size*30,upper:Math.round(sum([...halfHours.values()],v=>v))};
}
function historical(c,clock){
  const {today}=clock;
  const from=daysBefore(today,28);
  const previous=c.bookings.filter(b=>valid(b)&&b.date<today&&b.date>=from);
  const first=previous.reduce((d,b)=>b.date<d?b.date:d,c.createdAt?.slice(0,10)||today);
  const days=[7,14,21,28].map(offset=>daysBefore(today,offset))
    .filter(date=>!closureOn(c,date)&&dayWindows(c,date).length&&
      date>=first);
  // Leave the comparison blank if the centre has no meaningful booking history.
  const typical=days.length>=2&&previous.length
    ?Math.round(sum(previous.filter(b=>days.includes(b.date)),b=>b.total)/days.length):null;
  const bands=periods.map((label,i)=>{
    const bookings=previous.filter(b=>period(b.start)===i);
    const duration=sum(bookings,b=>minutes(b.end)-minutes(b.start));
    return {label,count:bookings.length,total:sum(bookings,b=>b.total),
      hourly:duration?Math.round(sum(bookings,b=>b.total)*60/duration):null};
  });
  return {typical,samples:days.length,bands};
}

function dormant(c,ctx){
  // Separate explicit permission. An opt-in to show offers to a player does
  // not grant a centre access to their browsing or booking history elsewhere.
  const consent=new Set((ctx.db.studio?.prefs||[])
    .filter(p=>p.centerId===c.id&&p.followUp===true).map(p=>p.playerId));
  const recent=new Map();
  for(const b of c.bookings)if(valid(b)&&b.userId&&(!recent.has(b.userId)||b.date>recent.get(b.userId)))recent.set(b.userId,b.date);
  const limit=daysBefore(ctx.clock.today,30);
  return ctx.db.people.filter(p=>!p.hidden&&consent.has(p.id)&&recent.has(p.uid)&&recent.get(p.uid)<=limit)
    .map(p=>({alias:p.alias,last:recent.get(p.uid)})).sort((a,b)=>a.last.localeCompare(b.last)).slice(0,40);
}
function report(c,ctx,free){
  const {clock}=ctx,{today}=clock;
  const booked=c.bookings.filter(b=>valid(b)&&b.date===today);
  const value=sum(booked,b=>b.total),received=sum(booked,b=>b.paid);
  const {typical,bands,samples}=historical(c,clock);
  const room=capacity(free);
  const forecast=typical===null?null:Math.min(value+room.upper,Math.max(value,typical));
  const options=free.filter(row=>!row.issued&&row.price>2)
    .sort((a,b)=>b.adjacent-a.adjacent||a.start.localeCompare(b.start));
  const band=bands.filter((b,i)=>free.some(row=>period(row.start)===i))
    .sort((a,b)=>a.total-b.total)[0];
  const event=band&&free.find(row=>periods[period(row.start)]===band.label);
  return {id:c.id,name:c.name,existingRules:(c.settings.discounts||[]).filter(d=>d.clubRule!==true).length,closed:!!closureOn(c,today)||!dayWindows(c,today).length,
    bgt:bgtReport(c,ctx,valid),value,received,count:booked.length,forecast,samples,typical,bands,minutes:room.minutes,
    inactive:dormant(c,ctx),options,
    event:event?{start:event.start,end:event.end,field:event.field,sport:event.sport,period:band.label}:null,
    fields:fields(c).map(({id,name,sports,rates})=>({id,name,sports:sports.map(s=>({sport:s,price:rates[s]}))})),
    rules:(c.settings.discounts||[]).filter(d=>d.clubRule===true)
      .map(d=>({key:spec(d),field:c.resources.find(r=>r.id===d.resourceId)?.name||"Campo",
        start:d.start,end:d.end,hours:d.hours,price:d.price})),
    live:published(c).filter(o=>o.clubOffer===true&&o.date===today&&o.start>clock.time)
      .map(o=>({id:o.id,sport:o.sport,start:o.start,end:o.end,price:o.price,
        field:c.resources.find(r=>r.id===o.resourceId)?.name||"Campo",free:free.some(row=>match(row,o))}))};
}

export function studioView(ctx){
  const {centers,clock,me}=ctx;
  const prefs=[],reports=[],offers=[],alerts=[],venues=[];
  for(const c of centers){
    const manage=ctx.canManage(c.id);
    if(!me&&!manage)continue;
    const free=manage||c.settings.discounts?.length||published(c).some(o=>o.date===clock.today&&o.start>clock.time)
      ?availability(c,clock):[];
    if(manage)reports.push(report(c,ctx,free));
    if(!me)continue;
    venues.push({id:c.id,name:c.name,sports:sports(c)});
    const pref=ctx.db.studio?.prefs?.find(p=>p.playerId===me.id&&p.centerId===c.id);
    if(pref)prefs.push({centerId:c.id,sport:pref.sport,followUp:pref.followUp===true,push:pref.push===true,since:pref.since});
    for(const row of free.filter(row=>row.price<row.standard)){
      const {key,centerId,center,city,field,sport,duration,resourceId,price,standard,date,start,end}=row;
      const link="/area?"+new URLSearchParams({vista:"book",da:"portale",campo:resourceId,sport,
        data:date,ora:start,durata:duration,center:centerId});
      const offer={key,centerId,center,city,field,sport,duration,price,standard,start,end,link,at:row.at};
      offers.push(offer);
      if(pref&&(!pref.sport||pref.sport===sport))alerts.push(offer);
    }
  }
  const byTime=(a,b)=>a.start.localeCompare(b.start)||a.price-b.price;
  return {reports,offers:offers.sort(byTime),alerts:alerts.sort(byTime),venues,prefs};
}

function offer(c,ctx,input){
  const pick=availability(c,ctx.clock).find(row=>row.key===input.key&&!row.issued);
  check(pick,"L’orario non è più libero o è già in offerta. Aggiorna la giornata.");
  check(pick.price===input.before,"La tariffa è cambiata. Controlla il prezzo prima di pubblicare.");
  check(money(input.price)&&input.price<pick.price,"Indica un prezzo positivo inferiore alla tariffa attuale.");
  const {date,start,end,sport,resourceId}=pick;
  const {id}=editBoard(c,{id:ctx.account.id,role:"manager"},{type:"studio.save",category:"offer",
    status:"live",title:("Last minute · "+sport).slice(0,65),date,start,end,sport,resourceId,price:input.price},
    {...ctx.clock,id:ctx.id});
  c.studio.find(row=>row.id===id).clubOffer=true;
}
export function studioAction(ctx,input){
  const {account,me,db,clock}=ctx;
  const c=ctx.centers.find(row=>row.id===input.centerId);
  check(c&&account?.id&&!account.desk,"Centro non disponibile.");
  if(input.type==="studio.alert"){
    check(me,"Attiva il Club per scegliere gli avvisi.");
    check(typeof input.active==="boolean"&&(!input.active||input.sport===""||sports(c).includes(input.sport)),"Seleziona uno sport disponibile.");
    const remaining=(db.studio?.prefs||[]).filter(p=>p.playerId!==me.id||p.centerId!==c.id);
    if(input.active)remaining.push({playerId:me.id,centerId:c.id,sport:input.sport,followUp:input.followUp===true,push:input.push===true,since:clock.now});
    (db.studio??={}).prefs=remaining;
    return input.active?"Avvisi aggiornati.":"Avvisi disattivati per questo centro.";
  }
  check(ctx.canManage(c.id),"Solo il gestore può autorizzare una promozione.");
  check(input.confirm===true,"Conferma la modifica al listino.");
  let message;
  if(input.type==="studio.publish"){
    offer(c,ctx,input);
    message="Offerta pubblicata fino all’inizio della partita.";
  }else if(input.type==="studio.withdraw"){
    const live=published(c).find(row=>row.id===input.offerId&&row.clubOffer===true&&row.date===clock.today&&row.start>clock.time);
    check(live,"Offerta non disponibile.");
    editBoard(c,{id:account.id,role:"manager"},{type:"studio.close",id:live.id},{...clock,id:ctx.id});
    message="Offerta ritirata. Le prenotazioni confermate mantengono il loro prezzo.";
  }else if(input.type==="studio.automatic"){
    const {resourceId,start,end,hours,price}=input;
    const field=fields(c).find(f=>f.id===resourceId);
    check(field&&Number.isInteger(hours)&&hours>=1&&hours<=24&&typeof start==="string"&&typeof end==="string"&&
      clockPattern.test(start)&&clockPattern.test(end)&&start<end&&minutes(end)-minutes(start)>=60,"Controlla campo, orario e anticipo.");
    check(money(price)&&field.sports.some(s=>field.rates[s]>price),"Indica un prezzo orario inferiore a una tariffa del campo.");
    const next={resourceId,start,end,hours,price,clubRule:true,clubCreatedAt:clock.now};
    const discounts=c.settings.discounts||[];
    check(discounts.length<100&&!discounts.some(d=>spec(d)===spec(next)),"Regola già presente o limite del listino raggiunto.");
    c.settings.discounts=[...discounts,next];
    message="Sconto automatico attivo nelle fasce libere.";
  }else if(input.type==="studio.disable"){
    const rules=c.settings.discounts||[];
    const index=rules.findIndex(d=>d.clubRule===true&&spec(d)===input.key);
    check(index>=0,"Regola non trovata.");
    rules.splice(index,1);
    message="Sconto automatico disattivato.";
  }else throw Error("Operazione non disponibile.");
  (c.audit??=[]).unshift({id:ctx.id(),at:clock.now,actor:account.name||"Gestore",
    action:"Last minute",detail:message});
  return {saveCenterId:c.id,message};
}

// Demo only. Reuse an actual free slot instead of inventing an available field.
export function studioSeed(ctx){
  const c=ctx.centers[0];
  if(!c||!ctx.me)return;
  const slot=availability(c,ctx.clock).find(row=>!row.issued&&row.price>=100&&row.price<=1000000);
  if(slot)offer(c,ctx,{key:slot.key,before:slot.price,price:Math.round(slot.price*0.8)});
}
