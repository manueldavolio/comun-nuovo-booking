import {points} from "./club-play.mjs";
import {leaveUpcomingGroups} from "./club-stasera.mjs";
// Access to the sporting profile is personal even for members of staff.
function self(ctx){
  const {account,me,db}=ctx;
  if(!account?.id||account.desk||!me?.id||me.uid!==account.id||
    !db.people.some(p=>p.id===me.id&&p.uid===account.id))
    throw Error("Accedi con il tuo profilo sportivo.");
  return me.id;
}
const entries=(list,pid)=>(list||[]).filter(x=>x.pid===pid);
const includes=(row,pid)=>!!row.players?.includes(pid);
const except=(list,pid)=>(list||[]).filter(id=>id!==pid);
const categories=["Migliore in campo","Miglior portiere","Gol più bello","Fair play"];

// Explicit projections keep the archive free of other players' data, invitation
// and collection codes, session ids, booking details and internal references.
export function clubExport(ctx){
  const pid=self(ctx),{me,db}=ctx;
  const {stasera={},league={},studio={}}=db;
  const mine=entriesList=>entries(entriesList,pid);
  const squad=(league.teams||[]).filter(t=>t.roster.includes(pid));
  const captain=squad.filter(t=>t.captain===pid).map(t=>t.id);
  const venue=x=>ctx.centers.find(c=>c.id===x.centerId)?.name||"Centro non disponibile";
  const date=x=>({centro:venue(x),sport:x.sport,data:x.date,inizio:x.start,fine:x.end});
  return {
    profilo:{alias:me.alias,comune:me.city,dal:me.since,attivazione:me.joinedAt,suInvito:!!me.referrer},
    disponibilita:mine(stasera.requests).map(x=>({...date(x),ruolo:x.role,livello:x.level,raggioKm:x.radius,
      gruppo:x.group,numeroPersone:x.size,durataMinuti:x.minutes,organizzatore:x.captain,sos:x.alerts,push:!!x.push,pushDal:x.pushSince||null})),
    gruppi:(stasera.groups||[]).filter(x=>includes(x,pid)).map(x=>({...date(x),organizzatore:x.host===pid})),
    sos:(stasera.calls||[]).filter(x=>x.host===pid||x.guest===pid||x.invited?.includes(pid)).map(x=>({...date(x),
      ruolo:x.role,livello:x.level,quotaCentesimi:x.free?0:x.shareCents??null,organizzatore:x.host===pid,accettato:x.guest===pid,rifiutato:x.dismissed?.includes(pid)||false})),
    proposteBGT:(db.bgtGroups||[]).filter(g=>g.invited.includes(pid)).map(g=>({
      squadra:g.name,formula:g.mode,data:g.date,capitano:g.captain===pid,consenso:g.accepted[pid]||null,
      inviato:g.accepted[pid]?g.sentAt||null:null,rifiutato:g.declined.includes(pid)})),
    squadre:squad.map(t=>({sport:t.sport,nome:t.name,capitano:t.captain===pid})),
    sfide:(league.games||[]).filter(g=>captain.includes(g.home)||captain.includes(g.away)).map(g=>{
      const side=captain.includes(g.home)?0:1;
      return {...date(g),propostaInviata:side===0,ritirata:!!g.withdrawn,accettata:!!g.accepted,
        mioPunteggio:g.reports?.[side]?.slice()||null,risultato:g.score?.slice()||null};
    }),
    presenze:(db.attendance||[]).filter(x=>includes(x,pid)).map(date),
    pagelleInviate:(league.ballots||[]).filter(x=>x.by===pid).map(x=>({...date(x),
      categorie:categories.filter((_,i)=>x.picks[i])})),
    preferenze:(studio.prefs||[]).filter(p=>p.playerId===pid).map(x=>({centro:venue(x),
      sport:x.sport,richiamo:!!x.followUp,push:!!x.push,dal:x.since})),
    puntiDisponibili:points(ctx,pid).count,
    eventi:mine(db.events).map(x=>({centro:venue(x),data:x.at,iniziativa:x.label})),
    premi:mine(db.claims).map(x=>({centro:venue(x),premio:x.label,punti:x.cost,richiesto:x.at,ritirato:x.usedAt||null})),
    avvisi:mine(db.notifications).map(x=>({data:x.at,testo:x.text}))
  };
}

// The operator's agenda and Auth are separate. A player cannot supply another account id.
export function eraseClub(ctx,input){
  const pid=self(ctx),{db,account}=ctx;
  if(input?.confirm!==true)throw Error("Conferma la cancellazione del tuo profilo Club.");
  const {league,stasera,studio}=db;
  leaveUpcomingGroups(ctx,pid);
  db.people=db.people.filter(p=>p.id!==pid);
  for(const p of db.people)if(p.referrer===pid)p.referrer=null;
  for(const key of ["notifications","events","claims"]){
    if(db[key])db[key]=db[key].filter(x=>x.pid!==pid);
  }
  for(const claim of db.claims||[])if(claim.sources){
    claim.sources=claim.sources.filter(s=>s!=="friend-"+pid);
  }
  for(const row of db.attendance||[]){
    row.players=except(row.players,pid);
    if(row.recordedBy===account.id)row.recordedBy=null;
  }
  if(db.bgtGroups){
    db.bgtGroups=db.bgtGroups.filter(g=>g.captain!==pid);
    for(const g of db.bgtGroups){
      g.invited=except(g.invited,pid);g.declined=except(g.declined,pid);delete g.accepted[pid];
    }
  }
  if(studio?.prefs)studio.prefs=studio.prefs.filter(p=>p.playerId!==pid);
  if(stasera){
    stasera.requests=(stasera.requests||[]).filter(r=>r.pid!==pid);
    stasera.groups=(stasera.groups||[]).filter(g=>g.host!==pid);
    for(const g of stasera.groups)g.players=except(g.players,pid);
    stasera.calls=(stasera.calls||[]).filter(x=>x.host!==pid);
    for(const call of stasera.calls){
      if(call.guest===pid)delete call.guest;
      if(call.sentAt)call.sentAt=call.sentAt.filter((_,i)=>call.invited?.[i]!==pid);
      call.invited=except(call.invited,pid);
      call.dismissed=except(call.dismissed,pid);
    }
  }
  if(league){
    league.ballots=(league.ballots||[]).filter(b=>b.by!==pid);
    for(const b of league.ballots)b.picks=b.picks.map(p=>p===pid?null:p);
    const retired=new Set();
    for(const t of league.teams||[]){
      t.roster=except(t.roster,pid);
      if(t.captain!==pid)continue;
      retired.add(t.id);
      t.name="Squadra ritirata";
      t.badge=5;t.captain=null;t.code=null;
    }
    // Preserve completed scores without retaining the former captain, captain's
    // reports or invite code. Membership in other teams is unaffected.
    league.games=(league.games||[]).filter(g=>{
      if(!retired.has(g.home)&&!retired.has(g.away))return true;
      if(!g.score)return false;
      g.retired=true;g.reports=[null,null];
      return true;
    });
    const referenced=new Set(league.games.flatMap(g=>[g.home,g.away]));
    league.teams=(league.teams||[]).filter(t=>t.captain||t.roster.length||referenced.has(t.id));
  }
  return "Profilo Club eliminato. Account e prenotazioni restano attivi.";
}

const rome=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"});
function civil(value){
  if(typeof value!=="string")return null;
  if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
  const ms=Date.parse(value);
  return Number.isFinite(ms)?rome.format(ms):null;
}
export function pruneClub(db,today){
  const time=Date.parse(today+"T00:00:00Z");
  if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==today)throw Error("Data Club non valida.");
  const since=days=>new Date(time-days*86400000).toISOString().slice(0,10);
  const previous=(Number(today.slice(0,4))-(today.slice(5)<"09-01"?2:1))+"-09-01";
  let changed=false;
  function keep(object,key,valid){
    const list=object?.[key];
    if(!Array.isArray(list))return;
    const retained=list.filter(valid);
    if(retained.length!==list.length){changed=true;object[key]=retained}
  }
  function retain(object,key,days,field="date"){
    const cutoff=typeof days==="number"?since(days):days;
    keep(object,key,row=>{
      const date=civil(row[field]);
      return !date||date>=cutoff;
    });
  }
  retain(db,"notifications",30,"at");
  retain(db.studio,"bgtVisits",29);
  for(const r of db.studio?.bgtVisits||[])if(r.date<today&&r.seen){delete r.seen;changed=true}
  retain(db,"bgtGroups",29);
  // An invite can only generate one point. Once that first game expires,
  // later games must not be reinterpreted as a new first game.
  const retiredInvites=new Set((db.attendance||[]).filter(a=>a.date<previous).flatMap(a=>a.players));
  for(const p of db.people||[])if(p.referrer&&retiredInvites.has(p.id)){p.referrer=null;changed=true}
  for(const claim of db.claims||[])if(claim.sources){
    const keep=claim.sources.filter(s=>!s.startsWith("friend-")||!retiredInvites.has(s.slice(7)));
    if(keep.length!==claim.sources.length){claim.sources=keep;changed=true}
  }
  retain(db,"attendance",previous);
  retain(db,"claims",previous,"at");
  retain(db,"events",previous,"at");
  retain(db.stasera,"requests",today);
  retain(db.stasera,"groups",14);
  retain(db.stasera,"calls",14);
  retain(db.league,"ballots",30);
  retain(db.league,"games",previous);
  retain(db.league,"places",previous,"start");
  const refs=new Set((db.league?.games||[]).flatMap(g=>[g.home,g.away]));
  keep(db.league,"teams",t=>t.captain||t.roster.length||refs.has(t.id));
  return changed;
}
