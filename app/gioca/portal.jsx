"use client";

import { useState, useEffect, useRef } from "react";
import Mappa from "./mappa";
import { paymentLabel,paymentSummary } from "../../public/centri/payment-place.mjs";
import { icons } from "../../public/centri/icons.mjs";
import { brand } from "./brand.mjs";
import { observeAccount, operatorAgenda, operatorLogin } from "./account";
import { sede } from "../../lib/portale/centri.mjs";

const art = {
  ...icons,
  football: '<circle cx="12" cy="12" r="10"/><path d="m12 7 5 4-2 5H9l-2-5z" fill="currentColor"/><path d="M12 7V2M7 11 2.5 9m14.5 2 4.5-2M9 16l-3 4m9-4 3 4"/>',
  racket: '<circle cx="12" cy="12" r="10"/><path d="M3 8a9 9 0 0 1 13 13M8 3a9 9 0 0 0 13 13"/>',
  pitch: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M12 5v14M2 9h3v6H2m20-6h-3v6h3"/><circle cx="12" cy="12" r="3"/>',
  dumbbell: '<path d="m6 5-2 2 13 13 2-2M4 3 2 5l5 5 2-2zm11 13 2-2 5 5-2 2zM9 9l2-2-6-6m10 14-2 2 6 6M2 7l-1 1 5 5m16 4 1-1-5-5"/>'
};
function Icon({name, size=20}) {
  // Only static, bundled line icons. Venue-supplied values never become markup.
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{__html:art[name] || art.pitch}}/>;
}
const formatDay = (day, full=false) => new Date(day+"T12:00Z").toLocaleDateString("it-IT",{
  timeZone:"Europe/Rome", weekday:full?"long":"short",day:"numeric",month:full?"long":"short"
});
const next = (day,n=1) => new Date(Date.parse(day)+86400000*n).toISOString().slice(0,10);
const money = cents => (cents/100).toLocaleString("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:cents%100?2:0});
const symbol = sport => ({Calcetto:'football',Tennis:'racket',Evento:'calendar',Palestra:'dumbbell'})[sport] || 'pitch';
const normalize = value => value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const site = (view, params={}, id) => "/area?"+new URLSearchParams({
  vista:view,...params,...(id?{center:id}:{})
});
const intervals = [["","Tutto il giorno"],["00:00","Mattina · fino alle 12"],["12:00","Pomeriggio · 12–16"],["16:00","Dalle 16"],["19:00","Dalle 19"],["21:00","Dalle 21"]];
const inTime = (time,from) => time>=from && (from==="00:00"?time<"12:00":from==="12:00"?time<"16:00":true);
function Brand(){
  return <a className="tp-logo" href="#inizio" aria-label={brand.name+" home"}><img src={brand.mark} width="42" height="38" alt=""/><span>{brand.name}</span></a>;
}
function Sheet({children, close}){
  const ref = useRef(null);
  useEffect(()=>{
    const d = ref.current;
    d.showModal();
    return ()=>d.close();
  },[]);
  return <dialog ref={ref} className="tp-sheet" aria-labelledby="tp-modal-title" onCancel={close} onClick={e=>{if(e.target===ref.current) close()}}>
    <div><button type="button" className="tp-x" onClick={close} aria-label="Chiudi"><Icon name="close"/></button>{children}</div>
  </dialog>;
}
function Propose({preview,account}){
  if(account?.operatorOnly===true&&account.role!=="admin")return <>
    <h2 id="tp-modal-title">Area operatore</h2>
    <a className="tp-manager-access" href={operatorAgenda}><Icon name="calendar"/>Apri agenda <Icon name="arrow" size={17}/></a>
  </>;
  return <>
    <span className="tp-tag"><Icon name="bank" size={16}/> Per i gestori</span>
    {!preview&&<a className="tp-manager-access" href={account?site("centri"):"/accedi?modo=gestore"}><Icon name="bank" size={18}/>{account?.role==="admin"?"Direzione Tap&Play":account?.managed?"Gestisci i tuoi centri":account?"Area gestore":"Accedi come gestore"} <Icon name="arrow" size={17}/></a>}
    {!preview&&!account&&<a className="tp-manager-access" href={operatorLogin}><Icon name="calendar" size={18}/>Accesso operatore e bar <Icon name="arrow" size={17}/></a>}
    <h2 id="tp-modal-title">{preview?"Proponi il tuo centro":"Porta il tuo centro su "+brand.name}</h2>
    <p>{preview?"Entra nella rete di "+brand.name+". Prima di pubblicare il centro, verifichiamo insieme campi, prezzi e disponibilità.":"Registra la struttura con il tuo account personale. Prima di pubblicarla, verifichiamo insieme campi, prezzi e disponibilità."}</p>
    <a className="tp-btn" href={preview?"/gioca/area?registra=1":"/accedi?modo=registrati&centro=nuovo"}>{preview?"Registra il centro":"Registra il tuo centro"} <Icon name="arrow"/></a>
    {preview&&<a className="tp-link tp-test" href="/gioca/prova">Prova la gestione con dati fittizi <Icon name="arrow" size={16}/></a>}
  </>;
}

function Field({field,sport,when,select}){
  const [expanded,setExpanded] = useState(false);
  const picks=field.options.filter(o=>o.sport===sport && inTime(o.start,when));
  const promo = o => field.promos?.find(p=>p.sport===sport&&p.start===o.start);
  const later=picks.filter(o=>o.start>="16:00");
  const subset=expanded?picks:(!when&&later.length?later:picks).slice(0,6);
  const hiddenCount=picks.length-subset.length;
  const low=Math.min(...picks.map(o=>o.total));
  const variable=picks.some(o=>o.total!==low);
  return <section className="tp-field">
    <div className="tp-spread">
      <div className="tp-row"><span className="tp-sport"><Icon name={symbol(sport)} size={22}/></span>
        <div><h4>{field.name}</h4><small>{sport} · {field.indoor?"Al coperto":"All’aperto"}</small></div></div>
      {picks.length>0&&<b className="tp-price">{variable&&<small>da </small>}{money(low)}</b>}
    </div>
    {!picks.length?<p className="tp-none">Nessun orario libero in questa fascia.</p>:<div className="tp-times">
      {subset.map(o=><button key={o.start} onClick={()=>select(o)} className={promo(o)?"tp-promo":undefined} aria-label={field.name+", "+o.start+", "+(promo(o)?"promo ":"")+money(o.total)}>{o.start}{(variable||promo(o))&&<small>{promo(o)?"Promo ":""}{money(o.total)}</small>}</button>)}
      {(expanded||hiddenCount>0)&&<button className="tp-expand" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"Riduci":hiddenCount===1?"+1 orario":"+"+hiddenCount+" orari"}</button>}
    </div>}
  </section>;
}
function DemandSignal({profile,id,sport,date,when,minutes}){
  const [times,setTimes]=useState(null),[busy,setBusy]=useState(false),[message,show]=useState("");
  async function submit(start){
    if(busy)return;
    setBusy(true);
    try{
      const response=await fetch("/api/portale/centri",{method:"POST",cache:"no-store",credentials:"same-origin",
        headers:{"Content-Type":"application/json","X-Tap-Profile":profile},
        body:JSON.stringify({id,date,sport,when,minutes,...(start?{type:"demand.signal",consent:true,start}:{type:"demand.choices"})})});
      const result=await response.json();
      if(!response.ok||result.error)return show(result?.error||"Aggiorna la ricerca e riprova.");
      if(start)return show("Preferenza registrata. Non hai prenotato né attivato avvisi.");
      if(!result.starts?.length)return show("Nessuna fascia da segnalare. Verifica gli orari o la tua lista d’attesa.");
      setTimes(result.starts);
    }catch{show("Segnalazione non disponibile. Riprova tra poco.")}
    finally{setBusy(false)}
  }
  return <section className="tp-field">
    {message?<p className="tp-none" role="status">{message}</p>:!times?
      <button type="button" className="tp-link" disabled={busy} onClick={()=>submit()}>{busy?"Verifica in corso…":"Ti serviva un orario? Segnalalo al centro"}</button>:
      <form style={{display:"grid",gap:10}} onSubmit={e=>{e.preventDefault();submit(new FormData(e.currentTarget).get("start"))}}>
        <label>Orario desiderato <select required name="start" defaultValue="" style={{padding:8,borderRadius:8}}>
          <option value="" disabled>Scegli</option>{times.map(t=><option key={t}>{t}</option>)}
        </select></label>
        <small>Il centro vedrà solo sport, giorno e orario richiesto. Non è una prenotazione o un’iscrizione in lista d’attesa.</small>
        <div className="tp-row"><button className="tp-btn" disabled={busy}>Invia preferenza</button>
          <button type="button" className="tp-link" disabled={busy} onClick={()=>setTimes(null)}>Annulla</button></div>
      </form>}
  </section>;
}
function Booking({choice,preview,close}){
  const {venue,field,item,date,minutes}=choice;
  const args = {vista:"book",da:"portale",campo:field.id,sport:item.sport,data:date,ora:item.start,durata:minutes};
  const discounted = field.promos?.find(p=>p.sport===item.sport&&p.start===item.start);
  const owned = venue.id==="comun-nuovo" ? "/centri/apri?"+new URLSearchParams({...args,provaOrario:"1"}) : null;
  return <Sheet close={close}>
    <span className="tp-tag"><Icon name={symbol(item.sport)} size={16}/>{item.sport}</span>
    <h2 id="tp-modal-title">{field.name}</h2><p>{venue.name}</p>
    <div className="tp-summary">
      <b><Icon name="calendar"/>{formatDay(date,true)}</b>
      <b><Icon name="clock"/>{item.start} – {item.end} · {minutes} min</b>
      <b><Icon name="wallet"/>Pagamento {paymentLabel(venue)}</b>
      <small>{paymentSummary(venue,item.total)}</small>
      {discounted&&<b className="tp-save">Promo · Risparmi {money(discounted.standard-item.total)}</b>}
      <div className="tp-spread">Totale campo<strong>{money(item.total)}</strong></div>
    </div>
    {(!preview||owned||!sede(venue.id))&&<a className="tp-btn" href={preview&&owned?owned:site('book',args,venue.id)}>{preview?"Prova il riepilogo al centro":"Continua la prenotazione"} <Icon name="arrow"/></a>}
    {preview&&!owned?<p className="tp-disclaimer">Prenotazione di prova nel centro registrato. Nessun addebito.</p>:preview?<p className="tp-disclaimer">In anteprima il campo resta libero. Per prenotare davvero, <a href={site('book',{},venue.id)}>apri Tap&amp;Play</a> e seleziona di nuovo giorno e ora.</p>:
    <p className="tp-disclaimer">Il centro ricontrollerà disponibilità e prezzo prima della conferma.</p>}
  </Sheet>;
}
function Matches({venues,preview,open}){
  const entries = venues.flatMap(venue=>venue.games.map(game=>({venue,game}))).sort((a,b)=>(a.game.date+a.game.start).localeCompare(b.game.date+b.game.start));
  return <section className="tp-matches" id="partite">
    <div className="tp-kicker"><Icon name="users" size={19}/> Partite aperte</div>
    {entries.length?<>
      <h2>Scendi in campo</h2>
      <p>Unisciti a una partita a cui mancano giocatori.</p>
      {entries.map(({venue,game:g})=><a key={venue.id+g.id} className="tp-match" href={site("games",{da:"portale",partita:g.id},venue.id)}>
        <strong>{g.sport} · {formatDay(g.date)} alle {g.start}</strong>
        <small>{venue.city} · {g.field} · {g.level}</small>
        <span>{g.remaining===1?"1 posto libero":g.remaining+" posti liberi"} <Icon name="arrow" size={16}/></span>
      </a>)}
      {preview&&<small>Iscrizioni sul sito del centro.</small>}
    </>:<>
      <h2>Ti manca qualcuno?</h2>
      <p>Apri una partita dalle tue prenotazioni e trova i giocatori che ti servono.</p>
      <button className="tp-btn tp-light" onClick={open}>Apri una partita <Icon name="arrow" size={18}/></button>
      <div className="tp-emptygame"><i/> Nessuna partita aperta in zona</div>
    </>}
  </section>;
}
function Filters({options,today,form,change,submit,loading,venues}){
  const set = key => e=>change({...form,[key]:e.target.value});
  return <form className="tp-filters" onSubmit={submit} aria-label="Cerca campi">
    <label className="tp-select"><Icon name={symbol(form.sport)} size={23}/><span>Sport
      <strong aria-hidden="true">{form.sport}</strong>
      <select value={form.sport} onChange={set("sport")} aria-label="Sport">{options.map(s=><option key={s}>{s}</option>)}</select></span><Icon name="chevronDown" size={17}/></label>
    <label className="tp-select"><Icon name="pin" size={23}/><span>Dove
      <input type="search" aria-label="Comune o centro" list="tp-locations" autoComplete="off" maxLength={85} placeholder="Tutte le sedi" value={form.city} onChange={set("city")}/></span>
      <datalist id="tp-locations">{venues.map(v=><option key={v.id} value={v.city}>{v.name}</option>)}</datalist></label>
    <label className="tp-select tp-date"><Icon name="calendar" size={22}/><span>Giorno
      <strong>{form.date?formatDay(form.date):"Scegli giorno"}</strong>
      <input type="date" lang="it" required min={today} max={next(today,365)} aria-label="Giorno" value={form.date} onChange={set("date")} onClick={e=>{try{e.currentTarget.showPicker?.()}catch{}}}/></span><Icon name="chevronDown" size={17}/></label>
    <label className="tp-select"><Icon name="clock" size={22}/><span>Orario
      <strong aria-hidden="true">{intervals.find(([from])=>from===form.when)?.[1]}</strong>
      <select aria-label="Orario" value={form.when} onChange={set("when")}>{intervals.map(([v,label])=><option value={v} key={v}>{label}</option>)}</select></span><Icon name="chevronDown" size={17}/></label>
    <button className="tp-btn tp-search" disabled={loading}><Icon name="search"/>{loading?"Cerco…":"Cerca campi"}</button>
  </form>;
}
export default function Portal({initial,preview}) {
  const [account,setAccount] = useState(null);
  useEffect(()=>preview?undefined:observeAccount(value=>{
    setAccount(value);
    if(value?.desk===true)location.replace(operatorAgenda);
  }),[preview]);
  const director = account?.role==="admin";
  const manager = director || account?.managed===true;
  const operator = !director && account?.operatorOnly===true;
  const [data,setData] = useState(initial);
  const buildFilters = d => ({sport:d?.venues[0]?.fields[0]?.sports[0]||"",city:d?.venues.length===1?d.venues[0]?.city||"":"",date:d?.date||"",when:""});
  const [form,setForm] = useState(()=>buildFilters(initial));
  const [applied,setApplied] = useState(form);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState(!initial);
  const [modal,setModal] = useState(null);
  const [menu,setMenu] = useState(false);
  const request = useRef(null);
  const results = useRef(null);
  const all = data?.venues || [];
  const sports = [...new Set(all.flatMap(v=>v.fields.flatMap(f=>f.sports)))];
  const region = normalize(applied.city);
  const venues = all.filter(v=>normalize([v.city,v.name,v.address,sede(v.id)?.zona||""].join(" ")).includes(region));
  const list = venues.filter(v=>v.fields.some(f=>f.sports.includes(applied.sport)));
  const date = data?.date;
  const duration = data?.minutes||60;

  async function search(criteria,minutes=duration,scroll=true) {
    request.current?.abort();
    const run=new AbortController();
    request.current=run;
    const timeout=setTimeout(()=>run.abort(),15000);
    setLoading(true);
    try{
      const params=new URLSearchParams({minutes});
      if(criteria.date)params.set("date",criteria.date);
      const response=await fetch("/api/portale?"+params,{cache:"no-store",signal:run.signal});
      if(!response.ok)throw Error();
      const fresh=await response.json();
      if(request.current!==run)return;
      const fields=criteria.sport?{...criteria,date:fresh.date}:buildFilters(fresh);
      setData(fresh);setApplied(fields);setForm(fields);setError(false);
    }catch{if(request.current===run)setError(true)}
    finally{
      clearTimeout(timeout);
      if(request.current===run){
        setLoading(false);
        if(scroll)requestAnimationFrame(()=>results.current?.scrollIntoView({block:"start"}));
      }
    }
  }
  useEffect(()=>()=>{request.current?.abort();request.current=null},[]);
  if(account?.desk===true)return <main className="tp"><a className="tp-btn" href={operatorAgenda}>Apri agenda</a></main>;
  const showDay = value=>search({...applied,date:value},duration,false);
  const quick=(sport,city,day)=>{
    const criteria={...form,sport,city,date:day};
    if(day!==data.date)void search(criteria);
    else{setForm(criteria);setApplied(criteria)}
  };
  const showHost = ()=>{setMenu(false);setModal("host")};
  const authLinks = operator
    ? <a className="tp-login" href={operatorAgenda}><Icon name="calendar" size={17}/>Agenda</a>
    : account
    ? <a className="tp-login" href={site(manager?"centri":"account")}><Icon name={manager?"bank":"user"} size={17}/>{director?"Direzione":manager?"Gestione":"La mia area"}</a>
    : <><a className="tp-login" href="/accedi"><Icon name="user" size={17}/>Accedi</a>
      <a className="tp-register" href="/accedi?modo=registrati">Registrati</a></>;
  const bookings = <a href={site("mine")} className="tp-account" aria-label="Le mie prenotazioni"><Icon name="ticket" size={18}/><span>Prenotazioni</span></a>;
  const nav=mobile=><>
    <a href="#cerca" onClick={()=>setMenu(false)}>Trova un campo</a>
    <a href="#partite" onClick={()=>setMenu(false)}>Partite aperte</a>
    {account&&mobile?null:account&&!manager?<a href={site("centri")}>Area gestore</a>:<button onClick={showHost}>Per i centri</button>}
    {mobile&&!preview&&!account?.desk&&<>
      <a href="/area?vista=club">Tap&amp;Play Club</a>
      <a href="/area?vista=club&pannello=stasera">Stasera gioco</a>
      <a href="/area?vista=servizi">Corsi e servizi</a>
      {account&&!operator&&<a href={site(manager?"centri":"mine",{pannello:"avvisi"})}>Centro notifiche</a>}
    </>}
    {preview&&<a href="/gioca/area">Area personale</a>}
  </>;
  return <div id="inizio" className="tp">
    <div className="tp-night">
      <header className="tp-wrap tp-head">
        <Brand/>
        <nav className="tp-nav" aria-label="Principale">{nav(false)}</nav>
        <div className="tp-row tp-actions">
          {preview?<button className="tp-account" onClick={()=>setModal("my")} aria-label="Le mie prenotazioni"><Icon name="ticket" size={19}/><span>Prenotazioni</span></button>:<>{bookings}{authLinks}</>}
          <button className="tp-mobile" onClick={()=>setMenu(!menu)} aria-label="Menu" aria-expanded={menu}><Icon name={menu?"close":"menu"} size={24}/></button>
        </div>
        {menu&&<nav className="tp-drop" aria-label="Menu mobile">
          {!preview&&<>{account&&!operator?<a className="tp-login" href={site("centri")}><Icon name="bank" size={17}/>{director?"Direzione Tap&Play":"Area gestore"}</a>:authLinks}
            {bookings}
            {account&&<><a href={site("account")}>Profilo e notifiche</a>{!operator&&<a href="/accedi?modo=registrati&centro=nuovo">Registra il tuo centro</a>}</>}</>}
          {nav(true)}
        </nav>}
      </header>
      <div className="tp-wrap tp-hero">
        <div>
          {preview&&<span className="tp-pre"><i/>Anteprima privata</span>}
          <h1>Il tuo campo,<br/><em>a un tap.</em></h1>
          <p>Prenota un campo o unisciti a una partita vicino a te.</p>
          {!preview&&!account?.desk&&<div className="tp-play-now">
            <a href="/area?vista=club"><Icon name="bolt"/>Tap&amp;Play Club</a>
            <a href="/area?vista=club&pannello=stasera">Stasera gioco</a>
            <a href="/area?vista=servizi">Corsi e servizi</a>
          </div>}
          {preview&&<div className="tp-play-now"><a href="/gioca/area?vista=stasera"><Icon name="bolt"/>Stasera gioco</a><a href="/gioca/area?vista=lastminute"><Icon name="flame"/>Last Minute</a></div>}
        </div>
      </div>
    </div>
    <main className="tp-wrap">
      <div id="cerca">
        {data&&sports.length>0&&<Filters options={sports} venues={all} form={form} change={setForm} submit={e=>{e.preventDefault();search(form)}} today={data.today} loading={loading}/>}
      </div>
      {data&&all.length>0&&<div className="tp-picks" aria-label="Ricerca rapida">
        {[[data.today,"Oggi"],[next(data.today),"Domani"]].map(([d,title])=>
          <button key={d} disabled={loading} aria-pressed={applied.date===d} onClick={()=>quick(form.sport,form.city,d)}>{title}</button>)}
        {all.length>1&&<button disabled={loading} aria-pressed={!applied.city} onClick={()=>quick(form.sport,"",form.date||date)}>Tutte le sedi</button>}
        {sports.map(s=><button key={s} disabled={loading} aria-pressed={s===applied.sport} onClick={()=>quick(s,form.city,form.date||date)}>{s}</button>)}
      </div>}
      <div className="tp-content" ref={results} aria-busy={loading}>
        {error?<section className="tp-fallback" role="alert">
          <h2>Orari non disponibili</h2><p>Non siamo riusciti a leggere l’agenda. Riprova tra poco.</p>
          <button className="tp-btn" onClick={()=>search(buildFilters(null))} disabled={loading}><Icon name="refresh"/> Riprova</button>
        </section>:<>
          <div className="tp-column">
            <section id="orari" aria-label="Risultati della ricerca">
              <div className="tp-title tp-spread">
                <h2>Campi {applied.sport==="Calcetto"?"da calcetto":applied.sport==="Tennis"?"da tennis":applied.sport?"· "+applied.sport.toLowerCase():"e spazi"}</h2>
                <div className="tp-switch" aria-label="Durata">{[60,90].map(t=><button key={t} aria-pressed={t===duration} disabled={loading} onClick={()=>search(applied,t,false)}>{t} min</button>)}</div>
              </div>
              <div className="tp-spread tp-day">
                <strong aria-live="polite">{formatDay(date,true)}</strong>
                <div className="tp-row"><button aria-label="Giorno precedente" disabled={loading||date<=data.today} onClick={()=>showDay(next(date,-1))}><Icon name="chevronLeft" size={17}/></button>
                  <button disabled={loading||date>=next(data.today,365)} aria-label="Giorno successivo" onClick={()=>showDay(next(date))}><Icon name="chevronRight" size={17}/></button></div>
              </div>
              {list.length>0&&<Mappa list={list} sport={applied.sport} when={applied.when} inTime={inTime} money={money} select={(venue,field,item)=>!loading&&setModal({item,field,venue,date,minutes:duration})}/>}
              {!list.length&&<div className="tp-fallback"><h3>Nessun centro trovato</h3><p>Prova con un altro comune o consulta tutti i centri disponibili.</p>{all.length>0&&<button className="tp-link" onClick={()=>search({...applied,city:""})}>Mostra tutti i centri <Icon name="arrow" size={17}/></button>}</div>}
              {list.map(v=><article key={v.id} className="tp-club">
                <div className="tp-identity">
                  {sede(v.id)?.immagine&&<img src={sede(v.id).immagine} width="112" height="84" alt=""/>}
                  <div><h3>{v.name}</h3>
                    {v.rating&&<small>★ {v.rating.average.toFixed(1)} su 5 · {v.rating.count} recensioni verificate</small>}
                    {preview&&!sede(v.id)&&<a className="tp-link" href={site('academy',{},v.id)}>Corsi e community ›</a>}
                    <a className="tp-address" target="_blank" rel="noreferrer" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(v.name+" "+v.address+" "+v.city)}><Icon name="pin" size={15}/>{v.address}, {v.city}<Icon name="external" size={13}/></a>
                    {v.closedUntil&&!v.until&&<small className="tp-closure">Riapre il {formatDay(next(v.closedUntil),true).split(" ").slice(1).join(" ")}</small>}
                  </div>
                </div>
                {v.until?<div className="tp-closed">
                  <b>Centro chiuso fino a {formatDay(v.until,true)} compreso.</b>
                  {v.reopens<=next(data.today,365)&&<button className="tp-link" onClick={()=>showDay(v.reopens)}>Vedi {formatDay(v.reopens,true)} <Icon name="arrow" size={16}/></button>}
                </div>:v.fields.filter(f=>f.sports.includes(applied.sport)).map(f=><Field key={[f.id,date,applied.sport,applied.when,duration].join(':')} field={f} sport={applied.sport} when={applied.when} select={item=>!loading&&setModal({item,field:f,venue:v,date,minutes:duration})}/>)}
                {!preview&&!loading&&!v.until&&account?.role==="player"&&!manager&&!operator&&
                  !v.fields.some(f=>f.options.some(o=>o.sport===applied.sport&&inTime(o.start,applied.when)))&&
                  <DemandSignal key={[account.id,date,applied.sport,applied.when,duration].join("/")} profile={account.id}
                    id={v.id} sport={applied.sport} date={date} when={applied.when} minutes={duration}/>}
                <div className="tp-payment"><Icon name="wallet" size={16}/> Pagamento {paymentLabel(v)} <span>·</span> Prezzi per campo</div>
              </article>)}
            </section>
          </div>
          <aside>
            <Matches venues={venues} preview={preview} open={()=>setModal("open")}/>
            {preview&&<a href="/gioca/prova" className="tp-manager"><span className="tp-sport"><Icon name="trophy" size={22}/></span><span>Prova Tap&amp;Play<small>Amichevoli, League e Academy</small></span><Icon name="chevronRight" size={18}/></a>}
            {operator?<a className="tp-manager" href={operatorAgenda}><span className="tp-sport"><Icon name="calendar" size={22}/></span><span>Agenda operatore<small>Gestisci le prenotazioni</small></span><Icon name="chevronRight" size={18}/></a>:<button className="tp-manager" onClick={showHost}><span className="tp-sport"><Icon name="bank" size={22}/></span><span>Gestisci un centro?<small>{preview?"Proponi la tua struttura":"Registra o gestisci la struttura"}</small></span><Icon name="chevronRight" size={18}/></button>}
          </aside>
        </>}
      </div>
    </main>
    <footer><div className="tp-wrap tp-spread"><Brand/><button onClick={showHost}>Per i centri</button><a href={preview?"/gioca/area":site("account")}>Profilo e notifiche <Icon name="arrow" size={14}/></a></div>
      {!preview&&<nav aria-label="Informazioni sul servizio" className="tp-wrap tp-legal">
        <a href="/informazioni#privacy">Privacy</a><a href="/informazioni#condizioni">Condizioni</a>
        <a href="/informazioni#assistenza">Assistenza e account</a>
      </nav>}
    </footer>
    {preview&&modal==="my"&&<Sheet close={()=>setModal(null)}>
      <h2 id="tp-modal-title">Le mie prenotazioni</h2>
      <p>Le prenotazioni di prova e quelle reali sono separate.</p>
      <a className="tp-btn" href="/gioca/area?vista=mine">Tap&amp;Play · Centri di prova <Icon name="arrow"/></a>
      <a className="tp-link tp-test" href={site("mine")}>Comun Nuovo · Prenotazioni reali <Icon name="arrow"/></a>
    </Sheet>}
    {modal==="host"&&<Sheet close={()=>setModal(null)}><Propose preview={preview} account={account}/></Sheet>}
    {modal==="open"&&<Sheet close={()=>setModal(null)}>
      <span className="tp-tag"><Icon name="users" size={16}/>Partite aperte</span><h2 id="tp-modal-title">Cerca giocatori</h2>
      <p>Seleziona la tua prenotazione e premi «Apri partita». Indica quanti giocatori mancano e il livello di gioco.</p>
      {preview?<button className="tp-btn" onClick={()=>setModal("my")}>Le mie prenotazioni <Icon name="arrow"/></button>:<a className="tp-btn" href={site("mine")}>Le mie prenotazioni <Icon name="arrow" size={18}/></a>}
      <a className="tp-link" href="#cerca" onClick={()=>setModal(null)}>Devo ancora prenotare il campo</a>
    </Sheet>}
    {typeof modal==="object"&&modal&&<Booking choice={modal} preview={preview} close={()=>setModal(null)}/>}
  </div>;
}
