"use client";
import React,{useState} from "react";

const dateLabel=day=>day.split("-").reverse().join("/");
const deadlineLabel=ms=>new Date(ms).toLocaleString("it-IT",{timeZone:"Europe/Rome",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
const titles=["Migliore in campo","Miglior portiere","Gol più bello","Fair play"];

// Render only the selected player's own awards, never a roster or the names of voters.
function poster(card){
  const canvas=document.createElement("canvas");
  canvas.width=1080;
  canvas.height=1350;
  const g=canvas.getContext("2d");
  const white="#fff",green="#cbfb46",ink="#07142d";
  function label(text,y,size,color=white,bold=800,x=78,max=920){
    g.font=bold+" "+size+"px PortalGeist,Arial,sans-serif";
    g.fillStyle=color;
    g.fillText(text,x,y,max);
  }
  g.fillStyle=ink;
  g.fillRect(0,0,1080,1350);
  g.fillStyle="#124fe2";
  g.beginPath();
  g.moveTo(0,210);
  g.lineTo(1080,160);
  g.lineTo(1080,675);
  g.lineTo(0,725);
  g.fill();
  g.strokeStyle="#ffffff30";
  g.lineWidth=6;
  g.beginPath();
  g.arc(1080,420,210,0,Math.PI*2);
  g.stroke();
  label("Tap&Play",116,72,green);
  label("PAGELLA",110,33,white,700,795,200);
  label(card.sport.toUpperCase()+"   /   "+dateLabel(card.date),326,36);
  label(card.me,500,136);
  label("I premi dei compagni di partita",605,43,white,550);
  card.prizes.forEach((name,i)=>{
    const y=838+i*110;
    label("0"+(i+1),y,42,green,800);
    label(name,y,58,white,760,185,815);
  });
  label("tapandplay.it",1290,41,green,700);
  return new Promise((ok,no)=>canvas.toBlob(blob=>blob?ok(blob):no(Error("Immagine non disponibile.")),"image/png"));
}
function Share({card}){
  const [busy,lock]=useState(false),[error,notify]=useState("");
  async function share(){
    lock(true);notify("");
    try{
      const blob=await poster(card);
      const filename="TapPlay-"+card.date+".png";
      const file=typeof File==="function"?new File([blob],filename,{type:"image/png"}):null;
      if(file&&navigator.share&&navigator.canShare?.({files:[file]})){
        try{await navigator.share({files:[file]});return}
        catch(e){if(e.name==="AbortError")return}
      }
      const a=document.createElement("a");
      a.href=URL.createObjectURL(blob);a.download=filename;
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }catch{notify("Creazione immagine non riuscita. Riprova dal browser.")}
    finally{lock(false)}
  }
  return <><button type="button" disabled={busy} onClick={share}>{busy?"Preparo l’immagine…":"Condividi o scarica la pagella"}</button>{error&&<small role="alert">{error}</small>}</>;
}

const badges=["Blu","Rosso","Verde","Viola","Arancio","Notte"];
const paint=["#124fe2","#c8294b","#007355","#663aca","#bc5300","#07142d"];
function Shield({team}){
  const color=paint[team.badge]||paint[0];
  const initials=team.name.split(" ").slice(0,2).map(s=>s.slice(0,1)).join("").toUpperCase();
  return <svg width="29" height="32" viewBox="0 0 32 36" aria-hidden="true">
    <path d="M1 3 L16 0 L31 3 V17 Q31 28 16 35 Q1 28 1 17 Z" fill={color}/>
    <path d="M4 10V6L28 2V6Z" fill="#fff" opacity=".3"/>
    <text fill="white" textAnchor="middle" x="16" y="22" fontWeight="800" fontSize="13">{initials}</text>
  </svg>;
}
function Places({admin,busy,table,send,season}){
  const {sport,rows,places}=table;
  return <section className="cp-card cp-stack">
    <div className="cp-between"><h3>{sport}</h3>{places>0?<span className="cp-tag">{places} {places===1?"posto":"posti"} per le finali</span>:<small>Finali da definire</small>}</div>
    {!!rows.length?<div className="cp-scroll">
      <table aria-label={"Classifica "+sport}>
        <thead><tr><th scope="col">#</th><th scope="col">Squadra</th><th scope="col" title="Gare giocate">G</th><th scope="col" title="Differenza reti o punti">Diff.</th><th scope="col">Pt</th></tr></thead>
        <tbody>{rows.map(t=><tr key={t.id}>
          <td>{t.rank}</td>
          <th scope="row"><div className="cp-row"><Shield team={t}/>{t.name}{t.finalist&&<span className="cp-pill">Zona finali</span>}</div></th>
          <td>{t.played}</td><td>{t.diff>0?"+":""}{t.diff}</td><td><strong>{t.points}</strong></td>
        </tr>)}</tbody>
      </table>
    </div>:<p className="cp-muted">Ancora nessuna squadra iscritta.</p>}
    {admin&&<details><summary>Gestisci le qualificazioni</summary><form className="cp-stack" onSubmit={e=>{
      e.preventDefault();send({type:"league.qualify",sport,start:season.start,count:Number(new FormData(e.currentTarget).get("count"))});
    }}><label>Posti per le finali<input name="count" required type="number" min="0" max="64" defaultValue={places}/></label>
      <small>Usa 0 se le finali sono ancora da definire. Si qualificano anche le squadre a pari merito nell’ultimo posto.</small>
      <button disabled={busy}>Aggiorna posti</button></form></details>}
  </section>;
}
function Vote({card,busy,send}){
  const deadline=new Date(card.deadline).toLocaleString("it-IT",{timeZone:"Europe/Rome",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
  return <article className="cp-card cp-stack">
    <div className="cp-between"><span className="cp-kicker">{card.sport} · {dateLabel(card.date)}</span><span className="cp-tag">{card.start} – {card.end}</span></div>
    <h3>{card.venue}</h3>
    {card.locked?<>{card.prizes.length>0&&<div className="cp-note cp-stack">
      <strong>I tuoi premi</strong><div className="cp-row">{card.prizes.map(name=><span className="cp-pill" key={name}>{name}</span>)}</div>
      <small>L’immagine contiene il tuo alias, la data, lo sport e i tuoi premi.</small>
      <Share card={card}/>
    </div>}
      {card.winners.length?card.winners.map(({name,aliases})=><div key={name} className="cp-between cp-item"><span>{name}</span><strong>{aliases.join(", ")}</strong></div>):<p>Nessun voto ricevuto in questa partita.</p>}
    </>:card.voted?<p>Pagella inviata. I premi si vedranno quando tutti avranno votato o alla chiusura del {deadline}.</p>:
      <form className="cp-stack" onSubmit={e=>{
        e.preventDefault();
        const form=new FormData(e.currentTarget);
        send({type:"league.vote",centerId:card.centerId,bookingId:card.bookingId,picks:titles.map((_,i)=>form.get("pick"+i)||null)});
      }}>
        <p>Scegli almeno un compagno. Puoi saltare le categorie che non si applicano.</p>
        <div className="cp-form">{titles.map((title,i)=><label key={title}>{title}
          <select name={"pick"+i}><option value="">Salta</option>{card.choices.map(p=><option key={p.id} value={p.id}>{p.alias}</option>)}</select>
        </label>)}</div>
        <small className="cp-muted">Un solo invio entro il {deadline}. Gli altri partecipanti vedranno solo i vincitori.</small>
        <button disabled={busy}>Invia la pagella</button>
      </form>}
  </article>;
}
function Squad({team,busy,send}){
  const [copied,mark]=useState(false);
  return <section className="cp-card cp-stack"><div className="cp-between">
    <div className="cp-row"><Shield team={team}/><h3>{team.name}</h3></div><span className="cp-tag">{team.sport}</span>
  </div>
    <p>{team.roster.join(" · ")}</p>
    {team.owner?<details><summary>Invita nella rosa</summary>
      <div className="cp-stack"><p>Condividi il codice solo con i tuoi compagni. In League dovranno scegliere “Entra con il codice”.</p>
        <label>Codice privato<input readOnly onFocus={e=>e.target.select()} value={team.code}/></label>
        <div className="cp-row"><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(team.code);mark(true)}catch{mark("manual")}}}>Copia codice</button>
          <button type="button" className="secondary" disabled={busy} onClick={()=>{mark(false);send({type:"league.rotate",teamId:team.id})}}>Sostituisci codice</button></div>
        {copied&&<small role="status">{copied===true?"Codice copiato.":"Seleziona e copia il codice nel campo."}</small>}
      </div>
    </details>:<details><summary>Lascia la squadra</summary><button className="danger" type="button" disabled={busy} onClick={()=>send({type:"league.leave",teamId:team.id})}>Conferma uscita</button></details>}
  </section>;
}
function Signup({data,send,busy}){
  const [badge,setBadge]=useState(0),[name,rename]=useState("");
  const sports=data.sports.filter(s=>!data.teams.some(t=>t.member&&t.sport===s));
  return <div className="cp-grid">
    {!!sports.length&&<form className="cp-card cp-stack" onSubmit={e=>{
      e.preventDefault();
      send({type:"league.create",sport:new FormData(e.currentTarget).get("sport"),name,badge});
    }}>
      <h3>Crea una squadra</h3>
      <label>Nome squadra<input required minLength={2} maxLength={30} value={name} placeholder="Scegli un nome" onChange={e=>rename(e.target.value)}/></label>
      <label>Sport<select name="sport">{sports.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Stemma<select onChange={e=>setBadge(Number(e.target.value))} value={badge}>{badges.map((s,i)=><option value={i} key={s}>{s}</option>)}</select></label>
      <div className="cp-row"><Shield team={{name:name.trim()||"TP",badge}}/><strong>{name||"La tua squadra"}</strong></div>
      <p className="cp-muted">Iscrizione gratuita. Nome e stemma saranno visibili nel Club. Come capitano riceverai gli inviti e gli aggiornamenti di gara nella tua area. Una squadra per sport.</p>
      <button disabled={busy}>Iscrivi la squadra</button>
    </form>}
    <form className="cp-card cp-stack" onSubmit={e=>{
      e.preventDefault();const form=e.currentTarget;
      send({type:"league.join",code:new FormData(form).get("code")}).then(ok=>{if(ok)form.reset()});
    }}>
      <h3>Entra con il codice</h3><label>Codice del capitano<input required name="code" autoComplete="off" maxLength={70}/></label>
      <p className="cp-muted">I tuoi compagni vedranno il tuo alias nella rosa.</p><button disabled={busy}>Entra nella squadra</button>
    </form>
  </div>;
}
function Challenge({data,busy,send}){
  const [selected,choose]=useState("");
  const slot=data.slots.find(x=>x.centerId+"/"+x.bookingId===selected)||data.slots[0];
  const home=data.teams.find(t=>t.owner&&t.sport===slot?.sport);
  const others=data.teams.filter(t=>t.sport===slot?.sport&&!t.member);
  if(!slot)return <p className="cp-note">Per sfidare un’altra squadra devi essere capitano e avere una prenotazione futura per lo stesso sport.</p>;
  return <form className="cp-card cp-stack" onSubmit={e=>{
    e.preventDefault();send({type:"league.invite",home:home.id,away:new FormData(e.currentTarget).get("away"),centerId:slot.centerId,bookingId:slot.bookingId});
  }}>
    <h3>Lancia una sfida</h3>
    <div className="cp-form"><label>La tua prenotazione<select value={slot.centerId+"/"+slot.bookingId} onChange={e=>choose(e.target.value)}>
      {data.slots.map(s=><option key={s.centerId+"/"+s.bookingId} value={s.centerId+"/"+s.bookingId}>{dateLabel(s.date)} · {s.start} · {s.venue} · {s.sport}</option>)}
    </select></label>
    {!!others.length&&<label>Avversaria<select name="away" key={home.id}>{others.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}</div>
    {others.length?<button disabled={busy}>Invia sfida per {home.name}</button>:<p>Ancora nessuna squadra da sfidare per questo sport.</p>}
  </form>;
}
function Match({game:g,send,busy}){
  const act=(type,more={})=>send({type:"league."+type,matchId:g.id,...more});
  const val=(pair)=>pair?pair.join(" – "):"";
  return <article className="cp-card cp-stack">
    <span className="cp-kicker">{g.sport} · {dateLabel(g.date)} · {g.start}</span>
    <div className="cp-between"><strong>{g.home}</strong><span className="cp-pill">{val(g.score)||"VS"}</span><strong>{g.away}</strong></div>
    <small>{g.venue}</small>
    {g.canReply&&<button disabled={busy} onClick={()=>act("accept")}>Accetta la sfida</button>}
    {g.canWithdraw&&<>
      <p>{g.accepted?"Sfida confermata":g.canReply?"Hai ricevuto una sfida":"In attesa della squadra avversaria"}</p>
      <button type="button" disabled={busy} className="secondary" onClick={()=>act("withdraw")}>{g.canReply?"Rifiuta": "Ritira la sfida"}</button>
      <small className="cp-muted">La prenotazione del campo rimane invariata.</small>
    </>}
    {g.accepted&&!g.finished&&!g.canWithdraw&&<p>{g.side===-1?"Sfida confermata":"Partita in corso"}</p>}
    {g.status==="attendance"&&<p>Il centro può confermare la presenza dei due capitani entro il {deadlineLabel(g.deadline)}.</p>}
    {g.status==="attendanceExpired"&&<p>Sfida chiusa. Il centro non ha convalidato le presenze entro 48 ore dalla fine della partita.</p>}
    {g.status==="incomplete"&&<p>Sfida chiusa. Il centro ha registrato le presenze definitive e manca almeno un capitano.</p>}
    {g.status==="resultExpired"&&<p>Sfida chiusa. È scaduto il termine per confermare il risultato.</p>}
    {g.status==="result"&&<p>Presenze confermate. {g.canScore?"Entrambi i capitani devono confermare il risultato entro il "+deadlineLabel(g.deadline)+".":"In attesa del risultato dei capitani."}</p>}
    {g.canScore&&<form className="cp-stack" onSubmit={e=>{
      e.preventDefault();const form=new FormData(e.currentTarget);
      act("score",{left:Number(form.get("left")),right:Number(form.get("right"))});
    }}>
      {g.own&&<p>La tua proposta è {val(g.own)}.</p>}
      {g.other&&<div className="cp-note cp-stack">
        <p>{g.own?"I punteggi non coincidono. ":""}L’altro capitano propone <strong>{val(g.other)}</strong>.</p>
        <button disabled={busy} type="button" onClick={()=>act("score",{left:g.other[0],right:g.other[1]})}>Conferma {val(g.other)}</button>
      </div>}
      <div className="cp-form"><label>{g.home}<input required type="number" name="left" min="0" max="300" inputMode="numeric"/></label>
        <label>{g.away}<input required type="number" name="right" min="0" max="300" inputMode="numeric"/></label></div>
      <button disabled={busy} className={g.other?"secondary":""}>{g.own?"Correggi il risultato":"Proponi il risultato"}</button>
    </form>}
  </article>;
}
export default function League({data,common,send,busy,go}){
  const [page,show]=useState("Classifica"),[selected,choose]=useState("");
  const [seasonStart,selectSeason]=useState("");
  const mine=(data.teams||[]).filter(t=>t.member);
  const activity=(data.games||[]).filter(g=>g.involved&&!g.score);
  const open=activity.filter(g=>!g.closed),closed=activity.filter(g=>g.closed);
  const toVote=(data.cards||[]).filter(c=>c.choices).length;
  const archive=data.previous&&seasonStart===data.previous.season.start;
  const season=archive?data.previous.season:common.season;
  const rankings=archive?data.previous:data;
  const tables=(rankings.tables||[]).filter(t=>t.rows.length||common.admin);
  const table=tables.find(t=>t.sport===selected)||tables[0];
  const results=(rankings.games||[]).filter(g=>g.score&&g.sport===table?.sport).slice(0,6);
  const props={data,busy,send};
  if(!common.me&&!common.admin)return <section className="cp-card cp-stack"><h3>Entra nella League</h3><p>Attiva l’alias del Club per creare una squadra, sfidare gli amici e votare a fine gara.</p><button onClick={()=>go("club")}>Attiva profilo</button></section>;
  return <div className="cp-stack">
    {common.me&&<nav aria-label="Sezioni League" className="cp-row">{["Classifica","Squadre","Sfide","Pagelle"].map(name=>
      <button type="button" key={name} aria-pressed={page===name} className={page===name?"active":"secondary"} onClick={()=>show(name)}>{name}{name==="Pagelle"&&toVote?" · "+toVote:name==="Sfide"&&open.length?" · "+open.length:""}</button>)}</nav>}
    {(page==="Classifica"||!common.me)&&<>
      <div className="cp-between">
        {data.previous?<label>Stagione<select value={season.start} onChange={e=>selectSeason(e.target.value)}>
          <option value={common.season.start}>{common.season.label} · in corso</option>
          <option value={data.previous.season.start}>{data.previous.season.label} · precedente</option>
        </select></label>:<strong>Stagione {common.season.label}</strong>}
        {tables.length>1&&<label>Sport<select value={table.sport} onChange={e=>choose(e.target.value)}>{tables.map(t=><option key={t.sport}>{t.sport}</option>)}</select></label>}
      </div>
      {table?<Places key={season.start+table.sport} {...props} table={table} season={season} admin={common.admin&&!archive}/>:<div className="cp-card cp-stack"><p>La nuova stagione è aperta. Iscrivi la tua squadra o chiedi il codice al capitano.</p>{common.me&&<button onClick={()=>show("Squadre")}>Partecipa</button>}</div>}
      <p className="cp-muted">3 punti per la vittoria, 1 per il pareggio. A parità contano la differenza e poi i punti segnati. Pari merito se entrambi coincidono. Si qualificano solo squadre con gare giocate.</p>
      {common.me&&!!results.length&&<>
        <h3>Ultimi risultati</h3><div className="cp-grid">{results.map(g=><Match key={g.id} {...props} game={g}/>)}</div>
      </>}
    </>}
    {common.me&&page==="Squadre"&&<>
      {!!mine.length&&<div className="cp-grid">{mine.map(team=><Squad key={team.id} team={team} {...props}/>)}</div>}
      <Signup {...props}/>
    </>}
    {common.me&&page==="Sfide"&&<>
      <Challenge {...props}/>
      <p className="cp-muted">Il centro ha 48 ore per registrare i presenti. I capitani devono confermare lo stesso risultato entro fine stagione e hanno sempre almeno 48 ore dalla convalida. I punti vanno alla stagione in cui si è giocato.</p>
      {!!open.length&&<div className="cp-grid">{open.map(g=><Match key={g.id} {...props} game={g}/>)}</div>}
      {!!closed.length&&<><h3>Sfide chiuse senza risultato</h3><div className="cp-grid">{closed.map(g=><Match key={g.id} {...props} game={g}/>)}</div></>}
    </>}
    {common.me&&page==="Pagelle"&&<>
      <p className="cp-note">Vota entro 48 ore dalla fine della partita, anche fuori dalla League. Alla chiusura puoi condividere la grafica dei tuoi premi.</p>
      {data.cards.length?<div className="cp-grid">{data.cards.map((card,i)=><Vote key={card.date+"-"+card.start+"-"+i} {...props} card={card}/>)}</div>:<p>Qui troverai le gare degli ultimi 30 giorni dopo la conferma di almeno due presenti da parte del centro.</p>}
    </>}
  </div>;
}
