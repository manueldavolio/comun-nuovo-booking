import {publicField} from "./book.mjs";

const canManage=(c,u)=>!!u?.id&&["owner","manager"].includes(u.role)&&c.members.some(m=>m.id===u.id&&m.role===u.role);
const requireSport=(ok,message)=>{if(!ok)throw new Error(message)};
const hour=3600000;
const romeHour=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Rome",hourCycle:"h23",hour:"2-digit"});
const romeDateTime=new Intl.DateTimeFormat("it-IT",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"});
const future=(b,ctx)=>b.date+b.start>ctx.today+ctx.time;

function deadline(b,hours,ctx){
  // Gli orari del centro sono diurni. Sottrarre ore reali dall'inizio
  // della partita evita di perdere o guadagnare un'ora al cambio di stagione.
  const day=Date.parse(b.date+"T00:00:00Z");
  const offset=Number(romeHour.format(day+12*hour))-12;
  const [h,m]=b.start.split(":").map(Number);
  const limit=day+(h-offset-hours)*hour+m*60000;
  return {id:b.id,label:romeDateTime.format(limit),blocked:Date.parse(ctx.now)>limit};
}

export function checkCancellation(c,u,a,ctx){
  if(a.type!=="cancel"||!u.id||u.role!=="player")return;
  const b=c.bookings.find(x=>x.id===a.id&&x.userId===u.id);
  if(!b||b.status!=="confirmed"||!publicField(c,b.resourceId)||!future(b,ctx))return;
  const hours=c.sportPolicy?.exceptions.find(x=>x.id===b.id)?.hours??c.sportPolicy?.hours;
  if(hours){
    const limit=deadline(b,hours,ctx);
    requireSport(!limit.blocked,"Il termine per la disdetta online è scaduto il "+limit.label+". Contatta il centro.");
  }
}

function changePolicy(c,hours,ctx){
  requireSport(Number.isInteger(hours)&&hours>=0&&hours<=168,"Indica da 0 a 168 ore intere.");
  const old=c.sportPolicy||{hours:0,exceptions:[]};
  const saved=new Map(old.exceptions.map(x=>[x.id,x.hours]));
  // Congela la condizione con cui si è già prenotato, anche in caso di ripristino.
  const exceptions=[];
  for(const b of c.bookings){
    if(!b.userId||!future(b,ctx))continue;
    const prior=saved.get(b.id)??old.hours;
    if(prior!==hours)exceptions.push({id:b.id,hours:prior});
  }
  c.sportPolicy={hours,exceptions};
}

const stamp=b=>[b.date,b.start,b.end,b.resourceId,b.sport].join("|");
// Il registro viene sostituito a ogni modifica. Indicizzarlo una volta evita
// di scorrerlo per ogni prenotazione durante la verifica delle recensioni.
const byBooking=new WeakMap();
function marked(c,b,uid,state){
  const rows=c.sportAttendance;
  if(!uid||b?.status!=="confirmed"||!rows?.length)return false;
  let index=byBooking.get(rows);
  if(!index){
    index=new Map();
    for(const row of rows){
      if(!index.has(row.bookingId))index.set(row.bookingId,[]);
      index.get(row.bookingId).push(row);
    }
    byBooking.set(rows,index);
  }
  return !!index.get(b.id)?.some(row=>row.uid===uid&&row.slot===stamp(b)&&row.state===state);
}
export function wasAbsent(c,b,uid){
  return marked(c,b,uid,"absent");
}
export function wasPresent(c,b,uid){
  return marked(c,b,uid,"present");
}
function roster(b,match){
  const people=[{key:"booking",uid:b.userId||null,name:b.name}];
  for(const p of match?.players||[]){
    if(p.answer!=="yes"||p.uid&&people.some(x=>x.uid===p.uid))continue;
    people.push({key:p.id,uid:p.uid||null,name:p.name});
  }
  return people;
}
function audit(c,u,ctx,action,detail){
  c.audit.unshift({id:ctx.id(),actor:u.name||"Gestore",at:ctx.now,action,detail});
}

export function sportAction(c,u,a,ctx){
  requireSport(u?.id,"Accedi per continuare.");
  requireSport(!a.centerId||a.centerId===c.id,"Centro non valido.");
  if(a.type==="sport.visibility"){
    requireSport(typeof a.visible==="boolean","Controlla la scelta di visibilità.");
    requireSport(!a.visible||c.profiles.some(p=>p.uid===u.id),"Completa prima il profilo sportivo.");
    const visible=new Set(c.sportVisible);
    if(a.visible)visible.add(u.id);
    else visible.delete(u.id);
    c.sportVisible=[...visible];
    return {};
  }
  requireSport(canManage(c,u),"Operazione riservata al titolare o al responsabile del centro.");
  if(a.type==="sport.policy"){
    changePolicy(c,a.hours,ctx);
    audit(c,u,ctx,"Disdette online",a.hours?a.hours+" h di preavviso per le nuove prenotazioni":"Fino all’inizio per le nuove prenotazioni");
    return {};
  }
  requireSport(a.type==="sport.attendance","Operazione sportiva non riconosciuta.");
  const b=c.bookings.find(x=>x.id===a.bookingId);
  requireSport(b?.status==="confirmed"&&!future(b,ctx),"Scegli una prenotazione confermata già iniziata.");
  requireSport(["present","absent","clear"].includes(a.state),"Presenza non valida.");
  requireSport(a.state!=="absent"||b.date+b.end<=ctx.today+ctx.time,"Attendi la fine della partita prima di registrare un’assenza.");
  const p=roster(b,c.matches.find(x=>x.bookingId===b.id)).find(x=>x.key===a.key);
  requireSport(p,"Partecipante non confermato.");
  const rows=c.sportAttendance||[];
  const previous=rows.find(x=>x.bookingId===b.id&&x.key===p.key);
  const before=previous?.slot===stamp(b)&&previous.uid===p.uid?previous.state:"clear";
  if(before===a.state)return {};
  const next=rows.filter(x=>x!==previous);
  if(a.state!=="clear")next.push({bookingId:b.id,slot:stamp(b),key:p.key,uid:p.uid,state:a.state,at:ctx.now});
  c.sportAttendance=next;
  // Lo staff può consultare il registro delle operazioni ma non quello delle assenze.
  audit(c,u,ctx,before==="clear"?"Verifica presenza":"Rettifica presenza",[b.date,b.start].join(" · "));
  return {};
}

// Ricalcolo per ordine di gioco. Le correzioni di punteggio o di presenza
// sostituiscono il risultato precedente e aggiornano le partite successive.
function ranking(c,u,ctx,bookings,absent){
  const scores=new Map();
  const matches=[];
  for(const m of c.matches){
    const b=bookings.get(m.bookingId);
    if(!m.score||b?.status!=="confirmed"||!publicField(c,b.resourceId)||b.date+b.end>ctx.today+ctx.time)continue;
    matches.push({b,m});
  }
  matches.sort((x,y)=>(x.b.date+x.b.start+x.b.id).localeCompare(y.b.date+y.b.start+y.b.id));
  for(const {b,m} of matches){
    const sport=b.sport.trim().toLowerCase();
    if(!scores.has(sport))scores.set(sport,new Map());
    const board=scores.get(sport),sides=[[],[]],seen=new Set();
    for(const p of m.players){
      if(!p.uid||p.answer!=="yes"||seen.has(p.uid)||absent.get(b.id)?.has(p.uid))continue;
      if(p.side!==m.teamId&&(!m.awayId||p.side!==m.awayId))continue;
      seen.add(p.uid);
      if(!board.has(p.uid))board.set(p.uid,{sport:b.sport,points:1000,played:0,wins:0,draws:0});
      sides[p.side===m.teamId?0:1].push(board.get(p.uid));
    }
    const average=rows=>rows.length?rows.reduce((sum,p)=>sum+p.points,0)/rows.length:1000;
    const expected=1/(1+10**((average(sides[1])-average(sides[0]))/400));
    const actual=m.score.home===m.score.away ? .5 : m.score.home>m.score.away ? 1 : 0;
    const delta=Math.round(32*(actual-expected));
    sides.forEach((players,side)=>{
      for(const row of players){
        row.delta=side?-delta:delta;
        row.points+=row.delta;
        row.played++;
        if(actual===.5)row.draws++;
        if(actual===1-side)row.wins++;
      }
    });
  }
  const visible=new Set(c.sportVisible);
  const profiles=new Map(c.profiles.map(p=>[p.uid,p.name]));
  const ratings=[],boards=[];
  for(const board of scores.values()){
    const players=[];
    for(const [uid,row] of board){
      if(uid===u.id)ratings.push(row);
      if(!visible.has(uid)||!profiles.has(uid))continue;
      players.push({name:profiles.get(uid),mine:uid===u.id,points:row.points,played:row.played});
    }
    players.sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name,"it"));
    if(players.length)boards.push({sport:board.values().next().value.sport,players});
  }
  return {ratings,boards,visible:visible.has(u.id),profile:profiles.has(u.id)};
}

function reliability(counts){
  const {present,absent}=counts||{present:0,absent:0};
  return {present,absent,percent:present+absent?Math.round(100*present/(present+absent)):null};
}

export function sportView(c,u,ctx){
  const manage=canManage(c,u);
  const sport={manage,cancelHours:c.sportPolicy?.hours||0,deadlines:[]};
  if(!u.id)return {sport};
  const overrides=new Map((c.sportPolicy?.exceptions||[]).map(x=>[x.id,x.hours]));
  const bookings=new Map(),matches=new Map(c.matches.map(m=>[m.bookingId,m]));
  const counts=new Map(),absent=new Map(),attendance=[],mine=[];
  for(const b of c.bookings){
    if(b.status!=="confirmed")continue;
    bookings.set(b.id,b);
    const hours=overrides.get(b.id)??sport.cancelHours;
    if(hours&&b.userId===u.id&&future(b,ctx)&&publicField(c,b.resourceId))sport.deadlines.push(deadline(b,hours,ctx));
  }
  for(const row of c.sportAttendance||[]){
    const b=bookings.get(row.bookingId);
    if(!b||future(b,ctx)||row.slot!==stamp(b))continue;
    const person=roster(b,matches.get(b.id)).find(x=>x.key===row.key&&x.uid===row.uid);
    if(!person)continue;
    if(manage)attendance.push({bookingId:b.id,key:row.key,state:row.state});
    if(!row.uid)continue;
    if(row.state==="absent"){
      if(!absent.has(b.id))absent.set(b.id,new Set());
      absent.get(b.id).add(row.uid);
    }
    if(!manage&&!publicField(c,b.resourceId))continue;
    if(!counts.has(row.uid))counts.set(row.uid,{present:0,absent:0});
    counts.get(row.uid)[row.state]++;
    if(row.uid===u.id)mine.push({date:b.date,start:b.start,sport:b.sport,state:row.state});
  }
  if(manage){
    sport.attendance=attendance;
    sport.players=[];
    // I dati della prenotazione sono già a disposizione del gestore.
    for(const [id,m] of matches){
      const b=bookings.get(id);
      if(!b||future(b,ctx))continue;
      for(const p of roster(b,m).slice(1))sport.players.push({...p,bookingId:id});
    }
    sport.totals=Array.from(counts,([uid,value])=>({uid,...reliability(value)}));
  }
  mine.sort((a,b)=>(b.date+b.start).localeCompare(a.date+a.start));
  Object.assign(sport,ranking(c,u,ctx,bookings,absent),{mine,reliability:reliability(counts.get(u.id))});
  return {sport};
}
