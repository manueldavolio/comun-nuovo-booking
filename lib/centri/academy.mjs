import {bookAction,closureOn} from "./book.mjs";

const staff=u=>["owner","manager","staff"].includes(u.role);
const manager=u=>["owner","manager"].includes(u.role);
const scheduled=(l,x)=>!l.cancelled&&l.date+l.start>x.today+x.time;
const active=e=>!e.leftAt;
const participants=(course,l)=>course.entries.filter(e=>e.from<l.date+l.start&&(!e.until||e.until>=l.date+l.start));
const field=(c,i)=>c.resources.find(r=>r.id===i.resourceId&&r.active!==false&&r.sports.includes(i.sport));
const linked=(b,i,l)=>b?.status==="block"&&b.id===l.blockId&&b.academyLessonId===l.id&&b.resourceId===i.resourceId&&b.date===l.date&&b.start===l.start&&b.end===l.end;
const label=l=>l.date.split("-").reverse().join("/")+" alle "+l.start;
const order=(a,b)=>(a.date+a.start).localeCompare(b.date+b.start);
function check(ok,text="Operazione riservata al centro"){if(!ok)throw new Error(text)}
function clean(v,max){
  check(typeof v==="string"&&v.trim()&&v.trim().length<=max&&!/[\x00-\x1f]/.test(v),"Verifica i testi inseriti");
  return v.trim();
}
function note(c,x,userId,text){
  if(userId)(c.notifications??=[]).push({id:x.id(),userId,text,at:x.now,phone:"",kind:"academy"});
}
function inform(c,x,i,text){
  for(const userId of new Set(i.entries.filter(active).map(e=>e.userId)))note(c,x,userId,i.title+" · "+text);
}
function agenda(c){
  return new Map(c.bookings.filter(b=>b.academyLessonId).map(b=>[b.id,b]));
}
function status(c,i,x,blocks){
  const r=field(c,i),restricted=!r||r.public===false;
  const lessons=i.lessons.map(l=>{
    const future=scheduled(l,x);
    const paused=!l.cancelled&&(!linked(blocks.get(l.blockId),i,l)||!!closureOn(c,l.date)||restricted);
    return {id:l.id,date:l.date,start:l.start,end:l.end,cancelled:l.cancelled,paused,future};
  });
  const upcoming=lessons.filter(l=>l.future);
  const open=upcoming.length>0&&upcoming.every(l=>!l.paused);
  return {lessons,restricted,open,field:r?.name||"",remaining:upcoming.length};
}

const canUseFamily=u=>!!u.id&&!u.id.startsWith("ospite-");
const personal=(db,u)=>canUseFamily(u)?(db.family||[]).filter(f=>f.owner===u.id):[];
const student=e=>e.userId?JSON.stringify([e.userId,e.familyId||""]):null;
function familyAction(db,u,a,x){
  check(canUseFamily(u),"Accedi al tuo account per usare i profili familiari");
  const profiles=personal(db,u);
  if(a.type==="academy.familyRemove"){
    const profile=profiles.find(f=>f.id===a.id);
    check(profile,"Profilo non trovato");
    const owns=e=>e.userId===u.id&&e.familyId===profile.id;
    check(!db.courses.some(i=>i.entries.some(e=>owns(e)&&active(e))&&i.lessons.some(l=>!l.cancelled&&l.date+l.end>x.today+x.time)),
      "Ritira prima le iscrizioni future e attendi la fine delle lezioni in corso");
    for(const i of db.courses)for(const e of i.entries.filter(owns)){
      e.name="Profilo rimosso";
      delete e.familyId;
      e.userId="";
    }
    db.family=db.family.filter(f=>f!==profile);
    return {};
  }
  check(a.consent===true,"Conferma di essere autorizzato a gestire questo profilo");
  check(profiles.length<10,"Puoi salvare fino a dieci profili in questo centro");
  const alias=clean(a.alias,24).replace(/ +/g," ");
  check(/^[\p{L}][\p{L}\p{M} ’'\-]*$/u.test(alias),"Usa solo un soprannome senza numeri o recapiti");
  check(!profiles.some(f=>f.alias.toLowerCase()===alias.toLowerCase()),"Soprannome già usato");
  const id=x.id();
  (db.family??=[]).push({owner:u.id,id,alias});
  return {id};
}
export function academyView(c,u,x){
  const {coaches=[],courses=[]}=c.academy||{};
  const admin=staff(u),blocks=agenda(c);
  const visible=[];
  for(const i of courses){
    const summary=status(c,i,x,blocks);
    const enrolled=i.entries.filter(active);
    const mine=!!u.id&&enrolled.some(e=>e.userId===u.id);
    if(!admin&&(summary.restricted||!mine&&(!summary.open||i.closed)||!summary.remaining&&!i.closed))continue;
    const {id,title,description,capacity,sport,closed}=i;
    const coach=coaches.find(k=>k.id===i.coachId)?.name||"";
    const count=enrolled.length;
    const item={id,title,description,capacity,sport,coach,count,mine,closed,...summary,available:!closed&&summary.open&&count<capacity};
    item.individual=i.capacity===1&&i.lessons.length===1;
    if(mine)item.enrolled=enrolled.filter(e=>e.userId===u.id).map(e=>({id:e.id,familyId:e.familyId||""}));
    if(admin){
      item.entries=enrolled.map(({id,name})=>({id,name}));
      item.coachId=i.coachId;
      for(const [j,l] of item.lessons.entries()){
        const original=i.lessons[j];
        if(l.future||l.cancelled||l.paused)continue;
        l.register=participants(i,l).map(({id,name})=>({id,name,present:original.marks.find(m=>m.id===id)?.present??null}));
      }
    }
    visible.push(item);
  }
  const next=i=>{const l=i.lessons.find(l=>l.future);return l?l.date+l.start:"z"};
  visible.sort((a,b)=>next(a).localeCompare(next(b)));
  return {academy:{courses:visible,canUseFamily:canUseFamily(u),
    family:personal(c.academy||{},u).map(({id,alias})=>({id,alias})),coaches:admin?coaches.map(({id,name,sport,active})=>({id,name,sport,active})):[]}};
}

function coachAction(c,u,a,x,db){
  check(manager(u));
  const k=db.coaches.find(k=>k.id===a.id);
  if(a.type==="academy.coachToggle"){
    check(k,"Istruttore non trovato");
    check(!k.active||!db.courses.some(i=>i.coachId===k.id&&i.lessons.some(l=>!l.cancelled&&l.date+l.end>x.today+x.time)),"Ci sono ancora lezioni in programma");
    k.active=!k.active;
    return {id:k.id};
  }
  const name=clean(a.name,60),sport=clean(a.sport,45);
  check(c.resources.some(r=>r.active!==false&&r.public!==false&&r.sports.includes(sport)),"Scegli uno sport disponibile");
  check(!db.coaches.some(k=>k.name.toLowerCase()===name.toLowerCase()&&k.sport===sport),"Istruttore già inserito per questo sport");
  const id=x.id();
  db.coaches.push({id,name,sport,active:true});
  return {id};
}

// Prepariamo i blocchi e la lista d'attesa insieme. Un conflitto anche sull'ultima
// data lascia intatta l'agenda del centro e non crea avvisi per le date precedenti.
function stage(c){
  const d={bookings:c.bookings.slice(),waitlist:c.waitlist.map(w=>({...w})),notifications:c.notifications.slice()};
  return {...c,...d};
}
function commit(c,d){
  c.bookings=d.bookings;c.waitlist=d.waitlist;c.notifications=d.notifications;
}
function validateTime(l,x){
  check(typeof l.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(l.date)&&Number.isFinite(Date.parse(l.date))
    &&new Date(l.date).toISOString().slice(0,10)===l.date,"Data non valida");
  check([l.start,l.end].every(v=>typeof v==="string"&&/^\d{2}:(00|30)$/.test(v))&&l.start<l.end,"Verifica gli orari, a intervalli di mezz’ora");
  check(scheduled(l,x),"Scegli una lezione futura");
}
function checkOverlap(db,i,l,attendees){
  const instructor=db.coaches.find(k=>k.id===i.coachId);
  for(const other of db.courses){
    if(other.closed||!other.lessons.some(b=>!b.cancelled&&b.id!==l.id&&b.date===l.date&&b.start<l.end&&b.end>l.start))continue;
    if(!attendees){
      const otherCoach=db.coaches.find(k=>k.id===other.coachId);
      check(instructor.name.toLowerCase()!==otherCoach?.name.toLowerCase(),"Istruttore già impegnato il "+label(l));
    }
    const ids=attendees||i.entries.filter(active).map(student).filter(Boolean);
    if(other.id!==i.id&&ids.length)check(!other.entries.some(e=>active(e)&&ids.includes(student(e))),"Sovrapposizione con un altro corso il "+label(l));
  }
}
function createCourse(c,u,a,x,db){
  check(manager(u));
  const k=db.coaches.find(k=>k.id===a.coachId&&k.active);
  check(k,"Scegli un istruttore attivo");
  const i={id:x.id(),title:clean(a.title,65),description:a.description?clean(a.description,300):"",sport:k.sport,
    coachId:k.id,resourceId:a.resourceId,capacity:a.capacity,lessons:[],entries:[],closed:false};
  const r=field(c,i);
  check(r&&r.public!==false,"Seleziona un campo pubblico per questo sport");
  check(Number.isSafeInteger(i.capacity)&&i.capacity>=1&&i.capacity<=100,"Indica da 1 a 100 posti");
  check(Number.isSafeInteger(a.weeks)&&a.weeks>=1&&a.weeks<=52,"Indica da 1 a 52 lezioni");
  const first={date:a.date,start:a.start,end:a.end};
  validateTime(first,x);
  const d=stage(c);
  for(let n=0;n<a.weeks;n++){
    const date=new Date(Date.parse(first.date)+n*7*86400000).toISOString().slice(0,10);
    const l={...first,date,id:x.id(),marks:[],cancelled:false};
    checkOverlap(db,i,l);
    const block=bookAction(d,u,{...first,date,type:"block",resourceId:r.id,note:"Academy · "+i.title},x);
    d.bookings.at(-1).academyLessonId=l.id;
    i.lessons.push({...l,blockId:block.id});
  }
  commit(c,d);
  db.courses.push(i);
  return {id:i.id};
}
function enroll(c,u,a,x,db,i){
  const manual=staff(u)&&a.manual===true;
  check(!i.closed&&status(c,i,x,agenda(c)).open,"Iscrizioni sospese");
  const current=i.entries.filter(active);
  const familyIds=a.familyIds===undefined?(a.familyId===undefined?[]:[a.familyId]):a.familyIds;
  check(Array.isArray(familyIds)&&familyIds.length<=10&&new Set(familyIds).size===familyIds.length&&!(manual&&familyIds.length),"Controlla i profili selezionati");
  const targets=familyIds.map(id=>{
    const f=personal(db,u).find(v=>v.id===id);
    check(f,"Profilo familiare non disponibile");
    return {userId:u.id,familyId:f.id,name:f.alias};
  });
  const includeSelf=!familyIds.length||a.self===true;
  check(manual||includeSelf||targets.length,"Scegli un profilo");
  check(current.length+targets.length+Number(includeSelf)<=i.capacity,"Posti esauriti");
  if(includeSelf){
    const name=clean(manual||u.role==="player"&&a.name?a.name:u.name,85);
    if(manual)check(!current.some(e=>e.name.toLowerCase()===name.toLowerCase()),"Nome già in elenco. Distingui gli omonimi");
    targets.push({userId:manual?"":u.id,name});
  }
  if(!manual){
    const ids=targets.map(student);
    check(!current.some(e=>ids.includes(student(e))),"Risulti già iscritto con uno dei profili selezionati");
    for(const l of i.lessons.filter(l=>scheduled(l,x)))checkOverlap(db,i,l,ids);
  }
  for(const target of targets)i.entries.push({...target,id:x.id(),from:x.today+x.time});
  note(c,x,manual?"":u.id,i.title+" · "+(targets.length===1?"Iscrizione confermata":targets.length+" iscrizioni confermate")+". Prossima lezione il "+label(i.lessons.find(l=>scheduled(l,x))));
  note(c,x,"staff",i.title+" · "+(familyIds.length?"Nuove iscrizioni nel registro ("+targets.length+")":"Nuova iscrizione di "+targets[0].name));
}
function changeLesson(c,u,a,x,db,i,l){
  check(manager(u));
  const move=a.type==="academy.move";
  const list=a.type==="academy.close"?i.lessons.filter(l=>scheduled(l,x)):[l];
  check(list.length&&list.every(l=>l&&scheduled(l,x)),"Nessuna lezione futura da modificare");
  const d=stage(c);
  if(move){
    const next={date:a.date,start:a.start,end:a.end,id:l.id};
    validateTime(next,x);
    checkOverlap(db,i,next);
    check(field(c,i)?.public!==false,"Campo non disponibile");
    const j=d.bookings.findIndex(b=>b.id===l.blockId);
    check(linked(d.bookings[j],i,l),"Il blocco in calendario è cambiato");
    d.bookings[j]={...d.bookings[j]};
    bookAction(d,u,{type:"move",id:l.blockId,date:next.date,start:next.start,end:next.end},x);
    inform(d,x,i,"Lezione del "+label(l)+" spostata al "+label(next));
    Object.assign(l,next);
    i.lessons.sort(order);
  }else{
    for(const lesson of list){
      const j=d.bookings.findIndex(b=>b.id===lesson.blockId);
      if(!linked(d.bookings[j],i,lesson))continue;
      d.bookings[j]={...d.bookings[j]};
      bookAction(d,u,{type:"cancel",id:lesson.blockId,reason:"Lezione annullata"},x);
    }
    for(const lesson of list)lesson.cancelled=true;
    i.closed=!i.lessons.some(l=>scheduled(l,x));
    inform(d,x,i,a.type==="academy.close"?"Corso annullato dal centro":"Lezione del "+label(l)+" annullata");
  }
  commit(c,d);
}

export function academyAction(c,u,a,x){
  check(u?.id,"Accedi per continuare");
  const db=c.academy||{coaches:[],courses:[]};
  if(["academy.familyAdd","academy.familyRemove"].includes(a.type)){
    const result=familyAction(db,u,a,x);
    c.academy=db;
    return result;
  }
  if(["academy.coach","academy.coachToggle","academy.create"].includes(a.type)){
    const result=a.type==="academy.create"?createCourse(c,u,a,x,db):coachAction(c,u,a,x,db);
    c.academy=db;
    return result;
  }
  const i=db.courses.find(i=>i.id===a.id);
  check(i&&(staff(u)||!i.closed&&field(c,i)&&field(c,i).public!==false),"Corso non disponibile");
  const l=i.lessons.find(l=>l.id===a.lessonId);
  if(a.type==="academy.join")enroll(c,u,a,x,db,i);
  else if(a.type==="academy.leave"){
    const e=i.entries.find(e=>active(e)&&(a.entryId?e.id===a.entryId&&(staff(u)||e.userId===u.id):e.userId===u.id&&!e.familyId));
    check(e&&i.lessons.some(l=>scheduled(l,x)),"Iscrizione non modificabile");
    e.leftAt=x.now;e.until=x.today+x.time;
    note(c,x,e.userId,i.title+" · Iscrizione annullata per le lezioni successive");
    note(c,x,"staff",i.title+" · Iscrizione ritirata"+(e.familyId?"":" da "+e.name));
  }else if(a.type==="academy.attendance"){
    check(staff(u));
    check(l&&!l.cancelled&&!scheduled(l,x)&&linked(c.bookings.find(b=>b.id===l.blockId),i,l)&&!closureOn(c,l.date),"Registro non disponibile");
    const roster=participants(i,l);
    check(Array.isArray(a.marks)&&a.marks.length===roster.length,"Elenco iscritti cambiato, aggiorna il registro");
    l.marks=roster.map(e=>{
      const mark=a.marks.find(m=>m?.id===e.id);
      check(mark&&(mark.present===null||typeof mark.present==="boolean"),"Controlla le presenze");
      return {id:e.id,present:mark.present};
    });
  }else if(["academy.close","academy.cancel","academy.move"].includes(a.type))changeLesson(c,u,a,x,db,i,l);
  else throw new Error("Operazione Academy non riconosciuta");
  return {id:i.id};
}
