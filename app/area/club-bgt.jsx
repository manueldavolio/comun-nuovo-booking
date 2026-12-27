"use client";
import React from "react";

const sport=mode=>mode==="CALCIO_A_5"?"Calcio a 5":"Calcio a 7";
const consent="Acconsento a mostrare il mio nome di gioco al capitano e a inserirlo nella rosa provvisoria di Bergamo Tornei. Posso ritirarmi fino al passaggio a BGT.";
function Proposal({idea,busy,send}){
  return <form className="cp-card cp-stack" onSubmit={e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    send({type:"bgt.create",mode:idea.mode,size:idea.size,name:f.get("name"),consent:f.has("consent")});
  }}>
    <span className="cp-pill">{sport(idea.mode)} · {idea.size} giocatori</span>
    <h3>Vi siete già ritrovati in campo. Provate il campionato?</h3>
    <p>Negli ultimi 90 giorni hai giocato almeno {idea.times} volte con un gruppo di compagni. Invitali a formare una squadra.</p>
    <label>Nome squadra<input name="name" minLength={2} maxLength={30} required placeholder="Il nome che vi rappresenta"/></label>
    <p className="cp-muted">Gli altri {idea.size-1} giocatori vedranno la proposta nel Club con il tuo nome di gioco per 30 giorni. Nessuna iscrizione o quota automatica.</p>
    <label className="cp-check"><input name="consent" type="checkbox" required/>{consent}</label>
    <button disabled={busy}>Proponi la squadra nel Club</button>
  </form>;
}
function Group({group:g,busy,send}){
  function act(type,consent=false){send({type:"bgt."+type,groupId:g.id,consent,...(type==="send"?{names:g.names}:{})})}
  return <article className="cp-card cp-stack">
    <div className="cp-between"><span className="cp-pill">{sport(g.mode)}</span><b>{g.count} adesioni{g.leader?" su "+g.size:""}</b></div>
    <h3>{g.name}</h3>
    <p>{g.leader?"Sei il capitano":"Capitano · "+g.captain} · Proposta del {g.date.split("-").reverse().join("/")}</p>
    {g.leader&&<p><b>Rosa provvisoria</b><br/>{g.names.join(" · ")}</p>}
    {g.sent?<p role="status">{g.accepted?"Il capitano ha aperto il passaggio a BGT con la rosa. L’iscrizione va completata su Bergamo Tornei.":"Proposta chiusa. Il tuo nome non è stato incluso."}</p>:
      g.leader?<><p>Apri il modulo BGT quando la rosa è pronta. Puoi procedere anche se manca qualche risposta. Il passaggio chiude gli inviti.</p>
        {g.count<2?<p className="cp-muted">Serve almeno un’altra adesione.</p>:<form className="cp-stack" onSubmit={e=>{e.preventDefault();act("send",true)}}>
          <label className="cp-check"><input required type="checkbox"/>Confermo di portare su BGT il nome della squadra, la formula e i soli nomi di gioco indicati qui sopra.</label>
          <button disabled={busy}>Continua l’iscrizione su BGT →</button>
        </form>}</>:
      g.accepted?<p>Hai aderito alla rosa provvisoria. Il capitano completerà l’iscrizione su BGT.</p>:
      <form className="cp-stack" onSubmit={e=>{e.preventDefault();act("accept",true)}}>
        <label className="cp-check"><input required type="checkbox"/>{consent}</label>
        <button disabled={busy}>Partecipa alla rosa</button>
      </form>}
    {!g.sent&&<button className="link" disabled={busy} onClick={()=>{
      if(!g.leader||window.confirm("Chiudere la proposta per tutto il gruppo?"))act("withdraw");
    }}>{g.leader?"Annulla proposta":g.accepted?"Ritira adesione":"Non partecipo"}</button>}
  </article>;
}
export default function BgtTeams({data,busy,send}){
  return <section className="cp-stack">
    <div className="cp-card cp-between">
      <div><span className="cp-kicker">Bergamo Tornei</span><h2>Passaporto e offerte sponsor</h2>
      <p className="cp-muted">Apri il tuo profilo su BGT per mostrare il QR e consultare le agevolazioni. Accesso BGT separato.</p></div>
      <a href="https://www.bergamotornei.org/passaporto" rel="noreferrer">Apri passaporto →</a>
    </div>
    {(data?.ideas.length>0||data?.groups.length>0)&&<>
      <h2>Dal campo al campionato</h2>
      <div className="cp-grid">
        {data.groups.map(g=><Group key={g.id+g.count+g.sent} group={g} {...{busy,send}}/>)}
        {data.ideas.map(idea=><Proposal key={idea.mode} {...{idea,busy,send}}/>)}
      </div>
    </>}
  </section>;
}
