import {quote,projectWaitlist,slots,closureOn} from "./book.mjs";
const board="ca-requests-v1";
const fail=msg=>{throw Object.assign(Error(msg),{name:"RequestError"})};
function check(ok,msg="Richiesta non disponibile."){if(!ok)fail(msg)}
const fold=s=>String(s||"").normalize("NFC").trim().toLowerCase();
const manager=(c,id)=>c.members.some(m=>m.id===id&&["owner","manager","staff"].includes(m.role));
const published=c=>c?.listed===true&&!c.market&&!c.readOnly&&!c.demo&&(!c.application||c.application.status==="approved");
const publicResource=r=>r.active&&r.public!==false;
const plus=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(-2));
const time=t=>String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
const active=(r,ctx)=>!r.closed&&r.date+time(minute(r.until)-r.minutes)>ctx.today+ctx.time;
const safe=r=>({id:r.id,sport:r.sport,city:r.city,date:r.date,from:r.from,until:r.until,minutes:r.minutes,budget:r.budget,indoor:r.indoor});
const near=(a,b,km)=>{
  const x=a.staseraPoint,y=b.staseraPoint;
  if(!km||!x||!y)return fold(a.city)===fold(b.city);
  const rad=Math.PI/180, half=v=>Math.sin(v*rad/2)**2;
  return 12742*Math.asin(Math.sqrt(half(x.lat-y.lat)+Math.cos(x.lat*rad)*Math.cos(y.lat*rad)*half(x.lng-y.lng)))<=km;
};
function possibilities(c,r,ctx){
  if(!published(c)||!active(r,ctx)||closureOn(c,r.date))return [];
  const user={role:"player",id:r.uid},choices=[];
  for(const field of c.resources){
    const sport=field.sports.find(s=>fold(s)===fold(r.sport));
    if(!sport||!publicResource(field)||r.indoor&&!field.indoor)continue;
    for(const start of slots(c,user,{resourceId:field.id,date:r.date,minutes:r.minutes},ctx)){
      const end=time(minute(start)+r.minutes);
      if(start<r.from||end>r.until)continue;
      const item={centerId:c.id,name:c.name,city:c.city,field:field.name,resourceId:field.id,date:r.date,start,end,sport};
      const {total}=quote(c,user,item,ctx);
      if(total<=r.budget)choices.push({...item,total});
    }
  }
  return choices;
}
export async function requests(store,auth,id,a,ctx){
  check(auth.id&&!auth.id.startsWith("ospite-"),"Accedi al tuo account.");
  const venue=(await store.load(id))?.data;
  check(published(venue)||venue&&!venue.market&&manager(venue,auth.id),"Seleziona un centro.");
  const role=manager(venue,auth.id);
  const rec=await store.load(board);
  const c=rec?.data||{id:board,name:"Richieste",members:[],invites:[],resources:[],listed:false,market:true,rows:[]};
  const cutoff=plus(ctx.today,-30);
  c.rows=c.rows.filter(r=>r.date>=cutoff);
  const match=c.rows.find(r=>r.id===a.id);
  const incoming=c.rows.filter(r=>role&&published(venue)&&r.targets.includes(id)&&r.uid!==auth.id);
  const load=new Map();
  async function actual(r,o){
    if(!load.has(o.centerId)){
      const d=(await store.load(o.centerId))?.data;
      load.set(o.centerId,published(d)?projectWaitlist(d,ctx):null);
    }
    const options=possibilities(load.get(o.centerId),r,ctx);
    return options.find(x=>x.resourceId===o.resourceId&&x.start===o.start&&x.total<=o.total);
  }
  if(a.type==="richieste.feed"){
    const mine=[];
    for(const r of c.rows.filter(r=>r.uid===auth.id&&active(r,ctx))){
      const responses=[];
      for(const offer of r.offers){const choice=await actual(r,offer);if(choice)responses.push({...choice,available:true})}
      mine.push({...safe(r),reached:r.targets.length,responses,received:r.offers.length});
    }
    const projected=role?projectWaitlist(venue,ctx):null;
    const past=incoming.filter(r=>!active(r,ctx)&&!r.closed);
    return {mine,published:published(venue),coordinates:!!venue.staseraPoint,manager:role,unanswered:past.filter(r=>!r.offers.length).length,expired:past.length,
      incoming:incoming.filter(r=>active(r,ctx)).map(r=>({...safe(r),choices:possibilities(projected,r,ctx),sent:r.offers.some(x=>x.centerId===id)}))};
  }
  if(a.type==="richieste.create"){
    check(published(venue),"Occorre un centro approvato visibile in catalogo.");
    check(typeof a.date==="string"&&/^\d{4}-\d\d-\d\d$/.test(a.date)&&Number.isFinite(Date.parse(a.date))&&plus(a.date,0)===a.date&&a.date>=ctx.today&&a.date<=plus(ctx.today,90),"Scegli una data entro 90 giorni.");
    check([a.from,a.until].every(t=>typeof t==="string"&&/^(?:(?:09|1\d|2[0-2]):(?:00|30)|23:00)$/.test(t))&&
      [60,90,120].includes(a.minutes)&&minute(a.until)-minute(a.from)>=a.minutes&&active(a,ctx),"Controlla inizio, fine e durata.");
    check(Number.isSafeInteger(a.budget)&&a.budget>0&&a.budget<=1000000,"Controlla il prezzo massimo.");
    check([0,5,10,15,20,30,50].includes(a.radius)&&(!a.radius||venue.staseraPoint),"Raggio non disponibile.");
    check(typeof a.sport==="string"&&a.sport.trim()&&a.sport.length<=45,"Indica uno sport.");
    const targets=[];
    for(const entry of await store.all()){
      if(!entry.listed||entry.market)continue;
      const item=(await store.load(entry.id))?.data;
      if(published(item)&&near(venue,item,a.radius)&&!closureOn(item,a.date)&&item.resources.some(r=>publicResource(r)&&(!a.indoor||r.indoor)&&r.sports.some(s=>fold(s)===fold(a.sport))))targets.push(entry.id);
    }
    check(targets.length,"Nessun centro aderente con questo sport nella zona e data scelte.");
    const mine=c.rows.filter(r=>r.uid===auth.id&&active(r,ctx));
    check(mine.length<8&&c.rows.length<2500,"Limite richieste raggiunto.");
    check(!mine.some(r=>r.date===a.date&&fold(r.sport)===fold(a.sport)&&r.from===a.from&&r.until===a.until),"Hai già una richiesta attiva per questa fascia.");
    c.rows.unshift({...safe(a),id:ctx.id(),sport:a.sport.trim(),city:venue.city,uid:auth.id,origin:id,indoor:!!a.indoor,targets,at:ctx.now,offers:[]});
  }else if(a.type==="richieste.reply"){
    check(match&&incoming.includes(match)&&active(match,ctx),"La richiesta non è più attiva.");
    const item=possibilities(projectWaitlist(venue,ctx),match,ctx).find(x=>x.resourceId===a.resourceId&&x.start===a.start);
    check(item&&item.total===a.total,"Questa disponibilità è cambiata. Aggiorna l’elenco.");
    match.offers=match.offers.filter(o=>o.centerId!==id);
    match.offers.push({centerId:id,start:item.start,resourceId:item.resourceId,total:item.total,at:ctx.now});
  }else if(a.type==="richieste.close"){
    check(match?.uid===auth.id&&!match.closed);
    match.closed=true;
  }else fail("Operazione non prevista.");
  const retry="Elenco aggiornato da un altro utente. Riprova.";
  if(rec)check(await store.save(c,rec.revision),retry);
  else try{await store.init([c])}catch{fail(retry)}
  return {ok:true};
}
export function requestAlerts(db,c,uid,staff,ctx){
  const events=[];
  if(!published(c))return events;
  for(const r of db?.rows||[]){
    if(!active(r,ctx))continue;
    if(staff&&r.uid!==uid&&r.targets.includes(c.id)&&!r.offers.some(o=>o.centerId===c.id))events.push({category:"staff",id:r.id,at:r.at,text:"Nuova richiesta per "+r.sport+" · "+r.date.split("-").reverse().join("/")});
    if(r.uid===uid)for(const o of r.offers)if(o.centerId===c.id)events.push({category:"bookings",id:r.id+o.at,at:o.at,text:"Proposta ricevuta per "+r.sport+" · "+o.start});
  }
  return events;
}
