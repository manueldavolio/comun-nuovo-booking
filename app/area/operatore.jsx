"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {logout,loginPage} from "../gioca/account";
import {brand} from "../gioca/brand.mjs";
import {practiceId} from "../../lib/portale/venues.mjs";
import {icons} from "../../public/centri/icons.mjs";
import {fieldsConflict} from "../../public/centri/field-groups.mjs";
import {dayWindows,scheduled} from "../../public/centri/schedule.mjs";
import {hoursLabel} from "../../public/centri/cancellation.mjs";
import {deskIdleMs} from "../../public/centri/desk-time.mjs";
import "./operatore.css";

const euro=new Intl.NumberFormat("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:0});
const money=cents=>euro.format(cents/100);
const dateText=date=>new Date(date+"T12:00Z").toLocaleDateString("it-IT",{weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"Europe/Rome"});
const move=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
const hour=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+(n%60?"30":"00");
const times=Array.from({length:49},(_,i)=>hour(i*30));
const linkedBusy=(day,id,start,end)=>id&&day.fieldGroups?.length&&day.bookings.some(b=>
  b.resourceId!==id&&fieldsConflict(day,id,b.resourceId)&&b.start<end&&b.end>start);
const bookable=(day,resourceId)=>times.slice(0,-2).filter(t=>(day.date!==day.today||t>=day.time)&&scheduled(day,day.date,t,hour(minute(t)+60),resourceId)&&!linkedBusy(day,resourceId,t,hour(minute(t)+60)));
const due=b=>Math.max(0,b.total-b.paid);
const span=b=>b.start+"–"+b.end;
const isBooking=b=>b.status==="confirmed"&&!!b.id;
function Icon({name,size=18}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{__html:icons[name]}}/>;
}
function Sheet({title,children,close,busy}){
  const dialog=useRef(null);
  useEffect(()=>{
    const d=dialog.current;
    d.showModal();
    return ()=>d.close();
  },[]);
  return <dialog ref={dialog} aria-labelledby="op-title" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <div className="op-row op-sheet-head">
      <h2 id="op-title">{title}</h2>
      <button type="button" className="op-square" aria-label="Chiudi" onClick={close} disabled={busy}><Icon name="close"/></button>
    </div>
    {children}
  </dialog>;
}
function Customer({booking:b}){
  return <>
    <strong>{b.name}{b.arrivals?" · ✓ "+b.arrivals:""}</strong>
    {b.phone&&<a href={"tel:"+b.phone.replace(/[^\d+]/g,"")}><Icon name="phone" size={15}/>{b.phone}</a>}
  </>;
}
function Agenda({fields,items,inspect}){
  if(!items.length)return <p className="op-empty">Nessun impegno in questa fascia.</p>;
  return <div className="op-list">{items.map((b,i)=>{
    const real=isBooking(b);
    return <article className={"op-entry"+(real?"":" op-block")} key={b.id||i}>
      <div>
        <div className="op-hour">{span(b)}</div>
        <div className="op-field">{fields.find(f=>f.id===b.resourceId)?.name}{b.sport&&" · "+b.sport}</div>
      </div>
      {real?<>
        <div className="op-customer"><strong>{b.name}{b.arrivals?" · ✓ "+b.arrivals:""}</strong>
          {b.hasPhone&&<button type="button" className="op-reveal" onClick={()=>inspect(b)}>Dettagli</button>}
        </div>
        <div className="op-price">
          <strong>{money(b.total)}</strong>
          {due(b)>0
            ? <>{b.paid>0&&<small>Restano {money(due(b))}</small>}<button type="button" className="op-soft" aria-label={"Segna pagato · "+b.name+" · "+span(b)+" · "+money(due(b))} onClick={()=>inspect(b)}>Segna pagato</button></>
            : <span className="op-paid"><Icon name="check" size={15}/>Pagato</span>}
        </div>
      </>:<span>Non disponibile</span>}
    </article>;
  })}</div>;
}

function Grid({day,fields,items,morning,create,inspect,busy,from,until,starts,zoom}){
  const first=morning||until<=960?from:Math.max(from,960);
  const slots=times.filter(t=>minute(t)>=first&&minute(t)<until);
  const openSlots=new Set(day.closure?[]:slots.filter(t=>scheduled(day,day.date,t,hour(minute(t)+30))));
  const percent=n=>100*n/(until-first)+"%";
  return <div className={"op-grid-scroll "+(zoom?"op-zoom":"op-fit")} style={{"--rows":slots.length}} role="region" aria-label="Calendario dei campi" tabIndex={0}>
    <div className="op-grid" style={{gridTemplateColumns:"var(--axis) repeat("+fields.length+",minmax(var(--court),1fr))"}}>
      <div className="op-axis"><strong>Ora</strong>
        {slots.map(t=><span className={t.endsWith(":30")?"op-half":undefined} key={t}>{t}</span>)}
        <div className="op-end">{hour(until)}</div>
      </div>
      {fields.map(f=>{
        const entries=items.filter(b=>b.resourceId===f.id);
        return <div className="op-column" key={f.id}>
          <strong title={f.name}>{f.name}</strong>
          <div className="op-track">
            {slots.map(t=>{
              const open=openSlots.has(t)&&!linkedBusy(day,f.id,t,hour(minute(t)+30))&&f.sports.length>0&&(!f.weekly||scheduled(day,day.date,t,hour(minute(t)+30),f.id));
              const available=open&&!busy&&!linkedBusy(day,f.id,t,hour(minute(t)+60))&&starts.includes(t)&&(!f.weekly||scheduled(day,day.date,t,hour(minute(t)+60),f.id))&&!entries.some(b=>minute(b.start)<minute(t)+60&&b.end>t);
              return <div className={"op-cell"+(open?"":" op-shut")+(t.endsWith(":30")?" op-half":"")} key={t}>
                {available&&<button type="button" onClick={()=>create(f,t)} aria-label={"Prenota "+f.name+" alle "+t}><Icon name="plus" size={16}/></button>}
              </div>;
            })}
            {entries.map((b,i)=>{
              const top=Math.max(first,minute(b.start)),bottom=Math.min(until,minute(b.end));
              if(bottom<=top)return null;
              const real=isBooking(b), position={top:percent(top-first),height:percent(bottom-top)};
              const payment=real&&due(b)?(b.needsCheck?"Da verificare ":"Da pagare ")+money(due(b)):"Pagato";
              const label=[f.name,span(b),real?b.name:"Non disponibile",real?payment:"",b.arrivals?"Ingressi: "+b.arrivals:""].filter(Boolean).join(" · ");
              return real?<button type="button" key={b.id} className={"op-slot"+(due(b)?"":" op-settled")} title={label} aria-label={label} style={position} onClick={()=>inspect(b)}>
                <span className="op-range">{span(b)}</span><strong>{b.name}{b.arrivals?" · ✓ "+b.arrivals:""}</strong>
                <span className="op-payment">{b.sport&&<span>{b.sport} · </span>}{money(b.total)}{!due(b)&&" ✓"}</span>
                {b.paid>0&&due(b)>0&&<span className="op-balance">Restano {money(due(b))}</span>}
              </button>:<div key={i} style={position} className="op-slot op-block" title={label}><span className="op-range">{span(b)}</span><strong>Blocco{b.arrivals?" · ✓ "+b.arrivals:""}</strong></div>;
            })}
          </div>
        </div>;
      })}
    </div>
  </div>;
}
function BookingForm({day,initial,busy,run,error,clear}){
  const [draft,setDraft]=useState(initial);
  const [quote,setQuote]=useState(null);
  const field=day.resources.find(f=>f.id===draft.resourceId);
  const starts=bookable(day,field?.id);
  const allowedEnds=start=>times.filter(t=>minute(t)-minute(start)>=60&&minute(t)-minute(start)<=600&&scheduled(day,day.date,start,t,field?.id)&&!linkedBusy(day,field?.id,start,t));
  const ends=allowedEnds(draft.start);
  function edit(changes){clear();setDraft({...draft,...changes})}
  async function submit(e){
    e.preventDefault();
    if(busy)return;
    const {resourceId,sport,start,end,name,phone}=draft;
    const slot={date:day.date,resourceId,sport,start,end};
    if(quote){
      await run({type:"book",...slot,name:name.trim(),phone:phone.trim(),expectedTotal:quote.total},quote.revision);
      return;
    }
    const result=await run({type:"quote",...slot},day.revision);
    if(result)setQuote(result);
  }
  return <form onSubmit={submit}>
    <p className="op-date-title">{dateText(day.date)}</p>
    {quote?<div className="op-summary">
      <strong>{field.name} · {draft.sport}</strong>
      <span>{span(draft)}</span>
      <div className="op-customer"><Customer booking={draft}/></div>
      <div className="op-row"><span>Prezzo</span><strong>{money(quote.total)}</strong></div>
      {quote.cancellationHours!=null&&<small>Disdetta · {quote.cancellationHours?"Preavviso di "+hoursLabel(quote.cancellationHours):"Nessun preavviso richiesto"}</small>}
    </div>:<fieldset disabled={busy}>
      <label>Campo<select value={draft.resourceId} onChange={e=>{
        const next=day.resources.find(f=>f.id===e.target.value);
        const possible=bookable(day,next.id);
        const start=possible.includes(draft.start)?draft.start:possible[0];
        if(!start)return;
        const end=scheduled(day,day.date,start,draft.end,next.id)&&!linkedBusy(day,next.id,start,draft.end)&&start===draft.start?draft.end:hour(minute(start)+60);
        edit({resourceId:next.id,sport:next.sports[0],start,end});
      }}>{day.resources.filter(f=>f.sports.length&&(!f.weekly&&!day.fieldGroups?.length||bookable(day,f.id).length)).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
      <label>Sport<select value={draft.sport} onChange={e=>edit({sport:e.target.value})}>{field.sports.map(s=><option key={s}>{s}</option>)}</select></label>
      <div className="op-times">
        <label>Inizio<select value={draft.start} onChange={e=>{
          const start=e.target.value;
          const duration=minute(draft.end)-minute(draft.start);
          const choices=allowedEnds(start),end=hour(minute(start)+duration);
          edit({start,end:choices.includes(end)?end:choices.at(-1)});
        }}>{starts.map(t=><option key={t}>{t}</option>)}</select></label>
        <label>Fine<select value={draft.end} onChange={e=>edit({end:e.target.value})}>{ends.map(t=><option key={t}>{t}</option>)}</select></label>
      </div>
      <label>Nome e cognome<input autoComplete="off" maxLength={70} required pattern=".*\S.*" value={draft.name} onChange={e=>edit({name:e.target.value})}/></label>
      <label>Telefono <small>(facoltativo)</small><input type="tel" autoComplete="off" maxLength={30} value={draft.phone} onChange={e=>edit({phone:e.target.value})}/></label>
    </fieldset>}
    {error&&<p role="alert">{error}</p>}
    <button className="op-primary" type="submit" disabled={busy}>{busy?"Attendi…":quote?"Conferma prenotazione":"Calcola prezzo"}</button>
    {quote&&<button type="button" onClick={()=>{clear();setQuote(null)}} disabled={busy}>Modifica i dati</button>}
  </form>;
}
function Contact({day,booking,busy,run}){
  const [phone,setPhone]=useState("");
  useEffect(()=>{
    if(!phone)return;
    const hide=()=>setPhone("");
    const timer=setTimeout(hide,30000);
    document.addEventListener("visibilitychange",hide);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",hide)};
  },[phone]);
  if(!booking.hasPhone)return null;
  if(phone)return <div className="op-row">
    <a href={"tel:"+phone.replace(/[^\d+]/g,"")}><Icon name="phone" size={15}/>{phone}</a>
    <button className="op-reveal" type="button" onClick={()=>setPhone("")}>Nascondi</button>
  </div>;
  return <button type="button" className="op-reveal" disabled={busy} onClick={async()=>{
    const result=await run({type:"contact",id:booking.id,date:day.date},day.revision);
    if(!document.hidden&&typeof result?.phone==="string")setPhone(result.phone);
  }}><Icon name="phone" size={15}/>Mostra telefono</button>;
}
function PaymentForm({day,booking:b,busy,run,error,clear}){
  const [method,setMethod]=useState("");
  const remaining=due(b);
  return <form onSubmit={e=>{
    e.preventDefault();
    if(!busy&&remaining&&method)run({type:"pay",date:day.date,id:b.id,method,expectedDue:remaining},day.revision);
  }}>
    <p className="op-date-title">{dateText(day.date)}</p>
    <div className="op-summary">
      <strong>{day.resources.find(f=>f.id===b.resourceId)?.name} · {b.sport}</strong><span>{span(b)}</span>
      <div className="op-customer"><strong>{b.name}{b.arrivals?" · ✓ "+b.arrivals:""}</strong>
        <Contact day={day} booking={b} busy={busy} run={run}/>
      </div>
      <div className="op-row"><span>Prezzo</span><strong>{money(b.total)}</strong></div>
      {b.paid>0&&<div className="op-row"><span>Già pagato</span><strong>{money(b.paid)}</strong></div>}
      {remaining>0?<div className="op-row"><span>Da pagare</span><strong>{money(remaining)}</strong></div>:<span className="op-paid">Pagato</span>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {remaining>0&&<>
      {b.needsCheck&&<p className="op-closed" role="note"><strong>Prenotazione dal vecchio gestionale.</strong> Prima di incassare, verifica che il cliente non abbia già pagato.</p>}
      <fieldset disabled={busy}>
        <legend>Come hai ricevuto il pagamento?</legend>
        <div className="op-times">{[["cash","Contanti"],["card","POS"]].filter(([key])=>day.paymentRules?.[key]!==false).map(([value,label])=>
          <button type="button" aria-pressed={method===value} className="op-method" key={value} onClick={()=>{clear();setMethod(value)}}>{label}</button>)}</div>
      </fieldset>
      <p className="op-note">Conferma solo dopo aver ricevuto il pagamento al centro.</p>
      <button className="op-primary" type="submit" disabled={busy||!method}>{busy?"Attendi…":"Conferma incasso di "+money(remaining)}</button>
    </>}
  </form>;
}

export default function Operatore({account,centerId}){
  const [day,setDay]=useState(null);
  const [filter,setFilter]=useState("");
  const [grid,setGrid]=useState(true);
  const [zoom,setZoom]=useState(false);
  const [morning,setMorning]=useState(false);
  const [busy,setBusy]=useState(false);
  const [sheet,setSheet]=useState(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [revoked,setRevoked]=useState(false);
  const current=useRef(null),open=useRef(false),active=useRef(null);
  const [locked,setLocked]=useState(false);
  const desk=useRef({locked:false,activity:0,reported:0});
  useEffect(()=>{
    if(!account.desk)return;
    const state=desk.current;
    let timer,lastInput=Date.now();
    function check(event){
      if(state.locked)return;
      const now=Date.now();
      if(now-lastInput>=deskIdleMs){
        state.locked=true;
        active.current?.abort();active.current=null;
        current.current=null;open.current=false;
        setDay(null);setSheet(null);setLocked(true);setError("");setNotice("");
        // Remove the sensitive UI even when the network is down.
        logout(true).catch(()=>setError("Riconnettiti per completare l’uscita."));
        return;
      }
      if(event?.isTrusted&&["keydown","pointerdown","wheel","touchstart"].includes(event.type)){
        lastInput=now;
        state.activity=now;
      }
      clearTimeout(timer);
      timer=setTimeout(check,deskIdleMs-(now-lastInput));
    }
    const events=["keydown","pointerdown","wheel","touchstart","visibilitychange"];
    for(const name of events)document.addEventListener(name,check,{capture:true,passive:true});
    window.addEventListener("pageshow",check);
    check();
    return ()=>{
      clearTimeout(timer);
      for(const name of events)document.removeEventListener(name,check,true);
      window.removeEventListener("pageshow",check);
    };
  },[account.desk]);
  function close(){
    open.current=false;setSheet(null);setError("");
  }
  function show(data){
    if(active.current&&!active.current.silent)return;
    active.current?.abort();active.current=null;
    open.current=true;setNotice("");setError("");setSheet(data);
  }
  const run=useCallback(async function send(action,revision,silent=false){
    if(desk.current.locked)return;
    if(!silent&&active.current?.silent){active.current.abort();active.current=null}
    if(active.current)return;
    const task=new AbortController();
    task.silent=silent;
    active.current=task;
    if(!silent){setBusy(true);setError("");setNotice("")}
    const timer=setTimeout(()=>task.abort(),18000);
    let status=0;
    try{
      const activity=desk.current.activity;
      const touch=account.desk&&activity>desk.current.reported;
      const response=await fetch("/api/portale/area",{
        method:"POST",credentials:"same-origin",cache:"no-store",signal:task.signal,
        headers:{"Content-Type":"application/json","X-Tap-Profile":account.id,...(touch?{"X-Tap-Active":"1"}:{})},
        body:JSON.stringify({workspace:"operator",centerId,revision,action})
      });
      if(active.current!==task)return;
      status=response.status;
      if(touch&&response.ok)desk.current.reported=activity;
      if(status===401||status===403){
        current.current=null;setDay(null);close();setRevoked(true);setNotice("");
        if(status===401)loginPage();
        return;
      }
      // Check for a revoked grant while a sheet is open, but keep the quote
      // and its original calendar revision together until the user confirms.
      if(silent&&open.current)return;
      const result=await response.json().catch(()=>null);
      if(active.current!==task)return;
      if(status===400&&action.type==="day"&&action.date){
        // The venue's local date may have rolled over while the desk was open.
        active.current=null;
        setDay(null);
        return await send({type:"day"});
      }
      if(status===409){
        close();setDay(null);
        active.current=null;
        const fresh=await send({type:"day",date:action.date});
        if(fresh)setError("Il calendario è cambiato. Controlla la giornata aggiornata e ripeti l’operazione.");
        return;
      }
      if(!response.ok||result?.error)throw Error(result?.error||"Operazione non riuscita.");
      if(!Number.isInteger(result?.revision)||action.type==="quote"&&(!Number.isSafeInteger(result.total)||result.total<0))throw Error("Risposta non valida. Ricarica la giornata.");
      if(action.type==="quote"||action.type==="contact")return result;
      if(!result.date||!Array.isArray(result.resources)||!Array.isArray(result.bookings))throw Error("Giornata non disponibile.");
      current.current=result.date;setDay(result);
      setFilter(value=>result.resources.some(f=>f.id===value)?value:"");
      if(action.type==="book"||action.type==="pay"){
        close();
        if(action.type==="book"){
          setFilter(action.resourceId);
          if(action.start<"16:00")setMorning(true);
        }
        setNotice(action.type==="book"?"Prenotazione confermata.":"Pagamento registrato.");
      }else if(!silent)setError("");
      return result;
    }catch(e){
      if(active.current!==task)return;
      if((!status||status>=500||status===200)&&["book","pay"].includes(action.type)){
        close();setDay(null);
        setError("Non è stato possibile verificare l’esito. Ricarica la giornata e controlla la prenotazione prima di riprovare.");
      }else setError(status?e.message:"Connessione non disponibile. Riprova tra poco.");
    }finally{
      clearTimeout(timer);
      if(active.current===task){active.current=null;setBusy(false)}
    }
  },[account.id,account.desk,centerId]);
  useEffect(()=>{
    document.title="Agenda operatore · "+brand.name;
    function refresh(){
      if(!document.hidden&&current.current)run({type:"day",date:current.current},undefined,true);
    }
    run({type:"day"});
    const interval=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      clearInterval(interval);
      window.removeEventListener("focus",refresh);
      document.removeEventListener("visibilitychange",refresh);
      active.current?.abort();active.current=null;
    };
  },[run]);
  const last=day&&move(day.today,365);
  const fields=day?.resources.filter(f=>!filter||f.id===filter)||[];
  const items=day?.bookings.filter(b=>!filter||b.resourceId===filter).sort((a,b)=>a.start.localeCompare(b.start))||[];
  const early=items.filter(b=>b.end<="16:00");
  const morningCount=items.filter(b=>b.start<"16:00").length;
  const late=items.filter(b=>b.end>"16:00");
  const windows=day?dayWindows(day,day.date):[];
  const ranges=[...windows,...items];
  const from=ranges.length?Math.min(...ranges.map(w=>Math.floor(minute(w.start)/30)*30)):540;
  const until=ranges.length?Math.max(...ranges.map(w=>Math.ceil(minute(w.end)/30)*30)):1380;
  const starts=day?bookable(day):[];
  const firstField=fields.find(f=>f.sports.length&&(!f.weekly&&!day.fieldGroups?.length||bookable(day,f.id).length));
  const disabled=busy||!!day?.closure||!starts.length||!firstField;
  function create(f=firstField,start){
    if(disabled||!f)return;
    const available=bookable(day,f.id);
    start=start||available.find(t=>t>="16:00")||available[0];
    if(!start)return;
    show({initial:{resourceId:f.id,sport:f.sports[0],start,end:hour(minute(start)+60),name:"",phone:""}});
  }
  function inspect(b){show({booking:b})}
  function select(date){
    if(!date||!day||date<day.today||date>last||busy)return;
    if(active.current?.silent){active.current.abort();active.current=null}
    run({type:"day",date});
  }
  const formProps={day,busy,run,error,clear:()=>setError("")};
  const logo=<><img src={brand.mark} width="32" alt=""/><span>{brand.name}</span></>;
  if(locked)return <div className="op"><main className="op-wrap op-lock">
    <h1>Postazione bloccata</h1>
    <p>La sessione al banco è scaduta per inattività.</p>
    {error&&<><p role="alert">{error}</p><button type="button" onClick={()=>logout(true).catch(e=>setError(e.message))}>Completa l’uscita</button></>}
  </main></div>;
  return <div className={grid?"op op-table":"op"}>
    <header><div className="op-wrap op-row">
      {account.desk?<div className="op-logo">{logo}</div>:<a className="op-logo" href="/" aria-label={brand.name+" home"}>{logo}</a>}
      <nav><a href={"/area?vista=servizi&da=banco&pannello=checkin&center="+encodeURIComponent(centerId)}>Check-in</a>{!account.desk&&<a href={practiceId(centerId)?"/area?vista=centri&pannello=demo":"/area?vista=centri"}>Centri</a>}
        <button type="button" onClick={()=>logout().catch(e=>setError(e.message))}><Icon name="logout" size={16}/>Esci</button>
      </nav>
    </div></header>
    <main className="op-wrap" aria-busy={busy&&!sheet}>
      <div className="op-heading">
        <div><p className="op-tag">{practiceId(centerId)?"Demo privata · incassi simulati":"Area operatore"}</p><h1>{day?.name||"Agenda"}</h1></div>
        {day&&<button type="button" className="op-primary" aria-label="Nuova prenotazione" disabled={disabled} onClick={()=>create()}>
          <Icon name="plus"/><span>Nuova prenotazione</span><span className="op-short">Prenota</span>
        </button>}
      </div>
      {revoked?<p role="alert">Non hai più accesso a questa agenda. Torna ai centri per verificare le tue autorizzazioni.</p>:<>
        {!sheet&&error&&<div role="alert">{error}<button type="button" disabled={busy} onClick={()=>run({type:"day",date:current.current||undefined})}>Ricarica la giornata</button></div>}
        {notice&&<p className="op-notice" role="status"><Icon name="check"/>{notice}</p>}
        {!day&&!error&&<p role="status">Caricamento dell’agenda…</p>}
        {day&&<>
          <div className="op-toolbar">
            <div className="op-date">
              <button type="button" className="op-square" aria-label="Giorno precedente" disabled={busy||day.date<=day.today} onClick={()=>select(move(day.date,-1))}><Icon name="chevronLeft"/></button>
              <label><Icon name="calendar"/><span aria-live="polite">{dateText(day.date)}</span>
                <input type="date" aria-label="Data dell’agenda" value={day.date} disabled={busy} min={day.today} max={last} onChange={e=>select(e.target.value)} onClick={e=>{try{e.currentTarget.showPicker?.()}catch{}}}/>
              </label>
              <button type="button" className="op-square" aria-label="Giorno successivo" disabled={busy||day.date>=last} onClick={()=>select(move(day.date,1))}><Icon name="chevronRight"/></button>
              <button type="button" disabled={busy} onClick={()=>select(day.today)}>Oggi</button>
            </div>
            {grid&&<select aria-label="Filtra per campo" value={filter} onChange={e=>{setFilter(e.target.value);setZoom(false)}}>
              <option value="">Tutti i campi</option>
              {day.resources.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
            </select>}
            <div className="op-switch" role="group" aria-label="Vista">
              <button type="button" aria-pressed={grid} onClick={()=>setGrid(true)}><Icon name="calendar"/>Giornata</button>
              <button type="button" aria-pressed={!grid} onClick={()=>{setGrid(false);setZoom(false)}}><Icon name="list"/>Agenda</button>
              <button type="button" className="op-square" aria-label="Aggiorna giornata" disabled={busy} onClick={()=>select(day.date)}><Icon name="refresh"/></button>
            </div>
          </div>
          {!grid&&<div className="op-chips" role="group" aria-label="Filtra per campo">
            <button type="button" aria-pressed={!filter} onClick={()=>setFilter("")}>Tutti i campi</button>
            {day.resources.map(f=><button type="button" key={f.id} aria-pressed={filter===f.id} onClick={()=>setFilter(f.id)}>{f.name}</button>)}
          </div>}
          {day.closure&&<p className="op-closed"><strong>Centro chiuso</strong> · {day.closure}</p>}
          {from<960&&until>960&&<button type="button" className="op-morning" aria-expanded={morning} onClick={()=>setMorning(!morning)}>
            <Icon name="sun"/><strong>Mattina</strong> {hour(from)+" – 16:00"}
            <span>{morningCount===1?"1 impegno":morningCount+" impegni"}</span><Icon name="chevronDown"/>
          </button>}
          {grid&&fields.length?<><Grid {...{day,fields,items,morning,create,inspect,from,until,starts,zoom,busy}}/>
            <div className="op-key">
              <div aria-label="Legenda">
                <span className="op-settled">Pagata</span>
                <span>{items.some(b=>isBooking(b)&&b.needsCheck&&due(b)>0)?"Saldo da verificare":"Da pagare"}</span>
                <span className="op-block">Blocco</span>
              </div>
              <button type="button" className="op-scale" onClick={()=>setZoom(!zoom)}>
                <Icon name={zoom?"minus":"plus"} size={16}/>{zoom?"Adatta":"Ingrandisci"}
              </button>
            </div>
          </>:<>
            {morning&&until>960&&from<960&&<Agenda fields={fields} items={early} inspect={inspect}/>}
            <h2 className="op-late">Dalle {hour(until<=960?from:Math.max(from,960))} alle {hour(until)}</h2>
            <Agenda fields={fields} items={until<=960?early:late} inspect={inspect}/>
          </>}
        </>}
      </>}
      {account.desk&&<p className="op-lock-note">La postazione si blocca dopo {deskIdleMs/60000} minuti di inattività. Se ti allontani, premi Esci.</p>}
    </main>
    {sheet&&day&&<Sheet title={sheet.booking?(due(sheet.booking)?"Segna pagato":"Prenotazione"):"Nuova prenotazione"} close={close} busy={busy}>
      {sheet.booking?<PaymentForm {...formProps} booking={sheet.booking}/>:<BookingForm {...formProps} initial={sheet.initial}/>}
    </Sheet>}
  </div>;
}
