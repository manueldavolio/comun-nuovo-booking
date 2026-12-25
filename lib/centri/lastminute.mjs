import {projectWaitlist,quote,slots} from "./book.mjs";

const check=(ok,message)=>{if(!ok)throw new Error(message)};
const manager=(c,u)=>!!u.id&&["owner","manager"].includes(u.role)&&
  c.members?.some(m=>m.id===u.id&&m.role===u.role);
const time=t=>typeof t==="string"&&/^(?:(?:09|1\d|2[0-2]):(?:00|30)|23:00)$/.test(t);
const valid=d=>typeof d==="string"&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
const label=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const folded=s=>s.trim().toLocaleLowerCase("it-IT").normalize("NFC");
const venueField=(c,rule)=>c.resources.find(r=>r.id===rule.resourceId&&r.active!==false&&r.public!==false&&r.sports.includes(rule.sport));
const money=n=>(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:n%100?2:0});
function ruleFor(c,a,ctx){
  const r=venueField(c,a);
  check(r,"Scegli un campo pubblico attivo e uno sport disponibile.");
  const hourly=r.rates[a.sport];
  check(hourly>0,"Imposta prima una tariffa per il campo.");
  const {start,end,mode,days=[1,2,3,4,5,6,7],from="",until=""}=a;
  check(time(start)&&time(end)&&minutes(end)-minutes(start)>=60,"Seleziona una fascia di almeno un’ora fra le 9 e le 23.");
  check(Array.isArray(days)&&days.length>0&&days.length<=7&&new Set(days).size===days.length&&
    days.every(n=>Number.isInteger(n)&&n>=1&&n<=7),"Seleziona i giorni in cui offrire lo sconto.");
  check((from===""||valid(from))&&(until===""||valid(until)&&until>=ctx.today&&until>=from),"Controlla le date della promozione.");
  check(["price","percent"].includes(mode)&&Array.isArray(a.tiers)&&a.tiers.length>0&&a.tiers.length<=6,
    "Imposta da una a sei soglie di prezzo.");
  let priorHours=25,priorValue=mode==="price"?hourly:0;
  const tiers=a.tiers.map(t=>{
    check(t&&Number.isInteger(t.hours)&&t.hours>=1&&t.hours<priorHours,"Indica da 1 a 24 ore, in ordine decrescente senza ripetizioni.");
    check(Number.isInteger(t.value)&&t.value>0&&(mode==="price"?t.value<priorValue:t.value<=99&&t.value>priorValue),
      mode==="price"?"Il prezzo deve scendere rispetto al listino e alla soglia precedente, senza arrivare a zero.":
      "Lo sconto deve aumentare a ogni soglia, da 1% a 99%.");
    priorHours=t.hours;priorValue=t.value;
    return {hours:t.hours,value:t.value};
  });
  return {resourceId:r.id,sport:a.sport,start,end,days:[...days].sort(),from,until,mode,tiers};
}

export function lastminuteAction(c,u,a,ctx){
  check(manager(c,u),"Operazione riservata al titolare o al responsabile del centro.");
  const rules=c.lastminute?.rules||[];
  const current=rules.find(r=>r.id===a.id);
  check(a.id===undefined||current,"Regola non trovata.");
  let next,action;
  if(a.type==="lastminute.save"){
    check(current||rules.length<100,"Raggiunto il limite di cento regole.");
    const spec=ruleFor(c,a,ctx);
    check(!rules.some(r=>r!==current&&r.resourceId===spec.resourceId&&r.sport===spec.sport&&
      r.start<spec.end&&spec.start<r.end&&r.days.some(d=>spec.days.includes(d))&&
      (!r.until||r.until>=spec.from)&&(!spec.until||spec.until>=r.from)),
      "Esiste già una regola per questo campo e questa fascia. Modificala o scegli un altro periodo.");
    next={...spec,id:current?.id||ctx.id(),active:current?.active??true,updatedAt:ctx.now};
    action=current?"Regola aggiornata":"Regola attivata";
  }else{
    check(current,"Regola non trovata.");
    if(a.type==="lastminute.toggle"){
      check(typeof a.active==="boolean","Stato non valido.");
      if(a.active)ruleFor(c,current,ctx);
      next={...current,active:a.active,updatedAt:ctx.now};
      action=a.active?"Regola riattivata":"Regola sospesa";
    }else{
      check(a.type==="lastminute.remove","Operazione non disponibile.");
      action="Regola eliminata";
    }
  }
  const changed=next||current;
  const updated=rules.filter(r=>r!==current);
  if(next)updated.push(next);
  c.lastminute={rules:updated};
  (c.audit??=[]).unshift({id:ctx.id(),actor:u.name||"Staff",at:ctx.now,action:"Last Minute",
    detail:[action,c.resources.find(r=>r.id===changed.resourceId)?.name||"Campo",changed.sport,changed.start+"–"+changed.end].join(" · ")});
  return {id:changed.id};
}

// Le disponibilità devono restare coerenti col catalogo anche quando si libera
// un campo in lista d’attesa. Mai usare tariffe o posti rimasti nella cache.
function offers(c,ctx,sport=""){
  const rules=c.lastminute?.rules?.filter(r=>r.active&&(!sport||folded(r.sport)===folded(sport))&&venueField(c,r));
  if(!rules?.length)return [];
  const selected=projectWaitlist(c,ctx);
  const player={role:"player",id:""};
  const durations=[60,90,120,150,180,240,300,360,420,480,540,600]
    .filter(n=>!Array.isArray(c.publicMinutes)||c.publicMinutes.includes(n)).slice(0,2);
  const dates=[ctx.today,new Date(Date.parse(ctx.today)+86400000).toISOString().slice(0,10)];
  const free=new Map(),items=[];
  // Storico escluso dai controlli sugli intervalli futuri.
  selected.bookings=selected.bookings.filter(b=>b.date>=ctx.today&&b.date<=dates[1]);
  for(const rule of rules){
    const {sport,resourceId}=rule;
    const field=venueField(c,rule).name;
    for(const date of dates){
      if(rule.from&&date<rule.from||rule.until&&date>rule.until||!rule.days.includes(new Date(date).getUTCDay()||7))continue;
      for(const duration of durations){
        const key=resourceId+"/"+date+"/"+duration;
        if(!free.has(key))free.set(key,slots(selected,player,{date,minutes:duration,resourceId},ctx));
        for(const start of free.get(key)){
          const end=label(minutes(start)+duration);
          if(start<rule.start||end>rule.end)continue;
          const slot={resourceId,sport,date,start,end};
          const {total,standard,lastminute}=quote(selected,player,slot,ctx,true);
          if(lastminute?.id!==rule.id)continue;
          items.push({...slot,field,available:true,duration,total,standard,...lastminute});
        }
      }
    }
  }
  return items.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)||a.total-b.total);
}

export function lastminuteView(c,u,ctx){
  const manage=!!manager(c,u);
  const rules=(c.lastminute?.rules||[]).filter(rule=>manage||
    rule.active&&venueField(c,rule)&&(!rule.until||rule.until>=ctx.today));
  return {lastminute:{rules,manage,deals:offers(c,ctx)}};
}

// Il chiamante seleziona gli utenti con consenso e i loro comuni. Un solo
// avviso per campo, giorno e soglia, anche se arrivano slot ogni mezz'ora.
export function lastminuteAlerts(c,ctx,sport=""){
  if(!c.listed)return [];
  const alerts=new Map();
  for(const item of offers(c,ctx,sport)){
    const id=["lm",item.id,item.date,item.hours].join("/");
    if(alerts.has(id))continue;
    const date=item.date===ctx.today?"oggi":"domani";
    const text=["Last Minute a "+c.city,item.sport,item.field,date+" "+item.start+"–"+item.end,
      money(item.total)+" invece di "+money(item.standard)].join(" · ");
    alerts.set(id,{id,at:item.at,text});
  }
  return [...alerts.values()];
}
