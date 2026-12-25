"use client";

import {useEffect, useRef, useState} from "react";
import {logout} from "../gioca/account";
import {brand} from "../gioca/brand.mjs";
import {icons} from "../../public/centri/icons.mjs";
import "./centri.css";

const roles={owner:"Titolare",manager:"Responsabile",staff:"Staff",admin:"Super Admin",player:"Giocatore"};
const states={pending:"In verifica",approved:"Approvato",rejected:"Da correggere",suspended:"Sospeso"};
const actions={approved:"Approva",rejected:"Rifiuta",suspended:"Sospendi",resubmit:"Invia di nuovo",commission:"Modifica commissione"};
const sports=["Calcetto","Calcio a 7","Calcio","Padel","Tennis","Pickleball","Basket","Pallavolo","Beach volley","Badminton"];
const currency=new Intl.NumberFormat("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:0});
const money=n=>currency.format((n??0)/100);
const percent=bps=>((bps??0)/100).toLocaleString("it-IT");
const norm=s=>s.trim().toLocaleLowerCase("it-IT").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const href=(view,id)=>"/area?"+new URLSearchParams({vista:view,center:id});
const blankRate=()=>({sport:"",price:""});
const blankField=()=>({name:"",indoor:true,rates:[blankRate()]});
const replace=(rows,n,item)=>rows.map((r,i)=>i===n?item:r);
const remove=(rows,n)=>rows.filter((_,i)=>i!==n);

function scaled(text,max){
  const value=text.trim().replace(",",".");
  if(!/^\d+(?:\.\d{1,2})?$/.test(value) || Number(value)>max)return null;
  return Math.round(Number(value)*100);
}
function Icon({name,size=18}){
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{__html:icons[name]}}/>;
}
async function request(profile,body,signal){
  let response;
  try{
    response=await fetch("/api/portale/centri",{
      method:"POST",cache:"no-store",credentials:"same-origin",signal,
      headers:{"Content-Type":"application/json","X-Tap-Profile":profile},body:JSON.stringify(body)
    });
  }catch{throw Error("Connessione assente. Controlla la rete e riprova.")}
  if(response.status===401){
    location.replace("/accedi?modo=gestore");
    throw Error("Sessione scaduta. Accedi di nuovo.");
  }
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data||data.error)throw Error(data?.error||"Servizio non disponibile. Riprova tra poco.");
  return data;
}

function application(form,fields){
  const get=key=>String(form.get(key)||"").trim();
  const name=get("name"),city=get("city"),address=get("address");
  if(!name||!city||!address)throw Error("Inserisci nome, comune e indirizzo del centro.");
  const names=new Set();
  const courts=fields.map((field,i)=>{
    const label=field.name.trim(),unique=norm(label);
    if(!label)throw Error("Dai un nome al campo "+(i+1)+".");
    if(names.has(unique))throw Error("Usa nomi diversi per i campi.");
    names.add(unique);
    const used=new Set();
    const rates=field.rates.map(row=>{
      const sport=row.sport.trim(),key=norm(sport);
      if(!sport||Object.hasOwn(Object.prototype,sport))throw Error("Indica lo sport per "+label+".");
      if(used.has(key))throw Error("Hai già inserito "+sport+" per "+label+".");
      used.add(key);
      const price=scaled(row.price,10000);
      if(price===null)throw Error("Controlla il prezzo di "+sport+" per "+label+". Usa al massimo due decimali.");
      return {sport,price};
    });
    return {name:label,indoor:field.indoor,rates};
  });
  return {type:"apply",name,city,address,portal:{fields:courts}};
}

function Fields({fields,onChange}){
  return <>
    <div className="tc-pair">
      <label>Nome del centro<input name="name" autoComplete="organization" required maxLength={70}/></label>
      <label>Comune<input name="city" autoComplete="address-level2" required maxLength={70}/></label>
    </div>
    <label>Indirizzo<input name="address" autoComplete="street-address" required maxLength={140} placeholder="Via e numero civico"/></label>
    <datalist id="tc-sports">{sports.map(s=><option key={s} value={s}/>)}</datalist>
    {fields.map((field,i)=>{
      const change=updates=>onChange(replace(fields,i,{...field,...updates}));
      const rates=field.rates;
      return <section key={i} className="tc-field tc-stack" aria-label={"Campo "+(i+1)}>
        <div className="tc-spread">
          <h3>Campo {i+1}</h3>
          {fields.length>1&&<button type="button" className="tc-link tc-red" onClick={()=>onChange(remove(fields,i))}><Icon name="trash" size={16}/>Rimuovi campo</button>}
        </div>
        <div className="tc-pair">
          <label>Nome campo<input required maxLength={70} value={field.name} placeholder="Es. Campo blu" onChange={e=>change({name:e.target.value})}/></label>
          <label>Copertura<select value={field.indoor?"in":"out"} onChange={e=>change({indoor:e.target.value==="in"})}>
            <option value="in">Al coperto</option><option value="out">All’aperto</option>
          </select></label>
        </div>
        {rates.map((rate,j)=>{
          const update=updates=>change({rates:replace(rates,j,{...rate,...updates})});
          return <div key={j} className="tc-rate">
            <label>Sport<input required list="tc-sports" placeholder="Es. Padel" maxLength={35} value={rate.sport} onChange={e=>update({sport:e.target.value})}/></label>
            <label>€/ora<input required inputMode="decimal" placeholder="40,00" maxLength={8} value={rate.price} onChange={e=>update({price:e.target.value})}/></label>
            {rates.length>1&&<button className="tc-remove" type="button" aria-label={"Rimuovi sport "+(j+1)} onClick={()=>change({rates:remove(rates,j)})}><Icon name="close"/></button>}
          </div>;
        })}
        {rates.length<30&&<button type="button" className="tc-link" onClick={()=>change({rates:[...rates,blankRate()]})}><Icon name="plus"/>Aggiungi sport</button>}
      </section>;
    })}
    {fields.length<80&&<button type="button" className="tc-button tc-secondary" onClick={()=>onChange([...fields,blankField()])}><Icon name="plus"/>Aggiungi campo</button>}
    <p>Potrai usare l’agenda privata e modificare i campi da subito. La direzione verificherà il centro prima di pubblicarlo.</p>
  </>;
}

function ActionDialog({action,close,save}){
  const {type,item}=action,creating=type==="apply",commission=type==="commission";
  const reason=type==="rejected"||type==="suspended";
  const ref=useRef(null),lock=useRef(false);
  const [fields,setFields]=useState([blankField()]);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  async function submit(event){
    event.preventDefault();
    if(lock.current)return;
    const form=new FormData(event.currentTarget);
    lock.current=true;
    setError("");
    setBusy(true);
    try{
      const payload=creating?application(form,fields):{type,id:item.id,revision:item.revision};
      if(commission){
        payload.commissionBps=scaled(form.get("rate"),100);
        if(payload.commissionBps===null)throw Error("Inserisci una percentuale tra 0 e 100, con al massimo due decimali.");
      }else if(!creating&&type!=="resubmit"){
        payload.reason=String(form.get("reason")||"").trim();
        if(reason&&!payload.reason)throw Error("Specifica il motivo per il gestore.");
      }
      await save(payload);
    }catch(err){
      setError(err.message);
      setBusy(false);
      lock.current=false;
    }
  }
  const description={
    approved:"Confermi l’approvazione del centro per la pubblicazione su Tap&Play?",
    rejected:"Spiega al gestore cosa correggere prima di inviare di nuovo la richiesta.",
    suspended:"Il centro sparirà dalla ricerca. Le prenotazioni già registrate resteranno in agenda.",
    resubmit:"Hai completato le modifiche richieste? La direzione verificherà di nuovo il centro.",
    commission:"La percentuale serve per le stime. Il salvataggio non comporta addebiti."
  };
  return <dialog ref={ref} className="tc-panel" aria-labelledby="tc-title" onCancel={e=>{e.preventDefault();if(!lock.current)close()}}>
    <form onSubmit={submit}>
      <div className="tc-spread tc-panel-head">
        <h2 id="tc-title">{creating?"Registra un centro":actions[type]}</h2>
        <button type="button" className="tc-remove" disabled={busy} onClick={close} aria-label="Chiudi"><Icon name="close" size={21}/></button>
      </div>
      <fieldset disabled={busy} className="tc-stack">
        {creating?<Fields fields={fields} onChange={setFields}/>:<>
          <div><h3>{item.name}</h3><p>{item.address} · {item.city}</p></div>
          <p>{description[type]}</p>
          {commission&&<label>Commissione (%)<input name="rate" inputMode="decimal" required maxLength={6} defaultValue={percent(item.commissionBps)}/></label>}
          {reason&&<label>Motivazione per il gestore<textarea name="reason" required rows={3} maxLength={250}/></label>}
        </>}
      </fieldset>
      <div className="tc-panel-end">
        {error&&<p role="alert">{error}</p>}
        <div className="tc-row">
          <button type="button" className="tc-button tc-secondary" disabled={busy} onClick={close}>Annulla</button>
          <button type="submit" className={"tc-button"+(reason?" tc-danger":"")} disabled={busy}>
            {busy?"Invio…":creating?"Invia richiesta":commission?"Conferma percentuale":type==="resubmit"?actions[type]:"Conferma"}
          </button>
        </div>
      </div>
    </form>
  </dialog>;
}

function Venue({item,admin,open}){
  const {id,name,city,address,status,fields=[],listed,stats}=item;
  const approved=status==="approved";
  const manage=admin||["owner","manager"].includes(item.role);
  return <article className="tc-card tc-stack">
    <div className="tc-spread">
      <span className={"tc-state "+(approved&&listed?"live":status)}>{approved&&listed?"Pubblicato":approved?"Privato":states[status]}</span>
      <small>{admin?(item.contact||""):(roles[item.role]||"")}</small>
    </div>
    <div><h2>{name}</h2><p className="tc-row tc-location"><Icon name="pin" size={16}/>{address} · {city}</p></div>
    {item.reason&&<p className="tc-note">{item.reason}</p>}
    <details>
      <summary>{fields.length===1?"1 campo":fields.length+" campi"} · {[...new Set(fields.flatMap(field=>field.sports))].join(", ")||"Nessuno sport attivo"}</summary>
      {fields.map((field,i)=><p key={i}><strong>{field.name}</strong> · {field.sports.join(", ")}</p>)}
    </details>
    {stats&&<dl className="tc-numbers">
      <div><dt>Prenotazioni</dt><dd>{stats.bookings}</dd></div>
      <div><dt>In programma</dt><dd>{stats.future}</dd></div>
      <div><dt>Valore</dt><dd>{money(stats.volume)}</dd></div>
    </dl>}
    <div className="tc-row tc-controls">
      <a className="tc-button" href={href("admin",id)}><Icon name="calendar"/>Apri agenda</a>
      {manage&&<a className="tc-button tc-secondary" href={href("settings",id)}><Icon name="settings"/>Modifica campi</a>}
    </div>
    {admin?<div className="tc-management">
      {status!=="approved"&&<button className="tc-link" onClick={()=>open("approved",item)}><Icon name="check"/>{status==="suspended"?"Riattiva":"Approva"}</button>}
      {status==="pending"&&<button className="tc-link tc-red" onClick={()=>open("rejected",item)}>Rifiuta</button>}
      {approved&&<button className="tc-link tc-red" onClick={()=>open("suspended",item)}>Sospendi</button>}
      <button className="tc-link" onClick={()=>open("commission",item)}><Icon name="edit" size={16}/>Commissione {percent(item.commissionBps)}%</button>
    </div>:status==="rejected"&&manage?<button className="tc-button" onClick={()=>open("resubmit",item)}>Invia di nuovo</button>:null}
  </article>;
}

function Summary({stats}){
  const data=[["Utenti",stats.users],["Prenotazioni",stats.bookings],["In programma",stats.future],["Valore prenotazioni",money(stats.volume)],["Commissioni stimate",money(stats.commissions)]];
  return <dl className="tc-summary">{data.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export default function Centri({account,initialNew=false}){
  const admin=account.role==="admin";
  const [data,setData]=useState(null),[error,setError]=useState(""),[message,setMessage]=useState("");
  const [action,setAction]=useState(initialNew?{type:"apply"}:null);
  const [tab,setTab]=useState("centers"),[query,setQuery]=useState(""),[filter,setFilter]=useState("");
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    request(account.id,{type:"list"},signal).then(response=>{
      if(!signal.aborted)setData(response);
    }).catch(err=>{if(!signal.aborted)setError(err.message)});
    return ()=>controller.abort();
  },[account.id,refresh]);
  function reload(){
    setError("");
    setData(null);
    setRefresh(n=>n+1);
  }
  function change(tab){
    setTab(tab);setFilter("");setQuery("");setMessage("");
  }
  function close(){
    setAction(null);
    const url=new URL(location.href);
    if(url.searchParams.has("centro")){
      url.searchParams.delete("centro");
      url.searchParams.set("vista","centri");
      history.replaceState(history.state,"",url);
    }
  }
  function open(type,item){
    setMessage("");
    setAction({type,item});
  }
  async function save(payload){
    await request(account.id,payload);
    close();
    change("centers");
    setMessage(payload.type==="apply"?"Richiesta inviata. Il centro è in attesa di verifica.":payload.type==="resubmit"?"Richiesta inviata di nuovo.":payload.type==="commission"?"Commissione aggiornata. Nessun addebito effettuato.":"Stato del centro aggiornato.");
    reload();
    window.scrollTo(0,0);
  }
  const items=data?.items||[],users=data?.users||[];
  const showingUsers=admin&&tab==="users";
  const text=norm(query);
  const visible=(showingUsers?users:items).filter(row=>{
    if(!showingUsers&&filter&&row.status!==filter)return false;
    return norm([row.name,row.city,row.address,row.contact,row.email].join(" ")).includes(text);
  });
  const pending=items.filter(c=>c.status==="pending").length;
  return <div className="tc">
    <div className="tc-night">
      <header className="tc-wrap tc-spread">
        <a href="/" className="tc-mark" aria-label="Tap&Play home"><img src={brand.mark} width="36" alt=""/><span>{brand.name}</span></a>
        <nav className="tc-row"><a href="/area?vista=mine"><Icon name="user"/>Area giocatore</a>
          <button onClick={()=>logout().catch(err=>setError(err.message))}>Esci</button></nav>
      </header>
      <div className="tc-wrap tc-head tc-spread">
        <div><span className="tc-kicker"><Icon name={admin?"shield":"court"}/>{admin?"Super Admin":"Area gestore"}</span>
          <h1>{admin?"Direzione Tap&Play":"I miei centri"}</h1>
        </div>
        <button className="tc-button tc-lime" onClick={()=>open("apply")}><Icon name="plus"/>Registra un centro</button>
      </div>
    </div>
    <main className="tc-wrap">
      {message&&<p role="status" className="tc-success">{message}</p>}
      {error&&<div role="alert" className="tc-spread"><span>{error}</span><button className="tc-link" onClick={reload}>Ricarica</button></div>}
      {!data&&!error&&<p role="status">Caricamento dei centri…</p>}
      {data&&<>
        {admin&&data.stats&&<Summary stats={data.stats}/>}
        {admin&&<nav aria-label="Sezioni della direzione" className="tc-tabs">
          <button aria-pressed={!showingUsers} onClick={()=>change("centers")}>Centri ({items.length})</button>
          <button aria-pressed={showingUsers} onClick={()=>change("users")}>Utenti ({users.length})</button>
        </nav>}
        {(admin||items.length>1)&&<div className="tc-tools">
          <label className="tc-find"><Icon name="search"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)}
            aria-label={showingUsers?"Cerca un utente":"Cerca un centro"} placeholder={showingUsers?"Nome o email":"Nome o comune"}/></label>
          {!showingUsers&&<select aria-label="Stato del centro" value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="">Tutti gli stati</option>{Object.entries(states).map(([k,v])=><option key={k} value={k}>{v}{k==="pending"&&pending?" ("+pending+")":""}</option>)}
          </select>}
        </div>}
        {showingUsers?<section className="tc-people">{visible.map((row,i)=><article className="tc-spread" key={i}>
          <div><strong>{row.name||"Utente Tap&Play"}</strong><p>{row.email}</p></div><div><b>{roles[row.role]||"Giocatore"}</b>
            <p>{row.centers===1?"1 centro":row.centers+" centri"}</p></div>
        </article>)}</section>:<div className="tc-grid">{visible.map(item=><Venue item={item} admin={admin} key={item.id} open={open}/>)}</div>}
        {!visible.length&&<div className="tc-card tc-empty">
          <Icon name={items.length||showingUsers?"search":"court"} size={34}/>
          <h2>{!showingUsers&&!items.length?"Registra il tuo primo centro":"Nessun risultato"}</h2>
          <p>{!showingUsers&&!items.length?"Inserisci i campi e le tariffe per aprire la tua agenda. Potrai gestire più centri con lo stesso account.":"Prova a cambiare i filtri di ricerca."}</p>
          {!showingUsers&&!items.length&&<button className="tc-button" onClick={()=>open("apply")}>Registra un centro</button>}
        </div>}
      </>}
    </main>
    {action&&<ActionDialog action={action} close={close} save={save}/>}
  </div>;
}
