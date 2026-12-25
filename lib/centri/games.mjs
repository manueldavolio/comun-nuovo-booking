import {bookAction,slots,publicField} from './book.mjs';

// Una ricerca occupa soltanto i posti dichiarati dall'organizzatore.
// Non concede diritti sulla prenotazione e non modifica il saldo o le quote.
const levels=['Tutti i livelli','Principiante','Intermedio','Avanzato'];
const hours=b=>({date:b.date,start:b.start,end:b.end,sport:b.sport,resourceId:b.resourceId});
const future=(b,ctx)=>b?.status==='confirmed'&&b.date+b.start>ctx.today+ctx.time;
const blocked=(c,b)=>(c.closures||[]).some(x=>x.from<=b.date&&b.date<=x.until);
const field=(c,b)=>c.resources.find(r=>r.id===b.resourceId&&r.public!==false&&r.active&&r.sports.includes(b.sport));
const sameBooking=(g,b)=>b?.status==='confirmed'&&b.userId===g.hostId&&
  ['date','start','end','sport','resourceId'].every(k=>g[k]===b[k]);
const when=g=>g.sport+' · '+g.date.split('-').reverse().join('/')+' alle '+g.start;
const need=(ok,text)=>{if(!ok)throw Error(text)};
const joined=(g,uid)=>g.players.some(p=>p.uid===uid);
const overlap=(a,b)=>a.date===b.date&&a.start<b.end&&a.end>b.start;
function notify(c,ctx,g,uid,text){
  c.notifications.push({id:ctx.id(),kind:'game',at:ctx.now,userId:uid,gameId:g.id,text:when(g)+' · '+text});
}
function cancel(c,g,ctx,text){
  for(const p of g.players)notify(c,ctx,g,p.uid,text);
  g.cancelled=true;
  g.closed=true;
  g.players=[];
}
function busy(c,b,userId){
  const overlapping=c.bookings.filter(other=>other.status==='confirmed'&&other.id!==b.id&&overlap(other,b));
  return overlapping.some(other=>other.userId===userId||
    (c.games||[]).some(g=>!g.cancelled&&g.bookingId===other.id&&sameBooking(g,other)&&joined(g,userId))||
    (c.matches||[]).some(m=>m.bookingId===other.id&&m.players.some(p=>p.uid===userId&&p.answer==='yes')));
}

export function syncGames(c,ctx){
  if(!c.games?.length)return;
  const bookings=new Map(c.bookings.map(b=>[b.id,b]));
  for(const g of c.games){
    if(g.cancelled)continue;
    const b=bookings.get(g.bookingId);
    if(!sameBooking(g,b)){
      const message=b?.status==='confirmed'?'Ricerca ritirata per modifica della prenotazione.':'Ricerca ritirata per disdetta del campo.';
      cancel(c,g,ctx,message);
      notify(c,ctx,g,g.hostId,message);
    }else if(g.players.length&&g.date+g.end<=ctx.today+ctx.time){
      // A partita finita non serve più conservare l'elenco dei partecipanti.
      g.players=[];
    }
  }
}

export function gamesView(c,u,ctx){
  const games=[];
  if(!c.games?.length)return {games};
  const bookings=new Map(c.bookings.map(b=>[b.id,b]));
  for(const g of c.games){
    const b=bookings.get(g.bookingId);
    if(g.cancelled||!sameBooking(g,b)||!future(b,ctx)||!publicField(c,b.resourceId))continue;
    const mine=!!u?.id&&u.id===g.hostId;
    const signed=!!u?.id&&joined(g,u.id);
    const r=field(c,b);
    const paused=!r||blocked(c,b);
    const count=g.players.length,remaining=g.capacity-count;
    if(!mine&&!signed&&(g.closed||paused||!remaining))continue;
    const {id,date,start,end,sport,level,capacity,closed,createdAt,openedAt}=g;
    games.push({id,date,start,end,sport,field:r?.name||'Campo',level,capacity,closed,createdAt,openedAt,
      mine,joined:signed,paused,count,remaining,
      ...(mine?{bookingId:b.id,players:g.players.map(({name})=>({name}))}:{})});
  }
  games.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
  return {games};
}

export function gameAction(c,u,a,ctx){
  need(u?.id,'Accedi per continuare.');
  const games=c.games||[];
  if(a.type==='game.open'){
    const b=c.bookings.find(item=>item.id===a.bookingId);
    need(future(b,ctx)&&b.userId===u.id,'Scegli una tua prenotazione futura confermata.');
    need(field(c,b)&&!blocked(c,b),'Il campo o il centro non è disponibile.');
    need(!(c.matches||[]).some(m=>m.bookingId===b.id),'Questa prenotazione è già associata a una partita della squadra.');
    need(!games.some(g=>g.bookingId===b.id&&!g.cancelled),'Esiste già una ricerca per questa prenotazione.');
    need(!busy(c,b,u.id),'Hai già un impegno in questa fascia oraria.');
    need(Number.isInteger(a.capacity)&&a.capacity>=1&&a.capacity<=30,'Scegli da 1 a 30 posti disponibili.');
    const level=a.level??levels[0];
    need(levels.includes(level),'Seleziona un livello di gioco.');
    const game={id:ctx.id(),bookingId:b.id,hostId:u.id,...hours(b),capacity:a.capacity,level,
      closed:false,cancelled:false,players:[],createdAt:ctx.now,openedAt:ctx.now};
    (c.games??=[]).push(game);
    return {id:game.id};
  }
  const g=games.find(item=>item.id===a.id&&!item.cancelled);
  const b=g&&c.bookings.find(item=>item.id===g.bookingId);
  need(g&&future(b,ctx)&&sameBooking(g,b),'Partita non più disponibile. Controlla la bacheca.');
  const canPlay=!!field(c,b)&&!blocked(c,b);
  if(a.type==='game.join'){
    need(canPlay&&!g.closed,'Le iscrizioni sono sospese.');
    need(g.hostId!==u.id&&!joined(g,u.id),'Fai già parte di questa partita.');
    need(g.players.length<g.capacity,'I posti sono esauriti.');
    need(!busy(c,b,u.id),'Hai già un impegno in questa fascia oraria.');
    const name=typeof a.name==='string'?a.name.trim().replace(/ +/g,' '):'';
    need(/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]{0,29}$/u.test(name),'Inserisci un nome o soprannome di massimo 30 lettere, senza recapiti.');
    g.players.push({uid:u.id,name});
    notify(c,ctx,g,g.hostId,g.players.length===g.capacity?'Nuova iscrizione. Partita al completo.':'Una persona si è iscritta. Controlla i posti rimasti.');
    notify(c,ctx,g,u.id,'Iscrizione confermata. La trovi in Partite aperte.');
  }else if(a.type==='game.leave'){
    need(joined(g,u.id),'Non risulti iscritto a questa partita.');
    const full=g.players.length===g.capacity;
    g.players=g.players.filter(p=>p.uid!==u.id);
    if(full&&!g.closed)g.openedAt=ctx.now;
    notify(c,ctx,g,g.hostId,'Un partecipante si è ritirato.');
    notify(c,ctx,g,u.id,'Hai ritirato la tua iscrizione.');
  }else{
    need(g.hostId===u.id,'Operazione riservata a chi ha prenotato il campo.');
    if(a.type==='game.close'){
      need(!g.closed,'La ricerca è già chiusa.');
      g.closed=true;
    }else if(a.type==='game.reopen'){
      need(g.closed&&canPlay,'La ricerca non può essere riaperta.');
      g.closed=false;
      g.openedAt=ctx.now;
    }else if(a.type==='game.cancel'){
      cancel(c,g,ctx,'Chi ha prenotato ha ritirato la partita. La tua iscrizione è annullata.');
    }else throw Error('Azione non disponibile.');
  }
  return {id:g.id};
}

// Solo nella prova predefinita, per sperimentare entrambe le parti senza
// invitare altre persone nell'archivio privato o inviare comunicazioni.
export function seedGames(c,u,ctx){
  if(!c.demo||!u.id||c.id!=='comun-'+u.id||c.gamesSeeded||c.games?.length||u.role!=='owner')return;
  const r=c.resources.find(r=>r.active&&r.public!==false&&r.sports.includes('Calcetto'));
  if(!r)return;
  const draft=structuredClone(c);
  const agent={role:'owner',id:u.id};
  const guest=ctx.id();
  let seeded=0;
  try{
    for(let i=8;i<30&&seeded<2;i++){
      const date=new Date(Date.parse(ctx.today)+i*86400000).toISOString().slice(0,10);
      if(blocked(c,{date}))continue;
      const available=slots(draft,agent,{date,resourceId:r.id,minutes:60},ctx);
      const hour=[20,21,19,18].find(x=>{
        const slot={date,start:x+':00',end:(x+1)+':00'};
        return available.includes(slot.start)&&!c.studio?.some(s=>s.resourceId===r.id&&s.status==='live'&&overlap(s,slot))&&
          !c.waitlist?.some(w=>w.resourceId===r.id&&overlap(w,slot))&&!busy(c,slot,u.id);
      });
      if(!hour)continue;
      const {id}=bookAction(draft,agent,{type:'book',userId:seeded?u.id:guest,name:seeded?'Prova · Cerca giocatori':'Prova · Partita aperta',
        resourceId:r.id,date,start:hour+':00',end:(hour+1)+':00',sport:'Calcetto'},ctx);
      if(!seeded)gameAction(draft,{id:guest},{type:'game.open',bookingId:id,capacity:2,level:'Intermedio'},ctx);
      seeded++;
    }
  }catch{return}
  if(seeded===2){
    c.gamesSeeded=true;
    c.games=draft.games;
    c.bookings.push(...draft.bookings.slice(-2));
  }
}
