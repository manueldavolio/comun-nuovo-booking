import {bookAction,closureOn,quote,slotOverlap} from "../centri/book.mjs";
import {scheduled} from "../../public/centri/schedule.mjs";
import {startsAt} from "../../public/centri/cancellation.mjs";
import {withArrivals} from "./visits.mjs";

const categories=["Scuole","Giovanili","Associazioni","Altri utenti"];
const roles=["Presidio","Pulizie","Bar","Supporto"];
const DAY=86400000;
const day=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10);
const valid=d=>typeof d==="string"&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&day(d,0)===d;
const week=d=>(new Date(d+"T12:00Z").getUTCDay()+6)%7;
const time=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const isTime=t=>typeof t==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const active=b=>b.status==="confirmed"&&!b.paused&&!b.deletedAt&&!b.noShowAt&&!b.noShow&&!b.cancelled&&!b.refund&&!b.refunded&&!b.refundedAt&&!b.hold;
const allowed=r=>r.active&&r.public!==false&&r.sports?.length;
const byDate=(a,b)=>(a.date+a.start).localeCompare(b.date+b.start);
const stamp=b=>[b.date,b.start,b.end,b.resourceId,b.updatedAt||""].join("|");
function check(ok,error="Verifica i dati inseriti."){if(!ok)throw Error(error)}
function label(s){
  const v=typeof s==="string"?s.trim().replace(/ +/g," "):"";
  check(/^[\p{L}\d][\p{L}\d .&’'()-]{1,63}$/u.test(v)&&!/(?:\d[ -]*){6}/.test(v),"Usa un nome da 2 a 64 caratteri senza contatti.");
  return v;
}
const groups=c=>c.opsSeason?.requests||[];
const shifts=c=>c.opsSeason?.shifts||[];
const normalized=s=>s.normalize("NFC").toLocaleLowerCase("it-IT").replace(/\s/g,"");
const labelOf=b=>categories.includes(b.seasonCategory)?b.seasonCategory:"Da classificare";
const endTime=b=>startsAt({date:b.date,start:b.end});
function activeRows(c,from,until){
  const lessons=new Map((c.courses?.lessons||[]).filter(l=>!l.cancelledAt).map(l=>[l.bookingId,l]));
  const rows=[];
  for(const b of c.bookings){
    if(b.date<from||b.date>until||closureOn(c,b.date)||!isTime(b.start)||!(isTime(b.end)||b.end==="24:00")||b.end<=b.start)continue;
    if(active(b))rows.push(b);
    else if(b.status==="block"&&b.courseId){
      const l=lessons.get(b.id);
      if(l&&b.courseId===l.id&&["date","start","end","resourceId"].every(k=>l[k]===b[k]))rows.push({...b,sport:l.sport});
    }
  }
  return rows;
}

// One place per calendar week. Ranking is explicit, then chronological.
// Maps are transient. Nothing in a proposal holds a court or modifies the agenda.
function proposals(sites,clock,account,only){
  const pending=[],network=new Map(),placed=new Set(),busy=new Map();
  const register=(b,name)=>{
    if(!name)return;
    const key=normalized(name)+"/"+b.date;
    if(!busy.has(key))busy.set(key,[]);
    busy.get(key).push(b);
  };
  for(const site of sites){
    const agenda=new Map(),fields=site.resources.filter(allowed);
    const add=b=>{if(!agenda.has(b.date))agenda.set(b.date,[]);agenda.get(b.date).push(b)};
    for(const b of site.bookings){
      if(b.status!=="cancelled"&&b.date>=clock.today){add(b);if(b.seasonRequest)register(b,b.name)}
      if(b.seasonRequest&&b.status!=="cancelled")placed.add(b.seasonRequest+"/"+b.seasonWeek);
    }
    for(const w of site.waitlist||[])if(w.status==="waiting"||w.status==="offered"&&w.expiresAt>clock.now)add(w);
    network.set(site.id,{site,fields,agenda,add});
    for(const q of groups(site))if(q.until>=clock.today)pending.push({q,home:site});
  }
  pending.sort((a,b)=>a.q.priority-b.q.priority||a.q.at.localeCompare(b.q.at)||a.q.id.localeCompare(b.q.id));
  const result=[];
  for(const {q,home} of pending){
    const options=q.sites.map(id=>network.get(id));
    const restricted=options.some(x=>!x);
    const item={id:q.id,home:home.name,local:home.id===only.id,name:q.name,sport:q.sport,priority:q.priority,
      category:q.category,from:q.from,until:q.until,choices:q.choices,duration:q.duration,network:q.sites.length>1,
      assigned:0,missed:[],slots:[],restricted};
    if(!restricted){
      const start=q.from<clock.today?clock.today:q.from;
      for(let mon=day(start,-week(start));mon<=q.until;mon=day(mon,7)){
        if(placed.has(q.id+"/"+mon)){item.assigned++;continue}
        let wanted=false,chosen=false;
        choice:for(const [i,pref] of q.choices.entries()){
          const date=day(mon,pref.weekday),end=time(minutes(pref.start)+q.duration),slot={date,start:pref.start,end,sport:q.sport};
          if(date<q.from||date>q.until||startsAt(slot)<=Date.parse(clock.now))continue;
          wanted=true;
          if(busy.get(normalized(q.name)+"/"+date)?.some(b=>b.start<end&&b.end>pref.start))continue;
          for(const {site,fields,agenda,add} of options){
            if(closureOn(site,date))continue;
            for(const r of fields){
              if(!r.sports.includes(q.sport)||!scheduled(site,date,pref.start,end,r.id))continue;
              const a={...slot,resourceId:r.id};
              if(agenda.get(date)?.some(b=>slotOverlap(site,a,b)))continue;
              const {total}=quote(site,{id:account.id,role:"manager"},a,clock);
              item.slots.push({...a,week:mon,choice:i+1,field:r.name,siteId:site.id,venue:site.name,total});
              add(a);register(a,q.name);chosen=true;break choice;
            }
          }
        }
        if(wanted&&!chosen)item.missed.push(mon);
      }
    }
    result.push(item);
  }
  return result;
}

function requestData(input,sites,c,clock){
  const {category,from,until,duration,priority,sport}=input;
  check(categories.includes(category)&&valid(from)&&valid(until)&&from>=clock.today&&from<=until&&
    Date.parse(until)-Date.parse(from)<=366*DAY&&Date.parse(from)-Date.parse(clock.today)<=366*DAY,
    "Scegli una categoria e un periodo futuro di massimo un anno.");
  check([60,90,120,150,180,240].includes(duration)&&integer(priority,1,5),"Controlla durata e priorità.");
  const list=[c,...(input.network===true?sites.filter(x=>x.id!==c.id):[])];
  check(typeof sport==="string"&&list.some(x=>x.resources.some(r=>allowed(r)&&r.sports.includes(sport))),"Sport assente nelle sedi scelte.");
  check(Array.isArray(input.choices)&&integer(input.choices.length,1,3),"Indica fino a tre preferenze.");
  const choices=input.choices.map(p=>{
    check(integer(p?.weekday,0,6)&&isTime(p.start)&&minutes(p.start)%30===0&&minutes(p.start)+duration<=1440,
      "Controlla il giorno e l’orario di ogni preferenza.");
    return {weekday:p.weekday,start:p.start};
  });
  check(new Set(choices.map(p=>p.weekday+p.start)).size===choices.length,"La stessa preferenza compare due volte.");
  check(choices.some(p=>{
    const d=day(from,(p.weekday-week(from)+7)%7);
    return d<=until&&(startsAt({date:d,start:p.start})>Date.parse(clock.now)||day(d,7)<=until);
  }),"Nessuna data futura corrisponde alle preferenze.");
  return {id:clock.id(),at:clock.now,category,name:label(input.name),from,until,duration,priority,sport,choices,sites:list.map(x=>x.id)};
}

async function seasonal(ctx,sites,ops){
  const {input:i,c,clock,account,save}=ctx;
  const sports=list=>[...new Set(list.flatMap(s=>s.resources.filter(allowed).flatMap(f=>f.sports)))];
  if(i.op==="load")return {categories,sports:sports(sites),localSports:sports([c]),venues:sites.length,
    today:clock.today,venue:c.name,id:c.id,requests:proposals(sites,clock,account,c)};
  if(i.op==="add"){
    const q=requestData(i,sites,c,clock);
    const requests=groups(c).filter(b=>b.until>=clock.today);
    check(requests.length<100,"Archivia le richieste concluse prima di aggiungerne altre.");
    check(!sites.some(site=>groups(site).some(r=>normalized(q.name)===normalized(r.name)&&q.sport===r.sport&&r.from===q.from&&r.until===q.until&&
      JSON.stringify(q.choices)===JSON.stringify(r.choices))),"Questa richiesta è già inserita.");
    ops.requests=[...requests,q];
  }else if(i.op==="remove"){
    const list=groups(c);check(list.some(q=>q.id===i.key),"Archivia dalla sede di origine.");
    ops.requests=list.filter(q=>q.id!==i.key);
  }else if(i.op==="approve"){
    const q=proposals(sites,clock,account,c).find(q=>q.id===i.key);
    const slots=q?.slots.filter(b=>b.siteId===c.id);
    check(slots?.length&&i.confirm===true&&JSON.stringify(i.slots)===JSON.stringify(slots),
      "Il piano è cambiato. Rileggi le proposte di questa sede prima di confermare.");
    // Keep the reservation core for prices, collisions and closure checks. Discard
    // side effects from the waiting-list sweep and any generated notifications.
    const copy={...c,bookings:c.bookings.slice(),waitlist:structuredClone(c.waitlist||[]),notifications:[]};
    for(const s of slots){
      const action={type:"book",name:q.name,sport:q.sport,resourceId:s.resourceId,date:s.date,start:s.start,end:s.end};
      const response=bookAction(copy,{id:account.id,role:"manager"},action,clock);
      check(response.total===s.total,"Il prezzo è cambiato. Aggiorna il piano.");
      Object.assign(copy.bookings.at(-1),{seasonCategory:q.category,seasonRequest:q.id,seasonWeek:s.week});
    }
    await save({...c,bookings:copy.bookings});
    return {added:slots.length};
  }else throw Error("Operazione stagionale non riconosciuta.");
  await save({...c,opsSeason:ops});return {ok:true};
}

function union(items){
  const sorted=items.map(x=>({start:x.start,end:x.end})).sort((a,b)=>a.start.localeCompare(b.start)),result=[];
  for(const b of sorted){
    const prev=result.at(-1);
    if(prev&&prev.end>=b.start){if(b.end>prev.end)prev.end=b.end}
    else result.push(b);
  }
  return result;
}
function gaps(needed,assigned){
  const result=[];
  for(const {start,end} of needed){
    let t=start;
    for(const a of assigned){
      if(a.start>=end)break;
      if(a.end<=t)continue;
      if(a.start>t)result.push({start:t,end:a.start});
      t=a.end;
    }
    if(t<end)result.push({start:t,end});
  }
  return result;
}
const shiftLabel=b=>b.date.split("-").reverse().join("/")+" · "+b.start+"–"+b.end;
function overlap(a,b){
  const distance=Math.max(startsAt(a)-endTime(b),startsAt(b)-endTime(a))/60000;
  return distance<0?"Sovrapposizione":a.site!==b.site&&distance<Math.max(a.travel,b.travel)?"Trasferimento troppo breve":"";
}
function timetable(sites){
  return sites.flatMap(c=>shifts(c).map(s=>({...s,site:c.id,venue:c.name})));
}
async function staff(ctx,sites,ops){
  const {c,input:i,clock,save}=ctx;
  const list=shifts(c),all=timetable(sites);
  if(i.op==="load"){
    const until=day(i.date,6),weekRows=all.filter(b=>b.date>=i.date&&b.date<=until).sort(byDate);
    const days=Array.from({length:7},(_,n)=>{
      const date=day(i.date,n);
      const needed=union(activeRows(c,date,date));
      const assigned=union(list.filter(s=>s.date===date&&s.role==="Presidio"));
      return {date,needed,gaps:gaps(needed,assigned)};
    });
    const aliases=[...new Set(all.map(s=>s.alias))].sort();
    const byAlias=new Map(),from=day(i.date,-1),through=day(until,1);
    for(const row of all){
      if(row.date<from||row.date>through)continue;
      const key=normalized(row.alias);
      if(!byAlias.has(key))byAlias.set(key,[]);
      byAlias.get(key).push(row);
    }
    return {id:c.id,venue:c.name,roles,aliases,days,shifts:weekRows.map(s=>{
      const conflict=byAlias.get(normalized(s.alias)).find(t=>t.id!==s.id&&overlap(s,t));
      return {...s,warning:conflict?overlap(s,conflict)+" · "+conflict.venue:""};
    })};
  }
  if(i.op==="remove"){
    check(list.some(s=>s.id===i.key),"Seleziona la sede a cui appartiene il turno.");
    ops.shifts=list.filter(s=>s.id!==i.key);
  }else if(i.op==="add"){
    const {shiftDate:date,start,end,travel,role}=i,alias=label(i.alias);
    check(valid(date)&&date>=i.date&&date<=day(i.date,6),"Seleziona un giorno della settimana visualizzata.");
    check(roles.includes(role)&&isTime(start)&&(isTime(end)||end==="24:00")&&start<end&&integer(travel,0,180),"Controlla orari, mansione e minuti di trasferimento.");
    check(scheduled({schedule:Array(7).fill([{start:"00:00",end:"24:00"}])},date,start,end),"Fascia non valida per il cambio d’ora.");
    const shift={id:clock.id(),alias,date,start,end,travel,role};
    for(const b of all){
      if(Math.abs(Date.parse(b.date)-Date.parse(date))>DAY||normalized(b.alias)!==normalized(alias))continue;
      const reason=overlap({...shift,site:c.id},b);
      check(!reason,reason+" · "+b.venue+" · "+shiftLabel(b)+". Servono almeno "+Math.max(travel,b.travel)+" min tra sedi diverse.");
    }
    check(list.length<5000,"Troppi turni per questa sede.");
    ops.shifts=[...list,shift];
  }else throw Error("Modifica del turno non valida.");
  await save({...c,opsSeason:ops});return {ok:true};
}

function municipalReport(c,ops,from,until,clock){
  const targets=ops.agreements?.find(a=>a.from===from&&a.until===until)?.targets||{};
  const totals=[...categories,"Da classificare"].map(category=>({
    category,target:targets[category]??null,booked:0,qr:0,manual:0,attended:0,count:0
  }));
  const rows=activeRows(c,from,until).sort(byDate);
  const visits=withArrivals(c,rows.map(b=>({id:b.id})));
  const tags=new Map((ops.tags||[]).map(t=>[t.key,t]));
  const slots=rows.map((b,index)=>{
    const tag=tags.get(b.id),category=tag?.category??labelOf(b);
    const total=totals.find(t=>t.category===category),duration=minutes(b.end)-minutes(b.start);
    const finished=endTime(b)<=Date.parse(clock.now);
    const qr=finished&&!!visits[index].arrivals;
    const manual=finished&&tag?.stamp===stamp(b)&&!!tag.attended;
    total.count++;
    total.booked+=duration;
    if(qr)total.qr+=duration;
    else if(manual)total.manual+=duration;
    total.attended=total.qr+total.manual;
    return {key:b.id,date:b.date,start:b.start,end:b.end,category,finished,qr,manual,
      field:c.resources.find(r=>r.id===b.resourceId)?.name||"Campo",sport:b.sport||"Altra attività"};
  });
  return {venue:c.name,id:c.id,categories,totals,slots,from,until,
    periods:(ops.agreements||[]).map(({from,until})=>({from,until}))};
}

async function town(ctx,ops){
  const {c,input:i,clock,save}=ctx;
  const agreements=ops.agreements||[];
  if(i.op==="load"){
    const match=agreements.find(t=>t.from<=i.date&&t.until>=i.date);
    const start=i.date.slice(0,7)+"-01";
    return municipalReport(c,ops,match?.from||start,match?.until||day(day(start,32).slice(0,7)+"-01",-1),clock);
  }
  const {from,until}=i;
  check(valid(from)&&valid(until)&&from<=until&&Date.parse(until)-Date.parse(from)<=366*DAY,"Scegli un periodo di massimo un anno.");
  if(i.op==="previewPeriod")return municipalReport(c,ops,from,until,clock);
  if(i.op==="targets"){
    const targets={};
    for(const category of categories){
      const value=i.targets?.[category];
      check(value===null||integer(value,0,6000000),"Controlla le ore concordate.");
      if(value!==null)targets[category]=value;
    }
    const others=agreements.filter(t=>t.from!==from||t.until!==until);
    check(others.length<120,"Numero massimo di convenzioni raggiunto.");
    ops.agreements=Object.keys(targets).length?[{from,until,targets},...others]:others;
  }else if(i.op==="classify"){
    const b=activeRows(c,from,until).find(b=>b.id===i.key);
    check(b&&[...categories,"Da classificare"].includes(i.category),"Prenotazione o categoria non valida.");
    check(typeof i.attended==="boolean"&&(!i.attended||endTime(b)<=Date.parse(clock.now)),
      "Puoi registrare la presenza solo ad attività conclusa.");
    ops.tags=[...(ops.tags||[]).filter(t=>t.key!==b.id),{key:b.id,stamp:stamp(b),category:i.category,attended:i.attended}];
  }else throw Error("Operazione sul rendiconto non riconosciuta.");
  await save({...c,opsSeason:ops});return {ok:true};
}

// The operations guard supplies only currently authorised, same-network rows
// and verifies revisions again on save. Each action writes one venue.
export async function season(ctx){
  const {c,rows,input:i,clock}=ctx;
  check(valid(i.date)&&Math.abs(Date.parse(i.date)-Date.parse(clock.today))<=2*366*DAY,"Verifica la data del pannello.");
  const sites=rows.map(row=>row.data);
  check(sites.some(s=>s.id===c.id)&&i.id===c.id,"Seleziona un centro autorizzato.");
  const ops={...c.opsSeason};
  if(i.module==="season")return seasonal(ctx,sites,ops);
  if(i.module==="staff")return staff(ctx,sites,ops);
  if(i.module==="town")return town(ctx,ops);
  throw Error("Pannello non disponibile.");
}
