import {matched,seasonOf} from "./club-play.mjs";
import {startsAt} from "../../public/centri/cancellation.mjs";

// The competition and ballots never need account names, contact details or booking prices.
const awards=["Migliore in campo","Miglior portiere","Gol più bello","Fair play"];
const check=(when,text)=>{if(!when)throw Error(text)};
const same=(a,b)=>a.toLocaleLowerCase("it-IT")===b.toLocaleLowerCase("it-IT");
function teamName(raw){
  const name=typeof raw==="string"?raw.normalize("NFC").trim().replace(/ +/g," "):"";
  check(/^[\p{L}\p{N}][\p{L}\p{N} .'’&-]{1,29}$/u.test(name)&&!/(?:\d[ .-]*){6}/.test(name),
    "Scegli un nome squadra da 2 a 30 caratteri, senza recapiti.");
  return name;
}
const integer=(n,max,min=0)=>Number.isInteger(n)&&n>=min&&n<=max;

// Ties at the qualification boundary share their rank. A team must have played to qualify.
function standings(teams,games,places){
  const stats=new Map(teams.map(({id,name,badge})=>[id,{id,name,badge,played:0,wins:0,draws:0,points:0,diff:0,made:0}]));
  function tally(team,goals,against){
    team.played++;
    team.made+=goals;
    team.diff+=goals-against;
    if(goals>against){team.points+=3;team.wins++}
    else if(goals===against){team.points++;team.draws++}
  }
  for(const g of games){
    const home=stats.get(g.home),away=stats.get(g.away);
    if(!home||!away||!g.score)continue;
    tally(home,g.score[0],g.score[1]);
    tally(away,g.score[1],g.score[0]);
  }
  const compare=(a,b)=>Number(b.played>0)-Number(a.played>0)||b.points-a.points||b.diff-a.diff||b.made-a.made;
  return [...stats.values()].sort((a,b)=>compare(a,b)||a.name.localeCompare(b.name,"it"))
    .map((team,i,all)=>{
      team.rank=i&&compare(team,all[i-1])===0?all[i-1].rank:i+1;
      team.finalist=team.played>0&&team.rank<=places;
      return team;
    });
}

const windowMs=48*3600000;
const inSeason=(match,season)=>match.date>=season.start&&match.date<=season.end;
const previousSeason=season=>seasonOf((Number(season.start.slice(0,4))-1)+"-09-01");
const latestFirst=(a,b)=>(b.date+b.start).localeCompare(a.date+a.start);
const endTime=match=>startsAt({date:match.date,start:match.end});
const ended=(match,ctx)=>endTime(match)<=Date.parse(ctx.clock.now);
const before=(match,ctx)=>startsAt(match)>Date.parse(ctx.clock.now);
const sameBooking=(a,b)=>a.centerId===b.centerId&&a.bookingId===b.bookingId;
const sameTime=(a,b)=>a.date===b.date&&a.start===b.start&&a.end===b.end&&a.sport===b.sport;
const person=(ctx,id)=>ctx.db.people.find(p=>p.id===id&&!p.hidden);
const team=(state,id)=>state.teams.find(t=>t.id===id);
const director=ctx=>ctx.account.role==="admin"&&!ctx.account.desk;
const validSlot=b=>b?.status==="confirmed"&&!b.noShowAt&&!b.paused&&!b.noShow&&!b.deletedAt&&!b.cancelled&&!b.refund&&!b.refunded&&!b.refundedAt;
const eligible=(center,b)=>validSlot(b)&&center.resources?.some(r=>r.id===b.resourceId&&r.public!==false&&r.active!==false&&r.sports?.includes(b.sport))&&
  !center.closures?.some(x=>x.from<=b.date&&b.date<=x.until);
const info=(a,ctx)=>({sport:a.sport,date:a.date,start:a.start,end:a.end,venue:ctx.centers.find(c=>c.id===a.centerId)?.name});
function current(ctx){
  const {teams=[],games=[],ballots=[],places=[]}=ctx.db.league||{};
  return {teams,games,ballots,places};
}
function sports(ctx){
  const all=ctx.centers.flatMap(c=>(c.resources||[]).filter(r=>r.active!==false&&r.public!==false).flatMap(r=>r.sports||[]));
  return [...new Set(all)].sort((a,b)=>a.localeCompare(b,"it"));
}
function verified(ctx,a){
  return ended(a,ctx)&&matched(ctx,a)&&validSlot(ctx.centers.find(c=>c.id===a.centerId)?.bookings.find(b=>b.id===a.bookingId));
}
function currentGame(ctx,state,g){
  if(g.withdrawn)return false;
  const c=ctx.centers.find(x=>x.id===g.centerId);
  const b=c?.bookings?.find(x=>x.id===g.bookingId);
  if(!c||!team(state,g.home)||!team(state,g.away))return false;
  if(ended(g,ctx)){
    const a=ctx.db.attendance.find(a=>sameBooking(a,g)&&sameTime(a,g));
    if(g.score&&!a)return false;
    if(a)return verified(ctx,a)&&a.resourceId===g.resourceId;
  }
  return eligible(c,b)&&sameTime(g,b)&&b.userId===person(ctx,team(state,g.home).captain)?.uid&&b.resourceId===g.resourceId;
}
function available(ctx,state){
  const slots=[];
  for(const c of ctx.centers)for(const b of c.bookings||[]){
    if(b.userId!==ctx.account.id||!eligible(c,b)||!before(b,ctx)||!inSeason(b,ctx.season))continue;
    const key={centerId:c.id,bookingId:b.id};
    if(state.games.some(g=>sameBooking(g,key)&&currentGame(ctx,state,g)))continue;
    slots.push({...key,...info({...b,centerId:c.id},ctx),resourceId:b.resourceId});
  }
  return slots.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
}
function presentCaptains(ctx,state,g){
  const a=ctx.db.attendance.find(a=>sameBooking(a,g)&&sameTime(a,g));
  return !!a&&verified(ctx,a)&&[g.home,g.away].every(id=>{
    const captain=team(state,id)?.captain;
    return g.retired&&g.score&&captain===null||a.players.includes(captain);
  });
}
// A venue registers attendance only once. The result deadline is the later
// of the season boundary (Rome time) and 48 hours after that registration.
function resultStatus(ctx,state,g){
  if(!g.accepted||g.score||!ended(g,ctx))return {};
  const now=Date.parse(ctx.clock.now),end=endTime(g);
  const row=ctx.db.attendance.find(a=>sameBooking(a,g));
  if(!row)return now<end+windowMs
    ?{status:"attendance",deadline:end+windowMs}
    :{status:"attendanceExpired",closed:true};
  if(!presentCaptains(ctx,state,g))return {status:"incomplete",closed:true};
  const season=seasonOf(g.date);
  const midnight=startsAt({date:season.end,start:"24:00"});
  const recorded=Date.parse(row.recordedAt);
  const confirmed=recorded>=end&&recorded<end+windowMs?recorded:end;
  const deadline=Math.max(midnight,confirmed+windowMs);
  return now<deadline?{status:"result",deadline}:{status:"resultExpired",closed:true};
}
export function leaguePlayers(ctx,centerId,bookingId){
  const state=current(ctx);
  const g=state.games.find(g=>g.accepted&&g.centerId===centerId&&g.bookingId===bookingId&&currentGame(ctx,state,g));
  return g?[...new Set([g.home,g.away].flatMap(id=>team(state,id).roster))].filter(id=>person(ctx,id)):[];
}
function voters(ctx,a){
  return [...new Set(a.players)].filter(id=>person(ctx,id));
}
function votesFor(ctx,state,a,players){
  return state.ballots.filter(b=>sameBooking(b,a)&&sameTime(b,a)&&players.includes(b.by));
}
function card(ctx,state,a){
  const self=ctx.me.id,players=voters(ctx,a);
  if(players.length<2||!players.includes(self)||!verified(ctx,a))return null;
  const deadline=endTime(a)+windowMs;
  const votes=votesFor(ctx,state,a,players);
  const locked=Date.parse(ctx.clock.now)>=deadline||votes.length>=players.length;
  const voted=votes.some(b=>b.by===self);
  const summary={...info(a,ctx),me:ctx.me.alias,locked,voted,deadline,prizes:[]};
  if(!locked&&!voted){
    summary.bookingId=a.bookingId;summary.centerId=a.centerId;
    summary.choices=players.filter(id=>id!==self).map(id=>({id,alias:person(ctx,id).alias}));
  }
  if(locked){
    summary.winners=awards.map((name,i)=>{
      const tally=new Map();
      for(const row of votes){
        const id=row.picks[i];
        if(id&&players.includes(id))tally.set(id,(tally.get(id)||0)+1);
      }
      const top=Math.max(0,...tally.values());
      const ids=players.filter(id=>tally.get(id)===top);
      if(ids.includes(self))summary.prizes.push(name);
      return {name,aliases:ids.map(id=>person(ctx,id).alias)};
    }).filter(row=>row.aliases.length);
  }
  return summary;
}
function matchView(ctx,state,g){
  const home=team(state,g.home),away=team(state,g.away);
  const side=home.captain===ctx.me.id?0:away.captain===ctx.me.id?1:-1;
  const captain=side!==-1;
  const involved=captain||g.accepted&&(home.roster.includes(ctx.me.id)||away.roster.includes(ctx.me.id));
  if(!involved&&!g.score||!currentGame(ctx,state,g)||!g.accepted&&!before(g,ctx))return null;
  const finished=ended(g,ctx);
  const result=resultStatus(ctx,state,g);
  const canScore=captain&&result.status==="result";
  const name=t=>t.name;
  return {id:g.id,...info(g,ctx),home:name(home),away:name(away),side,involved,finished,...result,
    canScore,canReply:side===1&&!g.accepted,canWithdraw:captain&&before(g,ctx),accepted:g.accepted,
    score:g.score||null,own:canScore?g.reports[side]:null,other:canScore?g.reports[1-side]:null};
}
function rankings(state,options,season,measured,archive=false){
  const played=new Set(measured.flatMap(g=>[g.home,g.away]));
  const playedSports=archive?new Set(measured.map(g=>g.sport)):new Set([...options,...state.teams.map(t=>t.sport)]);
  return [...playedSports].map(sport=>{
    const teams=state.teams.filter(t=>t.sport===sport&&(!archive&&t.captain||played.has(t.id)));
    const places=state.places.find(p=>p.sport===sport&&p.start===season.start)?.count||0;
    return {sport,places,rows:standings(teams,measured,places)};
  });
}
export function leagueView(ctx){
  const state=current(ctx),active=!!ctx.me&&!ctx.me.hidden&&ctx.me.uid===ctx.account.id&&!ctx.account.desk;
  if(!active&&!director(ctx))return {};
  const options=sports(ctx);
  const last=previousSeason(ctx.season);
  const measured=state.games.filter(g=>g.score&&presentCaptains(ctx,state,g)&&currentGame(ctx,state,g));
  const tables=rankings(state,options,ctx.season,measured.filter(g=>inSeason(g,ctx.season)));
  const previousGames=measured.filter(g=>inSeason(g,last)).sort(latestFirst);
  const archive=rankings(state,options,last,previousGames,true);
  const previous=archive.length?{season:last,tables:archive}:undefined;
  if(!active)return {tables,previous};
  const teams=state.teams.filter(t=>person(ctx,t.captain)||t.roster.includes(ctx.me.id)).map(({id,sport,name,badge,captain,roster,code})=>{
    const member=roster.includes(ctx.me.id),owner=captain===ctx.me.id;
    return {id,sport,name,badge,member,owner,...(owner?{code}:{}),
      ...(member?{roster:roster.map(id=>person(ctx,id)?.alias).filter(Boolean)}:{})};
  });
  // An August match can still be awaiting attendance or the two captains.
  // Only recent unfinished games continue to appear in the challenges list.
  const games=state.games.filter(g=>inSeason(g,ctx.season)||!g.score&&inSeason(g,last)&&Date.parse(ctx.clock.now)-endTime(g)<30*86400000)
    .map(g=>matchView(ctx,state,g)).filter(Boolean).sort(latestFirst);
  if(previous)previous.games=archive.flatMap(t=>previousGames.filter(g=>g.sport===t.sport).slice(0,6))
    .map(g=>matchView(ctx,state,g)).filter(Boolean);
  const cards=ctx.db.attendance.filter(a=>a.players.includes(ctx.me.id)&&Date.parse(ctx.clock.now)-endTime(a)<30*86400000)
    .map(a=>card(ctx,state,a)).filter(Boolean).sort(latestFirst);
  const slots=available(ctx,state).filter(x=>teams.some(t=>t.owner&&t.sport===x.sport));
  return {sports:options,teams,games,cards,tables,slots,previous};
}
function uniqueTeam(state,me,sport){
  check(!state.teams.some(t=>t.sport===sport&&t.roster.includes(me.id)),"Fai già parte di una squadra per questo sport.");
}
function alert(ctx,state,g,side,message){
  const other=team(state,side===0?g.away:g.home);
  ctx.notify(other.captain,message+" · "+g.date.split("-").reverse().join("/")+" "+g.start);
}
export function leagueAction(ctx,input){
  const state=current(ctx),{me}=ctx;
  const {type,sport}=input;
  ctx.db.league=state;
  if(type==="league.qualify"){
    check(director(ctx),"Solo la direzione può decidere i posti per le finali.");
    check((sports(ctx).includes(sport)||state.teams.some(t=>t.sport===sport))&&integer(input.count,64),"Scegli uno sport e un numero di posti da 0 a 64.");
    const start=ctx.season.start;
    check(input.start===undefined||input.start===start,"È iniziata una nuova stagione. Aggiorna la classifica.");
    state.places=state.places.filter(p=>p.sport!==sport||p.start!==start);
    state.places.push({sport,start,count:input.count});
    return "Posti per le finali aggiornati.";
  }
  check(me&&!me.hidden&&me.uid===ctx.account.id&&!ctx.account.desk,"Attiva il tuo profilo Club per partecipare.");
  if(type==="league.create"){
    const name=teamName(input.name);
    check(sports(ctx).includes(sport)&&integer(input.badge,5),"Scegli lo sport e lo stemma.");
    uniqueTeam(state,me,sport);
    check(!state.teams.some(t=>t.sport===sport&&same(t.name,name)),"Questo nome è già in uso per lo sport scelto.");
    state.teams.push({id:ctx.id(),code:ctx.id(),name,sport,badge:input.badge,captain:me.id,roster:[me.id]});
    return "Squadra iscritta. Invita i tuoi compagni con il codice privato.";
  }
  if(type==="league.join"){
    const t=state.teams.find(t=>t.code&&typeof input.code==="string"&&t.code===input.code.trim()&&person(ctx,t.captain));
    check(t,"Codice squadra non valido.");
    uniqueTeam(state,me,t.sport);
    check(t.roster.length<40,"Rosa completa.");
    t.roster.push(me.id);
    return "Sei nella rosa.";
  }
  if(type==="league.rotate"||type==="league.leave"){
    const t=team(state,input.teamId);
    check(t?.roster.includes(me.id),"Squadra non disponibile.");
    if(type==="league.rotate"){
      check(t.captain===me.id,"Solo il capitano può cambiare il codice.");
      t.code=ctx.id();
      return "Il vecchio codice è stato disattivato.";
    }
    check(t.captain!==me.id,"Il capitano non può lasciare la squadra.");
    t.roster=t.roster.filter(id=>id!==me.id);
    return "Hai lasciato la squadra.";
  }
  if(type==="league.vote"){
    const a=ctx.db.attendance.find(a=>sameBooking(a,input));
    check(a&&a.players.includes(me.id)&&verified(ctx,a),"Votano solo i presenti confermati dal centro a partita finita.");
    check(Date.parse(ctx.clock.now)<endTime(a)+windowMs,"Votazioni concluse.");
    const players=voters(ctx,a);
    check(!votesFor(ctx,state,a,players).some(b=>b.by===me.id),"Hai già inviato la pagella.");
    const picks=input.picks;
    check(Array.isArray(picks)&&picks.length===4&&picks.some(Boolean)&&Array.from(picks).every(id=>id===null||(players.includes(id)&&id!==me.id)),
      "Scegli almeno un altro giocatore presente. Puoi saltare le altre categorie.");
    const {centerId,bookingId,date,start,end,sport}=a;
    state.ballots.push({centerId,bookingId,date,start,end,sport,by:me.id,picks:[...picks]});
    return "Pagella inviata.";
  }
  if(type==="league.invite"){
    const h=team(state,input.home),a=team(state,input.away);
    check(h?.captain===me.id&&a&&person(ctx,a.captain)&&h!==a&&a.captain!==me.id&&a.sport===h.sport,"Scegli due squadre diverse dello stesso sport.");
    const slot=available(ctx,state).find(s=>sameBooking(s,input)&&s.sport===h.sport);
    check(slot,"Serve una tua prenotazione futura libera per la sfida.");
    check(!state.games.some(prev=>sameBooking(prev,slot)&&sameTime(prev,slot)&&prev.away===a.id),
      "Hai già invitato questa avversaria per la stessa partita. Scegli un’altra squadra.");
    const g={id:ctx.id(),home:h.id,away:a.id,...slot,accepted:false,reports:[null,null],score:null};
    state.games.push(g);
    alert(ctx,state,g,0,"Hai ricevuto una sfida in League");
    return "Sfida inviata al capitano.";
  }
  const g=state.games.find(g=>g.id===input.matchId);
  check(g&&(inSeason(g,ctx.season)||type==="league.score"&&inSeason(g,previousSeason(ctx.season)))&&currentGame(ctx,state,g),"Sfida non più disponibile.");
  const home=team(state,g.home),away=team(state,g.away);
  const side=home.captain===me.id?0:away.captain===me.id?1:-1;
  check(side!==-1,"Operazione riservata ai capitani.");
  if(type==="league.withdraw"){
    check(before(g,ctx),"Partita già iniziata.");
    g.withdrawn=true;
    alert(ctx,state,g,side,"Sfida ritirata. La prenotazione resta invariata");
    return "Sfida ritirata. Il campo resta prenotato.";
  }
  if(type==="league.accept"){
    check(side===1&&!g.accepted&&before(g,ctx),"Invito non disponibile.");
    const shared=[g.home,g.away];
    check(!state.games.some(x=>x.accepted&&[x.home,x.away].some(id=>shared.includes(id))&&
      x.date===g.date&&x.start<g.end&&x.end>g.start&&currentGame(ctx,state,x)),"Una delle due squadre ha già una partita a quest’ora.");
    g.accepted=true;
    alert(ctx,state,g,side,"Sfida accettata in League");
    return "Sfida accettata.";
  }
  const result=resultStatus(ctx,state,g);
  check(!result.closed,"Sfida chiusa. Aggiorna la pagina per vedere il motivo.");
  check(type==="league.score"&&result.status==="result",
    "Il risultato richiede una sfida accettata e la conferma delle presenze dei due capitani a fine gara.");
  check(integer(input.left,300)&&integer(input.right,300),"Indica un punteggio da 0 a 300 per parte.");
  const score=[input.left,input.right];
  const matches=row=>row&&row[0]===score[0]&&row[1]===score[1];
  check(!matches(g.reports[side]),"Risultato già inviato.");
  const initial=!g.reports[side];
  g.reports[side]=score;
  if(matches(g.reports[1-side])){
    g.score=score;
    alert(ctx,state,g,side,"Risultato confermato da entrambi i capitani");
    return "Risultato confermato. Classifica "+seasonOf(g.date).label+" aggiornata.";
  }
  if(initial)alert(ctx,state,g,side,"Controlla il risultato della sfida");
  return g.reports[1-side]?"Punteggi diversi. Verificateli prima della conferma.":"In attesa della conferma avversaria.";
}

// Called exclusively by the preview fixture. No account or real booking is created.
export function leagueSeed(ctx){
  if(!ctx.me||ctx.db.league?.teams?.length)return;
  const rows=ctx.db.attendance.filter(a=>inSeason(a,ctx.season)&&ended(a,ctx)&&a.players.length>1).sort((a,b)=>endTime(b)-endTime(a));
  const recent=rows.find(a=>a.players.includes(ctx.me.id))||rows[0];
  const sport=recent?.sport||sports(ctx)[0];
  if(!sport)return;
  const names=["Leoni","Orobici","Fulmini","Stellati"];
  const state=current(ctx);
  const roster=[ctx.me.id,...new Set([...rows.flatMap(a=>a.players),...ctx.db.people.map(p=>p.id)].filter(id=>id!==ctx.me.id))];
  state.teams=roster.slice(0,4).map((captain,i)=>({
    id:ctx.id(),name:names[i],sport,badge:i,captain,code:ctx.id(),roster:roster.filter((_,k)=>k%4===i)
  }));
  state.places=[{sport,start:ctx.season.start,count:2}];
  for(const [i,a] of rows.filter(a=>a.sport===sport).entries()){
    const players=voters(ctx,a);
    const [home,away]=state.teams.filter(t=>players.includes(t.captain));
    if(home&&away){
      const score=[i+2,i+1];
      state.games.push({id:ctx.id(),...info(a,ctx),resourceId:a.resourceId,centerId:a.centerId,bookingId:a.bookingId,
        home:home.id,away:away.id,score,accepted:true,reports:[score,score]});
    }
    const {centerId,bookingId,date,start,end}=a;
    for(const by of players){
      if(a===recent&&by===ctx.me.id)continue;
      const others=players.filter(p=>p!==by);
      if(!others.length)continue;
      state.ballots.push({centerId,bookingId,date,start,end,sport,by,
        picks:awards.map((_,k)=>others[k%others.length])});
    }
  }
  ctx.db.league=state;
}
