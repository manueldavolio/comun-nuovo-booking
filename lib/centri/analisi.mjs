import {closureOn,projectWaitlist,quote,slots} from "./book.mjs";
import {studioAction} from "./studio.mjs";

const check=(v,message)=>{if(!v)throw Error(message)};
const authorized=(c,u)=>!!u.id&&["owner","manager"].includes(u.role)&&c.members?.some(m=>m.id===u.id&&m.role===u.role);
const plus=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const clock=t=>String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
const monthNames="gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split(" ");
const weekdays="domenica lunedi martedi mercoledi giovedi venerdi sabato".split(" ");
const fold=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
const fields=c=>c.resources.filter(r=>r.active!==false&&r.public!==false&&r.sports.length);
const shortest=c=>[60,90,120,150,180,240,300,360,420,480,540,600]
  .find(n=>!Array.isArray(c.publicMinutes)||c.publicMinutes.includes(n));

function ledger(c,today,q){
  const y=Number(today.slice(0,4)),m=Number(today.slice(5,7));
  const named=monthNames.findIndex(name=>q.includes(name));
  const period=named<0?(q.includes("scorso")||q.includes("precedente")?m-2:m-1):named;
  const year=Number(q.match(/\b20\d\d\b/)?.[0]||y-(named>=m?1:0));
  const month=new Date(Date.UTC(year,period,1)).toISOString().slice(0,7);
  const receipts=(c.payments||[]).filter(p=>p.date?.startsWith(month+"-")&&p.date<=today&&Number.isSafeInteger(p.amount));
  const byDay=new Map();
  for(const p of receipts)byDay.set(p.date,(byDay.get(p.date)||0)+p.amount);
  const days=[...byDay].sort(([a],[b])=>a.localeCompare(b)).map(([day,amount])=>({day,amount}));
  return {kind:"receipts",month,total:days.reduce((s,d)=>s+d.amount,0),count:receipts.length,days};
}

function customers(c,ctx){
  // Non unire per nome clienti omonimi o prenotazioni prive di un riferimento.
  const groups=new Map();
  let unlinked=0;
  for(const b of c.bookings){
    if(b.status!=="confirmed")continue;
    const id=b.userId&&!b.userId.startsWith("ospite-")?"user/"+b.userId:
      b.customerId?"customer/"+b.customerId:null;
    if(!id){unlinked++;continue}
    const previous=groups.get(id);
    if(!previous||previous.last<b.date){
      groups.set(id,{name:b.name||"Cliente",last:b.date,sport:b.sport||"",days:Math.round((Date.parse(ctx.today)-Date.parse(b.date))/86400000)});
    }
  }
  const inactive=[...groups.values()].filter(g=>g.days>=30).sort((a,b)=>a.days-b.days);
  return {kind:"customers",count:inactive.length,items:inactive.slice(0,100),unlinked};
}
function agenda(c,ctx,q){
  const projected=projectWaitlist(c,ctx);
  const requested=fields(c).find(r=>q.includes(fold(r.name)));
  const resources=requested?[requested]:fields(c);
  const duration=shortest(c);
  const bands=Array.from({length:14},(_,i)=>({hour:clock(540+i*60),minutes:0}));
  const until=plus(ctx.today,13);
  let closed=0;
  const byDate=new Map();
  for(const b of projected.bookings){
    if(b.date<ctx.today||b.date>until||b.status==="cancelled")continue;
    if(!byDate.has(b.date))byDate.set(b.date,[]);
    byDate.get(b.date).push(b);
  }
  for(let day=ctx.today;day<=until;day=plus(day,1)){
    if(closureOn(c,day)){closed++;continue}
    if(!duration)continue;
    const local={...projected,bookings:byDate.get(day)||[]};
    for(const r of resources){
      // Unione degli intervalli realmente prenotabili. Due inizi a mezz’ora
      // di distanza non vanno conteggiati come due ore libere indipendenti.
      const halves=new Set();
      for(const start of slots(local,{role:"player",id:""},{resourceId:r.id,date:day,minutes:duration},ctx)){
        const first=minute(start);
        for(let t=first;t<first+duration;t+=30)halves.add(t);
      }
      for(const t of halves)bands[Math.floor((t-540)/60)].minutes+=30;
    }
  }
  return {kind:"agenda",from:ctx.today,until,closed,field:requested?.name||"",fields:resources.length,bands,
    minutes:bands.reduce((s,b)=>s+b.minutes,0)};
}

const model={courts:1,rate:24,hours:6,days:26,usage:50,cost:4,monthly:200,investment:1000};
function scenario(params={}){
  const p={...model,...params};
  for(const [k,min,max] of [["courts",1,30],["rate",0,10000],["hours",1,24],["days",1,31],["usage",0,100],
    ["cost",0,10000],["monthly",0,10000000],["investment",0,10000000]]){
    check(typeof p[k]==="number"&&Number.isFinite(p[k])&&p[k]>=min&&p[k]<=max&&
      (!["courts","days"].includes(k)||Number.isInteger(p[k])),"Controlla i valori della simulazione.");
  }
  const capacity=p.courts*p.hours*p.days,booked=capacity*p.usage/100;
  const gross=Math.round(booked*p.rate*100);
  const costs=Math.round((p.monthly+booked*p.cost)*100);
  const margin=gross-costs;
  const payback=margin>0?Math.ceil(p.investment*100/margin):null;
  return {kind:"scenario",params:Object.fromEntries(Object.keys(model).map(k=>[k,p[k]])),capacity,booked,gross,costs,margin,payback};
}

function proposal(c,ctx,q){
  const dow=weekdays.findIndex(day=>q.includes(day));
  const date=plus(ctx.today,((dow===-1?6:dow)-new Date(ctx.today).getUTCDay()+7)%7);
  const discount=Number(q.match(/\b(\d{1,3})\s*%/)?.[1]??20);
  check(discount>=1&&discount<=99,"Scegli una riduzione fra 1% e 99%.");
  const startMin=q.includes("mattin")?"09:00":q.includes("sera")?"19:00":"14:00";
  const endMax=startMin==="09:00"?"13:00":startMin==="14:00"?"19:00":"23:00";
  const base={kind:"promo",date,startMin,endMax,discount};
  if(closureOn(c,date))return {...base,reason:"Il centro è chiuso quel giorno."};
  const duration=shortest(c);
  const available=fields(c);
  const requested=available.find(r=>q.includes(fold(r.name)));
  const sport=available.flatMap(r=>r.sports).find(s=>q.includes(fold(s)));
  const player={role:"player",id:""};
  const local=projectWaitlist(c,ctx);
  const choices=[];
  if(duration)for(const r of requested?[requested]:available){
    for(const start of slots(local,player,{date,minutes:duration,resourceId:r.id},ctx)){
      const end=clock(minute(start)+duration);
      if(start<startMin||end>endMax)continue;
      for(const discipline of r.sports){
        if(sport&&discipline!==sport)continue;
        if(c.studio?.some(i=>i.type==="offer"&&i.status==="live"&&i.resourceId===r.id&&i.sport===discipline&&i.date===date&&i.start===start&&i.end===end))continue;
        const slot={date,start,end,sport:discipline,resourceId:r.id};
        const {standard,total}=quote(local,player,slot,ctx);
        const price=Math.round(standard*(100-discount)/100);
        if(price<1||price>=total)continue;
        const title=(discipline+" in offerta · "+start).slice(0,65);
        const description="Prenota "+r.name+" dalle "+start+" alle "+end+". Il prezzo si riferisce all’intero campo.";
        choices.push({...slot,title,description,field:r.name,standard,price});
      }
    }
  }
  choices.sort((a,b)=>a.start.localeCompare(b.start)||a.field.localeCompare(b.field));
  return choices.length?{...base,draft:choices[0]}:{...base,reason:"Nessun turno libero con uno sconto migliorativo in questa fascia."};
}
export function analisiView(c,u,ctx){
  if(!authorized(c,u))return {};
  const {month,count,total}=ledger(c,ctx.today,"");
  return {analisi:{month,count,total}};
}
export function analisiAction(c,u,a,ctx){
  check(authorized(c,u),"Analisi riservata al titolare o al responsabile del centro.");
  check(typeof a.text==="string"&&a.text.trim()&&a.text.length<=300,"Scrivi una domanda di massimo 300 caratteri.");
  const q=fold(a.text);
  const promo=/promo|scont|offert/.test(q);
  if(a.type==="analisi.publish"){
    check(a.confirm===true&&promo,"Conferma la pubblicazione della proposta.");
    const {draft}=proposal(c,ctx,q);
    check(draft&&Object.entries(draft).every(([k,v])=>v===a.draft?.[k]),"Il turno o il prezzo sono cambiati. Genera una nuova proposta.");
    const result=studioAction(c,u,{...draft,type:"studio.save",category:"offer",status:"live"},ctx);
    (c.audit??=[]).unshift({id:ctx.id(),actor:u.name||"Gestore",at:ctx.now,action:"Promo in bacheca",detail:[draft.title,draft.field,draft.date].join(" · ")});
    return result;
  }
  check(a.type==="analisi.ask","Azione non disponibile.");
  if(promo)return proposal(c,ctx,q);
  if(/simul|pickleball|nuovo campo|aggiung|guadagn|investiment/.test(q))return scenario(a.params);
  if(/inattiv|non (?:prenot|gioc|veng)|client|assent/.test(q))return customers(c,ctx);
  if(/liber|vuot|occup|orar|fasc|meno (?:usat|richiest|prenotat)/.test(q))return agenda(c,ctx,q);
  if(/incass|ricav|cassa|entrate/.test(q))return ledger(c,ctx.today,q);
  throw Error("Prova uno degli esempi su incassi, orari liberi, clienti, promo o simulazioni.");
}
