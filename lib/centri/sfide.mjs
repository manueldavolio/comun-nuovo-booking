import {bookAction,closureOn,publicField,quote,slots} from "./book.mjs";
import {teamAction} from "./team.mjs";
const blank=()=>({open:[],offers:[],fixtures:[],seasons:[]});
function need(ok,msg="Operazione riservata al capitano"){if(!ok)throw Error(msg)}
const admin=(c,u)=>["owner","manager"].includes(u.role)&&c.members?.some(m=>m.id===u.id&&m.role===u.role);
const team=(c,id)=>c.teams.find(t=>t.id===id);
const owns=(c,id,u)=>!!u.id&&team(c,id)?.captain===u.id;
const player=t=>({id:t.captain,role:"player"});
const manager=u=>["owner","manager","staff"].includes(u.role);
const playing=(c,s)=>c.resources.filter(r=>r.active&&r.public!==false&&r.sports.includes(s));
const endOf=(start,minutes)=>{
  const t=Number(start.slice(0,2))*60+Number(start.slice(3))+minutes;
  return String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
};
const dateAfter=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
function date(d,low,high){
  need(typeof d==="string"&&/^\d{4}-\d\d-\d\d$/.test(d)&&d>=low&&d<=high&&Number.isFinite(Date.parse(d))&&dateAfter(d,0)===d,"Controlla la data.");
  return d;
}
function hour(t){
  need(typeof t==="string"&&/^(09|1\d|2[0123]):(00|30)$/.test(t)&&t<="23:00","Scegli un orario dalle 9 alle 23.");
  return t;
}
function number(n,min,max){
  need(Number.isSafeInteger(n)&&n>=min&&n<=max,"Inserisci un numero da "+min+" a "+max+".");
  return n;
}
function text(s,max){
  need(typeof s==="string"&&s.trim()&&s.length<=max&&!/[\x00-\x1F]/.test(s),"Controlla il testo inserito.");
  return s.trim();
}
function notify(c,id,ctx,message){
  c.notifications.push({id:ctx.id(),at:ctx.now,userId:id,kind:"sfide",text:message,phone:""});
}
function log(c,u,ctx,action,detail){
  c.audit.unshift({id:ctx.id(),at:ctx.now,actor:u.name||"Capitano",action,detail});
}
const when=q=>q.date.split("-").reverse().join("/")+" · "+q.start;
const inside=(d,v)=>v.from<=d&&d<=v.until;
const cover=(r,o)=>o.cover==="any"||(o.cover==="indoor")===!!r.indoor;
const clash=(x,y)=>x.date===y.date&&x.start<y.end&&x.end>y.start;
const sameWindow=(x,y)=>x.date===y.date&&x.from<y.until&&y.from<x.until;
const stamp=ctx=>ctx.today+ctx.time;

function lookup(c){
  if(!c.sfide?.fixtures?.length)return ()=>null;
  const bookings=new Map(c.bookings.map(b=>[b.id,b])),matches=new Map(c.matches.map(m=>[m.id,m]));
  return f=>{
    const m=matches.get(f.matchId),b=bookings.get(m?.bookingId);
    if(!m||m.sfidaId!==f.id||!b||b.status!=="confirmed"||!publicField(c,b.resourceId))return null;
    return {f,m,b};
  };
}
function current(db,ctx){
  const open=db.open.filter(x=>x.date+endOf(x.until,-x.minutes)>stamp(ctx));
  const offers=db.offers.filter(p=>open.some(o=>o.id===p.openId)&&p.date+p.start>stamp(ctx)&&p.expires>ctx.now);
  return {...db,open,offers};
}
const samePick=(p,x)=>x.resourceId===p.resourceId&&x.start===p.start&&x.total===p.total;
function createTeam(c,u,a,ctx){
  const draft={...c,profiles:structuredClone(c.profiles),teams:structuredClone(c.teams)};
  if(!draft.profiles.some(p=>p.uid===u.id))teamAction(draft,u,{type:"team.profile",name:a.alias,sport:a.sport,role:"Giocatore",level:a.level},ctx);
  const result=teamAction(draft,u,{type:"team.create",name:a.name,level:a.level,sport:a.sport},ctx);
  Object.assign(c,{teams:draft.teams,profiles:draft.profiles});
  return result;
}
function propose(c,u,a,ctx,db){
  const o=db.open.find(x=>x.id===a.openId),away=team(c,a.teamId);
  need(owns(c,a.teamId,u));
  need(o,"Ricerca terminata. Aggiorna le sfide.");
  need(!db.offers.some(p=>p.openId===o.id&&p.teamId===away.id),"Hai già inviato una proposta per questa ricerca.");
  const match=available(c,db,o,away,ctx).find(x=>samePick(a,x));
  need(match,"Campo, prezzo o avversario non più disponibili.");
  const home=team(c,o.teamId),id=ctx.id();
  db.offers.push({id,openId:o.id,teamId:away.id,...match,expires:new Date(Date.parse(ctx.now)+86400000).toISOString()});
  notify(c,home.captain,ctx,away.name+" propone una sfida il "+when(match)+". Conferma in Sfide.");
  return {id};
}
function accept(c,u,a,ctx,db,o,p){
  const home=team(c,o.teamId),away=team(c,p.teamId);
  need(owns(c,home.id,u));
  const pick=available(c,db,o,away,ctx).find(x=>samePick(p,x));
  need(pick,"Il campo, il prezzo o l’avversario sono cambiati. Rifiuta la proposta e scegline un’altra.");
  // La squadra di casa conferma il campo e fornisce il proprio recapito solo al centro.
  // Se una delle operazioni successive fallisce la bozza non viene mai applicata.
  const draft=structuredClone(c);
  const referee=a.referee===true;
  const fee=referee?c.settings.referee:0;
  if(referee)need(fee>0&&a.refereeFee===fee,"Tariffa arbitro non disponibile o cambiata. Aggiorna la proposta.");
  const {id:bookingId,total}=bookAction(draft,player(home),{...pick,type:"book",name:home.name,phone:a.phone,extras:{referee:Number(referee)}},ctx);
  need(pick.total+fee===total,"La tariffa è cambiata. Scegli un altro orario.");
  if(referee)draft.notifications.push({id:ctx.id(),userId:"staff",at:ctx.now,bookingId,kind:"sfide",
    text:"Arbitro richiesto · "+home.name+" – "+away.name+" · "+when(p)+" · "+pick.field});
  const {id:matchId}=teamAction(draft,player(home),{type:"team.match",bookingId,teamId:home.id,capacity:o.capacity},ctx);
  const m=draft.matches.find(x=>x.id===matchId);
  // Se il secondo capitano è anche nella rosa di casa, può giocare solo come avversario.
  m.players=m.players.filter(x=>x.uid!==away.captain);
  if(o.final&&Math.abs(home.level-away.level)>1){
    // Una finale è accessibile alle prime due squadre anche con livelli iniziali diversi.
    const other=team(draft,away.id);other.level=home.level;
  }
  teamAction(draft,player(home),{type:"team.challenge",matchId},ctx);
  teamAction(draft,player(away),{type:"team.accept",matchId,teamId:away.id},ctx);
  const f={id:ctx.id(),matchId,seasonId:o.seasonId,final:o.final,confirmed:false,scores:{}};
  m.sfidaId=f.id;
  db.fixtures.push(f);
  db.open=db.open.filter(x=>!([home.id,away.id].includes(x.teamId)&&x.date===p.date&&x.from<p.end&&p.start<x.until));
  db.offers=db.offers.filter(x=>db.open.some(v=>v.id===x.openId)&&!([home.id,away.id].includes(x.teamId)&&clash(p,x)));
  notify(draft,away.captain,ctx,home.name+" ha confermato il campo. Partita del "+when(p)+" in Sfide.");
  log(draft,u,ctx,"Sfida confermata",home.name+" – "+away.name+" · "+when(p));
  for(const key of ["bookings","matches","challenges","notifications","audit","waitlist"])c[key]=draft[key];
  return {id:f.id,matchId,bookingId};
}
function score(c,u,a,ctx,db){
  const f=db.fixtures.find(x=>x.id===a.id),item=f&&lookup(c)(f);
  need(item&&!f.confirmed,"Partita indisponibile o risultato già confermato.");
  const {b,m}=item;
  const home=team(c,m.teamId),away=team(c,m.awayId);
  const side=home.captain===u.id?"home":away.captain===u.id?"away":null;
  need(side);
  need(!closureOn(c,b.date)&&b.date+b.end<=stamp(ctx),"Attendi la conclusione della partita.");
  const result={home:number(a.home,0,150),away:number(a.away,0,150),winner:""};
  if(f.final&&result.home===result.away){
    need(["home","away"].includes(a.winner),"Indica chi ha vinto lo spareggio.");
    result.winner=a.winner;
  }
  const other=side==="home"?"away":"home";
  const confirmed=JSON.stringify(f.scores[other])===JSON.stringify(result);
  const label=home.name+" – "+away.name;
  if(confirmed){
    // Il risultato alimenta anche statistiche e classifica personale di Squadre.
    teamAction(c,player(home),{type:"team.score",matchId:m.id,home:result.home,away:result.away},ctx);
    f.confirmed=true;f.winner=result.winner;
    for(const captain of [home.captain,away.captain])notify(c,captain,ctx,"Risultato confermato · "+label+" "+result.home+"–"+result.away);
    log(c,u,ctx,"Risultato verificato",label+" "+result.home+"–"+result.away);
  }else if(JSON.stringify(f.scores[side])!==JSON.stringify(result)){
    notify(c,side==="home"?away.captain:home.captain,ctx,label+" · "+(f.scores[other]?"Punteggi diversi. Verifica in Sfide.":"Conferma il risultato in Sfide."));
  }
  f.scores[side]=result;
  return {id:f.id,confirmed,disputed:!!f.scores[other]&&!confirmed};
}
export function sfideAction(c,u,a,ctx){
  need(u?.id&&!u.id.startsWith("ospite-"),"Accedi con il tuo account Tap&Play.");
  const db=current(c.sfide||blank(),ctx);
  let result;
  if(a.type==="sfide.createTeam")return createTeam(c,u,a,ctx);
  else if(a.type==="sfide.season")result=season(c,u,a,ctx,db);
  else if(a.type==="sfide.open")result=open(c,u,a,ctx,db);
  else if(a.type==="sfide.propose")result=propose(c,u,a,ctx,db);
  else if(a.type==="sfide.score")result=score(c,u,a,ctx,db);
  else if(a.type==="sfide.close"){
    const o=db.open.find(x=>x.id===a.id);
    need(o&&owns(c,o.teamId,u));
    for(const p of db.offers.filter(x=>x.openId===o.id))notify(c,team(c,p.teamId).captain,ctx,"Ricerca ritirata · "+when(p));
    db.offers=db.offers.filter(x=>x.openId!==o.id);
    db.open=db.open.filter(x=>x!==o);result={};
  }else{
    const p=db.offers.find(x=>x.id===a.id),o=p&&db.open.find(x=>x.id===p.openId);
    need(o&&p,"Proposta scaduta o già gestita.");
    if(a.type==="sfide.accept")result=accept(c,u,a,ctx,db,o,p);
    else{
      need(a.type==="sfide.decline"&&(owns(c,o.teamId,u)||owns(c,p.teamId,u)));
      const other=owns(c,o.teamId,u)?p.teamId:o.teamId;
      notify(c,team(c,other).captain,ctx,"Proposta chiusa · "+when(p)+". Puoi scegliere un altro orario.");
      db.offers=db.offers.filter(x=>x!==p);result={};
    }
  }
  c.sfide=db;
  return result;
}

export function sfideView(c,u,ctx){
  const db=current(c.sfide||blank(),ctx);
  const member=!!u.id&&!u.id.startsWith("ospite-");
  const captains=member?c.teams.filter(x=>x.captain===u.id):[];
  const result={member,manage:admin(c,u),seasons:[],searches:[],suggestions:[],offers:[],fixtures:[]};
  const record=lookup(c);
  for(const s of db.seasons)result.seasons.push(table(c,db,s,ctx,record));
  for(const f of db.fixtures){
    const row=record(f); if(!row)continue;
    const {m,b}=row;
    const side=owns(c,m.teamId,u)?"home":owns(c,m.awayId,u)?"away":null;
    const mine=!!side||member&&m.players.some(p=>p.uid===u.id);
    if(!mine&&!manager(u)&&!f.seasonId)continue;
    const end=b.date+b.end<=stamp(ctx),paused=!!closureOn(c,b.date);
    const score=f.confirmed&&m.score?{home:m.score.home,away:m.score.away,winner:f.winner}:null;
    result.fixtures.push({id:f.id,seasonId:f.seasonId,final:f.final,matchId:f.matchId,
      home:team(c,m.teamId).name,away:team(c,m.awayId).name,sport:b.sport,
      date:b.date,start:b.start,end:b.end,field:c.resources.find(r=>r.id===b.resourceId)?.name,
      mine,paused,ended:end,score,canScore:!!side&&end&&!paused&&!score,
      ...(side&&!score?{side,scores:f.scores}:{}),
      ...(mine||manager(u)?{total:b.total,referee:!!b.extras?.referee}:{})});
  }
  if(!captains.length)return {sfide:result};
  const cache=new Map();
  for(const o of db.open){
    if(owns(c,o.teamId,u)){result.searches.push(o);continue}
    const other=team(c,o.teamId);
    for(const t of captains){
      if(!compatible(c,db,o,ctx,t)||db.offers.some(p=>p.openId===o.id&&p.teamId===t.id))continue;
      const range=options(c,db,o,ctx,t); if(!range)continue;
      const picks=available(c,db,o,t,ctx,cache);
      if(picks.length)result.suggestions.push({...range,teamId:t.id,opponent:other.name,sport:t.sport,level:other.level,difference:Math.abs(t.level-other.level),picks});
    }
  }
  result.suggestions.sort((x,y)=>Number(y.paired)-Number(x.paired)||x.difference-y.difference||(x.date+x.from).localeCompare(y.date+y.from));
  for(const p of db.offers){
    const o=db.open.find(x=>x.id===p.openId),incoming=owns(c,o.teamId,u);
    if(!incoming&&!owns(c,p.teamId,u))continue;
    const away=team(c,p.teamId);
    const free=available(c,db,o,away,ctx,cache).some(s=>samePick(p,s));
    result.offers.push({id:p.id,incoming,seasonId:o.seasonId,capacity:o.capacity,final:o.final,
      date:p.date,start:p.start,end:p.end,total:p.total,sport:away.sport,home:team(c,o.teamId).name,
      away:away.name,field:publicField(c,p.resourceId)?p.field:"Campo non disponibile",expires:p.expires,free});
  }
  return {sfide:result};
}
const order=(a,b)=>b.points-a.points||(b.for-b.against)-(a.for-a.against)||b.for-a.for||a.name.localeCompare(b.name,"it");
function table(c,db,s,ctx,record){
  const stats=new Map(),rows=[],months=new Map();
  const add=(map,id)=>{
    if(!map.has(id))map.set(id,{teamId:id,name:team(c,id)?.name||"Squadra",points:0,played:0,wins:0,draws:0,losses:0,for:0,against:0});
    return map.get(id);
  };
  const credit=(x,gf,ga)=>{
    x.played++;x.for+=gf;x.against+=ga;
    if(gf>ga){x.wins++;x.points+=3}
    else if(gf===ga){x.draws++;x.points++}
    else x.losses++;
  };
  for(const f of db.fixtures){
    if(f.seasonId!==s.id)continue;
    const r=record(f); if(!r)continue;
    rows.push(r);
    const {m,b}=r;
    if(f.final)continue;
    const month=b.date.slice(0,7);
    if(!months.has(month))months.set(month,{scores:new Map(),pending:0});
    const group=months.get(month);
    const h=add(stats,m.teamId),a=add(stats,m.awayId);
    if(!f.confirmed||!m.score||b.date+b.end>stamp(ctx)){group.pending++;continue}
    for(const [x,gf,ga] of [[h,m.score.home,m.score.away],[a,m.score.away,m.score.home]]){
      credit(x,gf,ga);credit(add(group.scores,x.teamId),gf,ga);
    }
  }
  const ranking=[...stats.values()].sort(order);
  const unresolved=rows.filter(({f})=>!f.final&&!f.confirmed).length;
  const ended=ctx.today>s.until,eligible=ended&&!unresolved&&ranking.filter(t=>t.played).length>=2;
  const up=s.promote||0,down=s.relegate||0;
  if(eligible&&ranking.length>=up+down){
    ranking.forEach((row,i)=>row.movement=i<up?"promoted":i>=ranking.length-down?"relegated":"");
  }
  const leaders=[];
  for(const [month,group] of months){
    const best=[...group.scores.values()].sort(order)[0];
    if(best)leaders.push({month,team:best.name,points:best.points,settled:!group.pending&&(ended||month<ctx.today.slice(0,7))});
  }
  leaders.sort((a,b)=>b.month.localeCompare(a.month));
  const final=rows.find(({f})=>f.final);
  const finalists=s.final&&eligible?ranking.slice(0,2).map(t=>t.teamId):[];
  let championId=eligible&&!s.final?ranking[0].teamId:"";
  if(final?.f.confirmed&&final.m.score){
    const {home,away}=final.m.score;
    const homeWon=home>away||home===away&&final.f.winner==="home";
    championId=homeWon?final.m.teamId:final.m.awayId;
  }
  return {...s,ranking,leaders,unresolved,championId,champion:team(c,championId)?.name||"",ended,finalists,canFinal:!!finalists.length&&!final};
}
export function leagueTables(c,ctx){
  if(!c.sfide?.seasons?.length)return [];
  const record=lookup(c);
  return c.sfide.seasons.map(s=>table(c,c.sfide,s,ctx,record));
}
function validSeason(c,db,o,ctx,t){
  if(!o.seasonId)return !o.final;
  const s=db.seasons.find(v=>v.id===o.seasonId);
  if(!s||s.sport!==t.sport||s.capacity!==o.capacity)return false;
  if(!o.final)return inside(o.date,s)&&s.until>=ctx.today;
  const state=table(c,db,s,ctx,lookup(c));
  return state.canFinal&&state.finalists.includes(t.id)&&o.date>s.until;
}
function compatible(c,db,o,ctx,t){
  const home=team(c,o.teamId);
  return t&&home&&home.captain!==t.captain&&t.sport===home.sport&&
    (o.final||Math.abs(t.level-home.level)<=1)&&validSeason(c,db,o,ctx,t)&&validSeason(c,db,o,ctx,home);
}
function options(c,db,o,ctx,t){
  const second=db.open.find(x=>x.teamId===t.id&&sameWindow(x,o));
  if(!second)return {...o,paired:false};
  if(second.seasonId!==o.seasonId||second.final!==o.final||second.capacity!==o.capacity||
     second.minutes!==o.minutes||second.cover!=="any"&&o.cover!=="any"&&o.cover!==second.cover)return null;
  const from=second.from>o.from?second.from:o.from,until=second.until<o.until?second.until:o.until;
  if(endOf(from,o.minutes)>until)return null;
  return {...o,from,until,cover:o.cover==="any"?second.cover:o.cover,paired:true};
}
function available(c,db,o,t,ctx,cache=new Map()){
  if(!compatible(c,db,o,ctx,t)||closureOn(c,o.date))return [];
  const home=team(c,o.teamId),range=options(c,db,o,ctx,t);
  if(!range)return [];
  const picks=[],captains=[t.captain,home.captain];
  const conflicts=new Set(c.matches.filter(m=>[t.id,home.id].some(id=>m.teamId===id||m.awayId===id)||
    m.players.some(p=>p.answer==="yes"&&captains.includes(p.uid))).map(m=>m.bookingId));
  for(const g of c.games||[])if(!g.cancelled&&(captains.includes(g.hostId)||g.players.some(p=>captains.includes(p.uid))))conflicts.add(g.bookingId);
  const busy=c.bookings.filter(b=>b.status==="confirmed"&&b.date===o.date&&(captains.includes(b.userId)||conflicts.has(b.id)));
  for(const r of playing(c,t.sport).filter(r=>cover(r,range))){
    const params={resourceId:r.id,date:o.date,minutes:o.minutes};
    const key=JSON.stringify(params);
    if(!cache.has(key))cache.set(key,slots(c,{id:"",role:"player"},params,ctx));
    for(const start of cache.get(key)){
      const end=endOf(start,o.minutes);
      if(start<range.from||end>range.until)continue;
      const slot={resourceId:r.id,date:o.date,start,end,sport:t.sport};
      if(busy.some(b=>clash(b,slot)))continue;
      const {total}=quote(c,player(home),slot,ctx);
      picks.push({...slot,field:r.name,indoor:!!r.indoor,total});
    }
  }
  return picks.sort((a,b)=>a.start.localeCompare(b.start)||a.total-b.total);
}
function season(c,u,a,ctx,db){
  need(admin(c,u),"Solo la direzione del centro può creare una stagione.");
  const from=date(a.from,ctx.today,dateAfter(ctx.today,365));
  const until=date(a.until,from,dateAfter(from,365));
  const title=text(a.title,60),capacity=number(a.capacity,1,30),sport=text(a.sport,45);
  need(playing(c,sport).length,"Sport non disponibile in questa sede.");
  need(!db.seasons.some(s=>s.title.toLowerCase()===title.toLowerCase()&&s.sport===sport&&s.capacity===capacity&&s.until>=from&&s.from<=until),"Esiste già una stagione con questo nome e formato.");
  const row={id:ctx.id(),title,from,until,sport,capacity,prize:a.prize?text(a.prize,140):"",final:a.final===true};
  row.promote=number(a.promote??0,0,50);
  row.relegate=number(a.relegate??0,0,50);
  row.monthlyPrize=a.monthlyPrize?text(a.monthlyPrize,100):"";
  log(c,u,ctx,"Nuova Tap&Play League",title);
  db.seasons.push(row);
  return {id:row.id};
}
function open(c,u,a,ctx,db){
  const t=team(c,a.teamId);
  need(owns(c,a.teamId,u));
  const o={id:ctx.id(),teamId:t.id,seasonId:a.seasonId?text(a.seasonId,128):"",final:a.final===true,
    date:date(a.date,ctx.today,dateAfter(ctx.today,365)),from:hour(a.from),until:hour(a.until),minutes:number(a.minutes,60,120),capacity:number(a.capacity,1,30),cover:a.cover};
  need(o.minutes%30===0&&["any","indoor","outdoor"].includes(o.cover)&&endOf(o.from,o.minutes)<=o.until&&
    o.date+endOf(o.until,-o.minutes)>stamp(ctx),"Controlla fascia e durata della partita.");
  need(!closureOn(c,o.date),"Il centro è chiuso.");
  need(validSeason(c,db,o,ctx,t),"Periodo, squadra o formato non validi per questa stagione.");
  need(!db.open.some(x=>x.teamId===t.id&&sameWindow(x,o)),"Hai già una ricerca per questa fascia.");
  need(db.open.filter(x=>x.teamId===t.id).length<20,"Hai già 20 ricerche attive.");
  need(playing(c,t.sport).some(r=>cover(r,o)&&slots(c,player(t),{resourceId:r.id,date:o.date,minutes:o.minutes},ctx).some(start=>start>=o.from&&endOf(start,o.minutes)<=o.until)),"Nessun campo prenotabile nella fascia scelta.");
  db.open.push(o);
  for(const other of db.open){
    if(other!==o&&sameWindow(other,o)&&compatible(c,db,other,ctx,t)&&available(c,db,other,t,ctx).length){
      notify(c,team(c,other.teamId).captain,ctx,t.name+" è compatibile con la tua ricerca del "+o.date.split("-").reverse().join("/")+". Apri Sfide.");
    }
  }
  return {id:o.id};
}
