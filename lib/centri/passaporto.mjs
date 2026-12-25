import {publicField} from "./book.mjs";
import {wasAbsent,wasPresent} from "./sport.mjs";
import {leagueTables} from "./sfide.mjs";

// Il passaporto è un riepilogo personale per sede. Niente profili familiari, import o copie dello storico.
const connected=u=>!!u?.id&&!u.id.startsWith("ospite-");
const metrics=["played","wins","goals","assists","mvp"];
const empty=()=>({played:0,wins:0,draws:0,losses:0,goals:0,assists:0,mvp:0});
function add(t,x){
  t.played++;
  t[x.outcome]++;
  t.goals+=x.goals;t.assists+=x.assists;
  if(x.mvp)t.mvp++;
}
function badges(stats,titles,current){
  return [
    ["Prima partita","played",1],
    ["Dieci in campo","played",10],
    ["Prima vittoria","wins",1],
    ["Cinque vittorie","wins",5],
    ["Bomber","goals",10],
    ["Regista","assists",5],
    ["MVP","mvp",1],
    ["Campione","titles",1],
    ["Obiettivo del mese","target",1]
  ].map(([label,metric,target])=>{
    const value=metric==="titles"?titles:metric==="target"?Number(current):stats[metric];
    return {label,metric,target,value,earned:value>=target};
  });
}
export function passaportoAction(c,u,a,ctx){
  if(!connected(u))throw Error("Accedi con il tuo account Tap&Play.");
  if(!["passaporto.goal","passaporto.remove"].includes(a.type))throw Error("Operazione non disponibile.");
  const others=(c.passaportoGoals||[]).filter(p=>p.userId!==u.id);
  if(a.type==="passaporto.goal"){
    if(!metrics.includes(a.metric)||!Number.isSafeInteger(a.target)||a.target<1||a.target>500)throw Error("Scegli un obiettivo da 1 a 500.");
    others.push({userId:u.id,metric:a.metric,target:a.target});
  }
  c.passaportoGoals=others;
  return {};
}
export function passaportoView(c,u,ctx){
  if(!connected(u))return {passaporto:null};
  const profile=c.profiles.find(p=>p.uid===u.id);
  const ownTeams=new Map(),history=[],stats=empty(),month=empty();
  const teams=new Map(c.teams.map(t=>[t.id,t]));
  const team=(id,active)=>{
    const t=teams.get(id);if(!t)return;
    if(!ownTeams.has(id))ownTeams.set(id,{name:t.name,sport:t.sport,active,captain:t.captain===u.id,stats:empty()});
    return ownTeams.get(id);
  };
  for(const t of c.teams)if(t.roster.some(p=>p.uid===u.id))team(t.id,true);
  const events=new Map((c.sfide?.fixtures||[]).map(f=>[f.id,f]));
  const bookings=c.matches.length?new Map(c.bookings.map(b=>[b.id,b])):null;
  const seasons=new Map((c.sfide?.seasons||[]).map(s=>[s.id,s]));
  const participation=new Set();
  for(const m of c.matches){
    if(!m.score)continue;
    const p=m.players.find(p=>p.uid===u.id&&p.answer==="yes");
    if(!p||p.side!==m.teamId&&p.side!==m.awayId)continue;
    const b=bookings.get(m.bookingId);
    if(b?.status!=="confirmed"||b.date+b.end>ctx.today+ctx.time||!publicField(c,b.resourceId)||wasAbsent(c,b,u.id))continue;
    const f=events.get(m.sfidaId);
    if(m.sfidaId&&(!f?.confirmed||f.matchId!==m.id))continue;
    const home=p.side===m.teamId,score=m.score;
    const own=team(p.side,false);if(!own)continue;
    const rival=teams.get(home?m.awayId:m.teamId);
    const goalsFor=home?score.home:score.away,against=home?score.away:score.home;
    const playoff=goalsFor===against&&f?.final&&f.winner;
    const outcome=playoff?(f.winner===(home?"home":"away")?"wins":"losses"):goalsFor>against?"wins":goalsFor===against?"draws":"losses";
    const row={date:b.date,start:b.start,sport:b.sport,team:own.name,opponent:rival?.name||"Avversari",goalsFor,against,outcome,
      goals:score.goals?.find(g=>g.id===p.id)?.count||0,assists:score.assists?.find(g=>g.id===p.id)?.count||0,
      mvp:score.mvp===p.id||!!score.teamMvp?.includes(p.id),presence:wasPresent(c,b,u.id),
      league:seasons.get(f?.seasonId)?.title||"",final:!!f?.final,playoff:!!playoff,verified:!!f?.confirmed};
    history.push(row);add(stats,row);add(own.stats,row);
    if(row.date.slice(0,7)===ctx.today.slice(0,7))add(month,row);
    if(f?.seasonId)participation.add(JSON.stringify([f.seasonId,p.side]));
  }
  const trophies=[];
  if(participation.size)for(const s of leagueTables(c,ctx)){
    if(!s.championId||!participation.has(JSON.stringify([s.id,s.championId])))continue;
    trophies.push({title:s.title,team:s.champion,sport:s.sport,from:s.from,until:s.until});
  }
  const g=c.passaportoGoals?.find(p=>p.userId===u.id);
  const goal=g?{metric:g.metric,target:g.target,value:month[g.metric]}:null;
  const rewards=badges(stats,trophies.length,goal&&goal.value>=goal.target);
  if(!goal)rewards.pop();
  history.sort((a,b)=>(b.date+b.start).localeCompare(a.date+a.start));
  return {passaporto:{
    profile:profile?{name:profile.name,sport:profile.sport,role:profile.role,level:profile.level}:null,
    stats,month,goal,badges:rewards,trophies,teams:[...ownTeams.values()],history
  }};
}
