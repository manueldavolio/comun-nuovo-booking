import {startsAt} from "../../public/centri/cancellation.mjs";
const need=(ok,text="Operazione non consentita.")=>{if(!ok)throw Error(text)};
export function seasonOf(date){
  const y=Number(date.slice(0,4))-(date.slice(5,10)<"09-01"?1:0);
  return {start:y+"-09-01",end:(y+1)+"-08-31",label:y+"/"+String(y+1).slice(-2)};
}
export const pitch=(c,b)=>b.status==="confirmed"&&b.sport&&!b.noShowAt&&!b.paused&&!b.deletedAt&&!b.noShow&&!b.cancelled&&!b.refund&&!b.refunded&&!b.refundedAt&&
  c.resources.some(r=>r.id===b.resourceId&&r.public!==false&&r.sports?.includes(b.sport));
export function matched(ctx,a){
  const c=ctx.centers.find(v=>v.id===a.centerId),b=c?.bookings.find(x=>x.id===a.bookingId);
  return !!b&&pitch(c,b)&&["date","start","end","sport","resourceId"].every(k=>a[k]===b[k]);
}
const code=v=>typeof v==="string"?v.replace(/[ -]/g,"").toUpperCase():"";
const short=ctx=>ctx.id().replace(/-/g,"").slice(0,12).toUpperCase();
function label(value,max=36){
  const n=typeof value==="string"?value.normalize("NFC").trim().replace(/ +/g," "):"";
  need(n.length>=3&&n.length<=max&&/^[\p{L}0-9][\p{L}0-9 ’'-]+$/u.test(n)&&!/(?:\d[ -]*){5}/.test(n),
    "Usa lettere e numeri senza contatti o indirizzi.");
  return n;
}
export function enterClub(ctx,input){
  need(!ctx.me&&!ctx.account.desk&&input.adult===true&&input.accept===true,"Verifica i requisiti e l’informativa del Club.");
  const alias=label(input.alias,22),db=ctx.db;
  need(!db.people.some(p=>p.alias.toLowerCase()===alias.toLowerCase()),"Nome di gioco già in uso.");
  const ref=code(input.invite),inviter=ref&&db.people.find(p=>p.code===ref&&!p.hidden);
  need(!ref||inviter,"Controlla il codice di invito.");
  const person={uid:ctx.account.id,id:ctx.id(),alias,city:"",code:short(ctx),since:ctx.clock.today,joinedAt:ctx.clock.now,
    referrer:inviter?.id||null};
  need(!db.people.some(x=>x.code===person.code));db.people.push(person);ctx.me=person;
  return "Benvenuto nel Club!";
}
const ended=(b,clock)=>b.date+b.end<=clock.today+clock.time&&Date.parse(clock.now)-startsAt({...b,start:b.end})<48*3600000;
export function attendanceRows(ctx,linked){
  const {db,clock}=ctx,rows=[];
  for(const c of ctx.centers.filter(c=>ctx.canManage(c.id))){
    for(const b of c.bookings){
      if(!pitch(c,b)||!ended(b,clock)||db.attendance.some(a=>a.centerId===c.id&&a.bookingId===b.id))continue;
      const invited=new Set(linked(ctx,c.id,b.id));
      for(const v of c.visits||[])if(v.checkedAt&&v.bookingId===b.id&&v.ownerId===b.userId&&
        ["date","start","end","sport","resourceId"].every(k=>v[k]===b[k])){
        const p=db.people.find(p=>p.uid===v.userId);
        if(p)invited.add(p.id);
      }
      for(const game of c.games||[])if(!game.cancelled&&game.bookingId===b.id)
        for(const m of game.players||[]){const p=db.people.find(p=>p.uid===m.uid);if(p)invited.add(p.id)}
      const people=db.people.filter(p=>!p.hidden&&p.since<=b.date&&(p.uid===b.userId||invited.has(p.id)))
        .map(({id,alias})=>({id,alias}));
      rows.push({centerId:c.id,bookingId:b.id,center:c.name,field:c.resources.find(r=>r.id===b.resourceId).name,
        date:b.date,start:b.start,end:b.end,sport:b.sport,people});
    }
  }
  return rows.sort((a,b)=>(b.date+b.start).localeCompare(a.date+a.start));
}
export function attendance(ctx,input,linked){
  const {db,clock}=ctx;
  need(ctx.canManage(input.centerId)&&input.checked===true);
  const a=attendanceRows(ctx,linked).find(r=>r.centerId===input.centerId&&r.bookingId===input.bookingId);
  need(a&&input.date===a.date&&input.start===a.start&&input.end===a.end&&input.field===a.field&&input.sport===a.sport,"Partita modificata o già convalidata. Aggiorna la pagina.");
  const list=input.players;
  need(Array.isArray(list)&&list.every(id=>a.people.some(p=>p.id===id)));
  const extra=String(input.codes||"").split(/[\n,; ]+/).filter(Boolean).map(c=>db.people.find(p=>p.code===code(c)&&p.since<=a.date&&!p.hidden)?.id);
  const players=[...new Set([...list,...extra])];
  need(players.length&&players.length<=60&&!players.includes(undefined),"Controlla i codici e scegli almeno un presente.");
  need(!db.attendance.some(r=>r.date===a.date&&r.start<a.end&&r.end>a.start&&r.players.some(id=>players.includes(id))),"Un giocatore risulta già in campo a quell’ora.");
  const b=ctx.centers.find(c=>c.id===a.centerId).bookings.find(b=>b.id===a.bookingId);
  const {date,start,end,sport,centerId,bookingId}=a;
  db.attendance.push({date,start,end,sport,centerId,bookingId,resourceId:b.resourceId,players,
    id:ctx.id(),recordedBy:ctx.account.id,recordedAt:clock.now});
  for(const pid of players)ctx.notify(pid,"Presenza confermata a "+a.center+". Hai guadagnato 1 punto"+(players.length>1?". Puoi votare la pagella.":"."));
  return "Presenze convalidate.";
}
// One point per verified game, attended event or first game of a referred player.
// A single balance across participating venues. Never touch the venue's old points.
export function points(ctx,pid){
  const db=ctx.db,plays=[],invites=new Set(db.people.filter(p=>p.referrer===pid).map(p=>p.id));
  for(const a of db.attendance.filter(a=>matched(ctx,a)).sort((a,b)=>a.date.localeCompare(b.date))){
    if(a.players.includes(pid))plays.push({source:"game-"+a.id,date:a.date,kind:"Partita",at:a.recordedAt});
    for(const p of a.players)if(invites.delete(p))plays.push({source:"friend-"+p,date:a.date,kind:"Amico in campo",at:a.recordedAt});
  }
  for(const e of db.events.filter(x=>x.pid===pid))plays.push({source:"event-"+e.id,date:e.date,kind:e.label,at:e.at});
  const spent=new Set(db.claims.filter(c=>c.pid===pid).flatMap(c=>c.sources));
  const sources=plays.filter(x=>!spent.has(x.source)).sort((a,b)=>a.date.localeCompare(b.date)).map(x=>x.source);
  return {count:sources.length,sources,earned:plays.sort((a,b)=>b.at.localeCompare(a.at)).slice(0,12),
    games:plays.filter(x=>x.date>=ctx.season.start&&x.source.startsWith("game-")).length};
}
export function prizeAction(ctx,input){
  const {clock,db,me}=ctx,at=clock.now;
  const r=db.rewards.find(r=>r.id===input.rewardId);
  if(input.type==="club.claim"){
    need(me&&r?.active&&ctx.centers.some(c=>c.id===r.centerId));
    need(!db.claims.some(c=>c.pid===me.id&&c.rewardId===r.id&&!c.usedAt),"Hai già un buono da ritirare.");
    const balance=points(ctx,me.id);
    need(balance.count>=r.cost,"Non hai ancora abbastanza punti.");
    db.claims.push({id:ctx.id(),rewardId:r.id,pid:me.id,sources:balance.sources.slice(0,r.cost),centerId:r.centerId,cost:r.cost,label:r.label,code:short(ctx),at});
    return "Mostra il codice al centro per ritirare il premio.";
  }
  const centerId=input.centerId;
  need(ctx.canManage(centerId));
  if(input.type==="club.reward"){
    const name=label(input.label,48);
    need(Number.isInteger(input.cost)&&input.cost>0&&input.cost<=10000&&input.checked===true,"Controlla i punti e conferma il premio.");
    need(db.rewards.filter(x=>x.centerId===centerId&&x.active).length<30,"Sospendi prima un premio.");
    db.rewards.push({id:ctx.id(),centerId,cost:input.cost,label:name,active:true,at});
    return "Premio disponibile.";
  }
  if(input.type==="club.stop"){
    need(r&&r.centerId===centerId&&r.active);r.active=false;
    return "Premio sospeso. I buoni già emessi restano validi.";
  }
  if(input.type==="club.redeem"){
    const ticket=db.claims.find(x=>x.code===code(input.code)&&x.centerId===centerId&&!x.usedAt);
    need(ticket&&input.checked===true,"Verifica centro e codice. Ogni buono vale una volta.");
    ticket.usedAt=at;ctx.notify(ticket.pid,"Premio ritirato · "+ticket.label);
    return "Ritiro confermato · "+ticket.label;
  }
  need(input.type==="club.event"&&input.checked===true);
  const p=db.people.find(p=>p.code===code(input.code)&&!p.hidden);
  need(p&&p.uid!==ctx.account.id&&!db.events.some(e=>e.pid===p.id&&e.date===clock.today),
    "Verifica il codice. È consentito un solo evento al giorno per persona, convalidato da un altro profilo.");
  db.events.push({id:ctx.id(),centerId,pid:p.id,date:clock.today,at,label:label(input.label)});
  ctx.notify(p.id,"Partecipazione all’evento confermata. Hai guadagnato 1 punto.");
  return "Punto evento assegnato.";
}
