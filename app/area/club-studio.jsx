"use client";
import React,{useState} from "react";

const money=n=>(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:n%100?2:0});
const date=d=>new Date(d+"T12:00Z").toLocaleDateString("it-IT",{day:"numeric",month:"short",year:"numeric",timeZone:"Europe/Rome"});
const price=f=>Math.round(Number(f.get("price"))*100);
const hours=m=>Math.floor(m/60)+" h"+(m%60?" 30 min":"");
const times=Array.from({length:49},(_,i)=>String(Math.floor(i/2)).padStart(2,"0")+(i%2?":30":":00"));
const quote=n=>Math.min(1000000,Math.max(1,Math.round(n*0.8)))/100;

function Preferences({data,send,busy}){
  const [id,choose]=useState("");
  const venue=data.venues.find(v=>v.id===id)||data.venues[0];
  if(!venue)return null;
  const pref=data.prefs.find(p=>p.centerId===venue.id);
  return <section className="cp-card cp-stack">
    <div className="cp-between"><h3>Avvisi last minute</h3><span className={pref?"cp-pill":"cp-tag"}>{pref?"Attivi":"Disattivati"}</span></div>
    <p>Segui le offerte di oggi nel Club. Quando un campo viene prenotato l’avviso scompare.</p>
    <label>Centro<select value={venue.id} onChange={e=>choose(e.target.value)}>{data.venues.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
    <form className="cp-stack" key={JSON.stringify([venue.id,pref])} onSubmit={e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      send({type:"studio.alert",centerId:venue.id,active:true,sport:f.get("sport"),followUp:f.has("followUp"),push:f.has("push")});
    }}>
      <label>Sport<select name="sport" defaultValue={pref?.sport||""}>
        <option value="">Tutti gli sport del centro</option>
        {venue.sports.map(s=><option key={s}>{s}</option>)}
      </select></label>
      <label className="cp-check"><input type="checkbox" name="push" defaultChecked={pref?.push}/>
        <span>Voglio anche una notifica sul telefono per le nuove offerte del centro. Massimo una al giorno per centro. Attiva gli avvisi Partite per lo sport e la città nelle notifiche del dispositivo.</span></label>
      <label className="cp-check"><input type="checkbox" name="followUp" defaultChecked={pref?.followUp}/>
        <span>Se manco da 30 giorni, il gestore può vedere il mio alias e la data dell’ultima prenotazione per organizzare iniziative di rientro. Facoltativo.</span></label>
      <div className="cp-row">
        <button disabled={busy}>{pref?"Salva preferenze":"Attiva avvisi nel Club"}</button>
        {pref&&<button type="button" className="secondary" disabled={busy} onClick={()=>send({type:"studio.alert",centerId:venue.id,active:false})}>Disattiva tutto per il centro</button>}
      </div>
    </form>
  </section>;
}
function Opportunities({data,common,send,busy}){
  const [following,filter]=useState(false),[sport,setSport]=useState(""),[max,show]=useState(6);
  const subscribed=following&&data.prefs.length>0;
  const list=(subscribed?data.alerts:data.offers).filter(o=>!sport||o.sport===sport);
  const sports=[...new Set(data.offers.map(o=>o.sport))];
  const [review,setReview]=useState("");
  return <div className="cp-stack">
    <div className="cp-between">
      <div><div className="cp-kicker">Oggi · {date(common.today)}</div><h3>Campi in offerta</h3></div>
      {!!data.prefs.length&&<button className={subscribed?"active":"secondary"} aria-pressed={!!subscribed}
        onClick={()=>{filter(!subscribed);setSport("");show(6)}}>{subscribed?"Mostra tutto":"I miei avvisi ("+data.alerts.length+")"}</button>}
    </div>
    {sports.length>1&&<div className="cp-row">{["",...sports].map(s=><button key={s} onClick={()=>{setSport(s);show(6)}} className={s===sport?"active":"secondary"} aria-pressed={s===sport}>{s||"Tutti"}</button>)}</div>}
    {!list.length&&<div className="cp-note">{subscribed?"Nessuna offerta corrisponde agli avvisi scelti.":"Al momento non ci sono offerte disponibili per oggi."}</div>}
    <div className="cp-grid">{list.slice(0,max).map(o=><article key={o.key} className="cp-card cp-stack">
      <div className="cp-between"><b>{o.sport}</b><span className="cp-pill">Risparmi {money(o.standard-o.price)}</span></div>
      <div><h3>{o.start} – {o.end}</h3><p>{o.center} · {o.city}</p><small className="cp-muted">{o.field} · {o.duration} min</small></div>
      <div className="cp-between"><div className="cp-row"><strong className="cp-big">{money(o.price)}</strong><s className="cp-muted">{money(o.standard)}</s></div>
        {common.demo?<button onClick={()=>setReview(o.key===review?"":o.key)}>Riepilogo</button>:<a href={o.link}>Prenota il campo →</a>}
      </div>
      {common.demo&&review===o.key&&<p className="cp-note">Totale campo {money(o.price)} per {o.duration} minuti. In prova il campo rimane libero.</p>}
    </article>)}</div>
    {max<list.length&&<button className="secondary" onClick={()=>show(n=>n+6)}>Altre offerte ({list.length-max})</button>}
    <Preferences {...{data,send,busy}}/>
  </div>;
}

function BergamoTornei({periods,today}){
  const [days,select]=useState(30);
  const r=periods?.find(item=>item.days===days);
  if(!r)return null;
  return <section className="cp-card cp-stack">
    <div className="cp-between">
      <div><div className="cp-kicker">Dai link di Bergamo Tornei</div><h3>Risultati BGT</h3></div>
      <div className="cp-row">{periods.map(p=><button type="button" className={p===r?"active":"secondary"} key={p.days}
        aria-pressed={p===r} onClick={()=>select(p.days)}>{p.days} giorni</button>)}</div>
    </div>
    <p className="cp-muted">Dal {date(r.from)} al {date(today)} · in base al giorno di apertura del link</p>
    {r.visits||r.bookings?<div className="cp-grid">
      <div><small>Accessi da BGT</small><div className="cp-big">{r.visits}</div>
        <p className="cp-muted">Nuovi clienti Tap&amp;Play del centro · {r.newClients}</p></div>
      <div><small>Prenotazioni confermate</small><div className="cp-big">{r.bookings}</div>
        <p className="cp-muted">Tempo prenotato · {hours(r.minutes)}</p></div>
      <div><small>Incassato</small><div className="cp-big">{money(r.received)}</div>
        <p className="cp-muted">Valore complessivo · {money(r.total)}</p></div>
      <div><small>Da incassare</small><div className="cp-big">{money(Math.max(0,r.total-r.received))}</div>
        <p className="cp-muted">Saldo sulle conferme, anche future</p></div>
    </div>:<p className="cp-note">Ancora nessun accesso registrato da un link BGT nel periodo selezionato.</p>}
    <details><summary><strong>Come leggere i dati</strong></summary>
      <p className="cp-muted">Contiamo un accesso al giorno per account che apre un orario disponibile del centro da un link BGT.
        Escludiamo i profili di gestione del centro e gli amministratori. I dati partono dall’attivazione del conteggio.</p>
      <p className="cp-muted">La prenotazione deve riguardare proprio quell’orario ed essere confermata entro 45 minuti.
        Escludiamo disdette, rimborsi e assenze segnalate. Le ore comprendono anche le prenotazioni future.
        I nuovi clienti sono gli account alla prima prenotazione valida presso questo centro.</p>
    </details>
  </section>;
}

function Summary({report:r,common}){
  return <>
    {r.morning&&<p className="cp-note"><b>All’apertura · ore {r.morning.time}</b> {r.morning.count} prenotazioni per {money(r.morning.value)} e {hours(r.morning.minutes)} ancora libere. Sotto trovi i dati aggiornati.</p>}
    <section className="cp-card cp-stack">
      <div className="cp-between"><div className="cp-kicker">{date(common.today)} · ore {common.time}</div>
        <span className="cp-pill">{r.closed?"Chiuso":hours(r.minutes)+" libere"}</span></div>
      <div className="cp-grid">
        <div><small>Incassato per oggi</small><div className="cp-big">{money(r.received)}</div>
          <p className="cp-muted">{r.count} prenotazioni per {money(r.value)} · {money(Math.max(0,r.value-r.received))} da saldare</p></div>
        <div><small>Valore stimato a fine giornata</small><div className="cp-big">{r.forecast===null?"—":money(r.forecast)}</div>
          <p className="cp-muted">{r.forecast===null?"Servono almeno due giornate confrontabili e uno storico di prenotazioni.":"Media dello stesso giorno nelle ultime "+r.samples+" settimane, corretta per le conferme e la disponibilità residua."}</p></div>
      </div>
    </section>
    <BergamoTornei periods={r.bgt} today={common.today}/>
    <div className="cp-grid">
      <section className="cp-card cp-stack"><h3>Rendimento per fascia</h3>
        <p className="cp-muted">Ultimi 28 giorni · valore totale e media per ora prenotata</p>
        <div className="cp-list">{r.bands.map(b=><div key={b.label} className="cp-item cp-between">
          <div><b>{b.label}</b><div className="cp-muted">{b.count} prenotazioni</div></div>
          <div><b>{money(b.total)}</b><div className="cp-muted">{b.hourly===null?"—":money(b.hourly)+"/h"}</div></div>
        </div>)}</div>
      </section>
      <section className="cp-card cp-stack"><h3>Un’idea per oggi</h3>
        {r.event?<><p>Prova una partita aperta di {r.event.sport.toLocaleLowerCase("it-IT")} per chi vuole riprendere a giocare.</p>
          <div className="cp-note"><b>{r.event.field} · {r.event.start} – {r.event.end}</b>
            <p>{r.event.period} è tra le fasce libere con il minor valore prenotato nelle ultime quattro settimane.</p></div>
          {!common.demo&&<a href={"/area?"+new URLSearchParams({vista:"studio",center:r.id})}>Apri la bacheca del centro →</a>}
        </>:<p className="cp-muted">Non restano fasce prenotabili online da 60 o 90 minuti per oggi.</p>}
      </section>
    </div>
    <details className="cp-card"><summary><strong>Chi manca da almeno 30 giorni ({r.inactive.length})</strong></summary>
      <p className="cp-muted">Solo chi ha dato il consenso a questo centro e non ha prenotazioni future. Fino a 40 alias.</p>
      {r.inactive.length?r.inactive.map((p,i)=><div className="cp-item cp-between" key={i}><strong>{p.alias}</strong><span>Ultima volta il {date(p.last)}</span></div>):<p>Nessun profilo da mostrare.</p>}
    </details>
  </>;
}
function Single({report:r,send,busy}){
  const [key,pick]=useState("");
  const o=r.options.find(s=>s.key===key)||r.options[0];
  return <section className="cp-card cp-stack">
    <div><div className="cp-kicker">Solo oggi</div><h3>Riempi una fascia libera</h3></div>
    {o?<><label>Campo e orario<select value={o.key} onChange={e=>pick(e.target.value)}>
      {r.options.map(x=><option key={x.key} value={x.key}>{x.start}–{x.end} · {x.field} · {x.sport}</option>)}
    </select></label>
    <p>{o.adjacent===2?"Tra due partite. ":o.adjacent?"Accanto a una prenotazione. ":""}Prezzo attuale <strong>{money(o.price)}</strong>. Lo sconto suggerito è del 20% e puoi modificarlo.</p>
    <form className="cp-stack" key={o.key+o.price} onSubmit={e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      send({centerId:r.id,type:"studio.publish",key:o.key,before:o.price,price:price(f),confirm:f.has("confirm")});
    }}>
      <label>Totale campo per {o.duration} minuti (€)<input type="number" step="0.01" min="0.01" max={Math.min(o.price-1,1000000)/100} name="price" defaultValue={quote(o.price)} required/></label>
      <label className="cp-check"><input name="confirm" type="checkbox" required/>Approvo l’offerta per {o.field}, {o.sport}, dalle {o.start} alle {o.end}.</label>
      <button disabled={busy}>Pubblica last minute</button>
    </form></>:<p className="cp-muted">Non ci sono altre fasce da scontare oggi.</p>}
    {r.live.map(x=><div key={x.id} className="cp-item cp-between"><div><b>{x.start}–{x.end} · {money(x.price)}</b>
      <div className="cp-muted">{x.field} · {x.sport} · {x.free?"In offerta":"Orario non disponibile"}</div></div>
      <button type="button" className="secondary" disabled={busy} onClick={()=>send({centerId:r.id,type:"studio.withdraw",offerId:x.id,confirm:true})}>Ritira offerta</button>
    </div>)}
  </section>;
}
function Automatic({report:r,send,busy}){
  const [id,choose]=useState("");
  const field=r.fields.find(f=>f.id===id)||r.fields[0];
  return <section className="cp-card cp-stack">
    <div><div className="cp-kicker">Ogni giorno</div><h3>Sconto automatico</h3></div>
    <p>Imposta un prezzo massimo all’ora per gli ultimi posti liberi. Si applica a tutti gli sport del campo solo quando conviene al giocatore.</p>
    {field&&<details><summary><strong>Imposta una regola</strong></summary>
      <form className="cp-stack" key={field.id+"-"+r.rules.length} onSubmit={e=>{
        e.preventDefault();
        const f=new FormData(e.currentTarget);
        send({centerId:r.id,type:"studio.automatic",resourceId:field.id,start:f.get("start"),end:f.get("end"),hours:Number(f.get("hours")),price:price(f),confirm:f.has("confirm")});
      }}>
        <label>Campo<select value={field.id} onChange={e=>choose(e.target.value)}>{r.fields.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <div className="cp-muted">{field.sports.map(x=>x.sport+" "+money(x.price)+"/h").join(" · ")}</div>
        <div className="cp-form">{["start","end"].map((name,i)=><label key={name}>{i?"Alle":"Dalle"}<select name={name} defaultValue={i?"23:00":"18:00"}>
          {(i?times.slice(1):times.slice(0,-1)).map(t=><option key={t}>{t}</option>)}
        </select></label>)}</div>
        <div className="cp-form">
          <label>Ore prima dell’inizio<input type="number" min="1" max="24" name="hours" defaultValue="3" required/></label>
          <label>Prezzo massimo (€ / ora)<input type="number" min="0.01" step="0.01" max="10000" required name="price" defaultValue={quote(Math.max(...field.sports.map(x=>x.price)))}/></label>
        </div>
        <label className="cp-check"><input type="checkbox" name="confirm" required/>Autorizzo la tariffa giornaliera fino alla disattivazione. I prezzi già prenotati restano invariati.</label>
        <button disabled={busy}>Attiva sconto automatico</button>
      </form>
    </details>}
    {!!r.existingRules&&<p className="cp-muted">Altre tariffe automatiche nel listino del centro ({r.existingRules}). Puoi modificarle dalle impostazioni dell’agenda.</p>}
    {r.rules.map(x=><div key={x.key} className="cp-between cp-item">
      <div><b>{x.field} · {money(x.price)}/h</b><div className="cp-muted">{x.start}–{x.end} · nelle ultime {x.hours} h</div></div>
      <button className="secondary" disabled={busy} onClick={()=>send({centerId:r.id,type:"studio.disable",key:x.key,confirm:true})}>Disattiva</button>
    </div>)}
  </section>;
}
export default function ClubStudio({data,common,send,busy,go}){
  const [id,choose]=useState("");
  const r=data.reports.find(v=>v.id===id)||data.reports[0];
  const [manage,change]=useState(!!r);
  const staff=r&&(manage||!common.me);
  return <div className="cp-stack">
    {r&&common.me&&<div className="cp-row"><button className={staff?"active":"secondary"} onClick={()=>change(true)}>Assistente centro</button>
      <button className={!staff?"active":"secondary"} onClick={()=>change(false)}>Offerte giocatori</button></div>}
    {staff?<div className="cp-stack" key={r.id}>
      {data.reports.length>1?<label>Centro<select value={r.id} onChange={e=>choose(e.target.value)}>
        {data.reports.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
      </select></label>:<h3>{r.name}</h3>}
      <Summary report={r} common={common}/>
      <div className="cp-grid"><Single report={r} send={send} busy={busy}/><Automatic report={r} send={send} busy={busy}/></div>
    </div>:common.me?<Opportunities {...{data,common,send,busy}}/>:<div className="cp-card cp-stack">
      <h3>Vuoi ricevere le offerte della giornata?</h3><button onClick={()=>go("club")}>Attiva il Club</button></div>}
  </div>;
}
