"use client";
import React,{useEffect,useRef,useState} from "react";

const levels=["Tutti i livelli","Principiante","Intermedio","Avanzato"];
const roles=sport=>/calc|futsal/i.test(sport)?["Giocatore","Portiere","Difensore","Centrocampista","Attaccante"]:["Giocatore"];
const size=s=>({"Calcetto":10,"Calcio a 7":14,"Calcio a 8":16,Calcio:22,Basket:10,Pallavolo:12,Tennis:2,Squash:2,"Tennis tavolo":2}[s]||4);
const time=i=>String(Math.floor(i/2)).padStart(2,"0")+(i%2?":30":":00");
const times=Array.from({length:49},(_,i)=>time(i));
const cash=n=>(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const place=g=>[g.field,g.venue,g.city].filter(Boolean).join(" · ");
function Slot({item}){
  return <div><h3>{item.sport} · {item.start}–{item.end}</h3>
    <p className="cp-muted">{place(item)}</p></div>;
}
function Invitations({data,send,busy}){
  return data.calls.map(x=>{
    const act=type=>send({type:"stasera."+type,id:x.id});
    return <article className="cp-card cp-stack" key={x.id}>
      <div className="cp-between"><span className="cp-tag">{x.host?"Il tuo SOS":x.joined?"Hai accettato":"Invito per te"} · {x.role}</span>
        {x.free&&<span className="cp-pill">Quota offerta</span>}
      </div>
      <Slot item={x}/>
      {!x.valid?<><p role="status">La prenotazione è cambiata. L’invito non è più valido.</p>
        {x.host&&<button type="button" className="secondary" disabled={busy} onClick={()=>act("close")}>Ritira SOS</button>}</>:<>
        <div><strong>{x.level}</strong>
          <p>{x.free?"La quota del sostituto è a carico di chi organizza.":"Quota da concordare al centro."}</p>
          {x.joined&&<p>Presentati al campo. Organizza {x.organizer}.</p>}
          {x.host&&<p>{x.taken?(x.guest||"Un giocatore")+" ha accettato.":x.invited?x.invited+" inviti inviati. Attendi una risposta.":"Ti avviseremo quando qualcuno accetterà."}</p>}
        </div>
        <div className="cp-row">{x.host?
          <button type="button" className="secondary" disabled={busy} onClick={()=>act("close")}>{x.taken?"Annulla l’invito accettato":"Ritira SOS"}</button>:
          x.joined?<button type="button" className="secondary" disabled={busy} onClick={()=>act("leave")}>Rinuncio al posto</button>:
          <><button type="button" disabled={busy} onClick={()=>act("join")}>Accetta il posto</button>
            <button type="button" className="link" disabled={busy} onClick={()=>act("dismiss")}>Passo</button></>}
        </div>
      </>}
    </article>;
  });
}
function Group({g,common,send,busy,preferences}){
  const pending=useRef(null);
  const [changed,setChanged]=useState(false);
  async function checkGroup(e){
    e.preventDefault();
    if(busy||pending.current)return;
    pending.current=g;
    setChanged(false);
    if(!await send({type:"club.view"}))pending.current=null;
  }
  useEffect(()=>{
    const previous=pending.current;
    if(!previous||g===previous)return;
    pending.current=null;
    if(!g.href||g.id!==previous.id)return;
    if(g.href!==previous.href||g.total!==previous.total){setChanged(true);return}
    window.location.assign(g.href);
  },[g]);
  return <article className="cp-card cp-stack" aria-live="polite">
    <div className="cp-between"><span className="cp-pill">{g.confirmed?"Campo confermato":g.unavailable?"Da rivedere":"Gruppo formato"}</span>
      <strong>{g.players.length} in gruppo</strong></div>
    <Slot item={g}/>
    <div><div className="cp-row">{g.players.map((alias,i)=><span className="cp-tag" key={i}>{alias}</span>)}</div></div>
    {g.incomplete?<p>Il gruppo non è più completo. Scioglilo e riprova la ricerca.</p>:
      g.unavailable?<p>Il campo o un partecipante non è più disponibile. Esci dal gruppo e riprova la ricerca.</p>:
      g.confirmed?<p>La prenotazione è confermata. Ritrovo direttamente al centro.</p>:
      <><div className="cp-note">Totale campo <strong>{cash(g.total)}</strong> · circa {cash(Math.round(g.total/g.players.length))} a testa.
        <p>{g.lead?"Il gruppo aspetta te. Controlla il prezzo e conferma la prenotazione.":"Il campo è ancora da prenotare. Se ne occupa "+g.host+"."}</p></div>
        {changed&&<p role="status">Il prezzo o la disponibilità sono cambiati. Controlla i nuovi dati prima di proseguire.</p>}
        {g.href&&(common.demo?<p className="cp-muted">Nella prova il campo rimane libero. Nel portale potrai proseguire con la prenotazione.</p>:
          <a href={g.href} onClick={checkGroup}>Vai alla prenotazione →</a>)}</>}
    {(preferences?.push||preferences?.alerts)&&<div><button type="button" className="link" disabled={busy} onClick={()=>send({type:"stasera.silence"})}>Disattiva avvisi di ricerca</button></div>}
    <div><button type="button" className="secondary" disabled={busy} onClick={()=>send({type:"stasera.stop"})}>
      {g.lead||!g.confirmed?"Sciogli il gruppo":"Esci dal gruppo"}</button>
      <p className="cp-muted">Le prenotazioni già effettuate restano attive.</p>
    </div>
  </article>;
}
function Availability({data,common,send,busy}){
  const cfg=data.preferences;
  const [centerId,setCenter]=useState(cfg?.centerId||data.places[0]?.id);
  const c=data.places.find(f=>f.id===centerId)||data.places[0];
  const [preference,setSport]=useState(cfg?.sport||c?.sports[0]);
  const sport=c?.sports.includes(preference)?preference:c?.sports[0];
  const [group,toggleGroup]=useState(cfg?.group??true);
  const [alerts,toggleAlerts]=useState(cfg?.alerts??false);
  if(!c)return <p className="cp-note">Nessun centro disponibile.</p>;
  const start=common.time<"18:00"?"18:00":times.filter(t=>t<=common.time).at(-1);
  const end=start>="22:00"?"24:00":"23:00";
  const mapped=c.mapped&&data.places.some(p=>p.mapped&&p.id!==c.id);
  const submit=e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    send({type:"stasera.search",centerId:c.id,sport,role:f.get("role"),level:f.get("level"),start:f.get("start"),end:f.get("end"),
      radius:mapped?Number(f.get("radius")):0,group,alerts,push:f.has("push"),captain:group&&f.has("captain"),
      size:group?Number(f.get("size")):size(sport),minutes:group?Number(f.get("minutes")):60});
  };
  return <form className="cp-card cp-stack" onSubmit={submit}>
    <div><div className="cp-kicker">Solo per oggi</div><h3>Quando puoi giocare?</h3></div>
    <div className="cp-form">
      <label>Centro di riferimento<select value={c.id} onChange={e=>setCenter(e.target.value)}>
        {data.places.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Raggio dal centro<select name="radius" key={c.id} disabled={!mapped} defaultValue={mapped?(cfg?.radius??10):0}>
        <option value="0">Solo questo centro</option>
        {[5,10,20,30,50].map(n=><option key={n} value={n}>Fino a {n} km</option>)}</select></label>
      <label>Sport<select value={sport} onChange={e=>setSport(e.target.value)}>{c.sports.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Il tuo livello<select name="level" defaultValue={cfg?.level}>{levels.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Dalle<select name="start" defaultValue={cfg?.start||start}>{times.slice(0,-1).map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Alle<select name="end" defaultValue={cfg?.end||end}>{times.slice(1).map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Ruolo<select name="role" key={sport} defaultValue={cfg?.role}>{roles(sport).map(x=><option key={x}>{x}</option>)}</select></label>
    </div>
    <label className="cp-check"><input type="checkbox" checked={group} onChange={e=>toggleGroup(e.target.checked)}/>Voglio entrare in un gruppo compatibile</label>
    {group&&<>
      <div className="cp-form">
        <label>Persone in totale<input type="number" key={sport} min="2" max="30" name="size" required defaultValue={cfg?.sport===sport&&cfg?.group?cfg.size:size(sport)}/></label>
        <label>Durata<select name="minutes" defaultValue={cfg?.minutes||60}><option value="60">60 minuti</option><option value="90">90 minuti</option></select></label>
      </div>
      <label className="cp-check"><input type="checkbox" name="captain" defaultChecked={cfg?.captain}/>Posso prenotare il campo per il gruppo</label>
    </>}
    <label className="cp-check"><input type="checkbox" checked={alerts} onChange={e=>toggleAlerts(e.target.checked)}/>Avvisami se qualcuno cerca un sostituto</label>
    <label className="cp-check"><input type="checkbox" name="push" defaultChecked={cfg?.push===true}/>
      <span>Voglio anche notifiche sul dispositivo per questa ricerca. Valgono le preferenze Partite per città e sport.</span></label>
    <small className="cp-muted">Condividiamo solo il tuo alias nel gruppo o con chi ti invita dopo che accetti. Le distanze sono in linea d’aria tra le sedi mappate. Nessun addebito automatico.</small>
    <div className="cp-row"><button type="submit" disabled={busy||(!alerts&&!group)}>{group?"Cerca un gruppo":cfg?"Aggiorna disponibilità":"Attiva SOS"}</button>
      {cfg&&<button type="button" className="secondary" disabled={busy} onClick={()=>send({type:"stasera.stop"})}>Interrompi ricerca</button>}</div>
  </form>;
}
function Help({data,send,busy,common}){
  const [idx,select]=useState(0);
  const m=data.mine[idx]||data.mine[0];
  if(!m)return <article className="cp-card cp-stack">
    <h3>Cerca un sostituto</h3>
    <p>Serve una tua prenotazione confermata per oggi che non abbia già una ricerca o una convocazione in corso.</p>
    {!common.demo&&<a href="/area?vista=mine">Apri le mie prenotazioni →</a>}
  </article>;
  return <form className="cp-card cp-stack" onSubmit={async e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    if(await send({type:"stasera.open",centerId:m.centerId,bookingId:m.bookingId,level:f.get("level"),role:f.get("role"),free:f.has("free")}))select(0);
  }}>
    <div><span className="cp-kicker">SOS giocatore</span><h3>Manca una persona?</h3>
      <p>Invita chi è disponibile in zona oggi. Il primo che accetta prende il posto.</p></div>
    <label>La tua partita<select value={data.mine.indexOf(m)} onChange={e=>select(Number(e.target.value))}>
      {data.mine.map((b,i)=><option key={i} value={i}>{b.start} · {b.sport} · {b.field} · {b.venue}</option>)}</select></label>
    <div className="cp-form">
      <label>Chi cerchi?<select name="role" key={m.sport}>{roles(m.sport).map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Livello<select name="level">{levels.map(x=><option key={x}>{x}</option>)}</select></label>
    </div>
    <label className="cp-check"><input name="free" type="checkbox"/>Offro io la quota del sostituto</label>
    <div className="cp-note">La prenotazione e il prezzo restano invariati. Puoi ritirare e riaprire l’SOS. Ogni persona riceve un solo avviso per partita.</div>
    <div><button disabled={busy} type="submit">Invia SOS</button></div>
  </form>;
}
export default function Stasera({data,common,send,busy,go}){
  const [mode,setMode]=useState("play");
  if(!common.me)return <article className="cp-card cp-stack"><h3>Voglio giocare stasera</h3>
    <p>Scegli sport, orario e livello. Ti proponiamo un gruppo e un campo libero o il posto di chi ha rinunciato.</p>
    <button onClick={()=>go("club")}>Attiva il profilo Club</button></article>;
  const p=data.preferences,b=data.best;
  return <div className="cp-stack">
    <div className="cp-row">{[["play","Voglio giocare stasera"],["help","SOS giocatore"]].map(([key,label])=>
      <button key={key} type="button" className={mode===key?"active":"secondary"} aria-pressed={mode===key} onClick={()=>setMode(key)}>{label}</button>)}</div>
    {mode==="play"?<>
      <Invitations data={{calls:data.calls.filter(x=>!x.host)}} send={send} busy={busy}/>
      {data.group?<Group {...{send,busy,common}} g={data.group} preferences={p}/>:<>
        {p&&<article className="cp-note" role="status"><div className="cp-between">
          <strong>{p.sport} · {p.start}–{p.end}</strong><span className="cp-pill">{p.group?"Ricerca attiva":"SOS attivo"}</span></div>
          {b?<><p><strong>{b.count} su {p.size}</strong> · {b.venue} alle {b.start} · {cash(b.total)} per il campo</p>
            <p>{b.needsCaptain?"Serve qualcuno disponibile a prenotare.":b.count===p.size?"Rilancia la ricerca per creare il gruppo.":"Appena il gruppo è completo ti avvisiamo qui."}</p></>:
            <p>{p.group?"Nessun campo libero compatibile al momento.":"Riceverai gli inviti compatibili in questa pagina."}</p>}
        </article>}
        <Availability {...{data,common,send,busy}} key={JSON.stringify(p)}/>
      </>}
    </>:<>
      <Invitations data={{calls:data.calls.filter(x=>x.host)}} send={send} busy={busy}/>
      <Help {...{data,common,send,busy}}/>
    </>}
  </div>;
}
