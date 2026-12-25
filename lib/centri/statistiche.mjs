import {publicField} from "./book.mjs";
const requireTeam=(condition,message)=>{if(!condition)throw Error(message)};
function teamInt(value, min, max) {
  const num = Number(value);
  requireTeam(typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value)), "Inserisci un numero intero");
  requireTeam(Number.isSafeInteger(num) && num >= min && num <= max, `Inserisci un numero da ${min} a ${max}`);
  return num;
}

// Estende la vista solo con statistiche della parte di rosa già visibile.
export function statsView(data){
  for(const match of data.matches){
    if(!match.score)continue;
    const ids=new Set(match.players.map(p=>p.id));
    const s=match.score;
    s.teamMvp=(s.teamMvp||[]).filter(id=>ids.has(id));
    s.assists=(s.assists||[]).filter(g=>ids.has(g.id));
    if(match.players.some(p=>p.mine&&p.answer==="yes"&&p.id!==s.mvp&&s.teamMvp.includes(p.id))){
      const profile=data.profiles.find(p=>p.mine);
      if(profile?.stats)profile.stats.mvp++;
    }
  }
  return data;
}
export function recordStats(c,u,a,ctx){
  requireTeam(u.id&&c.profiles.some(p=>p.uid===u.id),"Completa prima il tuo profilo sportivo");
  const m=c.matches.find(x=>x.id===a.matchId);
  requireTeam(m,"Partita non trovata");
  const b=c.bookings.find(x=>x.id===m.bookingId);
  requireTeam(b?.status==="confirmed"&&publicField(c,b.resourceId),"Prenotazione annullata o indisponibile");
  const host=c.teams.find(t=>t.id===m.teamId)?.captain===u.id;
  if(a.type==="team.score"||a.type==="team.stats"){
    const annotation=a.type==="team.stats";
    const side=host?m.teamId:m.awayId;
    if(annotation){
      const guest=c.teams.find(t=>t.id===m.awayId);
      requireTeam(m.sfidaId&&m.score&&c.sfide?.fixtures?.some(f=>f.id===m.sfidaId&&f.confirmed)&&
        (host||guest?.captain===u.id),"Statistiche riservate ai capitani dopo la verifica della sfida");
    }else{
      requireTeam(host,"Risultato riservato al capitano di casa");
    }
    requireTeam(b.date+b.end<=ctx.today+ctx.time,"Attendi la fine della partita");
    const score=annotation?structuredClone(m.score):{home:teamInt(a.home,0,150),away:teamInt(a.away,0,150),mvp:a.mvp||"",goals:[]};
    const present=m.players.filter(p=>p.answer==="yes"&&(!annotation||p.side===side));
    const ids=new Set(present.map(p=>p.id));
    requireTeam(!a.mvp||ids.has(a.mvp),"MVP non presente");
    if(annotation){
      score.teamMvp=(score.teamMvp||[]).filter(k=>!ids.has(k));
      if(a.mvp)score.teamMvp.push(a.mvp);
    }
    score.goals=score.goals.filter(k=>!ids.has(k.id));
    score.assists=(score.assists||[]).filter(k=>!ids.has(k.id));
    for(const id of ids){
      score.goals.push({id,count:teamInt(a.goals?.[id]??0,0,150)});
      score.assists.push({id,count:teamInt(a.assists?.[id]??0,0,150)});
    }
    for(const teamId of annotation?[side]:[m.teamId,m.awayId])if(teamId){
      const total=teamId===m.teamId?score.home:score.away;
      let goals=0,assists=0;
      for(const p of present.filter(p=>p.side===teamId)){
        const scored=score.goals.find(x=>x.id===p.id).count;
        const assisted=score.assists.find(x=>x.id===p.id).count;
        requireTeam(scored+assisted<=total,"Gol e assist dello stesso giocatore superano il punteggio");
        goals+=scored;assists+=assisted;
      }
      requireTeam(goals<=total,"I gol indicati superano il punteggio");
      requireTeam(assists<=total,"Gli assist indicati superano il punteggio");
    }
    m.score=score;
    return {id:m.id};
  }
  throw Error("Operazione non valida");
}
