"use client";

import {useEffect, useRef, useState} from "react";
import {logout} from "../gioca/account";
import {brand} from "../gioca/brand.mjs";
import {icons} from "../../public/centri/icons.mjs";
import Calendar,{initialCalendar,calendarPayload} from "./orari";
import "./centri.css";
import Portfolio from "./portfolio.jsx";
import Facilities from "./facilities.jsx";
import {InboxLink} from "./inbox.jsx";
import Security from "./sicurezza";
import Entrance,{initialEntrance,entrancePayload} from "./entrance";

const roles={owner:"Titolare",manager:"Responsabile",staff:"Staff",operator:"Operatore",admin:"Super Admin",player:"Giocatore"};
const states={pending:"In verifica",approved:"Approvato",rejected:"Da correggere",suspended:"Sospeso"};
const actions={entrance:"Accesso al centro",approved:"Approva",rejected:"Rifiuta",suspended:"Sospendi",resubmit:"Invia di nuovo",commission:"Modifica commissione",operators:"Operatori",calendar:"Orari e chiusure"};
const sports=["Calcetto","Calcio a 7","Calcio","Padel","Tennis","Pickleball","Basket","Pallavolo","Beach volley","Badminton"];
const currency=new Intl.NumberFormat("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:0});
const money=n=>currency.format((n??0)/100);
const percent=bps=>((bps??0)/100).toLocaleString("it-IT");
const expiry=iso=>new Date(iso).toLocaleString("it-IT",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Rome"});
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

function Operators({item,selected,select,deskAction,onDesk}){
  if(deskAction)return <div className="tc-stack">
    <h3>{deskAction==="desk.disable"?"Disattivare l’account del bar?":"Rigenerare la password del bar?"}</h3>
    <p>{item.desk.email}</p>
    <p>La conferma scollega tutti i dispositivi del bar. La password attuale smetterà di funzionare.</p>
  </div>;
  if(selected)return <div className="tc-stack">
    <h3>Revocare l’accesso a {selected.name}?</h3>
    <p>{selected.email}</p>
    <p>{selected.active?"L’operatore perderà subito l’accesso all’agenda di "+item.name+". Le prenotazioni resteranno valide.":"L’invito verrà rimosso. Potrai crearne un altro quando vuoi."}</p>
  </div>;
  return <>
    <div><h3>{item.name}</h3>
      <p>Gli operatori possono inserire prenotazioni e segnarle come pagate. La contabilità rimane riservata alla direzione.</p>
    </div>
    {item.desk&&<section className="tc-desk tc-stack">
      <div>
        <div className="tc-spread"><h3>Account del bar</h3>
          <span className={"tc-state "+(item.desk.active?"live":"")}>{item.desk.active?"Attivo":"Inattivo"}</span>
        </div>
        <strong>{item.desk.email}</strong>
      </div>
      <p>Usa questa email in <a href="/accedi?modo=gestore">Accesso gestore</a> sul dispositivo del bar. La cronologia mostrerà il nome del bar. Per distinguere i dipendenti, usa gli accessi personali.</p>
      <div className="tc-row">
        <button type="button" className="tc-button" onClick={()=>onDesk("desk.rotate")}>{item.desk.active?"Rigenera password":"Genera password"}</button>
        {item.desk.active&&<button type="button" className="tc-link tc-red" onClick={()=>onDesk("desk.disable")}>Disattiva</button>}
      </div>
    </section>}
    <div className="tc-roster">
      <h3>Accessi personali</h3>
      {item.operators?.length?item.operators.map(row=><div key={row.id} className="tc-spread">
        <div><strong>{row.name}</strong><p>{row.email}</p>
          <span className={"tc-state "+(row.active?"live":row.expired?"rejected":"pending")}>{row.active?"Abilitato":row.expired?"Invito scaduto":row.inviteUntil?"In attesa fino al "+expiry(row.inviteUntil):"In attesa di registrazione"}</span>
        </div>
        <button type="button" className="tc-link tc-red" onClick={()=>select(row)}>{row.expired?"Rimuovi":"Revoca"}</button>
      </div>):<p>Nessun operatore aggiunto.</p>}
    </div>
    {item.operators?.some(row=>row.expired)&&<p>Per rinnovare un invito scaduto, rimuovilo e aggiungi di nuovo l’operatore.</p>}
    <div><h3>Nuovo operatore</h3>
      <p>Ogni dipendente accede con la propria email verificata su Tap&amp;Play. Se non ha un account può registrarsi con l’indirizzo indicato qui.</p>
    </div>
    <div className="tc-pair">
      <label>Nome e cognome<input name="name" autoComplete="off" required maxLength={70}/></label>
      <label>Email personale<input type="email" name="email" autoComplete="off" required maxLength={254}/></label>
    </div>
    <p>Avvisa tu il dipendente. {item.directGrant?"Dovrà scegliere Accesso gestore.":<>Ha 7 giorni per entrare da <strong>Accesso gestore</strong> e accettare l’invito in <strong>I miei centri</strong>.</>} Il portale non invia email d’invito.</p>
  </>;
}

function ActionDialog({action,close,save,reload}){
  const {type,item}=action,creating=type==="apply",commission=type==="commission";
  const reason=type==="rejected"||type==="suspended";
  const operators=type==="operators";
  const [hoursStep,setHoursStep]=useState(false);
  const [entrance,setEntrance]=useState(()=>initialEntrance(item));
  const [calendar,setCalendar]=useState(()=>initialCalendar(item));
  const [review,setReview]=useState(null);
  const editing=type==="calendar"||hoursStep;
  function showHours(next){
    setHoursStep(next);setError("");ref.current?.scrollTo(0,0);
  }
  const [selected,setSelected]=useState(null);
  const ref=useRef(null),lock=useRef(false);
  const secret=useRef(null);
  const [deskAction,setDeskAction]=useState(null);
  const [revealed,setRevealed]=useState(false),[copied,setCopied]=useState(false);
  const [fields,setFields]=useState([blankField()]);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const select=row=>{setSelected(row);setDeskAction(null);setError("");ref.current?.scrollTo(0,0)};
  function dismiss(){
    if(lock.current)return;
    if(secret.current)secret.current.textContent="";
    close();
    if(revealed)reload();
  }
  useEffect(()=>{
    const dialog=ref.current;
    const box=secret.current;
    const clear=()=>{if(box)box.textContent=""};
    window.addEventListener("pagehide",clear);
    dialog.showModal();
    return ()=>{clear();window.removeEventListener("pagehide",clear);dialog.close()};
  },[]);
  async function copy(){
    if(!secret.current?.textContent)return;
    try{
      await navigator.clipboard.writeText(secret.current.textContent);
      setError("");
      setCopied(true);
    }catch{setError("Seleziona e copia la password manualmente.")}
  }
  async function onDesk(type,confirmed=false){
    if(lock.current||revealed||!item?.desk)return;
    setError("");
    if(item.desk.active&&!confirmed){
      setDeskAction(type);
      ref.current?.scrollTo(0,0);
      return;
    }
    lock.current=true;
    setBusy(true);
    try{
      const result=await save({type,id:item.id,version:item.desk.version});
      if(type==="desk.rotate"&&secret.current){
        if(!result?.password)throw Error("Password non disponibile. Ricarica l’elenco e riprova.");
        secret.current.textContent=result.password;
        setRevealed(true);
        ref.current?.scrollTo(0,0);
      }
    }catch(err){
      setError(err.message);
    }finally{
      lock.current=false;
      setBusy(false);
    }
  }
  async function submit(event){
    event.preventDefault();
    if(lock.current||revealed)return;
    if(deskAction)return onDesk(deskAction,true);
    const form=new FormData(event.currentTarget);
    lock.current=true;
    setError("");
    setBusy(true);
    try{
      const payload=creating?application(form,fields):{type,id:item.id,revision:item.revision};
      if(creating&&!hoursStep){
        showHours(true);
        setBusy(false);lock.current=false;
        return;
      }
      if(creating||type==="entrance")payload.entrance=entrancePayload(item,entrance,form);
      if(editing){
        Object.assign(payload,calendarPayload(calendar));
        if(review)payload.reviewedCount=review.review;
      }else if(operators){
        if(selected){
          payload.type="operator.remove";
          payload.operatorId=selected.id;
        }else{
          payload.type="operator.add";
          payload.name=String(form.get("name")||"").trim();
          payload.email=String(form.get("email")||"").trim().toLowerCase();
          if(!payload.name||!payload.email)throw Error("Inserisci nome ed email dell’operatore.");
        }
      }else if(commission){
        payload.commissionBps=scaled(form.get("rate"),100);
        if(payload.commissionBps===null)throw Error("Inserisci una percentuale tra 0 e 100, con al massimo due decimali.");
      }else if(!creating&&type!=="resubmit"&&type!=="entrance"){
        payload.reason=String(form.get("reason")||"").trim();
        if(reason&&!payload.reason)throw Error("Specifica il motivo per il gestore.");
      }
      const result=await save(payload);
      if(result?.review){
        setReview(result);setBusy(false);lock.current=false;
      }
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
  return <dialog ref={ref} className="tc-panel" aria-labelledby="tc-title" onCancel={e=>{e.preventDefault();dismiss()}}>
    <form onSubmit={submit}>
      <div className="tc-spread tc-panel-head">
        <h2 id="tc-title">{creating?(hoursStep?"2 di 2 · Orari e chiusure":"1 di 2 · Centro e campi"):actions[type]}</h2>
        <button type="button" className="tc-remove" disabled={busy} onClick={dismiss} aria-label="Chiudi"><Icon name="close" size={21}/></button>
      </div>
      <fieldset disabled={busy} className="tc-stack">
        {operators&&item.desk&&<div className="tc-stack tc-desk-result" hidden={!revealed}>
          <h3>Password del bar generata</h3>
          <p>Usa <strong>{item.desk.email}</strong> in <a href="/accedi?modo=gestore" target="_blank" rel="noopener noreferrer">Accesso gestore</a> sul dispositivo del bar.</p>
          <p>Conserva la password in un posto sicuro. La vedrai solo in questa finestra.</p>
          <code ref={secret} dir="ltr"/>
          <button type="button" onClick={copy} className="tc-button" aria-live="polite">{copied?"Password copiata":"Copia password"}</button>
        </div>}
        {revealed?null:type==="entrance"?<Entrance item={item} value={entrance} change={setEntrance}/>:operators?<Operators item={item} selected={selected} select={select} deskAction={deskAction} onDesk={onDesk}/>:creating||editing?<>{creating?<div className="tc-stack" style={{display:hoursStep?"none":"flex"}}><Fields fields={fields} onChange={setFields}/><Entrance value={entrance} change={setEntrance}/></div>:<strong>{item.name}</strong>}
          {editing&&<Calendar item={item} value={calendar} change={next=>{setCalendar(next);setReview(null);setError("")}}/>}
          {creating&&editing&&<p>Appena registrato il centro potrai importare da Playtomic o da un altro gestionale con un file CSV.</p>}</>:<>
          <div><h3>{item.name}</h3><p>{item.address} · {item.city}</p></div>
          <p>{description[type]}</p>
          {commission&&<label>Commissione (%)<input name="rate" inputMode="decimal" required maxLength={6} defaultValue={percent(item.commissionBps)}/></label>}
          {reason&&<label>Motivazione per il gestore<textarea name="reason" required rows={3} maxLength={250}/></label>}
        </>}
      </fieldset>
      <div className="tc-panel-end">
        {error&&<p role="alert">{error}</p>}
        {review&&<p role="alert">Con questi orari {review.review===1?"un impegno rimane":review.review+" impegni rimangono"} fuori apertura ({review.dates.map(d=>d.split("-").reverse().join("/")).join(", ")}). Nessuna prenotazione sarà cancellata. Confermi?</p>}
        <div className="tc-row">
          <button type="button" className="tc-button tc-secondary" disabled={busy} onClick={hoursStep?()=>showHours(false):!revealed&&(selected||deskAction)?()=>select(null):dismiss}>{hoursStep?"Indietro":revealed?"Fine":"Annulla"}</button>
          {!revealed&&<button type="submit" className={"tc-button"+(reason||selected||deskAction==="desk.disable"?" tc-danger":"")} disabled={busy}>
            {busy?"Invio…":type==="entrance"?entrance.enabled?"Salva e attiva PIN":"Salva accesso":deskAction==="desk.rotate"?"Conferma rigenerazione":deskAction==="desk.disable"?"Conferma disattivazione":selected?"Conferma revoca":operators?"Aggiungi operatore":creating?hoursStep?"Registra centro":"Continua":type==="calendar"?review?"Conferma orari":"Salva orari":commission?"Conferma percentuale":type==="resubmit"?actions[type]:"Conferma"}
          </button>}
        </div>
      </div>
    </form>
  </dialog>;
}

function Invitation({invite,reload}){
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function respond(accept){
    if(busy)return;
    setBusy(true);setError("");
    try{
      await reload({type:accept?"operator.accept":"operator.decline",id:invite.id,operatorId:invite.operatorId});
    }catch(err){
      setError(err.message);setBusy(false);
    }
  }
  return <article className="tc-card tc-stack tc-welcome">
    <div><span className="tc-state pending">Invito operatore</span></div>
    <div><h2>{invite.name} · {invite.city}</h2>
      <p>Il centro ti invita a consultare l’agenda, inserire prenotazioni e registrare i saldi al banco. Accetta solo se riconosci il centro.</p>
    </div>
    <small>Invito valido fino al {expiry(invite.until)} · Ora italiana</small>
    <div className="tc-row">
      <button className="tc-button" disabled={busy} onClick={()=>respond(true)}>Accetta invito</button>
      <button className="tc-link tc-red" disabled={busy} onClick={()=>respond(false)}>Rifiuta</button>
    </div>
    {error&&<p role="alert">{error}</p>}
  </article>;
}

function Campaigns({item,save,practice=false}){
  const [values,set]=useState(item.campaigns||{});
  const [error,warn]=useState("");
  const [busy,lock]=useState(false);
  async function submit(){
    if(busy)return;
    warn("");lock(true);
    try{await save({type:"campaigns.save",id:item.id,revision:item.revision,inactive:!!values.inactive,regular:!!values.regular})}
    catch(e){warn(e.message)}finally{lock(false)}
  }
  return <details className="tc-campaigns">
    <summary>Inviti automatici · {Number(!!item.campaigns?.inactive)+Number(!!item.campaigns?.regular)} attivi</summary>
    <div className="tc-stack">
      <p>{practice?"Simulazione privata. Nessun invito verrà inviato.":"Solo nel centro notifiche dei giocatori che hanno dato il consenso, senza prenotazioni future. Le sedi private sono escluse."}</p>
      {[["inactive","Inattivi da 30 giorni","È passato un po’ dall’ultima partita. Vuoi tornare a giocare? Guarda i prossimi orari disponibili."],
        ["regular","Abituali · almeno 3 giorni di gioco negli ultimi 30","Organizzi già la prossima partita? Scegli il giorno e verifica se il tuo campo è libero."]].map(([key,title,copy])=>
        <div key={key}><label><input type="checkbox" checked={!!values[key]} onChange={e=>set({...values,[key]:e.target.checked})}/>{title}</label>
          <p>«{copy}»</p></div>)}
      <small>L’invito apre gli orari del centro. Dura 7 giorni. Per gli abituali è previsto un solo invito al mese, per gli inattivi uno per periodo di assenza.</small>
      {error&&<p role="alert">{error}</p>}
      <button className="tc-button tc-secondary" disabled={busy||["regular","inactive"].every(k=>!!values[k]===!!item.campaigns?.[k])} onClick={submit}>{practice?"Salva nella demo":"Salva inviti"}</button>
    </div>
  </details>;
}
function Venue({item,admin,open,save}){
  const {id,name,city,address,status,fields=[],listed,stats}=item;
  if(item.role==="operator")return <article className="tc-card tc-stack">
    <div><span className="tc-state">Operatore</span></div>
    <div><h2>{name}</h2><p className="tc-row tc-location"><Icon name="pin" size={16}/>{address} · {city}</p></div>
    <a className="tc-button" href={href("operatore",id)}><Icon name="calendar"/>Apri agenda</a>
  </article>;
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
      <a className="tc-button tc-secondary" href={href("servizi",id)+"&da=gestore"}>{manage?"Corsi, buoni e redditività":"Check-in e buoni"}</a>
      {manage&&<a className="tc-button tc-secondary" href={href("admin",id)+"&pannello=campi"}><Icon name="settings"/>Modifica campi</a>}
      {manage&&<button type="button" className="tc-button tc-secondary" onClick={()=>open("calendar",item)}><Icon name="clock"/>Orari e chiusure</button>}
      {manage&&<button type="button" className="tc-button tc-secondary" onClick={()=>open("entrance",item)}><Icon name="shield"/>Accesso al centro</button>}
      {manage&&<a className="tc-button tc-secondary" href={href("import",id)}><Icon name="download"/>Importa CSV</a>}
    </div>
    {manage&&<div className="tc-row tc-controls">
      <button className="tc-button tc-secondary" onClick={()=>open("operators",item)}><Icon name="users"/>Operatori</button>
      <a className="tc-link" href={href("operatore",id)}>Apri come operatore<Icon name="arrow" size={16}/></a>
    </div>}
    {manage&&<Campaigns key={item.revision} item={item} save={save}/>}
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
  if(account.desk===true)return <div className="tc">
    <div className="tc-night"><header className="tc-wrap tc-spread">
      <div className="tc-mark"><img src={brand.mark} width="36" alt=""/><span>{brand.name}</span></div>
      <button onClick={()=>logout().catch(()=>location.reload())}>Esci</button>
    </header></div>
    <main className="tc-wrap"><article className="tc-card tc-stack">
      <h2>Account del bar</h2>
      <a className="tc-button" href={href("operatore","comun-nuovo")}><Icon name="calendar"/>Apri agenda</a>
    </article></main>
  </div>;
  if(account.role==="admin"&&typeof window!=="undefined"&&new URLSearchParams(location.search).get("sicurezza")==="1")
    return <Security account={account} Icon={Icon}/>;
  if(account.role==="admin"&&typeof window!=="undefined"&&new URLSearchParams(location.search).get("pannello")==="demo")
    return <Practice account={account}/>;
  return <Directory account={account} initialNew={initialNew}/>;
}

function Directory({account,initialNew}){
  const admin=account.role==="admin";
  const [data,setData]=useState(null),[error,setError]=useState(""),[message,setMessage]=useState("");
  const [action,setAction]=useState(initialNew?{type:"apply"}:null);
  const [tab,setTab]=useState("centers"),[query,setQuery]=useState(""),[filter,setFilter]=useState("");
  const [refresh,setRefresh]=useState(0);
  const [created,setCreated]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    request(account.id,{type:"list"},signal).then(response=>{
      if(signal.aborted)return;
      setData(response);
      const target=new URLSearchParams(location.search).get("orari");
      if(target){
        const item=response.items.find(x=>x.id===target&&x.schedule);
        if(item)setAction({type:"calendar",item});
        else setError("Non hai accesso agli orari di questo centro.");
      }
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
    if(url.searchParams.has("centro")||url.searchParams.has("orari")){
      url.searchParams.delete("orari");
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
    const response=await request(account.id,payload);
    if(payload.type==="desk.rotate"||response.review)return response;
    setCreated(payload.type==="apply"?response.id:"");
    close();
    change("centers");
    const messages={
      entrance:payload.entrance?.enabled?"Accesso aggiornato. PIN attivo.":"Impostazioni di accesso salvate.",
      calendar:"Orari e chiusure aggiornati.",
      "campaigns.save":"Inviti aggiornati. Solo chi aderisce li vedrà nel centro notifiche.",
      "desk.disable":"Account del bar disattivato.",
      "operator.add":response.invited?"Invito creato. Avvisa il dipendente di accettarlo su Tap&Play da Accesso gestore entro 7 giorni.":"Operatore aggiunto. Ricordagli di usare la stessa email per accedere.",
      "operator.remove":"Accesso operatore revocato.",
      "operator.accept":"Invito accettato. Apri l’agenda dalla scheda del centro.",
      "operator.decline":"Invito rifiutato.",
      apply:"Richiesta inviata. Il centro è in attesa di verifica.",
      resubmit:"Richiesta inviata di nuovo.",
      commission:"Commissione aggiornata. Nessun addebito effettuato."
    };
    setMessage(messages[payload.type]||"Stato del centro aggiornato.");
    reload();
    window.scrollTo(0,0);
  }
  const items=data?.items||[],users=data?.users||[],invitations=data?.invitations||[];
  const operatorOnly=!admin&&(items.length?items.every(item=>item.role==="operator"):account.role==="operator");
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
          <a href="/informazioni#assistenza">{admin?"Richieste di assistenza":"Assistenza"}</a>
          <button onClick={()=>logout().catch(err=>setError(err.message))}>Esci</button></nav>
      </header>
      <div className="tc-wrap tc-head tc-spread">
        <div><span className="tc-kicker"><Icon name={admin?"shield":"court"}/>{admin?"Super Admin":operatorOnly?"Area operatore":"Area gestore"}</span>
          <h1>{admin?"Direzione Tap&Play":"I miei centri"}</h1>
        </div>
        <div className="tc-row ts-actions">
          {!operatorOnly&&(admin||account.managed)&&<InboxLink uid={account.id}/>}
          {!operatorOnly&&<a className="tc-button ts-security-link" href="/area?vista=club&pannello=studio">Assistente e Club</a>}
          {admin&&<a className="tc-button ts-security-link" href="/area?vista=centri&pannello=demo"><Icon name="shield"/>Demo privata</a>}
          {admin&&<a className="tc-button ts-security-link" href="/area?vista=centri&sicurezza=1"><Icon name="shield"/>Sicurezza</a>}
          {data&&!operatorOnly&&<button className="tc-button tc-lime" onClick={()=>open("apply")}><Icon name="plus"/>Registra un centro</button>}
        </div>
      </div>
    </div>
    <main className="tc-wrap">
      {message&&<p role="status" className="tc-success">{message}</p>}
      {message&&created&&<section className="tc-card tc-stack tc-welcome">
        <h2>L’agenda privata è pronta</h2>
        <p>Hai già delle prenotazioni? Carica il CSV di Playtomic o di un altro gestionale e controlla l’anteprima prima di confermare.</p>
        <div className="tc-row"><a href={href("import",created)} className="tc-button">Importa prenotazioni</a>
        <a href={href("admin",created)} className="tc-link">Apri agenda</a></div>
      </section>}
      {error&&<div role="alert" className="tc-spread"><span>{error}</span><button className="tc-link" onClick={reload}>Ricarica</button></div>}
      {!data&&!error&&<p role="status">Caricamento dei centri…</p>}
      {data&&<>
        {invitations.map(invite=><Invitation key={invite.operatorId} invite={invite} reload={save}/>)}
        {!showingUsers&&items.filter(s=>["owner","manager","admin"].includes(s.role)).length>1&&<Portfolio uid={account.id} request={request}/>}
        {!showingUsers&&<Facilities uid={account.id} items={items} request={request}/>}
        {admin&&data.stats&&<Summary stats={data.stats}/>}
        {admin&&<nav aria-label="Sezioni della direzione" className="tc-tabs">
          <button aria-pressed={!showingUsers} onClick={()=>change("centers")}>Centri ({items.length})</button>
          <button aria-pressed={showingUsers} onClick={()=>change("users")}>Utenti ({users.length})</button>
        </nav>}
        {(admin||items.length>1&&!operatorOnly)&&<div className="tc-tools">
          <label className="tc-find"><Icon name="search"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)}
            aria-label={showingUsers?"Cerca un utente":"Cerca un centro"} placeholder={showingUsers?"Nome o email":"Nome o comune"}/></label>
          {!showingUsers&&<select aria-label="Stato del centro" value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="">Tutti gli stati</option>{Object.entries(states).map(([k,v])=><option key={k} value={k}>{v}{k==="pending"&&pending?" ("+pending+")":""}</option>)}
          </select>}
        </div>}
        {showingUsers?<section className="tc-people">{visible.map((row,i)=><article className="tc-spread" key={i}>
          <div><strong>{row.name||"Utente Tap&Play"}</strong><p>{row.email}</p></div><div><b>{roles[row.role]||"Giocatore"}</b>
            <p>{row.centers===1?"1 centro":row.centers+" centri"}</p></div>
        </article>)}</section>:<div className="tc-grid">{visible.map(item=><Venue item={item} save={save} admin={admin} key={item.id} open={open}/>)}</div>}
        {!visible.length&&operatorOnly&&<p>Nessuna agenda disponibile.</p>}
        {!visible.length&&!operatorOnly&&(!invitations.length||items.length>0)&&<div className="tc-card tc-empty">
          <Icon name={items.length||showingUsers?"search":"court"} size={34}/>
          <h2>{!showingUsers&&!items.length?"Registra il tuo primo centro":"Nessun risultato"}</h2>
          <p>{!showingUsers&&!items.length?"Inserisci i campi e le tariffe per aprire la tua agenda. Potrai gestire più centri con lo stesso account.":"Prova a cambiare i filtri di ricerca."}</p>
          {!showingUsers&&!items.length&&<button className="tc-button" onClick={()=>open("apply")}>Registra un centro</button>}
        </div>}
      </>}
    </main>
    {action&&data&&!operatorOnly&&<ActionDialog action={action} close={close} save={save} reload={reload}/>}
  </div>;
}

function Practice({account}){
  const [items,setItems]=useState(null),[error,setError]=useState(""),[action,setAction]=useState(null);
  const [version,refresh]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    setError("");setItems(null);
    request(account.id,{type:"list",practice:true},controller.signal)
      .then(data=>{
        if(controller.signal.aborted)return;
        setItems(data.items);
        const url=new URL(location.href);
        const item=data.items.find(c=>c.id===url.searchParams.get("orari"));
        if(item){
          url.searchParams.delete("orari");history.replaceState(null,"",url);
          setAction({type:"calendar",item});
        }
      })
      .catch(e=>{if(!controller.signal.aborted)setError(e.message)});
    return ()=>controller.abort();
  },[account.id,version]);
  async function save(payload){
    const res=await request(account.id,{...payload,practice:true});
    if(res.review)return res;
    setAction(null);setNotice(payload.type==="practice.reset"?"Esempi ripristinati.":"Modifiche salvate solo nella demo.");
    refresh(n=>n+1);
    return res;
  }
  async function reset(item){
    if(busy||!window.confirm("Ripristinare gli esempi di "+item.name+"? Le modifiche di prova di questa sola sede verranno eliminate."))return;
    setBusy(true);setError("");setNotice("");
    try{await save({type:"practice.reset",id:item.id,revision:item.revision,confirm:true})}
    catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return <div className="tc tc-practice">
    <div className="tc-night">
      <header className="tc-wrap tc-spread">
        <a className="tc-mark" href="/area?vista=centri"><img src={brand.mark} width="36" alt=""/>{brand.name}</a>
        <a href="/area?vista=centri">Esci dalla demo</a>
      </header>
      <div className="tc-wrap tc-head">
        <span className="tc-kicker"><Icon name="shield"/>Demo privata · Solo direzione</span>
        <h1>{items?.[0]?.networkName||"Centri dimostrativi"}</h1>
        <p>Apri l’agenda o prova a prenotare come giocatore. I dati restano separati dai centri operativi.</p>
      </div>
    </div>
    <main className="tc-wrap">
      <p className="tc-note"><strong>Usa solo dati di fantasia.</strong> Tariffe, incassi e prenotazioni sono esempi. Nessun addebito, invio di messaggi o apertura dei cancelli.</p>
      {notice&&<p role="status" className="tc-success">{notice}</p>}
      {error&&<p role="alert">{error} <button className="tc-link" onClick={()=>refresh(n=>n+1)}>Ricarica</button></p>}
      {!items&&!error&&<p role="status">Apro le agende di prova…</p>}
      {!!items?.length&&<Portfolio key={version} uid={account.id} request={request} practice/>}
      {!!items?.length&&<Facilities uid={account.id} items={items} request={request} practice/>}
      {items?.length===0&&<p>Nessun centro di prova configurato.</p>}
      <div className="tc-grid">
        {items?.map(item=><article key={item.id} className="tc-card tc-stack">
          <div className="tc-spread"><span className="tc-state"><Icon name="shield" size={14}/> Privato</span>
            <small>{item.fields.length===1?"1 campo":item.fields.length+" campi"}</small></div>
          <div><h2>{item.name}</h2><p className="tc-location">{item.address} · {item.city}</p></div>
          <div>{item.fields.map(field=><div key={field.name} className="tc-demo-field"><strong>{field.name}</strong>
            <p>{field.sports.join(" · ")}</p></div>)}</div>
          <Campaigns key={item.revision} item={item} save={save} practice/>
          {item.hint&&<p className="tc-demo-hint">{item.hint}</p>}
          <div className="tc-stack tc-demo-main">
            <a className="tc-button" href={href("admin",item.id)+(item.demoDate?"&data="+item.demoDate:"")}><Icon name="calendar"/>Apri agenda{item.demoDate?" · "+item.demoDate.slice(5).split("-").reverse().join("/"):""}</a>
            <div className="tc-row"><a className="tc-button tc-secondary" href={href("book",item.id)}>Giocatore</a>
              <a className="tc-button tc-secondary" href={href("operatore",item.id)}>Operatore</a></div>
          </div>
          <details><summary>Impostazioni e altre prove</summary>
            <div className="tc-stack">
              <a className="tc-link" href={href("settings",item.id)}>Centro e punto di pagamento</a>
              <a className="tc-link" href={href("admin",item.id)+"&pannello=campi"}>Campi e tariffe</a>
              <button className="tc-link" onClick={()=>setAction({type:"calendar",item})}>Orari e chiusure</button>
              <button className="tc-link" onClick={()=>setAction({type:"entrance",item})}>Accesso e domotica</button>
              <a className="tc-link" href={href("servizi",item.id)+"&da=gestore"}>Corsi, QR e redditività</a>
              <a className="tc-link" href={href("import",item.id)}>Prova importazione CSV</a>
              <button className="tc-link tc-red" disabled={busy} onClick={()=>reset(item)}>Ripristina esempi</button>
            </div>
          </details>
        </article>)}
      </div>
    </main>
    {action&&<ActionDialog action={action} close={()=>setAction(null)} save={save} reload={()=>refresh(n=>n+1)}/>}
  </div>;
}
