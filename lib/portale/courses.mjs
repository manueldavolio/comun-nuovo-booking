import {bookAction, closureOn} from "../centri/book.mjs";
import {scheduled} from "../../public/centri/schedule.mjs";
import {published} from "./venues.mjs";

function check(ok, message = "Operazione non autorizzata") {
  if (!ok) throw Error(message);
}
function label(value, limit, required = true) {
  check(typeof value === "string" && value.length <= limit && (!required || value.trim()) &&
    !/[<>\x00-\x1f\x7f]/.test(value), "Controlla il testo inserito.");
  return value.trim();
}
function number(value, min, max) {
  check(Number.isSafeInteger(value) && value >= min && value <= max, "Verifica posti, prezzo e numero di lezioni.");
  return value;
}
const future = (l,ctx) => l.date + l.start > ctx.today + ctx.time;
const overlap = (x,y) => x.date === y.date && x.start < y.end && y.start < x.end;
const isMember = (l,u) => l.members.some(m => m.id === u.id);
const slotMatches = (l,b) => b?.status === "block" && b.courseId === l.id &&
  ["resourceId","date","start","end"].every(k => b[k] === l[k]);
const availableField = (c,l) => c.resources.some(r => r.id === l.resourceId && r.active &&
  r.public !== false && r.sports?.includes(l.sport));

function active(c,l,blocks) {
  return !l.cancelledAt && availableField(c,l) && slotMatches(l,blocks.get(l.bookingId)) &&
    !closureOn(c,l.date) && scheduled(c,l.date,l.start,l.end,l.resourceId);
}

export function courseView(c,u,ctx) {
  const {coaches,lessons} = c.courses || {coaches:[],lessons:[]};
  const blocks = new Map(c.bookings.filter(b => b.courseId).map(b => [b.id,b]));
  const manager = u.manager === true && !u.desk;
  const checked = new Set((c.visits||[]).filter(v=>v.courseId && v.checkedAt).map(v=>v.seatId));
  const rows = [];
  for (const l of lessons) {
    const mine = isMember(l,u);
    const open = active(c,l,blocks);
    const upcoming = future(l,ctx);
    if (!manager && (!published(c) || (!mine && (!open || !upcoming)))) continue;
    const {id,groupId,title,coachId,sport,resourceId,date,start,end,capacity,price} = l;
    rows.push({id,groupId,title,coachId,sport,resourceId,date,start,end,capacity,price,
      open,upcoming,mine,cancelled:!!l.cancelledAt,free:capacity-l.members.length,
      paid:mine ? l.members.find(m => m.id===u.id).paid : 0,
      attended:mine && checked.has(l.members.find(m=>m.id===u.id).seatId),
      ...(manager ? {members:l.members.map(({name,seatId,paid}) => ({name,seatId,paid,attended:checked.has(seatId)}))} : {})});
  }
  rows.sort((a,b) => (a.date+a.start).localeCompare(b.date+b.start));
  const visible = new Set(rows.map(l => l.coachId));
  return {listed:published(c),lessons:rows,
    coaches:coaches.filter(i => manager || visible.has(i.id)).map(({id,name,bio,archived}) =>
      ({id,name,bio,archived:!!archived}))};
}

function addLessons(c,u,a,ctx,db) {
  const coach = db.coaches.find(i => i.id === a.coachId && !i.archived);
  check(coach,"Seleziona un istruttore attivo.");
  check(availableField(c,a),"Seleziona un campo pubblico attivo e uno sport disponibile.");
  const title = label(a.title,65);
  const capacity = number(a.capacity,1,100);
  const price = number(a.price,0,1000000);
  const count = number(a.weeks ?? 1,1,16);
  check(typeof a.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.date) &&
    Number.isFinite(Date.parse(a.date)) && new Date(a.date).toISOString().slice(0,10) === a.date &&
    typeof a.start === "string" && typeof a.end === "string", "Data o orario non valido.");
  // A conflict on the last week must not reserve earlier dates or change waiting lists.
  const draft = {...c,bookings:c.bookings.slice(),waitlist:structuredClone(c.waitlist),
    notifications:c.notifications.slice()};
  const groupId = ctx.id(), added = [];
  const {resourceId,start,end,sport} = a;
  for (let week=0; week<count; week++) {
    const date = new Date(Date.parse(a.date)+week*7*86400000).toISOString().slice(0,10);
    const lesson = {id:ctx.id(),groupId,title,coachId:coach.id,resourceId,date,start,end,sport,price,capacity,members:[]};
    check(future(lesson,ctx) && Date.parse(date)-Date.parse(ctx.today) <= 365*86400000,
      "Scegli un orario futuro entro i prossimi 365 giorni.");
    check(!db.lessons.some(l => !l.cancelledAt && l.coachId===coach.id && overlap(l,lesson)),
      "L’istruttore è già impegnato il " + date.split("-").reverse().join("/") + ".");
    lesson.bookingId = bookAction(draft,{id:u.id,role:"manager"},
      {type:"block",resourceId,date,start,end,note:"Corso · "+title},ctx).id;
    draft.bookings.at(-1).courseId = lesson.id;
    added.push(lesson);
  }
  c.bookings = draft.bookings;
  c.waitlist = draft.waitlist;
  c.notifications = draft.notifications;
  db.lessons.push(...added);
  return {id:added[0].id,count};
}

function notify(c,l,userId,ctx,text) {
  c.notifications.push({id:ctx.id(),userId,kind:"course",bookingId:l.bookingId,at:ctx.now,
    text:[text,l.title,l.date.split("-").reverse().join("/"),l.start].join(" · ")});
}

export function courseAction(c,u,a,ctx) {
  check(u?.id && !u.desk);
  const db = c.courses || {coaches:[],lessons:[]};
  if (a.type === "course.coach") {
    check(u.manager);
    const name = label(a.name,60), bio = label(a.bio??"",220,false);
    const current = db.coaches.find(i=>i.id===a.id);
    check(!a.id || current,"Istruttore non trovato.");
    check(!db.coaches.some(i => i!==current && i.name.toLowerCase()===name.toLowerCase()),
      "Istruttore già in elenco.");
    const coach = current || {id:ctx.id()};
    Object.assign(coach,{name,bio});
    if (!current) db.coaches.push(coach);
    c.courses = db;
    return {id:coach.id};
  }
  if (a.type === "course.archive") {
    check(u.manager);
    const coach = db.coaches.find(i => i.id===a.id);
    check(coach && typeof a.archived==="boolean","Seleziona l’istruttore.");
    check(!a.archived || !db.lessons.some(l => !l.cancelledAt && l.coachId===coach.id &&
      l.date+l.end>ctx.today+ctx.time),"Annulla prima le lezioni ancora in programma.");
    coach.archived=a.archived;
    return {id:coach.id};
  }
  if (a.type === "course.create") {
    check(u.manager);
    return addLessons(c,u,a,ctx,db);
  }
  const lesson = db.lessons.find(l => l.id===a.id && !l.cancelledAt);
  check(lesson,"Questa lezione non è più disponibile.");
  if (a.type === "course.pay") {
    check(u.manager);
    check(slotMatches(lesson,c.bookings.find(b=>b.id===lesson.bookingId)) &&
      !closureOn(c,lesson.date),"Verifica la lezione in agenda prima di incassare.");
    const member = lesson.members.find(m=>m.seatId===a.seatId);
    check(member && !member.paid && lesson.price>0 && a.expectedTotal===lesson.price &&
      ["cash","card"].includes(a.method),"Controlla il saldo e il metodo di pagamento.");
    const payment = {id:ctx.id(),bookingId:lesson.bookingId,courseId:lesson.id,seatId:member.seatId,
      amount:lesson.price,method:a.method,part:null,at:ctx.now,date:ctx.today,actor:u.name||u.id,ref:""};
    c.payments.push(payment);
    member.paid=payment.amount;
    return {id:payment.id};
  }
  check(future(lesson,ctx),"Questa lezione è già iniziata.");
  if (a.type === "course.cancel") {
    check(u.manager);
    check(a.expectedCount===lesson.members.length,"Controlla il numero aggiornato degli iscritti.");
    check(!lesson.members.some(m=>m.paid),"Lezione già incassata. Contatta l’amministrazione.");
    check(!c.visits?.some(v=>v.courseId===lesson.id && v.checkedAt),"Sono già stati registrati ingressi.");
    const b=c.bookings.find(b=>b.id===lesson.bookingId);
    check(slotMatches(lesson,b),"Verifica il blocco in agenda prima di annullare.");
    delete b.courseId;
    try {
      bookAction(c,{id:u.id,role:"manager"},{type:"cancel",id:b.id,reason:"Lezione annullata"},ctx);
    } finally { b.courseId=lesson.id; }
    lesson.cancelledAt=ctx.now;
    for (const m of lesson.members) notify(c,lesson,m.id,ctx,"Lezione annullata dal centro");
    return {id:lesson.id};
  }
  check(published(c),"Il centro non accetta ancora iscrizioni.");
  if (a.type === "course.leave") {
    check(isMember(lesson,u),"Non risulti iscritto a questa lezione.");
    check(!lesson.members.find(m=>m.id===u.id).paid,"Lezione già pagata. Contatta il centro.");
    check(!c.visits?.some(v=>v.courseId===lesson.id && v.userId===u.id && v.checkedAt),
      "Hai già effettuato il check-in.");
    lesson.members = lesson.members.filter(m => m.id!==u.id);
    notify(c,lesson,u.id,ctx,"Iscrizione annullata");
    return {id:lesson.id};
  }
  check(a.type==="course.join");
  const list=a.all===true ? db.lessons.filter(l => l.groupId===lesson.groupId &&
    !l.cancelledAt && future(l,ctx) && !isMember(l,u)) : [lesson];
  check(list.length && list.includes(lesson) && list.length===a.expectedCount &&
    list.reduce((sum,l)=>sum+l.price,0)===a.expectedTotal,"Ricontrolla le date e la quota prima di iscriverti.");
  const blocks = new Map(c.bookings.filter(b=>b.courseId).map(b=>[b.id,b]));
  for (const l of list) {
    check(active(c,l,blocks),"Lezione sospesa o campo non disponibile.");
    check(!isMember(l,u),"Sei già iscritto.");
    check(l.members.length<l.capacity,"Posti esauriti.");
    check(!db.lessons.some(x=>!x.cancelledAt && isMember(x,u) && overlap(x,l)) &&
      !c.bookings.some(b=>b.userId===u.id && b.status==="confirmed" && overlap(b,l)),
      "Hai già un impegno al centro in questa fascia oraria.");
  }
  for (const l of list) {
    l.members.push({id:u.id,seatId:ctx.id(),name:String(u.name||"Partecipante").slice(0,90),paid:0,at:ctx.now});
    notify(c,l,u.id,ctx,"Iscrizione confermata");
  }
  return {id:lesson.id,count:list.length};
}
