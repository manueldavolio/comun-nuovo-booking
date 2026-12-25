import {bookAction,closureOn,slots,publicField} from "./book.mjs";
import {sportAction} from "./sport.mjs";

const min=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const staff=(c,u)=>!!u.id&&c.members.some(m=>m.id===u.id&&u.role===m.role&&["owner","manager","staff"].includes(m.role));
const manager=(c,u)=>staff(c,u)&&u.role!=="staff";
const mine=(b,u)=>!!u.id&&b.userId===u.id;
const fingerprint=b=>[b.date,b.resourceId,b.start,b.end,b.userId,b.sport,b.total,b.updatedAt||b.createdAt].join("|");
const valid=(c,b,x)=>b?.status==="confirmed"&&b.date+b.end>x.today+x.time&&publicField(c,b.resourceId)&&!closureOn(c,b.date);
const during=(b,x)=>b.date===x.today&&min(b.start)-45<=min(x.time)&&x.time<b.end;
const confirmed=(c,b)=>(c.entries||[]).find(q=>q.bookingId===b.id&&q.stamp===fingerprint(b)&&q.used);
const need=(ok,msg="Operazione riservata al centro.")=>{if(!ok)throw Error(msg)};
const resource=(c,b)=>c.resources.find(f=>f.id===b.resourceId);
const notified=(c,b,x,text)=>{if(b.userId)c.notifications.push({userId:b.userId,id:x.id(),kind:"servizi",bookingId:b.id,phone:"",at:x.now,text})};
function covers(c,b,x){
  if(!valid(c,b,x)||b.date+b.start<=x.today+x.time||resource(c,b)?.indoor||b.academyLessonId||confirmed(c,b))return [];
  return c.resources.filter(r=>r.active&&r.indoor&&r.public!==false&&r.sports.includes(b.sport)&&
    slots(c,{id:b.userId||"",role:"player"},{resourceId:r.id,date:b.date,minutes:min(b.end)-min(b.start)},x).includes(b.start))
    .map(r=>({id:r.id,name:r.name}));
}
function audit(c,u,x,action,detail){
  c.audit.unshift({id:x.id(),actor:u.name||"Staff",at:x.now,action,detail});
}
export function serviziView(c,u,x){
  const desk=staff(c,u),manage=manager(c,u),settings=c.facilities||{enabled:false,before:15,after:10};
  const items=[],lights=[];
  if(u.id)for(const b of c.bookings){
    if(!valid(c,b,x))continue;
    const r=resource(c,b),entry=confirmed(c,b);
    if(!r)continue;
    if(desk&&settings.enabled&&b.date===x.today&&min(b.start)-settings.before<=min(x.time)&&x.time<b.end){
      if(!lights.includes(r.name))lights.push(r.name);
    }
    const rain=c.rain?.find(p=>p.bookingId===b.id&&p.stamp===fingerprint(b));
    if(!mine(b,u)&&(!desk||!b.userId||b.date!==x.today&&!rain&&r.indoor))continue;
    const choices=!r.indoor&&(desk||rain)?covers(c,b,x):[];
    const offer=choices.find(ch=>ch.id===rain?.target)||null;
    items.push({id:b.id,date:b.date,start:b.start,end:b.end,sport:b.sport,field:r.name,indoor:r.indoor,
      mine:mine(b,u),canCheck:mine(b,u)&&!entry&&during(b,x),checked:!!entry,offer,choices:manage?choices:[],
      ...(desk?{name:b.name}:{})});
  }
  if(desk&&settings.enabled)for(const b of c.bookings){
    if(b.status!=="confirmed"||b.date!==x.today||b.end>x.time||closureOn(c,x.today)||min(b.end)+settings.after<=min(x.time))continue;
    const f=resource(c,b);if(f&&publicField(c,f.id)&&!lights.includes(f.name))lights.push(f.name);
  }
  return {servizi:{items:items.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)),desk,manage,
    ...(desk?{lights,settings}:{})}};
}
export function serviziAction(c,u,a,x){
  need(u.id&&!u.id.startsWith("ospite-"),"Accedi con il tuo account.");
  const now=Date.parse(x.now);
  if(a.type==="servizi.settings"){
    need(manager(c,u));
    need([a.before,a.after].every(n=>Number.isInteger(n)&&n>=0&&n<=45)&&typeof a.enabled==="boolean","Imposta da 0 a 45 minuti.");
    c.facilities={enabled:a.enabled,before:a.before,after:a.after};
    audit(c,u,x,"Simulazione accessi",a.enabled?"Attiva":"Sospesa");return {};
  }
  const b=c.bookings.find(v=>v.id===a.id);
  if(a.type==="servizi.pass"){
    need(mine(b||{},u)&&valid(c,b,x)&&during(b,x)&&!confirmed(c,b),"Pass disponibile da 45 minuti prima della partita fino a fine turno, una sola volta.");
    const code=x.id().replaceAll("-","").slice(0,16).toUpperCase();
    const expires=now+5*60000;
    c.entries=(c.entries||[]).filter(k=>k.used||k.expires>now&&k.bookingId!==b.id);
    c.entries.push({bookingId:b.id,stamp:fingerprint(b),code,expires});
    return {code,expires};
  }
  if(a.type==="servizi.scan"){
    need(staff(c,u));
    const code=String(a.code||"").replace(/\s/g,"").toUpperCase();
    const pass=(c.entries||[]).find(q=>q.code===code&&!q.used&&now<q.expires);
    const item=pass&&c.bookings.find(v=>v.id===pass.bookingId);
    need(item&&valid(c,item,x)&&during(item,x)&&pass.stamp===fingerprint(item)&&!confirmed(c,item),"Pass non valido, già usato o scaduto.");
    pass.used=x.now;delete pass.code;
    const f=resource(c,item);
    if(manager(c,u)&&item.start<=x.time)sportAction(c,u,{type:"sport.attendance",bookingId:item.id,key:"booking",state:"present"},x);
    notified(c,item,x,"Ingresso registrato per "+f.name+" · "+item.start);
    audit(c,u,x,"Ingresso QR",f.name+" · "+item.start);
    return {field:f.name,start:item.start,gate:!!c.facilities?.enabled&&min(x.time)>=min(item.start)-c.facilities.before};
  }
  need(valid(c,b,x)&&b.userId,"Prenotazione non disponibile.");
  const proposals=(c.rain||[]).filter(p=>c.bookings.some(b=>p.bookingId===b.id&&valid(c,b,x)&&p.stamp===fingerprint(b)));
  const others=proposals.filter(p=>p.bookingId!==b.id);
  if(a.type==="servizi.rain"){
    need(manager(c,u));
    const r=covers(c,b,x).find(o=>o.id===a.target);
    need(r,"Campo coperto non disponibile alla stessa ora.");
    c.rain=[...others,{bookingId:b.id,stamp:fingerprint(b),target:r.id,by:u.id}];
    notified(c,b,x,"Maltempo · Proposta al coperto per il "+b.date.split("-").reverse().join("/")+" alle "+b.start);
    audit(c,u,x,"Proposta al coperto",r.name);return {};
  }
  const proposal=proposals.find(p=>p.bookingId===b.id);
  need(proposal&&mine(b,u)&&["servizi.yes","servizi.no"].includes(a.type),"Proposta non disponibile.");
  if(a.type==="servizi.yes"){
    const admin=c.members.find(m=>m.id===proposal.by&&["owner","manager"].includes(m.role));
    const option=covers(c,b,x).find(o=>o.id===proposal.target);
    need(admin&&option&&a.target===option.id,"La proposta non è più valida. Mantieni il campo originale.");
    bookAction(c,admin,{type:"move",id:b.id,resourceId:option.id,date:b.date,start:b.start,end:b.end,sport:b.sport,total:b.total},x);
    for(const g of c.games||[])if(g.bookingId===b.id)g.resourceId=option.id;
    audit(c,u,x,"Accettato cambio al coperto",option.name);
  }
  c.rain=others;
  c.notifications.push({userId:"staff",kind:"servizi",at:x.now,id:x.id(),text:"Proposta al coperto "+(a.type==="servizi.yes"?"accettata":"rifiutata")+" · "+b.date.split("-").reverse().join("/")+" "+b.start});
  return {};
}
