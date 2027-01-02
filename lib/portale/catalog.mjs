import {paymentPlace,paymentRules} from "../../public/centri/payment-place.mjs";
import {dayWindows} from "../../public/centri/schedule.mjs";
import { actor, context } from "../centri/hub.mjs";
import { closureOn, bookAction, quote, slots } from "../centri/book.mjs";
import { gamesView } from "../centri/games.mjs";

// La pubblicazione nel portale è esplicita, anche per le sedi già elencate.
import { sedi } from "./centri.mjs";
import { published,localClub } from "./venues.mjs";
const addDays = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const clock = n => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");

export class PortalInputError extends Error {}

function validDay(day, today, limit) {
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && day >= today && day <= limit && Number.isFinite(Date.parse(day)) && addDays(day, 0) === day;
}

// Più chiusure consecutive formano una singola pausa. Nessun motivo è pubblico qui.
function lastClosedDay(c, day) {
  let until = null;
  // Skip both continuous date closures and the usual weekly days off.
  for(let i=0;i<380;i++){
    const range=closureOn(c,day);
    if(!range&&dayWindows(c,day).length)break;
    until=range?.until||day;
    day=addDays(until,1);
  }
  return until;
}

function fieldOptions(c, player, field, date, minutes, ctx) {
  const { id, name, indoor, sports } = field;
  const options = [], promos = [];
  for (const start of slots(c, player, { resourceId: id, date, minutes }, ctx)) {
    const [hour, minute] = start.split(":").map(Number);
    const end = clock(hour * 60 + minute + minutes);
    for (const sport of sports) {
      const { total, standard } = quote(c, player, { resourceId: id, sport, date, start, end }, ctx);
      if (total < standard) promos.push({ sport, start, standard });
      options.push({ sport, start, end, total });
    }
  }
  return { id, name, indoor: Boolean(indoor), sports: [...sports], options, promos };
}

export async function readCatalog(store, day, minutes = 60, ctx = context()) {
  const { today, time } = ctx;
  const limit = addDays(today, 365);
  if (day != null && !validDay(day, today, limit)) {
    throw new PortalInputError("Scegli una data da oggi ai prossimi 365 giorni.");
  }
  if (minutes !== 60 && minutes !== 90) throw new PortalInputError("Scegli una durata di 60 o 90 minuti.");

  // L'elenco delle sedi ammesse viene dal server, mai dai parametri del visitatore.
  const venues = [];
  const first = today;
  const choices=store.all?(await store.all()).filter(published):[...sedi];
  choices.sort?.((a,b)=>Number(b.id===localClub)-Number(a.id===localClub));
  for (const {id} of choices) {
    const c = (await store.load(id))?.data;
    if (!published(c) || c.id !== id) continue;
    venues.push(c);
  }
  const openings = venues.map(c => {
    const room=dayWindows(c,today).some(({start,end})=>{
      const after=clock(Number(end.slice(0,2))*60+Number(end.slice(3))-minutes);
      return after>=start&&after>time;
    });
    const check=room?today:addDays(today,1);
    const end=lastClosedDay(c,check);
    return end?addDays(end,1):check;
  });
  const opening = openings.sort()[0] || first;
  const date = day ?? (opening <= limit ? opening : first);
  const items = venues.map(original => {
    // Advance expiring holds on a disposable projection. No changes are persisted.
    const c = {...original, bookings:original.bookings.map(b=>({...b,remindedAt:true})),
      waitlist:(original.waitlist||[]).map(w=>({...w})), notifications:[]};
    bookAction(c,{role:"system"},{type:"tick"},{...ctx,id:()=>"temporary"});
    const player = actor(c, null, true);
    const until = lastClosedDay(c, date);
    const fields = c.resources
      .filter(r => r.active && r.public !== false && r.sports.length)
      .map(r => fieldOptions(c, player, r, date, minutes, ctx));
    const games = gamesView(c, player, ctx).games
      .filter(g => !g.closed && !g.paused && g.remaining > 0)
      .map(({ id, date, start, end, sport, level, remaining, field }) =>
        ({ id, date, start, end, sport, level, remaining, field }));
    const { id, name, city, address } = c;
    return { id, name, city, address, paymentPlace:paymentPlace(c), paymentRules:paymentRules(c), until, reopens: until ? addDays(until, 1) : null,
      closedUntil: lastClosedDay(c, today), fields, games };
  });
  const closedUntil = items.length && items.every(v => v.closedUntil)
    ? items.map(v => v.closedUntil).sort()[0] : null;
  return { today, date, minutes, closedUntil, venues: items };
}

