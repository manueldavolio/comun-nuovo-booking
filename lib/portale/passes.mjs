import {createHash} from "node:crypto";
import {scheduled} from "../../public/centri/schedule.mjs";
import {bookAction, closureOn, publicField} from "../centri/book.mjs";
import {published} from "./venues.mjs";

const check = (ok, message) => { if (!ok) throw new Error(message); };
const cents = v => Number.isSafeInteger(v) && v >= 1 && v <= 10_000_000;
const deskAccess = u => u.staff || u.manager || u.desk;
const valid = (card, day) => card.remaining > 0 && (!card.until || day <= card.until);
const moneyDue = b => b.total - b.paid;
function fingerprint(code) {
  const clean = typeof code === "string" && code.length <= 60 ? code.replace(/[\s-]/g, "").toUpperCase() : "";
  check(/^[A-F0-9]{32}$/.test(clean), "Controlla il codice di 32 caratteri.");
  return createHash("sha256").update(clean).digest("hex");
}
function checkDate(date, today) {
  if (date === "" || date == null) return "";
  check(typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date, "Scadenza non valida.");
  return date;
}
function payable(c, b, ctx) {
  return b && b.status === "confirmed" && !b.paused && !b.noShowAt && !b.noShow && !b.refunded && !b.deletedAt &&
    b.date >= ctx.today && !closureOn(c,b.date) &&
    cents(moneyDue(b)) && !c.checkouts?.some(x => x.status === "open" && x.bookingId === b.id);
}
const own = (c,b,u) => !u.desk && !!u.id && b.userId === u.id && publicField(c,b.resourceId);
const label = (c,b) => [b.date.split("-").reverse().join("/"),b.start,c.resources.find(x=>x.id===b.resourceId)?.name,b.sport,b.lesson?.title].filter(Boolean).join(" · ");
function openItems(c,u,ctx) {
  const relevant = b => own(c,b,u) || (deskAccess(u) && b.date===ctx.today);
  const items = c.bookings.filter(b => payable(c,b,ctx) && relevant(b));
  const blocks = new Map(c.bookings.filter(b=>b.status==="block" && b.courseId).map(b=>[b.id,b]));
  for (const l of c.courses?.lessons || []) {
    const block=blocks.get(l.bookingId);
    if (!block || block.courseId!==l.id || l.cancelledAt || l.date<ctx.today ||
      !["resourceId","date","start","end"].every(k=>l[k]===block[k]) ||
      !c.resources.some(r=>r.id===l.resourceId && r.active && r.public!==false && r.sports?.includes(l.sport)) ||
      closureOn(c,l.date) || !scheduled(c,l.date,l.start,l.end,l.resourceId) || !cents(l.price)) continue;
    for (const m of l.members) {
      if (m.paid || !m.seatId) continue;
      const item={id:"seat:"+m.seatId,lesson:l,member:m,resourceId:l.resourceId,sport:l.sport,
        date:l.date,start:l.start,name:m.name,userId:m.id,total:l.price,paid:0};
      if (relevant(item)) items.push(item);
    }
  }
  return items;
}

export function passView(c,u,ctx) {
  const enabled = !!u.id && published(c);
  const items = enabled ? c.passes || [] : [];
  const office = enabled && !!u.manager && !u.desk;
  const counter = enabled && !!deskAccess(u);
  const open = enabled ? openItems(c,u,ctx) : [];
  const summary = p => ({id:p.id,kind:p.kind,serial:p.serial,issued:p.issued,remaining:p.remaining,
    count:p.count,price:p.price,limit:p.limit,until:p.until,active:valid(p,ctx.today)});
  const entry = b => ({id:b.id,label:label(c,b),date:b.date,due:moneyDue(b),course:!!b.lesson});
  return {
    enabled,office,counter,
    mine: u.desk ? [] : items.filter(p => p.owner === u.id).map(p=>({...summary(p),
      uses:p.uses.filter(x=>x.byOwner).map(({date,amount,bookingId,description,seatId})=>({date,amount,bookingId,description,seatId}))})).reverse(),
    sales:office ? items.slice().reverse().map(p=>({...summary(p),claimed:!!p.owner,
      method:p.method,used:p.uses.length,uses:p.uses.map(({date,amount,bookingId,description,seatId})=>({date,amount,bookingId,description,seatId}))})) : [],
    bookings:open.filter(b=>own(c,b,u)).map(entry),
    today:counter ? open.filter(b=>b.date === ctx.today).map(b=>({...entry(b),name:b.name})).sort((a,b)=>a.label.localeCompare(b.label)) : []
  };
}

export function passAction(c,u,a,ctx) {
  check(u.id && published(c), "Buoni disponibili solo nei centri attivi.");
  const list = c.passes || [];
  const audit = (p, action) => {
    c.audit.unshift({id:ctx.id(),at:ctx.now,actor:u.name||"Banco",actorId:u.id,action,detail:p.serial});
    return {id:p.id};
  };
  if (a.type === "pass.issue" || a.type === "pass.rotate") {
    check(u.manager && !u.desk, "Emissione riservata alla direzione del centro.");
    const hash = fingerprint(a.code);
    check(!list.some(p=>p.hash===hash || p.previous?.includes(hash)), "Codice già emesso. Apri il registro.");
    if (a.type === "pass.rotate") {
      const p = list.find(x=>x.id===a.id);
      check(p && !p.owner && !p.uses.length && valid(p,ctx.today) && a.confirmed===true,
        "Puoi sostituire solo il codice di un buono attivo e mai usato.");
      (p.previous??=[]).push(p.hash);
      p.hash = hash;
      return audit(p,"Sostituzione codice buono");
    }
    const {kind, price, method} = a;
    check(a.confirmed===true && ["cash","card"].includes(method) && ["gift","carnet"].includes(kind) && cents(price),
      "Indica l’importo e conferma l’incasso in sede.");
    const carnet = kind === "carnet";
    const count = carnet ? a.count : 1;
    const limit = carnet ? a.limit : price;
    check(Number.isSafeInteger(count) && count>=1 && count<=500 && cents(limit) && price>=count && count*limit>=price,
      "Controlla gli ingressi e il valore unitario. Il valore complessivo deve coprire il prezzo di vendita.");
    const until = checkDate(a.until,ctx.today);
    const p = {id:ctx.id(),serial:(carnet?"C":"G")+String(list.length+1).padStart(5,"0"),
      kind,hash,price,count,limit,remaining:carnet?count:price,method,issued:ctx.today,until,uses:[]};
    (c.passes??=[]).push(p);
    c.payments.push({id:ctx.id(),bookingId:null,passId:p.id,passKind:kind,amount:price,method,part:null,
      at:ctx.now,date:ctx.today,actor:u.name||"Direzione",ref:""});
    return audit(p,carnet?"Vendita carnet":"Vendita gift card");
  }
  if (a.type === "pass.claim") {
    check(!u.desk,"Accedi con il tuo profilo personale.");
    const hash = fingerprint(a.code);
    const p = list.find(x=>x.hash===hash);
    check(p && !p.owner && valid(p,ctx.today), "Buono non disponibile. Controlla codice e centro.");
    p.owner = u.id;
    p.claimedAt = ctx.now;
    return audit(p,"Buono associato");
  }
  const counter = a.type === "pass.counter";
  check(counter ? deskAccess(u) : a.type==="pass.use" && !u.desk, "Operazione non consentita.");
  const hash = counter ? fingerprint(a.code) : null;
  const p = list.find(x=>counter ? x.hash===hash : x.id===a.id && x.owner===u.id);
  const b = openItems(c,u,ctx).find(x=>x.id===a.bookingId);
  check(p && valid(p,ctx.today), "Buono non disponibile. Controlla centro, scadenza e credito.");
  check(b && (counter ? b.date===ctx.today && (!p.owner || p.owner===b.userId) : own(c,b,u)),
    "Prenotazione non disponibile per questo buono.");
  check(valid(p,b.date) && a.expectedDue===moneyDue(b) && a.confirmed===true,
    "Verifica il saldo della prenotazione e la data di scadenza del buono.");
  const bookingId = b.lesson?.bookingId ?? b.id;
  const seatId = b.member?.seatId;
  check(!p.uses.some(x=>x.bookingId===bookingId && x.seatId===seatId), "Buono già utilizzato per questa prenotazione.");
  const carnet = p.kind === "carnet";
  const amount = Math.min(moneyDue(b),carnet?p.limit:p.remaining);
  check(cents(amount), "Credito non valido.");
  // A ticket represents one share of the actual sale, including any rounding cents.
  const allocated = carnet ? Math.floor(p.price/p.count) + (p.uses.length < p.price%p.count ? 1 : 0) : amount;
  if (b.lesson) {
    check(amount===b.total, "Per una lezione il buono deve coprire l’intera quota.");
    b.member.paid = b.paid = amount;
  } else {
    // Reuse share and loyalty rules on a private copy. Only the sale enters the cash book.
    const target = structuredClone(b);
    const isolated = {...c,bookings:[target],payments:[],points:{...c.points}};
    bookAction(isolated,{id:u.id,role:"staff"},{type:"pay",id:b.id,method:"cash",amount},ctx);
    b.paid = target.paid;
    b.shares = target.shares;
    c.points = isolated.points;
  }
  p.remaining -= carnet ? 1 : amount;
  p.uses.push({date:ctx.today,at:ctx.now,bookingId,...(seatId?{seatId,courseId:b.lesson.id}:{}),actorId:u.id,byOwner:!!p.owner && p.owner===b.userId,
    description:label(c,b),amount,allocated});
  const euro = value => (value/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
  const left = carnet ? p.remaining + (p.remaining===1?" ingresso":" ingressi") : euro(p.remaining);
  return {...audit(p,carnet?"Ingresso carnet":"Utilizzo gift card"),
    notice:"Scalati "+euro(amount)+". Da pagare "+euro(moneyDue(b))+". Residuo del buono "+left+"."};
}
