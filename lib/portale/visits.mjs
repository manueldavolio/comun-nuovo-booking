import {startsAt} from "../../public/centri/cancellation.mjs";
import {published} from "./venues.mjs";
import {pitch} from "./club-play.mjs";
import {entranceView} from "./entrance.mjs";

const slots=["date","start","end","sport","resourceId"];
const same=(v,b)=>slots.every(k=>v[k]===b[k]);
const end=b=>startsAt({...b,start:b.end});
const open=(b,now)=>startsAt(b)-3600000<=now&&now<end(b);
const operator=u=>u.staff||u.manager||u.desk;
const need=(ok,message)=>{if(!ok)throw Error(message)};
const matches=(v,b)=>!!b&&v.bookingId===b.id&&v.ownerId===b.userId&&same(v,b)&&
  (v.checkedAt||v.slotRevision===(b.updatedAt||null))&&
  (b.course ? b.course.id===v.courseId&&b.course.members.some(m=>m.id===v.userId&&m.seatId===v.seatId) : !v.courseId);
function visitBookings(c){
  const lessons=new Map((c.courses?.lessons||[]).filter(l=>!l.cancelledAt).map(l=>[l.bookingId,l]));
  return c.bookings.map(b=>{
    if(!b.courseId||b.status!=="block")return b;
    const lesson=lessons.get(b.id);
    if(!lesson||lesson.id!==b.courseId||!same(lesson,{...b,sport:lesson.sport}))return b;
    return {...b,status:"confirmed",sport:lesson.sport,course:lesson};
  });
}
const valid=(c,b)=>!!b&&pitch(c,b)&&!c.closures?.some(x=>x.from<=b.date&&b.date<=x.until);

// Only decorate the staff response. Never put attendance on a stored booking.
export function withArrivals(c,rows){
  if(!published(c)||!c.visits?.length)return rows;
  const bookings=new Map(visitBookings(c).map(b=>[b.id,b])), present=new Map();
  for(const v of c.visits){
    if(!v.checkedAt||!v.userId)continue;
    const b=bookings.get(v.bookingId);
    if(!matches(v,b)||!valid(c,b))continue;
    if(!present.has(b.id))present.set(b.id,new Set());
    present.get(b.id).add(v.userId);
  }
  return rows.map(b=>present.has(b.id)?{...b,arrivals:present.get(b.id).size}:b);
}

function participant(c,b,uid){
  if(!uid)return false;
  if(b.course)return b.course.members.some(m=>m.id===uid);
  return b.userId===uid ||
    c.games?.some(g=>!g.cancelled&&g.bookingId===b.id&&g.hostId===b.userId&&same(g,b)&&g.players.some(p=>p.uid===uid)) ||
    c.matches?.some(m=>m.bookingId===b.id&&m.players.some(p=>p.uid===uid&&p.answer==="yes"));
}
function slot(c,b){
  const field=c.resources.find(r=>r.id===b.resourceId);
  return {bookingId:b.id,field:field?.name||"Campo",sport:b.course?.title||b.sport,date:b.date,start:b.start,end:b.end};
}
function admissionCode(){
  const bytes=crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("").toUpperCase();
}

// Arrival is a separate, staff-confirmed fact. A read, payment or booking
// alone never establishes attendance or eligibility for a rating.
export function visitView(c,u,ctx){
  if(!u?.id||!published(c))return {enabled:false};
  const now=Date.parse(ctx.now), bookings=new Map(visitBookings(c).map(b=>[b.id,b]));
  const {mode:entranceMode,windows}=entranceView(c,u,ctx);
  const arrivals=[], ready=[], mine=[], scores=[0,0,0,0], byBooking=new Map();
  let count=0;
  for(const v of c.visits||[]){
    const b=bookings.get(v.bookingId);
    if(!matches(v,b)||!valid(c,b))continue;
    if(v.userId===u.id)byBooking.set(b.id,v);
    if(!v.checkedAt)continue;
    if(operator(u)&&b.date===ctx.today){
      arrivals.push({...slot(c,b),name:v.userId===b.userId?b.name:"Partecipante",at:v.checkedAt});
    }
    if(end(b)>now)continue;
    if(v.scores){
      v.scores.forEach((value,i)=>scores[i]+=value);
      count++;
    }
    // Open game rosters are cleared when the game ends. The checked-in
    // participant remains eligible using the validated attendance snapshot.
    if(v.userId===u.id&&!u.desk&&!v.scores)ready.push(slot(c,b));
  }
  if(!u.desk){
    for(const b of bookings.values()){
      const entrance=windows.get(b.id);
      if((!entrance&&(b.date<ctx.today||end(b)<=now))||!valid(c,b))continue;
      const v=byBooking.get(b.id);
      if(!v?.checkedAt&&!participant(c,b,u.id))continue;
      const active=open(b,now);
      mine.push({...slot(c,b),active,checkedAt:v?.checkedAt,code:active&&!v?.checkedAt?v?.code:undefined,
        ...(entrance?{entrance,ended:end(b)<=now}:{})});
    }
  }
  const byTime=(a,b)=>(a.date+a.start).localeCompare(b.date+b.start);
  const average=count?scores.reduce((a,b)=>a+b,0)/(4*count):null;
  return {enabled:true,entranceMode,mine:mine.sort(byTime),ready:ready.sort((a,b)=>byTime(b,a)),
    arrivals:arrivals.sort((a,b)=>b.at.localeCompare(a.at)),count,average,
    means:scores.map(score=>count?score/count:null)};
}

export function visitAction(c,u,a,ctx){
  need(u?.id&&published(c),"Ingressi disponibili solo nei centri attivi.");
  const now=Date.parse(ctx.now), visits=c.visits||[];
  if(a.type==="visit.check"){
    need(operator(u),"La conferma è riservata al personale del centro.");
    const code=typeof a.code==="string"?a.code.replace(/[ -]/g,"").toUpperCase():"";
    const v=/^[A-F0-9]{16}$/.test(code)&&visits.find(x=>x.code===code&&!x.checkedAt);
    const b=v&&visitBookings(c).find(item=>item.id===v.bookingId);
    need(v&&v.userId!==u.id&&matches(v,b)&&valid(c,b)&&open(b,now)&&participant(c,b,v.userId),
      "Codice non valido, scaduto o già utilizzato. Verifica il centro e la prenotazione.");
    v.checkedAt=ctx.now;
    v.checkedBy=u.id;
    delete v.code;
    return {notice:"Presenza registrata."};
  }
  need(!u.desk,"Operazione non disponibile al banco.");
  const b=visitBookings(c).find(x=>x.id===a.bookingId);
  const v=visits.find(x=>x.userId===u.id&&x.bookingId===a.bookingId&&matches(x,b));
  if(a.type==="visit.issue"){
    need(valid(c,b)&&open(b,now)&&participant(c,b,u.id),
      "Apri una tua prenotazione confermata da un’ora prima dell’inizio fino al termine.");
    need(!v?.checkedAt,"Presenza già confermata.");
    if(v?.code)return;
    const code=admissionCode();
    need(!visits.some(x=>x.code===code),"Riprova a generare il codice.");
    c.visits=visits.filter(x=>x.checkedAt||end(x)>now&&!(x.bookingId===b.id&&x.userId===u.id));
    const {date,start,end:finish,sport,resourceId}=b;
    const place=b.course?{courseId:b.course.id,seatId:b.course.members.find(m=>m.id===u.id).seatId}:{};
    c.visits.push({bookingId:b.id,ownerId:b.userId,userId:u.id,date,start,end:finish,sport,resourceId,
      slotRevision:b.updatedAt||null,issuedAt:ctx.now,code,...place});
    return;
  }
  if(a.type==="visit.rate"){
    need(valid(c,b)&&v?.checkedAt&&end(b)<=now&&!v.scores,
      "Puoi valutare una sola volta dopo la fine dell’attività e con una presenza verificata.");
    need(Array.isArray(a.scores)&&a.scores.length===4&&
      Array.from(a.scores).every(n=>Number.isInteger(n)&&n>=1&&n<=5),"Scegli un voto da 1 a 5 per ogni voce.");
    v.scores=[...a.scores];
    v.ratedAt=ctx.now;
    return {notice:"Grazie, la tua valutazione è stata registrata."};
  }
  throw Error("Operazione non disponibile.");
}
