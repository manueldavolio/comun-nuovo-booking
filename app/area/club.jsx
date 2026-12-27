"use client";
import React,{useEffect,useRef,useState} from "react";
import {loginPage} from "../gioca/account";
import BgtTeams from "./club-bgt";
import Stasera from "./club-stasera";
import League from "./club-league";
import Studio from "./club-studio";
import "./club.css";

const destinations={home:"Il mio Club",stasera:"Partite e SOS",league:"League",studio:"Last Minute",club:"Profilo",presenze:"Presenze"};
const local=d=>d?.slice(0,10).split("-").reverse().join("/");
const money=n=>(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const items=[
  ["stasera","Trova una partita","Indica quando puoi giocare o cerca chi manca alla tua partita.","M13 2 4 14h7l-1 8 10-13h-8z"],
  ["league","Tap&Play League","Crea la tua squadra, lancia una sfida e vota i migliori in campo.","M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v2q0 5 5 5m9-7h4v2q0 5-5 5m-4 2v6m-5 1h10"],
  ["studio","Last Minute","Scopri le offerte di oggi e scegli i centri da seguire.","M4 13 14 3h7v7L11 20a2 2 0 0 1-3 0l-4-4a2 2 0 0 1 0-3Zm13-6h.01"],
  ["club","Punti e premi","Invita un amico e porta al centro il tuo codice Club.","M3 9h18v4H3zm2 4v8h14v-8m-7-4v12m0-12q-9 0-7-5 3-4 7 5 4-9 7-5 2 5-7 5"]
];
function CardIcon({path}){return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" width="26" height="26"><path d={path}/></svg>}
function Home({data,common,go,busy,send}){
  const me=common.me,manager=common.centers.some(c=>c.manage),offer=data.studio.offers[0];
  const votes=data.league.cards?.filter(c=>c.choices).length||0;
  const calls=data.stasera.calls?.filter(c=>!c.host&&!c.joined&&c.valid&&!c.taken).length||0;
  return <div className="cp-stack">
    <section className="cp-hero">
      <div className="cp-kicker">Tap&amp;Play Club · {common.season.label}</div>
      <h1>{me?"Ciao, "+me.alias:manager?"Il tuo centro":"Giochiamo?"}</h1>
      {me?<div className="cp-row cp-numbers"><span><b>{data.club.games}</b> presenze</span><span><b>{data.club.count}</b> punti</span></div>:
        <p>{manager?"Controlla gli spazi liberi e convalida i presenti dopo la partita.":"Trova compagni, sfida altre squadre e vota i migliori della partita."}</p>}
      <button onClick={()=>go(manager?"studio":me?"stasera":"club")}>{manager?"Apri assistente":me?"Cerca una partita":"Crea profilo Club"} <span aria-hidden="true">→</span></button>
    </section>
    {(calls>0||votes>0||data.studio.alerts.length>0)&&<div className="cp-row">
      {calls>0&&<button className="secondary" onClick={()=>go("stasera")}>SOS per te · {calls}</button>}
      {votes>0&&<button className="secondary" onClick={()=>go("league")}>Pagelle da votare · {votes}</button>}
      {data.studio.alerts.length>0&&<button className="secondary" onClick={()=>go("studio")}>Offerte seguite · {data.studio.alerts.length}</button>}
    </div>}
    {manager&&data.studio.reports.map(r=>r.morning&&<section key={r.id} className="cp-note cp-between">
      <div><b>Riepilogo delle {r.morning.time} · {r.name}</b>
        <p>{r.morning.count} prenotazioni · {money(r.morning.value)} prenotati · {r.morning.minutes/60} ore libere</p>
      </div><button className="secondary" onClick={()=>go("studio")}>Situazione attuale</button>
    </section>)}
    <div className="cp-grid">{items.map(([tab,title,description,path])=>
      <button key={tab} className="cp-tile" onClick={()=>go(tab)}>
        <span className="cp-icon"><CardIcon path={path}/></span><span>
          <b>{tab==="studio"&&manager?"Assistente e Last Minute":title}</b>
          <span>{tab==="studio"&&manager?"Ore libere, incassi e promozioni dei tuoi centri.":tab==="studio"&&offer?offer.center+" · "+offer.start+" · "+money(offer.price):description}</span>
        </span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><path d="M3 15 15 3H4m11 0v11" fill="none" stroke="currentColor" strokeWidth="1.8"/></svg>
      </button>)}</div>
    <BgtTeams {...{data:data.bgt,send,busy}}/>
    {!!data.club.notices.length&&<section className="cp-card cp-stack"><h2>Avvisi Club</h2><div className="cp-list">{data.club.notices.map(n=><div key={n.id} className="cp-item"><span className="cp-muted">{local(n.at)}</span> {n.text}</div>)}</div></section>}
  </div>;
}
function Join({send,busy}){
  return <form className="cp-card cp-stack" onSubmit={async e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);
    await send({type:"club.enter",alias:f.get("alias"),invite:f.get("invite"),adult:f.has("adult"),accept:f.has("accept")});
  }}>
    <h2>Crea il tuo profilo di gioco</h2>
    <p>Usa un soprannome. Nei gruppi, nelle squadre e nelle pagelle gli altri giocatori vedranno questo nome. Il Club non pubblica telefono o email.</p>
    <div className="cp-form">
      <label>Nome di gioco<input required minLength={3} maxLength={22} placeholder="Es. Falco 7" name="alias" autoComplete="off"/></label>
      <label>Codice invito facoltativo<input maxLength={18} name="invite" autoComplete="off"/></label>
    </div>
    <label className="cp-check"><input type="checkbox" name="adult" required/>Ho almeno 18 anni.</label>
    <label className="cp-check"><input type="checkbox" name="accept" required/><span>Scelgo di partecipare al Club e ho letto <a href="/informazioni#privacy" target="_blank" rel="noreferrer">l’informativa</a>.</span></label>
    <p className="cp-muted">La partecipazione è gratuita e facoltativa. Puoi continuare a prenotare senza aderire.</p>
    <button disabled={busy}>Attiva profilo</button>
  </form>;
}
function Player({data,common,send,busy,go}){
  const [erase,ask]=useState(false);
  const c=data.club,me=common.me;
  if(!me)return <Join send={send} busy={busy}/>;
  return <div className="cp-stack">
    <div className="cp-grid"><section className="cp-card cp-stack">
      <span className="cp-kicker">{me.alias} · Punti disponibili</span><span className="cp-big">{c.count}</span>
      <p>Un punto per ogni presenza confermata, per la prima partita di un amico invitato e per ogni evento convalidato, al massimo uno al giorno.</p>
      <p className="cp-muted">I punti valgono nei centri che offrono premi e scadono alla fine della stagione successiva. Sono separati dai punti della singola agenda.</p>
    </section><section className="cp-card cp-stack">
      <h3>Il tuo codice Club</h3><b className="cp-code">{me.code}</b><p>Mostralo al centro a fine gara o comunicalo a un amico che vuole iscriversi.</p>
      <button className="secondary" onClick={()=>go("stasera")}>Trova una partita</button></section>
    </div>
    {!!c.claims.length&&<section className="cp-card cp-stack"><h3>Buoni da ritirare</h3>{c.claims.map(x=><div className="cp-between" key={x.code}><div><b>{x.label}</b><p>{x.center}</p></div><b className="cp-code">{x.code}</b></div>)}</section>}
    <section className="cp-card cp-stack"><h2>Premi dei centri</h2>
      {!c.rewards.length&&<p>Al momento non ci sono premi disponibili. Puoi già raccogliere punti.</p>}
      {c.rewards.map(r=><div key={r.id} className="cp-item cp-between"><div><b>{r.label}</b><p className="cp-muted">{r.center} · {r.cost} punti</p></div>
        <button disabled={busy||c.count<r.cost} onClick={()=>{if(window.confirm("Utilizzare "+r.cost+" punti per "+r.label+" presso "+r.center+"?"))send({type:"club.claim",rewardId:r.id})}}>Usa {r.cost} punti</button></div>)}
    </section>
    {!!c.earned.length&&<section className="cp-card cp-stack"><h3>Ultimi punti raccolti</h3>
      {c.earned.map((e,i)=><div className="cp-between" key={i}><span>{local(e.date)} · {e.kind}</span><b className="cp-pill">+1</b></div>)}</section>}
    <details className="cp-card"><summary>Privacy e ritiro dal Club</summary>
      <div className="cp-stack"><p>Puoi scaricare i dati del tuo profilo di gioco. Le prenotazioni restano nella tua area personale.</p>
        <button className="secondary" disabled={busy} onClick={()=>send({type:"club.export"})}>Scarica i miei dati</button>
        {!erase?<button className="link" onClick={()=>ask(true)}>Esci dal Club</button>:<>
          <p>Perderai il profilo Club, i punti, i buoni e gli inviti. Le squadre di cui sei capitano saranno ritirate. L’account Tap&amp;Play e le prenotazioni restano attivi.</p>
          <div className="cp-row"><button className="danger" disabled={busy} onClick={()=>send({type:"club.erase",confirm:true})}>Elimina profilo Club</button><button className="secondary" onClick={()=>ask(false)}>Annulla</button></div>
        </>}
      </div>
    </details>
  </div>;
}
function Present({row,send,busy}){
  return <form className="cp-card cp-stack" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);
    const {people,center,...slot}=row;
    send({type:"club.attend",...slot,checked:f.has("checked"),players:f.getAll("pid"),codes:f.get("codes")});
  }}>
    <div><span className="cp-kicker">{local(row.date)} · {row.start}–{row.end}</span><h3>{row.field} · {row.sport}</h3></div>
    {!!row.people.length&&<div className="cp-form">{row.people.map(p=><label key={p.id} className="cp-check"><input type="checkbox" name="pid" value={p.id}/>{p.alias}</label>)}</div>}
    <label>Codici degli altri presenti<textarea name="codes" rows={2} placeholder="Separa i codici con una virgola" maxLength={900}/></label>
    <label className="cp-check"><input type="checkbox" name="checked" required/>Confermo i presenti effettivi. Questa registrazione è definitiva.</label>
    <button disabled={busy}>Convalida presenze</button>
  </form>;
}
function Desk({data,common,send,busy}){
  const managed=common.centers.filter(c=>c.manage);
  const [current,choose]=useState("");
  const venue=managed.find(c=>c.id===current)||managed[0];
  if(!venue)return null;
  const centerId=venue.id,rows=data.attendance.filter(a=>a.centerId===centerId);
  const handle=type=>async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);
    if(await send({type,centerId,checked:f.has("checked"),code:f.get("code"),cost:Number(f.get("cost")),label:f.get("label")}))form.reset()};
  const check=text=><label className="cp-check"><input name="checked" type="checkbox" required/>{text}</label>;
  return <div className="cp-stack">
    {managed.length>1&&<label>Centro<select value={centerId} onChange={e=>choose(e.target.value)}>{managed.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    <p className="cp-note">{venue.name} · Registra una sola volta i presenti entro 48 ore dal termine. Le pagelle si aprono con almeno due giocatori Club.</p>
    {rows.length?<div className="cp-grid">{rows.map(row=><Present key={centerId+row.bookingId} {...{row,busy,send}}/>)}</div>:<p className="cp-card">Non ci sono partite da convalidare nelle ultime 48 ore.</p>}
    <h2>Eventi e premi</h2>
    <div key={centerId} className="cp-grid">
      <form className="cp-card cp-stack" onSubmit={handle("club.event")}><h3>Presenza a un evento</h3>
        <label>Nome evento<input required name="label" maxLength={36}/></label><label>Codice Club<input required name="code" maxLength={18}/></label>
        {check("Confermo la partecipazione all’evento di oggi.")}<button disabled={busy}>Assegna un punto</button>
      </form>
      <form className="cp-card cp-stack" onSubmit={handle("club.redeem")}><h3>Ritiro di un premio</h3>
        <label>Codice del buono<input required name="code" maxLength={18}/></label>
        {check("Il giocatore sta ritirando il premio.")}<button disabled={busy}>Conferma ritiro</button>
      </form>
      <form className="cp-card cp-stack" onSubmit={handle("club.reward")}><h3>Nuovo premio</h3>
        <label>Nome del premio<input name="label" required placeholder="Es. Maglia del centro" maxLength={48}/></label>
        <label>Punti necessari<input min={1} max={10000} step={1} type="number" required name="cost"/></label>
        {check("Autorizzo la pubblicazione e il ritiro presso il centro.")}<button disabled={busy}>Pubblica premio</button>
      </form>
      <section className="cp-card cp-stack"><h3>Premi attivi</h3>
        {!data.club.rewards.some(r=>r.centerId===centerId)&&<p>Nessun premio pubblicato.</p>}
        {data.club.rewards.filter(r=>r.centerId===centerId).map(r=><div key={r.id} className="cp-between"><b>{r.label} · {r.cost} pt</b>
          <button className="secondary" disabled={busy} onClick={()=>send({type:"club.stop",rewardId:r.id,centerId})}>Sospendi</button></div>)}
      </section>
    </div>
  </div>;
}
export default function Club({account}){
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
  const [current,show]=useState(()=>new URLSearchParams(location.search).get("pannello")||"home");
  const pending=useRef(false),main=useRef(null);
  const props={data,common:data?.common,busy,go,send};
  const manager=data?.common.centers.some(c=>c.manage);
  const tab=Object.hasOwn(destinations,current)&&(current!=="presenze"||manager)?current:"home";
  function go(p){
    show(p);setMessage("");setError("");
    const url=new URL(location.href);url.searchParams.set("pannello",p);history.replaceState(null,"",url);
    window.scrollTo({top:0});main.current?.focus({preventScroll:true});
  }
  async function send(input){
    if(pending.current)return false;
    pending.current=true;setBusy(true);setError("");setMessage("");
    try{
      const response=await fetch("/api/portale/club",{method:"POST",cache:"no-store",credentials:"same-origin",
        headers:{"Content-Type":"application/json","x-tap-profile":account.id},body:JSON.stringify(input)});
      const result=await response.json().catch(()=>({}));
      if(response.status===401){loginPage();return false}
      if(!response.ok)throw Error(result.error||"Servizio non disponibile. Riprova tra poco.");
      if(result.archive){
        const link=document.createElement("a");
        link.href=URL.createObjectURL(new Blob([JSON.stringify(result.archive,null,2)],{type:"application/json"}));
        link.download="TapPlay-Club.json";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
      }else{
        setData(result.data);
        if(input.type==="bgt.send"&&result.handoff){
          const url=new URL("https://www.bergamotornei.org/iscrizioni/campionati");
          url.searchParams.set("formula",result.handoff.mode);
          url.hash="tap="+encodeURIComponent(JSON.stringify(result.handoff));
          window.location.assign(url.href);
        }
        if(input.type==="club.enter")go(["bgt","sos"].includes(new URLSearchParams(location.search).get("da"))?"stasera":"home");
        else if(input.type==="club.erase")go("home");
        setMessage(result.message||"");
      }
      return true;
    }catch(e){setError(e instanceof TypeError?"Controlla la rete e aggiorna la pagina.":e.message);return false}
    finally{pending.current=false;setBusy(false)}
  }
  useEffect(()=>{send({type:"club.view"})},[account.id]);
  useEffect(()=>{if(!message)return;const id=setTimeout(()=>setMessage(""),5500);return ()=>clearTimeout(id)},[message]);
  const Section={home:Home,stasera:Stasera,league:League,studio:Studio,club:Player,presenze:Desk}[tab];
  const names={...destinations,...(manager?{studio:"Assistente",presenze:"Presenze e premi"}:{})};
  return <div className="tpc">
    <header className="cp-head"><div className="cp-wrap cp-between">
      <a href="/" className="cp-brand"><img src="/portale/simbolo.svg" alt="" width="34" height="32"/>Tap&amp;Play</a>
      <div className="cp-row">{account.managed&&<a href="/area?vista=centri">Gestione</a>}<a href="/area?vista=mine">Prenotazioni</a></div>
    </div></header>
    <main className="cp-wrap cp-stack" tabIndex={-1} ref={main}>
      <nav aria-label="Sezioni Club" className={manager?"cp-manager":""}>{Object.entries(names).filter(([id])=>id!=="presenze"||manager).map(([id,title])=>
        <button key={id} type="button" className={tab===id?"active":"secondary"} aria-current={tab===id?"page":undefined} onClick={()=>go(id)}>{id==="presenze"?"Presenze":title}</button>)}</nav>
      {tab!=="home"&&<h1>{tab==="league"?"Tap&Play League":tab==="club"?"Profilo Club":tab==="studio"&&manager?"Assistente centro":names[tab]}</h1>}
      {error&&<div className="cp-notice cp-alert cp-between" role="alert"><span>{error}</span><button className="secondary" disabled={busy} onClick={()=>send({type:"club.view"})}>Aggiorna</button></div>}
      {message&&<div className="cp-notice" role="status">{message}</div>}
      {data?<Section key={tab} {...props} data={["stasera","league","studio"].includes(tab)?data[tab]:data}/>:!error&&<p role="status">Apro il Club…</p>}
      <footer className="cp-between"><button className="link" disabled={busy} onClick={()=>send({type:"club.view"})}>{busy?"Aggiornamento…":"Aggiorna"}</button><a href="/informazioni#privacy">Privacy</a><a href="/informazioni#assistenza">Assistenza</a></footer>
    </main>
  </div>;
}
