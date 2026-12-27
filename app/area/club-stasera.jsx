"use client";
import React,{useEffect,useRef,useState} from "react";

const levels=["Tutti i livelli","Principiante","Intermedio","Avanzato"];
const roles=sport=>/calc|futsal|^c[57]$/i.test(sport)?["Giocatore","Portiere","Difensore","Centrocampista","Attaccante"]:["Giocatore"];
const size=s=>({C5:10,C7:14,"Calcetto":10,"Calcio a 5":10,Futsal:10,"Calcio a 7":14,"Calcio a 8":16,Calcio:22,Basket:10,Pallavolo:12,Tennis:2,Squash:2,"Tennis tavolo":2}[s]||4);
const time=i=>String(Math.floor(i/2)).padStart(2,"0")+(i%2?":30":":00");
const times=Array.from({length:49},(_,i)=>time(i));
const cash=n=>(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const dayFormat=new Intl.DateTimeFormat("it-IT",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"});
const day=d=>dayFormat.format(new Date(d+"T12:00Z"));
const place=g=>[g.field,g.venue,g.city].filter(Boolean).join(" · ");
function Slot({item}){
  return <div><div className="cp-kicker">{day(item.date)}</div><h3>{item.sport} · {item.start}–{item.end}</h3>
    <p className="cp-muted">{place(item)}</p></div>;
}
function Invitations({data,send,busy}){
  return data.calls.map(x=>{
    const act=type=>send({type:"stasera."+type,id:x.id,...(type==="join"&&x.shareCents?{shareCents:x.shareCents}:{})});
    return <article className="cp-card cp-stack" key={x.id}>
      <div className="cp-between"><span className="cp-tag">{x.host?"Il tuo SOS":x.joined?"Hai accettato":"Invito per te"} · {x.role}</span>
        {(x.free||x.shareCents>0)&&<span className="cp-pill">{x.free?"Quota offerta":"Quota "+cash(x.shareCents)}</span>}
      </div>
      <Slot item={x}/>
      {!x.valid?<><p role="status">La prenotazione è cambiata. L’invito non è più valido.</p>
        {x.host&&<button type="button" className="secondary" disabled={busy} onClick={()=>act("close")}>Ritira SOS</button>}</>:<>
        <div><strong>{x.level}</strong>
          <p>{x.free?"La quota è offerta da chi organizza.":x.shareCents?"Quota da regolare al campo. Nessun addebito automatico.":"Quota da concordare al centro."}</p>
          {!x.host&&!x.joined&&<p className="cp-muted">Se accetti, confermi il posto e la quota. Tu e chi organizza vedrete i rispettivi alias.</p>}
          {x.joined&&<p>Presentati al campo. Organizza {x.organizer}.</p>}
          {x.host&&<p>{x.taken?(x.guest||"Un giocatore")+" ha accettato.":x.invited?x.invited+" inviti inviati. Attendi una risposta.":"Ti avviseremo quando qualcuno accetterà."}</p>}
        </div>
        <div className="cp-row">{x.host?
          <button type="button" className="secondary" disabled={busy} onClick={()=>act("close")}>{x.taken?"Annulla l’invito accettato":"Ritira SOS"}</button>:
          x.joined?<button type="button" className="secondary" disabled={busy} onClick={()=>act("leave")}>Rinuncio al posto</button>:
          <><button type="button" disabled={busy} onClick={()=>act("join")}>Mi unisco alla partita{x.shareCents?" · "+cash(x.shareCents):""}</button>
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
function Availability({data,common,send,busy,fromBgt}){
  const cfg=data.preferences;
  const [centerId,setCenter]=useState(cfg?.centerId||data.places[0]?.id);
  const c=data.places.find(f=>f.id===centerId)||data.places[0];
  const [preference,setSport]=useState(cfg?.sport||c?.sports[0]);
  const sport=c?.sports.includes(preference)?preference:c?.sports[0];
  const [wantGroup,toggleGroup]=useState(cfg?.group??false);
  const [selected,setSelected]=useState(cfg?.dates||[common.today]);
  const [alerts,toggleAlerts]=useState(cfg?.alerts??false);
  const dates=alerts?selected:[common.today];
  const group=wantGroup&&dates.includes(common.today);
  if(!c)return <p className="cp-note">Nessun centro disponibile.</p>;
  const start=common.time<"18:00"?"18:00":times.filter(t=>t<=common.time).at(-1);
  const end=start>="22:00"?"24:00":"23:00";
  const mapped=c.mapped&&data.places.some(p=>p.mapped&&p.id!==c.id);
  const submit=e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    send({type:"stasera.search",centerId:c.id,sport,dates,role:f.get("role"),level:f.get("level"),start:f.get("start"),end:f.get("end"),
      radius:mapped?Number(f.get("radius")):0,group,alerts,push:f.has("push"),captain:group&&f.has("captain"),
      size:group?Number(f.get("size")):size(sport),minutes:group?Number(f.get("minutes")):60});
  };
  return <form className="cp-card cp-stack" onSubmit={submit}>
    <div><div className="cp-kicker">{fromBgt?"Bergamo Tornei · Tap&Play":"La tua disponibilità"}</div><h3>Quando puoi giocare?</h3></div>
    <label className="cp-check"><input type="checkbox" checked={alerts} onChange={e=>toggleAlerts(e.target.checked)}/>
      <span>Voglio ricevere inviti SOS da chi cerca un giocatore</span></label>
    {alerts&&<details className="cp-note">
      <summary>Giorni disponibili · {selected.length===1?(selected[0]===common.today?"Oggi":day(selected[0])):selected.length+" date"}</summary>
      <div className="cp-stack" role="group" aria-label="Giorni disponibili">
      <div><strong>In quali giorni?</strong><p className="cp-muted">Scegli una o più date. La fascia oraria vale per tutti i giorni scelti.</p></div>
      <div className="cp-row">{data.days.map(date=>
        <button key={date} type="button" className={selected.includes(date)?"active":"secondary"} aria-pressed={selected.includes(date)}
          onClick={()=>setSelected(d=>d.includes(date)?d.filter(x=>x!==date):[...d,date].sort())}>
          {date===common.today?"Oggi":day(date)}</button>)}</div>
    </div></details>}
    <div className="cp-form">
      <label>Centro di riferimento<select value={c.id} onChange={e=>setCenter(e.target.value)}>
        {data.places.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Raggio dal centro<select name="radius" key={c.id} disabled={!mapped} defaultValue={mapped?(cfg?.radius??10):0}>
        <option value="0">Solo questo centro</option>
        {[5,10,20,30,50].map(n=><option key={n} value={n}>Fino a {n} km</option>)}</select>
        {!mapped&&<small>Il raggio in km è disponibile tra sedi con coordinate note.</small>}</label>
      <label>Sport<select value={sport} onChange={e=>setSport(e.target.value)}>{c.sports.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Il tuo livello<select name="level" defaultValue={cfg?.level}>{levels.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Dalle<select name="start" defaultValue={cfg?.start||start}>{times.slice(0,-1).map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Alle<select name="end" defaultValue={cfg?.end||end}>{times.slice(1).map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Ruolo<select name="role" key={sport} defaultValue={cfg?.role}>{roles(sport).map(x=><option key={x}>{x}</option>)}</select></label>
    </div>
    {dates.includes(common.today)&&<label className="cp-check"><input type="checkbox" checked={group} onChange={e=>toggleGroup(e.target.checked)}/>Voglio cercare un gruppo per oggi</label>}
    {group&&<>
      <div className="cp-form">
        <label>Persone in totale<input type="number" key={sport} min="2" max="30" name="size" required defaultValue={cfg?.sport===sport&&cfg?.group?cfg.size:size(sport)}/></label>
        <label>Durata<select name="minutes" defaultValue={cfg?.minutes||60}><option value="60">60 minuti</option><option value="90">90 minuti</option></select></label>
      </div>
      <label className="cp-check"><input type="checkbox" name="captain" defaultChecked={cfg?.captain}/>Posso prenotare il campo per il gruppo</label>
    </>}
    <label className="cp-check"><input type="checkbox" name="push" defaultChecked={cfg?.push===true}/>
      <span>Voglio ricevere notifiche sul dispositivo per questa ricerca.</span></label>
    {!common.demo&&<small>Per riceverle, abilita anche “Partite aperte in zona” per il comune e lo sport scelti e “Avvisi su questo dispositivo” nelle <a href="/area?vista=account" target="_blank" rel="noopener noreferrer">preferenze di notifica del profilo</a>.</small>}
    <small className="cp-muted">Condividiamo solo il tuo alias nel gruppo o con chi ti invita dopo che accetti. Le distanze sono in linea d’aria tra le sedi mappate. Nessun addebito automatico.</small>
    <div className="cp-row"><button type="submit" disabled={busy||!dates.length||(!alerts&&!group)}>{cfg?"Aggiorna disponibilità":alerts?"Salva disponibilità":"Cerca un gruppo"}</button>
      {cfg&&<button type="button" className="secondary" disabled={busy} onClick={()=>send({type:"stasera.stop"})}>Interrompi ricerca</button>}</div>
  </form>;
}
function Help({data,send,busy,common,entry}){
  const keyOf=b=>JSON.stringify([b.centerId,b.bookingId]);
  const [choice,select]=useState(()=>entry.get("da")==="sos"?JSON.stringify([entry.get("center"),entry.get("partita")]):"");
  const m=choice?data.mine.find(b=>keyOf(b)===choice):data.mine[0];
  const [free,cover]=useState(false);
  if(!data.mine.length)return <article className="cp-card cp-stack">
    <h3>Cerca un giocatore</h3>
    <p>Serve una tua prenotazione confermata entro tre settimane, senza altre ricerche o convocazioni in corso.</p>
    {!common.demo&&<a href="/area?vista=mine">Apri le mie prenotazioni →</a>}
  </article>;
  const offered=free||!m?.total;
  const estimate=m?Math.max(1,Math.round(m.total/size(m.sport))):0;
  return <form className="cp-card cp-stack" onSubmit={async e=>{
    e.preventDefault();
    if(!m)return;
    const f=new FormData(e.currentTarget);
    const shareCents=offered?null:Math.round(Number(f.get("quota"))*100);
    const {date,start,end,sport,total,field}=m;
    const expected={date,start,end,sport,total,field};
    if(await send({type:"stasera.open",centerId:m.centerId,bookingId:m.bookingId,expected,level:f.get("level"),role:f.get("role"),free:offered,shareCents})){
      select("");cover(false);
    }
  }}>
    <div><span className="cp-kicker">SOS giocatore</span><h3>Manca una persona?</h3>
      <p>Invita chi si è reso disponibile in zona. Il primo che accetta prende il posto.</p></div>
    <label>La tua partita<select required value={m?keyOf(m):""} onChange={e=>{select(e.target.value);cover(false)}}>
      {!m&&<option value="">Scegli un’altra prenotazione</option>}
      {data.mine.map(b=><option key={keyOf(b)} value={keyOf(b)}>{day(b.date)} · {b.start} · {b.sport} · {b.field} · {b.venue}</option>)}</select></label>
    {!m?<p role="status">La prenotazione selezionata ha già un SOS o non è disponibile.</p>:<>
      <div className="cp-form" key={keyOf(m)}>
        <label>Chi cerchi?<select name="role">{roles(m.sport).map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Livello<select name="level">{levels.map(x=><option key={x}>{x}</option>)}</select></label>
        {!offered&&<label>Quota per chi si unisce (€)<input name="quota" type="number" min="0.01" max={m.total/100} step="0.01"
          inputMode="decimal" required defaultValue={(estimate/100).toFixed(2)}/></label>}
      </div>
      {m.total>0&&<label className="cp-check"><input name="free" type="checkbox" checked={free} onChange={e=>cover(e.target.checked)}/>Offro io la quota</label>}
      <div className="cp-note">{offered?"Chi si unisce gioca gratis.":"Controlla la quota suggerita. Vi regolerete al campo."} La prenotazione e i pagamenti restano invariati. Ogni persona riceve un solo avviso per partita.</div>
      <div><button disabled={busy} type="submit">Invia SOS</button></div>
    </>}
  </form>;
}
export default function Stasera({data,common,send,busy,go}){
  const [entry]=useState(()=>new URLSearchParams(typeof location==="undefined"?"":location.search));
  const fromBgt=entry.get("da")==="bgt";
  const [mode,setMode]=useState(entry.get("da")==="sos"?"help":"play");
  if(!common.me)return <article className="cp-card cp-stack">
    {fromBgt&&<div className="cp-kicker">Bergamo Tornei · Tap&Play</div>}
    <h3>{mode==="help"?"Cerca un giocatore":"Ti va di giocare?"}</h3>
    <p>{mode==="help"?"Con il profilo Club puoi invitare chi si è reso disponibile in zona.":"Attiva il profilo Club e scegli giorni, orari e ruolo per ricevere inviti dalle squadre in zona."}</p>
    {fromBgt&&<p>Usi il tuo account Tap&amp;Play. L’account Bergamo Tornei resta separato.</p>}
    <button onClick={()=>go("club")}>Attiva il profilo Club</button></article>;
  const p=data.preferences,b=data.best;
  return <div className="cp-stack">
    <div className="cp-row">{[["play","Voglio giocare"],["help","Cerca un giocatore"]].map(([key,label])=>
      <button key={key} type="button" className={mode===key?"active":"secondary"} aria-pressed={mode===key} onClick={()=>setMode(key)}>{label}</button>)}</div>
    {mode==="play"?<>
      <Invitations data={{calls:data.calls.filter(x=>!x.host)}} send={send} busy={busy}/>
      {data.group?<Group {...{send,busy,common}} g={data.group} preferences={p}/>:<>
        {p&&<article className="cp-note" role="status"><div className="cp-between">
          <strong>{p.sport} · {p.role} · {p.start}–{p.end}</strong><span className="cp-pill">{p.group?"Ricerca attiva":"SOS attivo"}</span></div>
          <p>{p.dates.map(day).join(" · ")}</p>
          {b?<><p><strong>{b.count} su {p.size}</strong> · {b.venue} alle {b.start} · {cash(b.total)} per il campo</p>
            <p>{b.needsCaptain?"Serve qualcuno disponibile a prenotare.":b.count===p.size?"Rilancia la ricerca per creare il gruppo.":"Appena il gruppo è completo ti avvisiamo qui."}</p></>:
            <p>{p.group?"Nessun campo libero compatibile al momento.":"Riceverai gli inviti compatibili in questa pagina."}</p>}
        </article>}
        <Availability {...{data,common,send,busy,fromBgt}} key={JSON.stringify(p)}/>
      </>}
    </>:<>
      <Invitations data={{calls:data.calls.filter(x=>x.host)}} send={send} busy={busy}/>
      <Help {...{data,common,send,busy,entry}}/>
    </>}
  </div>;
}
