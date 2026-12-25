import {gameAction,gamesView} from "./games.mjs";

const levels=["Principiante","Intermedio","Avanzato","Tutti i livelli"];
const requireValue=(ok,msg="Operazione non consentita.")=>{if(!ok)throw Error(msg)};
const signed=u=>!!u?.id&&!u.id.startsWith("ospite-");
const manager=(c,u)=>signed(u)&&c.members?.some(m=>m.id===u.id&&["owner","manager"].includes(m.role));
const roles=sport=>/calc|futsal|soccer|football/i.test(sport)?["Portiere","Difensore","Centrocampista","Attaccante","Jolly"]:
  /padel|tennis|pickleball|badminton/i.test(sport)?["Destra","Sinistra","Jolly"]:
  /pallavolo|volley/i.test(sport)?["Palleggiatore","Schiacciatore","Libero","Opposto","Centrale","Jolly"]:
  /basket|pallacanestro/i.test(sport)?["Playmaker","Guardia","Ala","Centro","Jolly"]:["Giocatore","Jolly"];
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
const hour=t=>typeof t==="string"&&/^(?:09|1\d|2[0-2]):[0-5]\d$|^23:00$/.test(t);
const add=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
const validDay=(d,ctx)=>typeof d==="string"&&/^\d{4}-\d\d-\d\d$/.test(d)&&d>=ctx.today&&d<=add(ctx.today,30)&&Number.isFinite(Date.parse(d))&&add(d,0)===d;
const closed=(c,date)=>c.closures?.some(s=>s.from<=date&&s.until>=date);
const sports=c=>[...new Set(c.resources.filter(r=>r.active&&r.public!==false).flatMap(r=>r.sports))].sort();
const open=g=>g&&!g.cancelled&&!g.closed&&!g.paused&&g.remaining>0;
const compatible=(o,g)=>o.sport===g.sport&&o.date===g.date&&o.start<=g.start&&o.end>=g.end&&
  (o.level==="Tutti i livelli"||g.level==="Tutti i livelli"||g.level===o.level);
const overlaps=(x,g)=>x.date===g.date&&x.start<g.end&&x.end>g.start;
function occupied(c,g,uid){
  if(c.bookings.some(b=>b.userId===uid&&b.status==="confirmed"&&overlaps(b,g)))return true;
  if(c.games?.some(t=>!t.cancelled&&overlaps(t,g)&&t.players.some(p=>p.uid===uid)))return true;
  return !!c.matches?.some(t=>t.players.some(p=>p.uid===uid&&p.answer==="yes")&&
    c.bookings.some(b=>b.id===t.bookingId&&b.status==="confirmed"&&overlaps(b,g)));
}
function candidates(c,db,g){
  const wanted=c.games.find(x=>x.id===g.id)?.roles||[];
  const invitations=new Map(db.invites.filter(i=>i.gameId===g.id).map(i=>[i.offerId,i]));
  return db.offers.filter(o=>compatible(o,g)&&(!wanted.length||wanted.includes(o.role))&&
      !occupied(c,g,o.uid)&&!invitations.get(o.id)?.declined)
    .map(({id,role,level,name})=>({id,role,level,name,invited:invitations.has(id)}));
}
function current(c,ctx){
  const db=c.stasera||{offers:[],invites:[]};
  const offers=db.offers.filter(o=>o.date+o.end>ctx.today+ctx.time);
  const known=new Set(offers.map(o=>o.id));
  const live=new Set((c.games||[]).filter(g=>!g.cancelled&&g.date+g.start>ctx.today+ctx.time).map(g=>g.id));
  return {offers,invites:db.invites.filter(i=>live.has(i.gameId)&&known.has(i.offerId))};
}
export function pruneStasera(c,ctx){
  if(!c.stasera)return;
  c.stasera=current(c,ctx);
  if(!c.stasera.offers.length)delete c.stasera;
}
function notice(c,ctx,uid,g,text){
  (c.notifications??=[]).push({kind:"stasera",userId:uid,id:ctx.id(),at:ctx.now,
    text:g.sport+" · "+g.date.split("-").reverse().join("/")+" alle "+g.start+" · "+text});
}
export function staseraView(c,u,ctx){
  const modes=sports(c);
  const out={point:c.staseraPoint||null,manage:!!manager(c,u),member:signed(u),until:add(ctx.today,30),
    sports:modes.map(sport=>({sport,roles:roles(sport)})),levels,offers:[],invites:[],requests:[]};
  const db=current(c,ctx);
  if(out.member)out.offers=db.offers.filter(o=>o.uid===u.id).map(({uid,...rest})=>rest);
  if(c.games?.length){
    const gameRoles=new Map(c.games.map(g=>[g.id,g.roles||[]]));
    const all=gamesView(c,u,ctx).games.filter(open);
    const invited=new Map(db.invites.filter(i=>!i.declined&&out.offers.some(o=>o.id===i.offerId)).map(i=>[i.gameId,i]));
    for(const g of all){
      const wanted=gameRoles.get(g.id);
      const owner=out.member&&g.mine;
      const available=out.member&&!g.mine&&!g.joined&&!occupied(c,g,u.id);
      const i=invited.get(g.id);
      if(available&&i)out.invites.push({id:i.id,gameId:g.id,offerId:i.offerId});
      out.requests.push({id:g.id,wanted,matched:available&&out.offers.some(o=>compatible(o,g)&&(!wanted.length||wanted.includes(o.role))),
        ...(owner?{candidates:candidates(c,db,g)}:{})});
    }
  }
  return {stasera:out};
}
export function staseraAction(c,u,a,ctx){
  requireValue(signed(u),"Accedi al tuo account per partecipare.");
  const db=current(c,ctx);
  if(a.type==="stasera.point"){
    requireValue(manager(c,u),"Solo la direzione del centro può impostare la posizione.");
    if(a.clear===true){delete c.staseraPoint;return {}}
    requireValue(Number.isFinite(a.lat)&&Math.abs(a.lat)<=90&&Number.isFinite(a.lng)&&Math.abs(a.lng)<=180,"Verifica latitudine e longitudine.");
    c.staseraPoint={lat:Number(a.lat.toFixed(5)),lng:Number(a.lng.toFixed(5))};
    return {};
  }
  if(a.type==="stasera.offer"){
    const {sport,date,start,end,role,level}=a;
    const name=typeof a.name==="string"?a.name.trim().replace(/ +/g," "):"";
    requireValue(a.consent===true,"Per ricevere inviti autorizza la pubblicazione della disponibilità.");
    requireValue(/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]{0,29}$/u.test(name),"Usa solo un nome o soprannome di massimo 30 lettere, senza recapiti.");
    requireValue(validDay(date,ctx)&&!closed(c,date),"Scegli una giornata di apertura nei prossimi 30 giorni.");
    requireValue(hour(start)&&hour(end)&&minutes(end)-minutes(start)>=30&&date+end>ctx.today+ctx.time,"Scegli una fascia di almeno 30 minuti, fra le 9 e le 23.");
    requireValue(sports(c).includes(sport)&&roles(sport).includes(role)&&levels.includes(level),"Verifica sport, ruolo e livello.");
    const mine=db.offers.filter(o=>o.uid===u.id);
    requireValue(mine.length<12,"Hai già dodici disponibilità. Ritirane una prima di continuare.");
    requireValue(!mine.some(o=>o.sport===sport&&overlaps(o,a)),"Hai già una disponibilità per questo sport e orario.");
    const id=ctx.id();
    db.offers.push({id,uid:u.id,date,start,end,sport,name,role,level});
    c.stasera=db;
    return {id};
  }
  if(a.type==="stasera.withdraw"){
    const o=db.offers.find(x=>x.id===a.id&&x.uid===u.id);
    requireValue(o,"Disponibilità non trovata.");
    db.offers=db.offers.filter(x=>x!==o);
    db.invites=db.invites.filter(x=>x.offerId!==o.id);
    c.stasera=db;
    return {};
  }
  if(a.type==="stasera.accept"||a.type==="stasera.decline"){
    const i=db.invites.find(i=>i.id===a.id&&!i.declined);
    const o=i&&db.offers.find(o=>o.id===i.offerId&&o.uid===u.id);
    requireValue(o,"Invito non più valido.");
    const g=gamesView(c,u,ctx).games.find(g=>g.id===i.gameId);
    requireValue(open(g)&&compatible(o,g)&&!g.mine&&!g.joined,"La partita non è più disponibile.");
    if(a.type==="stasera.decline"){
      i.declined=true;
    }else{
      gameAction(c,u,{type:"game.join",id:g.id,name:o.name},ctx);
      db.invites=db.invites.filter(x=>x.id!==i.id);
    }
    c.stasera=db;
    return {id:g.id};
  }
  requireValue(["stasera.roles","stasera.invite"].includes(a.type));
  const g=gamesView(c,u,ctx).games.find(g=>g.id===a.id);
  requireValue(g?.mine&&open(g),"Scegli una tua partita aperta con posti liberi.");
  const source=c.games.find(x=>x.id===a.id);
  if(a.type==="stasera.roles"){
    const all=roles(g.sport);
    requireValue(Array.isArray(a.roles)&&a.roles.length<=all.length&&a.roles.every(r=>all.includes(r)),"Scegli i ruoli richiesti.");
    source.roles=[...new Set(a.roles)];
    return {};
  }
  const offer=db.offers.find(o=>o.id===a.offerId);
  requireValue(offer&&offer.uid!==u.id&&candidates(c,db,g).some(o=>o.id===offer.id&&!o.invited),"Giocatore già invitato o non disponibile.");
  const sent=db.invites.filter(i=>i.gameId===g.id);
  requireValue(sent.length<Math.max(10,g.capacity*3),"Hai già inviato il massimo di inviti per questa partita.");
  const id=ctx.id();
  db.invites.push({id,offerId:offer.id,gameId:g.id});
  c.stasera=db;
  notice(c,ctx,offer.uid,g,"Ti invitano come "+offer.role.toLowerCase()+". Apri Stasera gioco per rispondere.");
  return {id};
}
