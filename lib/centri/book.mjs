/** Regole del centro. Le date e gli orari dei campi sono civili, nel fuso di Roma. */
import {fieldsConflict,slotOverlap} from "../../public/centri/field-groups.mjs";
export {fieldsConflict,slotOverlap};
import {refundBooking} from "./booking-refunds.mjs";
import {practiceId} from "../portale/venues.mjs";
import {paymentPlace,validPaymentPlace,paymentRules,depositDue} from "../../public/centri/payment-place.mjs";
import {dayWindows,normalizeSchedule,scheduled,fieldPrice} from "../../public/centri/schedule.mjs";
import {defaultNotice,maxNotice,isLate,romeSlotTime} from "../../public/centri/cancellation.mjs";

const dayMs = 86_400_000;
const minMs = 60_000;

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function civilDay(date) {
  const ms = Date.parse(date + "T00:00:00Z");
  check(typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date, "Data non valida");
  return ms;
}

function clockMinutes(time) {
  check(typeof time === "string" && (time === "24:00" || /^(?:[01]\d|2[0-3]):(?:00|30)$/.test(time)), "Seleziona un orario a intervalli di 30 minuti");
  return civilMinutes(time);
}

// Gli appuntamenti importati conservano l'orario originale anche fuori griglia.
function civilMinutes(time) {
  check(typeof time === "string" && (time === "24:00" || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)), "Orario non valido");
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

function clockLabel(minutes) {
  return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
}

function slotEpoch(date, minutes) {
  return romeSlotTime(civilDay(date),minutes);
}

function rangeDays(first, last = first, interval = 7) {
  const start = civilDay(first);
  const end = civilDay(last);
  check(end >= start && end - start <= 366 * dayMs, "La serie deve durare al massimo un anno");
  const dates = [];
  for (let t = start; t <= end; t += interval * dayMs) dates.push(new Date(t).toISOString().slice(0, 10));
  return dates;
}

function safeText(value, length = 100) {
  check(value == null || typeof value === "string", "Testo non valido");
  const result = (value || "").trim();
  check(result.length <= length, "Testo troppo lungo");
  return result;
}

const isStaff = u => ["owner", "manager", "staff"].includes(u.role);
const owns = (u, b) => !!u.id && b.userId === u.id;
const live = b => b.status !== "cancelled";
const fields = ["heating", "video", "referee", "pizza", "drink"];

function integer(value, min = 0, max = 10_000_000) {
  check(Number.isSafeInteger(value) && value >= min && value <= max, "Valore numerico non valido");
  return value;
}

function resource(c, a) {
  const r = c.resources.find(r => r.id === a.resourceId && r.active !== false);
  check(r, "Campo non disponibile in questo centro");
  return r;
}

// I vincoli online sono facoltativi e non cambiano l'agenda interna.
export const publicField = (c,id) => c.resources.some(r => r.id === id && r.public !== false);
const durationAllowed = (c,minutes) => !Array.isArray(c.publicMinutes) || c.publicMinutes.includes(minutes);
export const onlineSlot = (c,a) => publicField(c,a.resourceId) && scheduled(c,a.date,a.start,a.end,a.resourceId) &&
  (!Array.isArray(c.publicMinutes) || durationAllowed(c,clockMinutes(a.end)-clockMinutes(a.start)));

function checkOnline(c,r,minutes) {
  check(r.public !== false, "Campo non disponibile in questo centro");
  check(durationAllowed(c,minutes), "Durata non disponibile per le prenotazioni online");
}

// Anche lo storico degli avvisi può contenere il nome di un campo riservato.
export function privateNoticeIds(c) {
  const hidden = new Set(c.resources.filter(r => r.public === false).map(r => r.id));
  const ids = new Set();
  if (hidden.size) {
    for (const list of [c.bookings,c.series]) {
      for (const item of list || []) if (hidden.has(item.resourceId)) ids.add(item.id);
    }
  }
  if (hidden.size || c.schedule || c.resources.some(r=>r.weekly) || Array.isArray(c.publicMinutes)) {
    for (const w of c.waitlist || []) if (!onlineSlot(c,w)) ids.add(w.id);
  }
  return ids;
}

function span(a, block = false) {
  civilDay(a.date);
  const start = clockMinutes(a.start);
  const end = clockMinutes(a.end);
  check(block ? end > start : end - start >= 60 && end - start <= 600,
    block ? "Controlla la durata del blocco" : "Durata ammessa da 1 a 10 ore");
  return end - start;
}

function extras(value = {}) {
  check(value && typeof value === "object" && !Array.isArray(value), "Servizi non validi");
  return Object.fromEntries(fields.map(k => [
    k, integer(value[k] ?? 0, 0, k === "pizza" || k === "drink" ? 100 : 1)
  ]));
}

function pointBalance(c, userId) {
  return userId && Object.hasOwn(c.points, userId) ? integer(c.points[userId]) : 0;
}

export function quote(c, u, a, ctx) {
  const price = priceFor(c,u,a,ctx);
  checkOpen(c,a.date);
  checkSchedule(c,a);
  return price;
}

// L'anteprima serie mostra anche le date in conflitto, senza prenotarle.
function priceFor(c, u, a, ctx) {
  const r = resource(c, a);
  const minutes = span(a);
  if (!isStaff(u)) checkOnline(c,r,minutes);
  check(r.sports.includes(a.sport), "Sport non disponibile su questo campo");
  integer(r.rates[a.sport]);
  const standard = fieldPrice(r,a.sport,a.date,a.start,a.end);
  const hoursLeft = (slotEpoch(a.date, clockMinutes(a.start)) - Date.parse(ctx.now)) / 3600000;
  let rate = Infinity;
  for (const offer of c.settings.discounts || []) {
    if (offer.resourceId !== r.id || hoursLeft < 0 || hoursLeft > offer.hours ||
        a.start < (offer.start || "00:00") || a.end > (offer.end || "24:00")) continue;
    rate = Math.min(rate, integer(offer.price));
  }
  // I prezzi in bacheca sono per l’intero intervallo, in centesimi.
  let base = rate===Infinity?standard:fieldPrice(r,a.sport,a.date,a.start,a.end,rate);
  for (const i of c.studio || []) {
    if (i.type === "offer" && i.status === "live" && hoursLeft > 0 &&
        i.resourceId === r.id && i.sport === a.sport && i.date === a.date &&
        i.start === a.start && i.end === a.end) base = Math.min(base, integer(i.price));
  }
  const selected = extras(a.extras);
  const extrasTotal = fields.reduce((n, k) => n + selected[k] * integer(c.settings[k] ?? 0), 0);
  const points = pointBalance(c, u.id);
  const amount = isStaff(u) && a.total != null ? integer(a.total) : base + extrasTotal;
  const reward = a.redeem && points >= 10 ? Math.min(amount, integer(c.settings.reward ?? 0)) : 0;
  return { total: integer(amount - reward), base, standard, extrasTotal, discount: standard - base, reward, points };
}

function overlaps(x, y) {
  return x.date === y.date && x.resourceId === y.resourceId && x.start < y.end && y.start < x.end;
}

function offered(w, ctx) {
  return w.status === "offered" && w.expiresAt > ctx.now;
}

// All-day site closures apply to every resource, including those added later.
// Keep them separate from cash sessions (closings) and individual court blocks.
export function closureOn(c,date) {
  return c.closures?.find(x => x.from <= date && date <= x.until);
}

function checkOpen(c,date) {
  const x = closureOn(c,date);
  if (x) throw new Error("Centro chiuso il " + date.split("-").reverse().join("/") + " · " + x.reason);
}

function checkSchedule(c,a) {
  if (scheduled(c,a.date,a.start,a.end,a.resourceId)) return;
  const windows = dayWindows(c,a.date,a.resourceId);
  if(c.resources.find(r=>r.id===a.resourceId)?.weekly&&dayWindows(c,a.date).length){
    check(windows.length,"Campo chiuso in questo giorno della settimana");
    throw Error("Fuori orario di apertura del campo · "+windows.map(w=>w.start+"–"+w.end).join(", "));
  }
  check(windows.length,"Centro chiuso in questo giorno della settimana");
  throw new Error("Fuori orario di apertura del centro · " + windows.map(w => w.start + "–" + w.end).join(", "));
}

function changeClosure(c,u,a,ctx) {
  check(["owner","manager"].includes(u.role), "Solo il titolare o un responsabile può gestire le chiusure");
  const list = c.closures || [];
  if (a.type === "closure.remove") {
    const row = list.find(x => x.id === a.id);
    check(a.id && row && row.until >= ctx.today, "Chiusura assente o già conclusa");
    const {id,from,until,reason} = row;
    if (from < ctx.today) {
      // Reopening now does not erase the history of previous days.
      row.until = new Date(civilDay(ctx.today)-dayMs).toISOString().slice(0,10);
    } else c.closures = list.filter(x => x !== row);
    offerNext(c,ctx);
    return {id,from,until,reason};
  }
  const {from,until} = a;
  check(civilDay(from) <= civilDay(until) && from >= ctx.today, "Seleziona un intervallo valido da oggi in poi");
  const reason = safeText(a.reason,100) || "Chiusura del centro";
  check(!/[\x00-\x1f\x7f]/.test(reason), "Verifica il motivo della chiusura");
  check(!list.some(x => x.from <= until && x.until >= from), "Il periodo si sovrappone a una chiusura già registrata");
  const inside = x => x.date >= from && x.date <= until;
  const count = c.bookings.filter(b => b.status === "confirmed" && inside(b)).length
    + (c.food?.reservations || []).filter(r => ["reserved","seated"].includes(r.status) && inside(r)).length
    + (c.studio || []).filter(i => i.status === "live" && inside(i)).length;
  check(!count || a.reviewedCount === count, "Controlla le prenotazioni e le iniziative presenti prima di confermare la chiusura");
  const row = {id:ctx.id(),from,until,reason};
  c.closures = [...list,row].sort((a,b) => a.from.localeCompare(b.from));
  // Existing bookings, rates, blocks and receipts stay intact.
  for (const w of c.waitlist) {
    if (inside(w) && w.status === "offered") {
      w.status = offered(w,ctx) ? "waiting" : "expired";
      delete w.expiresAt;
    }
  }
  return {...row,count};
}

function conflicts(c, a, ctx, userId = null, omit = null) {
  const closed = closureOn(c,a.date);
  if (closed) return {id:closed.id,name:"Centro chiuso · "+closed.reason,start:"00:00",end:"24:00"};
  if (!scheduled(c,a.date,a.start,a.end,a.resourceId)) return {id:"schedule",name:"Fuori orario di apertura",start:a.start,end:a.end};
  return c.bookings.find(b => live(b) && !omit?.has(b.id) && slotOverlap(c,b,a)) ||
    c.waitlist.find(w => offered(w, ctx) && slotOverlap(c,w,a) && onlineSlot(c,w) &&
      !(userId && w.userId === userId && w.resourceId === a.resourceId && w.start === a.start && w.end === a.end));
}

function publicSlot(b) {
  const {resourceId, date, start, end} = b;
  return {resourceId, date, start, end};
}

function myBooking(b) {
  const {id,userId,status,sport,total,paid,parts,seriesId} = b;
  return {...publicSlot(b),id,userId,status,sport,total,paid,parts,seriesId,
    ...(b.deposit?{deposit:b.deposit}:{}),
    ...(b.networkRedemption?{networkPaid:true}:{}),
    ...(b.extension30?{extension30:{price:b.extension30.price}}:{}),
    ...(validPaymentPlace(b.paymentPlace)?{paymentPlace:b.paymentPlace}:{}),
    cancellationHours:b.cancellationHours??0,lateCancellation:!!b.lateCancellation,
    extras:Object.fromEntries(fields.map(k=>[k,b.extras?.[k]||0])),
    shares:(b.shares||[]).map(({id,index,amount,paid})=>({id,index,amount,paid}))};
}

export function bookView(c, u, ctx) {
  const staff = isStaff(u);
  const bookings = staff ? c.bookings : [];
  if (!staff) {
    // Per calcolare gli orari liberi non servono identificativi, motivi dei
    // blocchi o tracce delle prenotazioni altrui già concluse.
    for (const b of c.bookings) {
      if (live(b) && b.date+b.end > ctx.today+ctx.time) linkedBlocks(b);
      if (!publicField(c,b.resourceId)) continue;
      if (owns(u,b) && b.status !== "block" && b.beforeCancel !== "block") {
        const mine=myBooking(b);
        const offer=extraTime(c,u,b,ctx);
        if(offer)mine.extend30=offer;
        bookings.push(mine);
      }
      else if (live(b) && b.date+b.end > ctx.today+ctx.time) bookings.push({...publicSlot(b),status:"block"});
    }
    for (const w of c.waitlist) {
      if (!offered(w,ctx)||!onlineSlot(c,w)) continue;
      linkedBlocks(w);
      if (!owns(u,w)) bookings.push({...publicSlot(w),status:"block"});
    }
    // Project occupancy only. The player never receives private resource IDs
    // and a shadow block on the whole cannot propagate to another part.
    function linkedBlocks(item) {
      if(!c.fieldGroups?.length)return;
      for(const field of c.resources){
        if(field.public===false||field.id===item.resourceId||!fieldsConflict(c,field.id,item.resourceId))continue;
        bookings.push({...publicSlot(item),resourceId:field.id,status:"block"});
      }
    }
  }
  return {
    bookings,...(staff&&c.fieldGroups?.length?{fieldGroups:c.fieldGroups}:{}),
    cancellationHours:c.cancellationHours??defaultNotice,
    closures: (c.closures || []).filter(x => staff || x.until >= ctx.today)
      .map(({id,from,until,reason}) => ({...(staff ? {id} : {}),from,until,reason})),
    series: staff ? c.series : c.series.filter(s => owns(u,s) && publicField(c,s.resourceId)).map(s=>({
      ...publicSlot(s),id:s.id,userId:s.userId,sport:s.sport,status:s.status,until:s.until,interval:s.interval,total:s.total
    })),
    waitlist: staff ? c.waitlist : c.waitlist.filter(w => owns(u,w) && onlineSlot(c,w)).map(w=>({
      ...publicSlot(w),id:w.id,userId:w.userId,sport:w.sport,status:w.status,expiresAt:w.expiresAt
    })),
    payments: staff ? c.payments : [],
    closings: staff ? c.closings : [],
    points: staff ? c.points : u.id ? {[u.id]: pointBalance(c, u.id)} : {}
  };
}

export function slots(c, u, a, ctx) {
  const r = resource(c, a);
  civilDay(a.date);
  const duration = integer(a.minutes ?? 60, 30, 1440);
  check(duration % 30 === 0, "Durata non valida");
  if (closureOn(c,a.date) || !isStaff(u) && (duration < 60 || duration > 600 || r.public === false || !durationAllowed(c,duration))) return [];
  const free = [];
  for (const window of dayWindows(c,a.date,a.resourceId)) {
    const until = clockMinutes(window.end);
    for (let t = clockMinutes(window.start); t + duration <= until; t += 30) {
      const start = clockLabel(t);
      const item = {resourceId: a.resourceId, date: a.date, start, end: clockLabel(t + duration)};
      if (!isStaff(u) && slotEpoch(a.date, t) <= Date.parse(ctx.now)) continue;
      if (!conflicts(c, item, ctx, u.id)) free.push(start);
    }
  }
  return free;
}

// Read the marker only from a persisted document booking. No request option
// can change the grid used by book, series, players or ordinary staff moves.
const planningEntry=b=>b.originTable==="bookings"&&b.csv?.source==="planning"&&!b.courseId&&!b.seriesId&&
  (b.csv.kind==="csi"&&b.status==="confirmed"||b.csv.kind==="course"&&b.status==="block");

function ensureFree(c, u, item, ctx, omit) {
  checkOpen(c,item.date);
  checkSchedule(c,item);
  const clash = conflicts(c, item, ctx, item.userId, omit);
  if(planningEntry(item)){
    check(!clash,"Campo già occupato in questa fascia.");
    check(!c.waitlist.some(w=>w.status==="waiting"&&slotOverlap(c,w,item)),"È presente una richiesta in lista d’attesa.");
    return;
  }
  if (!clash) return;
  const available = slots(c, u, {...item, minutes: span(item, item.status === "block")}, ctx)
    .sort((a,b) => Math.abs(clockMinutes(a) - clockMinutes(item.start)) - Math.abs(clockMinutes(b) - clockMinutes(item.start)))
    .slice(0, 3);
  const who = isStaff(u) && clash.name ? " (" + clash.name + ")" : "";
  const msg = available.length ? ". Altri orari liberi: " + available.join(", ") : ". Nessun altro orario disponibile";
  throw new Error("Campo occupato il " + item.date.split("-").reverse().join("/") + " dalle " + clash.start +
    " alle " + clash.end + who + msg);
}

function cleanPhone(value, required) {
  const phone = safeText(value, 30);
  check(!required && !phone || /^\+?[0-9 ()-]+$/.test(phone) && /^\d{6,15}$/.test(phone.replace(/\D/g, "")), "Telefono non valido");
  return phone;
}

function split(ctx, total, parts) {
  integer(parts, 1, 30);
  check(parts === 1 || parts <= total, "Numero di quote eccessivo");
  return Array.from({length:parts}, (_, i) => ({
    id:ctx.id(), index:i+1, amount:Math.floor(total / parts) + (i < total % parts ? 1 : 0), paid:0
  }));
}

function notify(c, ctx, b, text, kind) {
  if (!b.userId && !b.whatsapp) return;
  c.notifications.push({
    id:ctx.id(), userId:b.userId || "staff", phone:b.whatsapp ? b.phone : "",
    text, kind, at:ctx.now, bookingId:b.id
  });
}

function label(c, b) {
  const r = c.resources.find(r => r.id === b.resourceId);
  return [c.name, r?.name, b.date.split("-").reverse().join("/"), b.start + "–" + b.end].join(" · ");
}

// Una tariffa storica senza sport si può riutilizzare soltanto nel rinnovo
// di quella serie. La fonte viene riletta dall'archivio, mai dal modulo.
function inheritedPrice(c,u,a) {
  if (!isStaff(u) || a.sport !== "Non indicato" || !a.id) return null;
  const s = c.series.find(s => s.id === a.id && s.status === "active" &&
    (s.originTable === "subscriptions" || s.inheritedSport) && s.custom &&
    s.sport === a.sport && s.resourceId === a.resourceId);
  return s ? integer(s.total) : null;
}

function makeBooking(c, u, a, ctx, block = false, fixed = null) {
  const r = resource(c, a);
  span(a, block);
  const staff = isStaff(u);
  check(staff || !block && slotEpoch(a.date, clockMinutes(a.start)) > Date.parse(ctx.now), "Orario non prenotabile");
  const name = safeText(block ? a.note || a.name : a.name || u.name);
  check(name, block ? "Inserisci il motivo del blocco" : "Inserisci un nome");
  const userId = block ? null : staff ? safeText(a.userId) || null : u.id;
  check(!userId || !["__proto__", "prototype", "constructor", "staff"].includes(userId), "Utente non valido");
  const whatsapp = !block && a.whatsapp === true;
  const phone = block ? "" : cleanPhone(a.phone, !staff || whatsapp);
  const price = block ? {total:0} : fixed != null ? {total:fixed} : quote(c, u, a, ctx);
  check(!a.redeem || price.reward && userId === u.id, "Premio non disponibile per questa prenotazione");
  const parts = block ? 1 : integer(a.parts ?? 1, 1, 30);
  return {
    id:ctx.id(), resourceId:r.id, date:a.date, start:a.start, end:a.end, sport:block ? "" : a.sport,
    name, phone, whatsapp, userId, total:price.total, paid:0, status:block ? "block" : "confirmed",
    extras:extras(block ? {} : a.extras), note:safeText(a.note, 500), createdAt:ctx.now,
    shares:block ? [] : split(ctx, price.total, parts), parts,
    // La soglia resta quella mostrata alla prenotazione, anche se il gestore la modifica.
    ...(!block ? {cancellationHours:c.cancellationHours??defaultNotice,paymentPlace:paymentPlace(c),
      ...(paymentRules(c).deposit?{deposit:Math.min(paymentRules(c).deposit,price.total)}:{})} : {}),
    custom:!!(staff && a.total != null && !block), reward:price.reward || 0,
    ...(fixed != null ? {inheritedSport:true} : {})
  };
}

function accept(c, b, ctx) {
  if (b.reward) c.points[b.userId] = pointBalance(c, b.userId) - 10;
  c.bookings.push(b);
  for (const w of c.waitlist) {
    if (w.userId && w.userId === b.userId && overlaps(w, b) && ["waiting","offered"].includes(w.status)) {
      w.status = "booked";
    }
  }
  if (b.status === "confirmed" && !b.seriesId) notify(c, ctx, b, "Prenotazione confermata · " + label(c,b), "confirmation");
  return {id:b.id,total:b.total};
}

function inFuture(a, ctx) {
  return slotEpoch(a.date, civilMinutes(a.start)) > Date.parse(ctx.now);
}

// Il termine di una sessione va verificato da Stripe, mai dedotto dal solo orologio.
function checkCheckout(c, b, part = null, ref = null) {
  check(!c.checkouts?.some(x => x.status === "open" && x.bookingId === b.id && x.id !== ref &&
    (x.part == null || part == null || x.part === part)), "Pagamento online in corso, attendi la conferma o la scadenza");
}

// A transient in-app offer, derived from the current revision. Never enqueue
// a reminder or send the booking (or its participants) to an external channel.
export function extraTime(c,u,b,ctx){
  if(c.allowExtraTime!==true||u?.role!=="player"||!b||!owns(u,b)||b.date!==ctx.today||
    b.status!=="confirmed"||b.paused||b.noShowAt||b.noShow||b.deletedAt||b.refunded||
    b.extension30||b.originTable||b.courseId||b.bgtFixture||b.bgtSync||b.networkRedemption||
    !b.shares?.length||b.shares.length>=30||!Number.isSafeInteger(b.total)||!Number.isSafeInteger(b.paid)||
    b.paid<0||b.paid>b.total||!scheduled(c,b.date,b.start,b.end,b.resourceId))return null;
  const finish=civilMinutes(b.end),start=civilMinutes(b.start);
  const left=slotEpoch(b.date,finish)-Date.parse(ctx.now);
  if(!(left>0&&left<=10*minMs)||finish+30>1440||finish+30-start>600||finish-start<60||
    !durationAllowed(c,finish+30-start)||slotEpoch(b.date,finish+30)-slotEpoch(b.date,finish)!==30*minMs)return null;
  const r=c.resources.find(r=>r.id===b.resourceId&&r.active&&r.public!==false&&r.sports.includes(b.sport));
  if(!r||!Number.isSafeInteger(r.rates[b.sport])||
    c.checkouts?.some(x=>x.status==="open"&&x.bookingId===b.id)||
    c.payments.some(p=>p.bookingId===b.id&&(p.refundOf||p.amount<0))||
    c.games?.some(g=>g.bookingId===b.id&&!g.cancelled)||
    c.passes?.some(p=>p.uses?.some(x=>x.bookingId===b.id)))return null;
  const end=clockLabel(finish+30),tail={date:b.date,start:b.end,end,resourceId:r.id};
  if(!scheduled(c,b.date,b.start,end,r.id)||conflicts(c,tail,ctx))return null;
  const price=fieldPrice(r,b.sport,b.date,b.end,end);
  if(!Number.isSafeInteger(price)||price<1||b.total+price>10_000_000)return null;
  return {start:b.end,end,price,total:b.total+price};
}

function extend(c,u,a,ctx){
  const b=c.bookings.find(item=>item.id===a.id);
  const offer=extraTime(c,u,b,ctx);
  check(offer,"Prolungamento non più disponibile. Controlla l’agenda.");
  check(a.confirmed===true&&a.expectedEnd===offer.end&&a.expectedPrice===offer.price&&a.expectedTotal===offer.total,
    "Controlla prezzo e nuovo orario prima di confermare.");
  // Keep the original shares and allocations intact. A supplement is not a
  // second booking, a second loyalty award or a charge on any payment method.
  if(b.total>0&&b.paid===b.total)b.rewardAlreadyUsed=true;
  if(b.shares.length===1)b.shares[0].amount+=offer.price;
  else b.shares.push({id:ctx.id(),index:b.shares.length+1,amount:offer.price,paid:0});
  b.parts=b.shares.length;
  b.extension30={at:ctx.now,start:offer.start,end:offer.end,price:offer.price};
  b.end=offer.end;
  b.total=offer.total;
  b.updatedAt=ctx.now;
  return {id:b.id,end:b.end,total:b.total,price:offer.price};
}

const arrived=(c,b)=>c.visits?.some(v=>v.checkedAt&&v.bookingId===b.id&&v.date===b.date&&v.start===b.start&&v.resourceId===b.resourceId);
function editable(b){
  check(!b.networkRedemption,"Gestisci prima lo storno del carnet multicentro.");
}
function manual(b){
  if(b.bgtSync)b.bgtSync={...b.bgtSync,manual:true};
}
function cancelOne(c, b, ctx, reason, paused = false, customer = false) {
  editable(b);
  checkCheckout(c, b);
  check(live(b) && !b.paid, "Una prenotazione già annullata o incassata non può essere disdetta");
  check(!arrived(c,b),"Risulta già un ingresso verificato.");
  check(!b.noShowAt, "Prima rimuovi la segnalazione di assenza");
  if(customer) {
    check(b.status==="confirmed"&&inFuture(b,ctx),"Puoi registrare una richiesta di disdetta del cliente solo prima dell’inizio");
    b.customerCancellation=true;
    b.lateCancellation=isLate(b,ctx.now);
  }
  manual(b);
  b.beforeCancel = b.status;
  b.status = "cancelled";
  b.paused = paused;
  b.cancelledAt = ctx.now;
  b.reason = reason;
  if (b.reward) c.points[b.userId] = pointBalance(c, b.userId) + 10;
  if (!paused) notify(c, ctx, b, (b.lateCancellation?"Disdetta tardiva registrata · ":"Prenotazione annullata · ") + label(c,b), "cancel");
}

function restoreOne(c, u, b, ctx) {
  editable(b);
  check(b.status === "cancelled", "Prenotazione già attiva");
  resource(c, b);
  const updated = {...b, status:b.beforeCancel || "confirmed"};
  ensureFree(c, u, updated, ctx);
  if (b.reward) {
    check(pointBalance(c, b.userId) >= 10, "Punti insufficienti per il ripristino");
    c.points[b.userId] -= 10;
  }
  manual(b);
  b.status = updated.status;
  b.updatedAt = ctx.now;
  if (!b.paused) notify(c, ctx, b, "Prenotazione ripristinata · " + label(c,b), "restore");
  for (const k of ["beforeCancel","paused","reason","cancelledAt","remindedAt","customerCancellation","lateCancellation"]) delete b[k];
}

function move(c, u, a, b, ctx) {
  check(live(b), "Prima ripristina la prenotazione");
  const delta = civilDay(a.date) - civilDay(b.date);
  const original = b.date;
  const batch = b.seriesId && a.scope === "future";
  const list = batch ? c.bookings.filter(x => x.seriesId === b.seriesId && x.date >= b.date && live(x)) : [b];
  const omit = new Set(list.map(x => x.id));
  check(new Set(list.map(x => x.date)).size === list.length, "Spostamento impossibile. Più eventi nella stessa data");
  const next = list.map(x => {
    editable(x);
    checkCheckout(c, x);
    check(!arrived(c,x),"Risulta già un ingresso verificato.");
    check(!x.noShowAt,"Prima rimuovi la segnalazione di assenza");
    const planning=planningEntry(x);
    const keepSport = batch && a.sport === "Non indicato" && b.sport === "Non indicato";
    const item = {...x, resourceId:a.resourceId ?? x.resourceId,
      date:new Date(civilDay(x.date) + delta).toISOString().slice(0,10),
      start:a.start, end:a.end, sport:x.status === "block" ? (planning?x.sport:"") : keepSport ? x.sport : a.sport ?? x.sport};
    const court=resource(c, item);
    const duration = planning ? civilMinutes(item.end)-civilMinutes(item.start) : span(item, x.status === "block");
    if(planning){
      check(duration>0,"Controlla inizio e fine nello stesso giorno.");
      check(court.sports?.includes(item.sport),"Sport non disponibile su questo campo.");
    }
    ensureFree(c, u, item, ctx, omit);
    if (item.status === "confirmed") {
      // Solo un documento importato può mantenere lo sport sconosciuto.
      // Il totale storico non si ricalcola da una tariffa corrente.
      const imported = x.originTable === "bookings";
      const unspecified = (imported || x.inheritedSport) && x.sport === "Non indicato" && item.sport === x.sport;
      const rate = unspecified || planning ? null : quote(c, u, {...item, total:undefined}, ctx);
      const recalculate = !imported && !x.custom && !x.paid &&
        (duration !== span(x) || x.resourceId !== item.resourceId || item.sport !== x.sport ||
         c.resources.some(r=>r.id===item.resourceId&&r.weekly)&&(x.date!==item.date||x.start!==item.start));
      const newTotal = a.total == null ? (recalculate ? rate.total - (x.reward || 0) : x.total) : integer(a.total);
      if (newTotal !== x.total) {
        check(!x.paid && newTotal >= 0, "Non puoi cambiare il prezzo dopo un incasso o sotto zero");
        item.total = newTotal;
        if(item.deposit)item.deposit=Math.min(newTotal,item.deposit);
        item.shares = split(ctx, newTotal, x.parts || 1);
      }
      if (imported || a.total != null) item.custom = true;
    }
    delete item.remindedAt;
    return item;
  });
  next.forEach((v, i) => {
    delete list[i].remindedAt;
    Object.assign(list[i], v, {updatedAt:ctx.now});
    manual(list[i]);
    if (!batch) notify(c, ctx, v, "Prenotazione spostata · " + label(c,v), "move");
  });
  if (batch) {
    const s = c.series.find(s => s.id === b.seriesId);
    if (s) {
      Object.assign(s, {resourceId:b.resourceId, start:b.start, end:b.end, sport:b.sport, total:b.total});
      if (original === s.date) s.date = b.date;
      if (b.custom) s.custom = true;
      if (delta) {
        const shift = d => new Date(civilDay(d) + delta).toISOString().slice(0,10);
        s.until = shift(s.until);
        s.skip = (s.skip || []).map(d => d>=original ? shift(d) : d);
        s.cadenceFrom = b.date;
      }
      notify(c, ctx, b, "Serie aggiornata da " + label(c,b), "move");
    }
  }
  offerNext(c, ctx);
  return {id:b.id,count:list.length};
}

function plan(c, u, a, ctx, fixed = null) {
  check(!a.redeem, "Usa il premio su una singola prenotazione");
  if (fixed != null) {
    resource(c,a);
    span(a);
  }
  const interval = a.interval ?? 7;
  check([7,14].includes(interval), "Frequenza non valida");
  const dates = rangeDays(a.date, a.until, interval);
  const skip = a.skip || [];
  check(Array.isArray(skip) && skip.length <= 60 && skip.every(d => typeof d === "string"), "Eccezioni non valide");
  const rows = dates.map(date => {
    const day = {...a, date};
    const price = fixed != null ? {total:fixed} : priceFor(c,u,day,ctx);
    let status = "available";
    if (skip.includes(date)) status = "skipped";
    else if (!isStaff(u) && !inFuture(day,ctx) || conflicts(c,day,ctx,isStaff(u) ? a.userId : u.id)) status = "conflict";
    const alternatives = status === "conflict" ? slots(c,u,{...day,minutes:span(day)},ctx).sort((a,b) =>
      Math.abs(clockMinutes(a)-clockMinutes(day.start)) - Math.abs(clockMinutes(b)-clockMinutes(day.start))).slice(0,3) : [];
    const x = isStaff(u) && status === "conflict" ? conflicts(c,day,ctx,a.userId) : null;
    const conflict = x ? {id:x.id, name:x.name || "In opzione", start:x.start, end:x.end} : null;
    return {date, status, alternatives, total:price.total, conflict};
  });
  const selected = rows.filter(r => r.status === "available");
  return {rows, count:selected.length, total:selected.reduce((sum,r) => sum + r.total, 0)};
}

function saveSeries(c, u, a, ctx, request = null, fixed = null) {
  const preview = plan(c, u, a, ctx, fixed);
  const collisions = preview.rows.filter(r => r.status === "conflict");
  check(!collisions.length || a.allowConflicts === true, "Conflitti nella serie: " + collisions.map(r=>r.date).join(", "));
  check(preview.count, "Nessuna data disponibile");
  const candidate = makeBooking(c, u, {...a, date:preview.rows.find(r => r.status === "available").date}, ctx, false, fixed);
  const {resourceId, name, phone, whatsapp, userId, sport, start, end, total, custom, extras, note, parts} = candidate;
  const s = {
    id:request?.id ?? ctx.id(), resourceId, name, phone, whatsapp, userId, sport, date:a.date, start, end,
    cancellationHours:request ? request.cancellationHours??0 : candidate.cancellationHours,
    until:a.until || a.date, interval:a.interval ?? 7, total, custom, extras, note, parts,
    createdAt:request?.createdAt || ctx.now, status:isStaff(u) ? "active" : "pending",
    skip:preview.rows.filter(r => r.status !== "available").map(r => r.date),
    ...(fixed != null ? {inheritedSport:true} : {})
  };
  if (s.status === "active") {
    const list = preview.rows.filter(r => r.status === "available").map(r => ({
      ...makeBooking(c, u, {...a, date:r.date}, ctx, false, fixed), seriesId:s.id, cancellationHours:s.cancellationHours
    }));
    for (const b of list) accept(c, b, ctx);
    notify(c, ctx, s, "Abbonamento confermato · " + label(c, s) + " · " + preview.count + " date", "series");
  } else {
    notify(c, ctx, {userId:"staff",id:s.id}, "Richiesta abbonamento · " + label(c,s), "series");
  }
  if (request) Object.assign(request, s);
  else c.series.push(s);
  return {id:s.id,status:s.status,count:preview.count};
}

function changeSeries(c, u, a, ctx) {
  const s = c.series.find(s => s.id === a.id);
  check(s && (isStaff(u) || owns(u,s)), "Abbonamento non trovato");
  if (a.type === "approveSeries" || a.type === "rejectSeries") {
    check(isStaff(u) && s.status === "pending", "Richiesta non disponibile");
    if (a.type === "rejectSeries") {
      s.status = "rejected";
      notify(c, ctx, s, "Richiesta di abbonamento non accolta · " + label(c,s), "series");
      return {id:s.id,status:s.status};
    }
    check(!a.skip || Array.isArray(a.skip), "Eccezioni non valide");
    const skip = [...new Set([...s.skip, ...(a.skip || [])])];
    return saveSeries(c, u, {...s, skip, total:s.custom ? s.total : undefined, allowConflicts:a.allowConflicts}, ctx, s);
  }
  check(s.status === "active", "Abbonamento non attivo");
  if (a.type === "renewSeries") {
    const first = civilDay(s.cadenceFrom || s.date);
    const days = Math.floor((civilDay(s.until) - first) / (s.interval * dayMs)) + 1;
    const date = new Date(first + days * s.interval * dayMs).toISOString().slice(0,10);
    check(a.until, "Specifica la data di fine");
    return saveSeries(c,u,{...s, date, until:a.until, total:s.custom ? s.total : undefined,
      skip:a.skip, allowConflicts:a.allowConflicts},ctx,null,inheritedPrice(c,u,s));
  }
  check(isStaff(u), "Solo lo staff può sospendere o riprendere un abbonamento");
  const from = a.from || ctx.today;
  const until = a.until || s.until;
  check(civilDay(from) <= civilDay(until), "Intervallo non valido");
  const pause = a.type === "pauseSeries";
  const list = c.bookings.filter(b => b.seriesId === s.id && b.date >= from && b.date <= until &&
    (pause ? live(b) && !b.paid : b.status === "cancelled" && b.paused));
  check(list.length, "Nessuna data modificabile");
  list.forEach(editable);
  if (pause) {
    check(list.every(b=>!b.noShowAt),"Prima rimuovi le segnalazioni di assenza nelle date selezionate");
    list.forEach(b => checkCheckout(c, b));
    const reason = safeText(a.reason || "Sospensione abbonamento", 200);
    list.forEach(b => cancelOne(c,b,ctx,reason,true));
    offerNext(c,ctx);
  } else {
    const checked = [];
    for (const b of list) {
      resource(c,b);
      ensureFree(c,u,b,ctx);
      check(!checked.some(x => slotOverlap(c,x,b)), "Sovrapposizioni fra le date da ripristinare");
      checked.push(b);
    }
    list.forEach(b => restoreOne(c,u,b,ctx));
  }
  notify(c,ctx,s,(pause ? "Sospensione" : "Ripresa") + " abbonamento · " + c.name + " · " + list.length + " date", "series");
  return {id:s.id,count:list.length};
}

function offerNext(c, ctx) {
  for (const w of c.waitlist) {
    if (w.status === "offered" && !offered(w,ctx)) w.status = "expired";
    if (w.status === "offered" && (closureOn(c,w.date) || !onlineSlot(c,w))) {
      w.status = "waiting";
      delete w.expiresAt;
    }
    if (w.status !== "waiting") continue;
    if (!inFuture(w, ctx)) {
      w.status = "expired";
      continue;
    }
    if (!onlineSlot(c,w) || conflicts(c,w,ctx) || !c.resources.some(r => r.id === w.resourceId && r.active !== false)) continue;
    w.status = "offered";
    w.expiresAt = new Date(Math.min(Date.parse(ctx.now) + 10 * minMs, slotEpoch(w.date, clockMinutes(w.start)))).toISOString();
    notify(c,ctx,w,"Si è liberato un campo · " + label(c,w) + " · Hai fino a 10 minuti per prenotare", "offer");
  }
}

function wait(c,u,a,ctx) {
  const r = resource(c,a);
  checkOnline(c,r,span(a));
  checkOpen(c,a.date);
  checkSchedule(c,a);
  check(inFuture(a,ctx), "Scegli un orario futuro");
  check(conflicts(c,a,ctx), "Il campo è già libero, puoi prenotarlo");
  check(!c.waitlist.some(w => owns(u,w) && overlaps(w,a) && (offered(w,ctx) || w.status === "waiting")), "Sei già in lista");
  const w = {
    id:ctx.id(), userId:u.id, resourceId:a.resourceId, date:a.date, start:a.start, end:a.end,
    sport:r.sports.includes(a.sport)?a.sport:r.sports[0],
    status:"waiting", createdAt:ctx.now, whatsapp:a.whatsapp === true, phone:cleanPhone(a.phone, a.whatsapp === true)
  };
  c.waitlist.push(w);
  return {id:w.id};
}

function tick(c, ctx) {
  const before = c.notifications.length;
  offerNext(c,ctx);
  for (const b of c.bookings) {
    if (b.status !== "confirmed" || b.remindedAt || closureOn(c,b.date) || !(b.userId || b.whatsapp)) continue;
    const start = slotEpoch(b.date, civilMinutes(b.start));
    const delta = start - Date.parse(ctx.now);
    if (delta <= 0 || delta > dayMs) continue;
    // Un cliente last minute ha appena ricevuto la conferma o la variazione.
    if (!b.seriesId && Date.parse(b.updatedAt || b.createdAt) >= start - dayMs) continue;
    notify(c,ctx,b,"Promemoria della tua prenotazione · " + label(c,b),"reminder");
    b.remindedAt = ctx.now;
  }
  return {count:c.notifications.length-before};
}

function recordPayment(c,u,b,a,ctx) {
  const online = a.method === "online";
  check(online ? u.role === "system" : isStaff(u) && ["cash","card"].includes(a.method), "Metodo di pagamento non consentito");
  const ref = online ? safeText(a.ref, 255) : "";
  if (online) {
    check(ref, "Riferimento pagamento mancante");
    const prior = c.payments.find(p => p.ref === ref);
    if (prior) {
      check(prior.bookingId === b.id && prior.amount === a.amount && prior.part === (a.part ?? null), "Riferimento già utilizzato");
      return {id:prior.id,duplicate:true};
    }
  }
  check(b.status === "confirmed", "Prenotazione non incassabile");
  checkCheckout(c, b, a.part, online ? ref : null);
  let remainder = integer(a.amount, 1, b.total - b.paid);
  const shares = b.shares?.length ? b.shares : [{...split(ctx, b.total, 1)[0], paid:b.paid}];
  const targets = a.part == null ? shares : shares.filter(s => s.index === a.part);
  check(targets.length && remainder <= targets.reduce((n,s) => n + s.amount - s.paid, 0), "Importo superiore al saldo della quota");
  const allocations=[];
  const deposit=depositDue(b);
  for (const share of targets) {
    const amount = Math.min(share.amount - share.paid, remainder);
    if(amount)allocations.push({index:share.index,amount});
    share.paid += amount;
    remainder -= amount;
    if (!remainder) break;
  }
  b.shares = shares;
  b.paid += a.amount;
  const payment = {
    id:ctx.id(), bookingId:b.id, amount:a.amount, method:a.method, part:a.part ?? null, at:ctx.now, date:ctx.today,
    actor:u.name || u.id, ref,allocations,...(deposit?{deposit:Math.min(deposit,a.amount)}:{}),
    ...(online&&u.id==="practice-terminal"&&practiceId(c.id)?{simulated:true}:{})
  };
  c.payments.push(payment);
  if (b.paid === b.total && b.userId) {
    if(!b.rewardAlreadyUsed)c.points[b.userId] = pointBalance(c, b.userId) + 1;
    delete b.rewardAlreadyUsed;
  }
  return {id:payment.id,paid:b.paid};
}

function payBatch(c,u,a,ctx) {
  check(isStaff(u) && ["cash","card"].includes(a.method), "Incasso non consentito");
  check(Array.isArray(a.ids) && a.ids.length && a.ids.length <= 200 && a.ids.length === new Set(a.ids).size, "Controlla le date selezionate");
  const list = a.ids.map(id => c.bookings.find(b => b.id === id));
  check(list.every(b => b?.status === "confirmed" && b.total > b.paid), "Una o più date non sono incassabili");
  list.forEach(b => checkCheckout(c,b));
  const total = list.reduce((sum,b) => sum + b.total - b.paid, 0);
  list.forEach(b => recordPayment(c,u,b,{method:a.method, amount:b.total - b.paid},ctx));
  return {count:list.length,total};
}

function close(c,u,a,ctx) {
  check(isStaff(u), "Solo lo staff può chiudere la cassa");
  const open = c.payments.filter(p => !p.closingId);
  check(open.length, "Nessun movimento da chiudere");
  const closing = {
    id:ctx.id(), date:ctx.today, at:ctx.now, actor:u.name || u.id, note:safeText(a.note, 500),
    counted:integer(a.counted,0,1e10), cash:0, card:0, online:0
  };
  for (const p of open) {
    closing[p.method] += p.amount;
    p.closingId = closing.id;
  }
  closing.difference = closing.counted - closing.cash;
  c.closings.push(closing);
  return closing;
}

export function bookAction(c, u, a, ctx) {
  check(u?.id || u?.role === "system", "Accedi per continuare");
  const staff = isStaff(u);
  // Un modulo già aperto può sopravvivere all'aggiornamento della revisione.
  if(["book","series","seriesPreview"].includes(a.type)&&a.expectedNotice!==undefined) {
    check(a.expectedNotice===(c.cancellationHours??defaultNotice),"Il preavviso di disdetta è cambiato. Riapri la prenotazione e verifica le condizioni.");
  }
  if(["book","series","seriesPreview"].includes(a.type)&&a.expectedPayment!==undefined){
    check(a.expectedPayment===JSON.stringify([paymentPlace(c),paymentRules(c)]),"Le condizioni di pagamento sono cambiate. Ricontrolla la prenotazione.");
  }
  switch(a.type) {
  case "tick":
    check(u.role === "system", "Operazione riservata");
    return tick(c,ctx);
  case "share": {
    check(typeof a.code === "string" && a.code, "Quota non trovata");
    const b = c.bookings.find(b => b.status === "confirmed" && b.shares?.some(s => s.id === a.code));
    check(b && !b.originTable && (staff || publicField(c,b.resourceId)), "Quota non trovata");
    return {...publicSlot(b), sport:b.sport, paymentPlace:validPaymentPlace(b.paymentPlace)?b.paymentPlace:paymentPlace(c), share:b.shares.find(s => s.id === a.code)};
  }
  case "schedule":
    check(["owner","manager"].includes(u.role),"Solo il titolare o un responsabile può gestire gli orari");
    check(Array.isArray(a.schedule),"Imposta gli orari settimanali del centro");
    c.schedule = normalizeSchedule(a.schedule);
    offerNext(c,ctx);
    return {};
  case "cancellationPolicy":
    check(["owner","manager"].includes(u.role),"Solo la direzione può impostare il preavviso");
    check(Number.isSafeInteger(a.hours)&&a.hours>=0&&a.hours<=maxNotice,"Inserisci da 0 a "+maxNotice+" ore intere");
    c.cancellationHours=a.hours;
    return {hours:a.hours};
  case "noShow": {
    check(["owner","manager"].includes(u.role),"Solo la direzione può registrare un’assenza");
    const b=c.bookings.find(b=>b.id===a.id);
    check(b?.status==="confirmed"&&!b.paused,"Seleziona una prenotazione attiva");
    check(!inFuture(b,ctx),"L’assenza si può registrare solo a partire dall’orario di inizio");
    check(typeof a.absent==="boolean"&&a.absent!==!!b.noShowAt,"Presenza già aggiornata");
    check(!a.absent||!arrived(c,b),"Risulta già un ingresso verificato.");
    if(a.absent)b.noShowAt=ctx.now;
    else delete b.noShowAt;
    return {id:b.id};
  }
  case "closure.add": case "closure.remove":return changeClosure(c,u,a,ctx);
  case "close":return close(c,u,a,ctx);
  case "payBatch":return payBatch(c,u,a,ctx);
  case "wait":return wait(c,u,a,ctx);
  case "leaveWait": {
    const w = c.waitlist.find(w => w.id === a.id && (staff || owns(u,w)));
    check(w && ["waiting","offered"].includes(w.status), "Richiesta non trovata");
    w.status = "left";
    offerNext(c,ctx);
    return {id:w.id};
  }
  case "seriesPreview":return plan(c,u,a,ctx,inheritedPrice(c,u,a));
  case "series":return saveSeries(c,u,a,ctx);
  case "approveSeries": case "rejectSeries": case "pauseSeries": case "resumeSeries": case "renewSeries":
    return changeSeries(c,u,a,ctx);
  case "book": case "block": {
    check(staff || a.type === "book", "Solo lo staff può creare un blocco");
    const b = makeBooking(c,u,a,ctx,a.type === "block");
    // Compare the exact amount, including extras and redeemed points, before
    // touching the waiting list, balance or booking. Only the server sets it.
    if(!staff && a.expectedTotal!==undefined && a.expectedTotal!==b.total)
      throw Object.assign(new Error("Il totale è cambiato. Controlla il nuovo riepilogo."),{code:"TOTAL_CHANGED"});
    offerNext(c,ctx);
    ensureFree(c,u,b,ctx);
    return accept(c,b,ctx);
  }
  case "extend30":return extend(c,u,a,ctx);
  case "practicePay": {
    check(practiceId(c.id)&&u.role==="player","Pagamento disponibile solo in prova.");
    const b=c.bookings.find(item=>item.id===a.id&&item.status==="confirmed"&&item.userId===u.id&&!item.courseId);
    check(b&&publicField(c,b.resourceId),"Prenotazione non disponibile.");
    const amount=a.deposit===true?depositDue(b):b.total-b.paid;
    check(amount>0&&a.expectedAmount===amount,"Saldo già aggiornato.");
    return recordPayment(c,{role:"system",id:"practice-terminal",name:"Prova online"},b,
      {method:"online",amount,ref:"practice-"+ctx.id()},ctx);
  }
  case "refund": case "pay": case "move": case "cancel": case "restore": {
    const b = c.bookings.find(b => b.id === a.id);
    check(b && (staff || u.role === "system" || publicField(c,b.resourceId)), "Prenotazione non trovata");
    check(!b.courseId,"Gestisci la lezione da Corsi.");
    if (a.type === "refund") {
      editable(b);
      checkCheckout(c,b);
      return refundBooking(c,u,b,a,ctx);
    }
    if (a.type === "pay") return recordPayment(c,u,b,a,ctx);
    if (a.type === "cancel") {
      check(staff || owns(u,b) && inFuture(b,ctx) && b.status === "confirmed", "Disdetta non consentita");
      cancelOne(c,b,ctx,safeText(a.reason,200),false,!staff||a.customerRequest===true);
      offerNext(c,ctx);
    } else {
      check(staff, "Operazione riservata allo staff");
      if (a.type === "move") return move(c,u,a,b,ctx);
      restoreOne(c,u,b,ctx);
    }
    return {id:b.id};
  }
  default:throw new Error("Operazione non riconosciuta");
  }
}

