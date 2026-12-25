import {closureOn,publicField} from "./book.mjs";

/** Squadre del singolo centro. Solo il capitano può convocare la rosa e registrare i risultati. */
const teamRoles = ["Giocatore", "Portiere", "Difensore", "Centrocampista", "Attaccante"];
const demandRoles = ["Giocatore", "Portiere"];
function requireTeam(condition, message) {
  if (!condition) throw new Error(message);
}
function teamText(value, max = 40) {
  requireTeam(typeof value === "string" && value.trim().length > 0 && value.trim().length <= max &&
    !/[\x00-\x1f\x7f]/.test(value), "Testo mancante o troppo lungo");
  return value.trim().replace(/ +/g, " ");
}
function teamInt(value, min, max) {
  const num = Number(value);
  requireTeam(typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value)), "Inserisci un numero intero");
  requireTeam(Number.isSafeInteger(num) && num >= min && num <= max, `Inserisci un numero da ${min} a ${max}`);
  return num;
}
function memberRole(role) {
  requireTeam(teamRoles.includes(role), "Ruolo non valido");
  return role;
}
function sameSport(a, b) {
  return typeof a === "string" && typeof b === "string" && a.trim().toLowerCase() === b.trim().toLowerCase();
}

function teamNotify(c,ctx,userId,text,extra={}) {
  if (userId) c.notifications.push({id:ctx.id(),userId,phone:"",text,at:ctx.now,kind:"team",...extra});
}
function teamFuture(b,ctx) {
  return b?.status === "confirmed" && b.date + b.start > ctx.today + ctx.time;
}
function teamEventName(b) {
  return b.date.split("-").reverse().join("/") + " alle " + b.start;
}
function teamAvailable(profile,b,role) {
  const day = new Date(b.date + "T12:00Z").getUTCDay();
  return profile.available && sameSport(profile.sport,b.sport) &&
    (!profile.days.length || profile.days.includes(day)) &&
    (role !== "Portiere" || profile.role === role);
}
function teamPlayer(t,profile,ctx) {
  return {id:ctx.id(),uid:profile.uid,name:profile.name,role:profile.role,side:t.id};
}
function teamInvite(c,m,b,player,ctx,answer="pending") {
  m.players.push({...player,answer});
  if (answer === "pending") teamNotify(c,ctx,player.uid,`Convocazione per ${teamEventName(b)}. Conferma nella sezione Squadre.`);
}
function teamCapacity(m,side) {
  return m.capacity - m.players.filter(p=>p.side===side && p.answer==="yes").length;
}
function teamPlayerIsFree(c,uid,b,match) {
  if(!uid)return;
  const overlaps=other=>{
    const slot=c.bookings.find(s=>s.id===other.bookingId);
    return slot?.status==="confirmed" && slot.date===b.date && slot.start<b.end && slot.end>b.start;
  };
  const teamBusy=c.matches.some(other=>other!==match && other.players.some(pl=>pl.uid===uid && pl.answer==="yes") && overlaps(other));
  // Fermare la ricerca di nuovi giocatori non libera chi si è già iscritto.
  const gameBusy=c.games?.some(g=>!g.cancelled && (g.hostId===uid || g.players.some(p=>p.uid===uid)) && overlaps(g));
  requireTeam(!teamBusy && !gameBusy,"Hai già confermato una partita a quest’ora");
}
function teamSetAnswer(c,m,p,b,answer,ctx) {
  requireTeam(["yes","no"].includes(answer),"Risposta non valida");
  if (answer===p.answer) return;
  if (answer==="yes") {
    requireTeam(teamCapacity(m,p.side)>0,"Posti esauriti");
    teamPlayerIsFree(c,p.uid,b,m);
  }
  p.answer=answer;
  if (answer==="yes" && p.side===m.teamId && (m.need==="Giocatore" || p.role===m.need || teamCapacity(m,m.teamId)===0)) m.need="";
  const captain=c.teams.find(t=>t.id===p.side)?.captain;
  if (captain!==p.uid) teamNotify(c,ctx,captain,`${p.name} ${answer==="yes"?"ha confermato":"ha rinunciato"} per ${teamEventName(b)}.`);
}
function teamSport(c,sport) {
  const value=c.resources.filter(r=>r.active&&r.public!==false).flatMap(r=>r.sports).find(s=>sameSport(s,sport));
  requireTeam(value,"Sport non disponibile in questo centro");
  return value;
}
function teamAllowed(c,u) {
  return c.profiles.find(p=>p.uid===u.id);
}

export function teamAction(c,u,a,ctx) {
  requireTeam(u?.id,"Accedi per continuare");
  const profile=teamAllowed(c,u);
  if(a.type==="team.profile") {
    const days=Array.isArray(a.days)?[...new Set(a.days.map(day=>teamInt(day,0,6)))]:[];
    const next={id:profile?.id||ctx.id(),uid:u.id,name:teamText(a.name,30),sport:teamSport(c,a.sport),
      role:memberRole(a.role),level:teamInt(a.level,1,5),available:a.available===true,alerts:a.alerts===true,days};
    if(profile) Object.assign(profile,next);
    else c.profiles.push(next);
    for(const t of c.teams) for(const p of t.roster) if(p.uid===u.id) Object.assign(p,{name:next.name,role:next.role});
    return {id:next.id};
  }
  requireTeam(profile,"Completa prima il tuo profilo sportivo");
  if(a.type==="team.create") {
    const name=teamText(a.name),sport=teamSport(c,a.sport);
    requireTeam(!c.teams.some(t=>sameSport(t.sport,sport) && sameSport(t.name,name)),"Nome già usato per questo sport");
    const team={id:ctx.id(),code:ctx.id(),name,sport,level:teamInt(a.level,1,5),captain:u.id,roster:[]};
    team.roster.push(teamPlayer(team,profile,ctx));
    c.teams.push(team);
    return {id:team.id};
  }
  if(a.type==="team.join") {
    const team=c.teams.find(t=>t.code===a.code && !!t.code);
    requireTeam(team,"Codice squadra non valido");
    requireTeam(!team.roster.some(p=>p.uid===u.id),"Sei già nella squadra");
    requireTeam(team.roster.length<60,"Rosa completa");
    team.roster.push(teamPlayer(team,profile,ctx));
    teamNotify(c,ctx,team.captain,`${profile.name} è entrato nella rosa di ${team.name}.`);
    return {id:team.id};
  }
  const own=c.teams.find(t=>t.id===a.teamId && t.captain===u.id);
  if(["team.add","team.remove","team.resetCode","team.match"].includes(a.type)) {
    requireTeam(own,"Operazione riservata al capitano");
    if (a.type==="team.resetCode") { own.code=ctx.id(); return {id:own.id}; }
    if (a.type==="team.add") {
      requireTeam(own.roster.length<60,"Rosa completa");
      const player=teamPlayer(own,{uid:null,name:teamText(a.name,30),role:memberRole(a.role)},ctx);
      own.roster.push(player);
      return {id:player.id};
    }
    if (a.type==="team.remove") {
      const player=own.roster.find(p=>p.id===a.playerId);
      requireTeam(player && player.uid!==u.id,"Giocatore non rimovibile");
      own.roster=own.roster.filter(p=>p!==player);
      own.code=ctx.id();
      for(const m of c.matches) if(teamFuture(c.bookings.find(b=>b.id===m.bookingId),ctx))
        m.players=m.players.filter(p=>p.id!==player.id);
      return {id:own.id};
    }
    const b=c.bookings.find(s=>s.id===a.bookingId);
    requireTeam(teamFuture(b,ctx) && b.userId===u.id && sameSport(b.sport,own.sport),"Scegli una tua prenotazione futura per questo sport");
    requireTeam(!closureOn(c,b.date),"Centro chiuso in questa data");
    requireTeam(!c.matches.some(m=>m.bookingId===b.id) && !c.games?.some(g=>!g.cancelled && g.bookingId===b.id),"Partita già organizzata su questa prenotazione");
    const m={id:ctx.id(),bookingId:b.id,teamId:own.id,awayId:null,capacity:teamInt(a.capacity,1,30),
      players:[],need:"",services:[],score:null};
    teamPlayerIsFree(c,u.id,b,m);
    requireTeam(publicField(c,b.resourceId),"Campo non disponibile online");
    const selected=a.playerIds;
    for(const p of own.roster) if(p.uid===u.id || !Array.isArray(selected) || selected.includes(p.id)) {
      teamInvite(c,m,b,p,ctx,p.uid===u.id?"yes":"pending");
    }
    c.matches.push(m);
    return {id:m.id};
  }
  const m=c.matches.find(x=>x.id===a.matchId);
  requireTeam(m,"Partita non trovata");
  const b=c.bookings.find(x=>x.id===m.bookingId);
  requireTeam(b?.status==="confirmed"&&publicField(c,b.resourceId),"Prenotazione annullata o indisponibile");
  const home=c.teams.find(t=>t.id===m.teamId);
  const host=home.captain===u.id;
  const challenge=c.challenges.find(x=>x.matchId===m.id);
  if(a.type==="team.score") {
    requireTeam(host,"Risultato riservato al capitano di casa");
    requireTeam(b.date+b.end<=ctx.today+ctx.time,"Attendi la fine della partita");
    const score={home:teamInt(a.home,0,150),away:teamInt(a.away,0,150),mvp:a.mvp||"",goals:[]};
    const present=m.players.filter(p=>p.answer==="yes");
    requireTeam(!score.mvp || present.some(p=>p.id===score.mvp),"MVP non presente");
    for(const p of present) score.goals.push({id:p.id,count:teamInt(a.goals?.[p.id]??0,0,150)});
    for (const side of [m.teamId,m.awayId]) if(side) {
      const goals=present.filter(p=>p.side===side).reduce((n,p)=>n+score.goals.find(g=>g.id===p.id).count,0);
      requireTeam(goals<=(side===m.teamId?score.home:score.away),"I gol indicati superano il punteggio");
    }
    m.score=score;
    return {id:m.id};
  }
  requireTeam(teamFuture(b,ctx) && !m.score,"Partita non più aperta");
  const withdrawing=(a.type==="team.respond" && a.answer==="no") ||
    (a.type==="team.recruit" && a.role==="") || (a.type==="team.challenge" && challenge?.open);
  requireTeam(withdrawing || !closureOn(c,b.date),"Centro chiuso in questa data");
  if(a.type==="team.respond") {
    const player=m.players.find(p=>p.id===a.playerId);
    const captain=c.teams.find(t=>t.id===player?.side)?.captain;
    requireTeam(player && (player.uid===u.id || (!player.uid && captain===u.id)),"Puoi rispondere solo per te o per gli ospiti della tua squadra");
    teamSetAnswer(c,m,player,b,a.answer,ctx);
  } else if(a.type==="team.enter") {
    requireTeam(m.need && teamAvailable({...profile,available:true},b,m.need),"Ricerca chiusa o ruolo non compatibile");
    requireTeam(!m.players.some(p=>p.uid===u.id),"Hai già una convocazione");
    const player=teamPlayer(home,profile,ctx);
    teamSetAnswer(c,m,player,b,"yes",ctx);
    m.players.push(player);
    // Ogni annuncio apre un singolo posto, senza dare accesso alla rosa.
    m.need="";
  } else if(a.type==="team.accept") {
    requireTeam(!host && own && challenge?.open && !m.awayId && sameSport(own.sport,home.sport) &&
      Math.abs(own.level-home.level)<=1,"Sfida non disponibile per questa squadra");
    requireTeam(!m.players.some(p=>p.uid===u.id),"Sei già nella squadra di casa");
    teamPlayerIsFree(c,u.id,b,m);
    m.awayId=own.id;
    challenge.open=false;
    for(const p of own.roster) if(!p.uid || !m.players.some(q=>q.uid===p.uid)) {
      teamInvite(c,m,b,p,ctx,p.uid===u.id?"yes":"pending");
    }
    teamNotify(c,ctx,home.captain,`${own.name} ha accettato la sfida per ${teamEventName(b)}.`);
  } else {
    requireTeam(host,"Operazione riservata al capitano di casa");
    if(a.type==="team.recruit") {
      requireTeam(a.role==="" || demandRoles.includes(a.role),"Seleziona un ruolo");
      requireTeam(!a.role || teamCapacity(m,m.teamId)>0,"Rosa al completo");
      requireTeam(m.need!==a.role,"Ricerca già aggiornata");
      m.need=a.role;
      if(m.need) for(const p of c.profiles) {
        if(p.alerts && teamAvailable({...p,available:true},b,m.need) && !m.players.some(r=>r.uid===p.uid)) {
          m.alerted??=[];
          if(!m.alerted.includes(p.uid)) {
            teamNotify(c,ctx,p.uid,`${home.name} cerca un ${m.need.toLowerCase()} per ${teamEventName(b)}. Vai a Squadre.`);
            m.alerted.push(p.uid);
          }
        }
      }
    } else if(a.type==="team.invite") {
      const p=c.profiles.find(p=>p.id===a.profileId);
      requireTeam(p && teamAvailable(p,b,a.role) && !m.players.some(r=>r.uid===p.uid),"Giocatore non disponibile o già invitato");
      requireTeam(teamCapacity(m,m.teamId)>0 && m.players.length<120,"Posti esauriti");
      teamInvite(c,m,b,teamPlayer(home,p,ctx),ctx);
    } else if(a.type==="team.challenge") {
      requireTeam(!m.awayId,"Avversario già confermato");
      if(challenge) { challenge.open=!challenge.open; return {id:m.id}; }
      const target=a.targetId && c.teams.find(t=>t.id===a.targetId);
      requireTeam(!a.targetId || (target && target.captain!==u.id && sameSport(home.sport,target.sport) && Math.abs(home.level-target.level)<=1),"Avversario non compatibile");
      // La bacheca rimane aperta alle squadre di livello simile, anche se ne avvisi una.
      c.challenges.push({id:ctx.id(),matchId:m.id,open:true});
      if(target) teamNotify(c,ctx,target.captain,`${home.name} invita ${target.name} a un’amichevole per ${teamEventName(b)}.`);
    } else if(a.type==="team.services") {
      const services=["referee","video"].filter(s=>a[s]===true && !m.services.includes(s) && !b.extras?.[s]);
      requireTeam(services.length,"Servizi già richiesti o mancanti");
      m.services.push(...services);
      const labels=services.map(s=>s==="video"?"riprese":"arbitro").join(" e ");
      teamNotify(c,ctx,"staff",`Richiesta BGT, ${labels} per ${home.name}, ${teamEventName(b)}. Da confermare.`,
        {kind:"bgt",bookingId:b.id,services,matchId:m.id});
    } else throw new Error("Operazione squadra sconosciuta");
  }
  return {id:m.id};
}

function teamStats(c,uid) {
  const stats={played:0,wins:0,goals:0,mvp:0};
  for(const m of c.matches) {
    if(!m.score || !c.bookings.some(b=>b.id===m.bookingId && b.status==="confirmed")) continue;
    const player=m.players.find(p=>p.uid===uid && p.answer==="yes");
    if(!player) continue;
    stats.played++;
    if(player.side===m.teamId ? m.score.home>m.score.away : m.score.away>m.score.home) stats.wins++;
    if(m.score.mvp===player.id) stats.mvp++;
    stats.goals+=m.score.goals.find(g=>g.id===player.id)?.count||0;
  }
  return stats;
}
function teamPersonView(p,u) {
  return {id:p.id,name:p.name,role:p.role,guest:!p.uid,mine:!!u.id && p.uid===u.id};
}
export function teamView(c,u,ctx) {
  const teams=c.teams.map(t=>{
    const captain=!!u.id && t.captain===u.id;
    const member=!!u.id && t.roster.some(p=>p.uid===u.id);
    return {id:t.id,name:t.name,sport:t.sport,level:t.level,captain,member,
      ...(captain?{code:t.code}:{}),roster:member?t.roster.map(p=>teamPersonView(p,u)):[]};
  });
  const profiles=c.profiles.filter(p=>u.id && (p.uid===u.id || p.available)).map(p=>({
    id:p.id,name:p.name,sport:p.sport,role:p.role,level:p.level,mine:p.uid===u.id,days:p.days,
    ...(p.uid===u.id?{alerts:p.alerts,available:p.available,stats:teamStats(c,p.uid)}:{})
  }));
  const matches=[],challenges=[];
  for(const m of c.matches) {
    const b=c.bookings.find(s=>s.id===m.bookingId);
    if(!b || b.status!=="confirmed" || !publicField(c,b.resourceId)) continue;
    const home=teams.find(t=>t.id===m.teamId),away=teams.find(t=>t.id===m.awayId);
    if(!home) continue;
    const paused=!!closureOn(c,b.date);
    const challenge=!paused && c.challenges.find(s=>s.matchId===m.id && s.open);
    const mine=!!u.id && (home.captain || away?.captain || m.players.some(p=>p.uid===u.id));
    if(!mine && (paused || m.score || !m.need && !challenge || ctx&&!teamFuture(b,ctx))) continue;
    const match={id:m.id,teamId:m.teamId,awayId:m.awayId,capacity:m.capacity,
      booked:m.capacity-teamCapacity(m,m.teamId),need:paused?"":m.need,mine,paused,
      date:b.date,start:b.start,end:b.end,resourceId:b.resourceId,open:!!challenge,players:[]};
    if (challenge) challenges.push({matchId:m.id,open:true});
    if (mine) {
      match.players=m.players.filter(p=>home.captain || p.uid===u.id ||
        (p.side===m.teamId?home.member:away?.member)).map(p=>({...teamPersonView(p,u),side:p.side,answer:p.answer}));
      if (m.score) {
        const ids=match.players.map(p=>p.id);
        match.score={...m.score,mvp:ids.includes(m.score.mvp)?m.score.mvp:"",
          goals:m.score.goals.filter(g=>ids.includes(g.id))};
      }
      if(home.captain) {
        match.bookingId=b.id;
        match.services=[...new Set([...m.services, ...["video","referee"].filter(s=>b.extras?.[s])])];
      }
    }
    matches.push(match);
  }
  return {teams,profiles,matches,challenges};
}

// Solo dati fittizi, nessun invio o prenotazione nella preparazione della prova.
export function seedTeam(c,u,today) {
  if(c.teams.length || !u.id) return;
  const sport=c.resources.filter(r=>r.active&&r.public!==false).flatMap(r=>r.sports).find(s=>sameSport(s,"Calcetto"));
  if(!sport) return;
  const ctx={id:()=>globalThis.crypto.randomUUID(),today,time:"00:00",now:today+"T00:00:00Z"};
  const make=(uid,name,role,level)=>{
    teamAction(c,{id:uid},{type:"team.profile",name,sport,role,level,available:true},ctx);
  };
  make(u.id,u.name?.split(" ")[0]?.slice(0,30)||"Andrea","Giocatore",3);
  const own=teamAction(c,u,{type:"team.create",name:"Sporting Blu",sport,level:3},ctx);
  const guest=ctx.id();
  make(guest,"Luca B.","Attaccante",3);
  make(ctx.id(),"Dario M.","Portiere",2);
  make(ctx.id(),"Giorgio R.","Difensore",4);
  teamAction(c,{id:guest},{type:"team.create",name:"Atletico Nord",sport,level:3},ctx);
  for(const [name,role] of [["Fabio","Difensore"],["Leo","Attaccante"],["Paolo","Giocatore"]])
    teamAction(c,u,{type:"team.add",teamId:own.id,name,role},ctx);
  const b=c.bookings.find(b=>teamFuture(b,ctx) && b.userId===u.id && sameSport(b.sport,sport) &&
    publicField(c,b.resourceId) && !closureOn(c,b.date) && !c.games?.some(g=>!g.cancelled && g.bookingId===b.id));
  if(b) {
    const {id}=teamAction(c,u,{type:"team.match",bookingId:b.id,teamId:own.id,capacity:5},ctx);
    const m=c.matches.find(m=>m.id===id);
    for(const p of m.players) p.answer="yes";
    teamAction(c,u,{type:"team.recruit",matchId:id,role:"Portiere"},ctx);
    teamAction(c,u,{type:"team.challenge",matchId:id},ctx);
  }
}
