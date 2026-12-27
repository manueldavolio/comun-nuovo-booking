import {matched} from "./club-play.mjs";

const footballMode=sport=>{
  const name=String(sport).trim().toLowerCase().replace(/\s+/g," ");
  if(/^(?:calcetto|calcio (?:a )?5|futsal|c5)$/.test(name))return "CALCIO_A_5";
  if(/^(?:calcio (?:a )?7|c7)$/.test(name))return "CALCIO_A_7";
};
const active=(ctx,id)=>ctx.db.people.find(p=>p.id===id&&!p.hidden);
const requireThat=(ok,message="Proposta non disponibile. Aggiorna il Club.")=>{if(!ok)throw Error(message)};

// Count distinct days, even if a single evening used two consecutive bookings.
// Every proposed player must have played alongside the same pair on three dates.
function candidates(ctx){
  const me=ctx.me.id,{db,clock}=ctx;
  const cutoff=new Date(Date.parse(clock.today+"T00:00:00Z")-89*86400000).toISOString().slice(0,10);
  const byMode=new Map(),people=new Set(db.people.filter(p=>!p.hidden).map(p=>p.id));
  for(const a of db.attendance){
    if(a.date<cutoff||a.date+a.end>clock.today+clock.time||!a.players.includes(me))continue;
    const mode=footballMode(a.sport);
    if(!mode||!matched(ctx,a))continue;
    const others=[...new Set(a.players.filter(id=>id!==me&&people.has(id)))];
    if(others.length<2)continue;
    const matches=byMode.get(mode)||[];
    matches.push({day:a.date,others});byMode.set(mode,matches);
  }
  const results=[];
  for(const [mode,matches] of byMode){
    const groups=db.bgtGroups||[];
    if(groups.some(g=>g.mode===mode&&g.captain===me))continue;
    const pairs=new Map();
    for(const {day,others} of matches){
      for(const partner of others){
        let peers=pairs.get(partner);
        if(!peers){peers=new Map();pairs.set(partner,peers)}
        for(const other of others)if(other!==partner){
          const days=peers.get(other)||new Set();days.add(day);peers.set(other,days);
        }
      }
    }
    const available=id=>!groups.some(g=>g.mode===mode&&!g.cancelled&&!g.declined.includes(id)&&g.invited.includes(id));
    if(!available(me))continue;
    let best;
    for(const [anchor,peers] of pairs){
      if(!available(anchor))continue;
      const repeated=[...peers].filter(([pid,days])=>days.size>=3&&available(pid))
        .sort((a,b)=>b[1].size-a[1].size).slice(0,18);
      if(!repeated.length)continue;
      const invited=[me,anchor,...repeated.map(([id])=>id)];
      const times=Math.min(...repeated.map(([,days])=>days.size));
      if(!best||best.invited.length<invited.length||best.invited.length===invited.length&&best.times<times)
        best={mode,times,invited};
    }
    if(best)results.push(best);
  }
  return results;
}
export function groupView(ctx){
  if(!ctx.me)return {ideas:[],groups:[]};
  const pid=ctx.me.id;
  const ideas=candidates(ctx).map(({mode,times,invited})=>({mode,times,size:invited.length}));
  const groups=(ctx.db.bgtGroups||[]).filter(g=>!g.cancelled&&g.invited.includes(pid)&&!g.declined.includes(pid))
    .map(g=>{
      const leader=pid===g.captain;
      const yes=g.invited.filter(p=>g.accepted[p]&&active(ctx,p));
      return {id:g.id,name:g.name,mode:g.mode,date:g.date,leader,captain:active(ctx,g.captain)?.alias,
        accepted:!!g.accepted[pid],sent:!!g.sentAt,count:yes.length,
        ...(leader?{names:yes.map(p=>active(ctx,p).alias),size:g.invited.length}:{})};
    });
  return {ideas,groups};
}
export function groupAction(ctx,input){
  const {db,clock,me}=ctx;
  requireThat(me?.id&&me.uid===ctx.account.id,"Entra nel Club per partecipare.");
  const pid=me.id;
  const groups=db.bgtGroups||[];
  if(input.type==="bgt.create"){
    const idea=candidates(ctx).find(x=>x.mode===input.mode);
    requireThat(idea&&idea.invited.length===input.size,"Il gruppo è cambiato. Aggiorna il Club.");
    const name=typeof input.name==="string"?input.name.trim().normalize("NFC").replace(/ +/g," "):"";
    requireThat(/^[\p{L}\p{N}][\p{L}\p{N} .'’&-]{1,29}$/u.test(name)&&!/(?:\d[ .-]*){5}/.test(name),
      "Scegli un nome squadra da 2 a 30 caratteri senza recapiti.");
    requireThat(input.consent===true,"Conferma la partecipazione con il tuo nome di gioco.");
    const g={id:ctx.id(),date:clock.today,name,mode:idea.mode,captain:pid,invited:idea.invited,
      accepted:{[pid]:clock.now},declined:[]};
    db.bgtGroups=[...groups,g];
    for(const player of g.invited.slice(1))ctx.notify(player,"Hai un invito per il campionato BGT. Apri Dal campo al campionato nel Club.");
    return "Inviti disponibili nel Club dei tuoi compagni per 30 giorni.";
  }
  const g=groups.find(g=>g.id===input.groupId&&g.invited.includes(pid)&&!g.cancelled);
  requireThat(g&&!g.sentAt&&active(ctx,g.captain)&&!g.declined.includes(pid));
  if(input.type==="bgt.accept"){
    requireThat(input.consent===true&&!g.accepted[pid],"Conferma il consenso per partecipare.");
    g.accepted[pid]=clock.now;
    ctx.notify(g.captain,"Una nuova adesione alla tua rosa BGT. Apri il Club per controllare.");
    return "Hai aderito alla rosa provvisoria.";
  }
  if(input.type==="bgt.withdraw"){
    if(pid===g.captain){g.cancelled=true;g.invited=[pid];g.accepted={};g.declined=[];return "Proposta annullata."}
    delete g.accepted[pid];g.declined.push(pid);
    return "Il tuo nome di gioco non sarà inviato.";
  }
  if(input.type==="bgt.send"){
    requireThat(g.captain===pid&&input.consent===true&&g.accepted[pid]);
    const aliases=g.invited.filter(p=>g.accepted[p]&&active(ctx,p)).map(p=>active(ctx,p).alias);
    requireThat(aliases.length>=2&&JSON.stringify(aliases)===JSON.stringify(input.names),
      "La rosa è cambiata. Aggiorna il Club e ricontrolla i partecipanti.");
    g.sentAt=clock.now;
    return {message:"Apro il modulo BGT.",handoff:{name:g.name,mode:g.mode,aliases}};
  }
  throw Error("Richiesta non valida.");
}
