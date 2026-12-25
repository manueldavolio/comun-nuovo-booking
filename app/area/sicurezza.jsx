"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {logout} from "../gioca/account";
import {brand} from "../gioca/brand.mjs";
import "./sicurezza.css";

const gateway="/api/portale/sicurezza";
const pair="/accedi?modo=gestore&sicurezza=1&vista=centri";
const dates=new Intl.DateTimeFormat("it-IT",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Rome"});
const when=t=>t&&Number.isFinite(Date.parse(t))?dates.format(new Date(t)):"Orario non disponibile";
const count=(n,singular,plural)=>Number.isSafeInteger(n)?n.toLocaleString("it-IT")+" "+(n===1?singular:plural):"";
const roles={admin:"Direzione",manager:"Responsabile",owner:"Titolare",player:"Giocatore",operator:"Operatore",staff:"Staff",desk:"Banco",legacy:"Gestionale storico"};
const signals={
  attempts:"Tentativi di accesso ripetuti",throttle:"Limite di richieste raggiunto",backup:"Copia di sicurezza da verificare",
  privileged:"Accesso con privilegi di gestione",revocation:"Sessione revocata"
};
const events={
  "area.contact":"Consultazione telefono al banco","support.prepare":"Verifica cancellazione","support.refuse":"Richiesta respinta","support.confirmErasure":"Attestazione della cancellazione",
  login:"Accesso",logout:"Uscita",confirm:"Verifica dell’account",send:"Invio del codice email",
  "mfa.send":"Codice di gestione via email","mfa.later":"Accesso temporaneo con codice email","mfa.enroll":"Configurazione dell’app",
  "mfa.verify":"Verifica dell’app","mfa.required":"Richiesta del secondo fattore",
  "area.book":"Nuova prenotazione","area.move":"Spostamento prenotazione","area.pay":"Registrazione pagamento",
  "area.cancel":"Disdetta","area.delete":"Eliminazione","area.restore":"Ripristino","area.get":"Consultazione agenda",
  "area.day":"Agenda operatore","area.list":"Centri disponibili","area.settings":"Configurazione centro",
  "area.bookingApply":"Importazione prenotazioni","area.bookingPreview":"Anteprima importazione",
  "area.noShow":"Aggiornamento assenza","area.cancellationPolicy":"Regole di disdetta",
  "directory.operator.add":"Aggiunta operatore","directory.operator.remove":"Revoca operatore",
  "directory.operator.accept":"Invito accettato","directory.operator.decline":"Invito rifiutato",
  "directory.desk.rotate":"Nuova password al banco","directory.desk.disable":"Disattivazione banco",
  "directory.list":"Consultazione centri","directory.apply":"Candidatura centro","directory.approved":"Approvazione centro",
  "directory.rejected":"Rifiuto centro","directory.suspended":"Sospensione centro","directory.calendar":"Modifica orari",
  "directory.commission":"Modifica commissione","support.list":"Consultazione richieste","support.review":"Presa in carico",
  "support.create":"Nuova richiesta","support.withdraw":"Ritiro richiesta","support.resolved":"Chiusura richiesta",
  "security.overview":"Consultazione sicurezza","security.dismiss":"Avviso letto","security.revoke":"Revoca sessione",
  "security.revokeOthers":"Revoca altre sessioni personali","push.on":"Attivazione notifiche","push.off":"Disattivazione notifiche",
  "push.test":"Prova notifiche","legacy.login":"Accesso gestionale storico","legacy.logout":"Uscita gestionale storico"
};
const label=(map,key,other)=>Object.hasOwn(map,key)?map[key]:other;
const alertTitle=kind=>label(signals,kind,"Avviso di sicurezza");
const dateOrder=key=>(a,b)=>(Date.parse(b[key])||0)-(Date.parse(a[key])||0);

async function call(profile,body,signal){
  const res=await fetch(gateway,{method:"POST",cache:"no-store",credentials:"same-origin",signal,
    headers:{"Content-Type":"application/json","X-Tap-Profile":profile},body:JSON.stringify(body)});
  if(res.status===401||res.status===403)throw Object.assign(Error(),{login:true});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data||data.error||body.type!=="overview"&&data.ok!==true)
    throw Error("Operazione non confermata. Aggiorna il pannello per verificare lo stato.");
  return data;
}

function Backup({name,at,total,status}){
  const result=at?status:"waiting";
  const labels={verified:"Verificata",waiting:"In attesa",failed:"Da controllare",running:"In corso"};
  return <div className="ts-copy">
    <div className="tc-spread"><h3>{name}</h3>
      <span className={"tc-state "+(result==="verified"?"live":result==="failed"?"rejected":"pending")}>
        {label(labels,result,"In attesa")}</span></div>
    <p>{at?when(at):status==="failed"?"Ultimo tentativo non riuscito":status==="running"?"Copia in corso":"Nessuna data disponibile"}</p>
    {at&&Number.isSafeInteger(total)&&<small>{count(total,"prenotazione","prenotazioni")}</small>}
  </div>;
}

function Confirm({action,onClose,onConfirm,busy}){
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const {type,row}=action;
  const one=type==="revoke",read=type==="dismiss";
  return <dialog className="tc-panel ts-confirm" ref={ref} aria-labelledby="ts-confirm-title"
    onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>
    <h2 id="ts-confirm-title">{one?"Disconnettere il dispositivo?":read?"Segnare l’avviso come letto?":"Disconnettere le tue altre sessioni?"}</h2>
    {one?<><p><strong>{row.actor}</strong> · {row.device}</p>
      <p>Per tornare sul portale da questo dispositivo servirà un nuovo accesso.</p></>:
      read?<p>{alertTitle(row.kind)} · {when(row.at)}. L’avviso resterà nello storico.</p>:
      <p>Resterai connesso qui. La revoca riguarda soltanto le altre sessioni del tuo account di direzione.</p>}
    <div className="tc-row">
      <button className="tc-button tc-secondary" disabled={busy} onClick={onClose}>Annulla</button>
      <button className={"tc-button"+(!read?" tc-danger":"")} disabled={busy} onClick={onConfirm}>
        {busy?"Attendi…":read?"Segna come letto":"Conferma disconnessione"}</button>
    </div>
  </dialog>;
}

function Activity({items,Icon}){
  const [filter,setFilter]=useState("all");
  const [size,setSize]=useState(12);
  const recent=[...items].sort(dateOrder("at")).filter(row=>{
    if(filter==="failed")return !row.success;
    if(filter==="access")return /^(login|logout|confirm|send|mfa\.|legacy\.login|legacy\.logout)/.test(row.event);
    return true;
  });
  return <section className="tc-card ts-activity">
    <div className="tc-spread">
      <h2><Icon name="history" size={22}/>Registro attività</h2>
      <select aria-label="Filtra il registro" value={filter} onChange={e=>{setFilter(e.target.value);setSize(12)}}>
        <option value="all">Tutte le attività</option>
        <option value="access">Accessi e verifiche</option>
        <option value="failed">Tentativi non riusciti</option>
      </select>
    </div>
    {!recent.length&&<p>Nessun evento da mostrare.</p>}
    {recent.slice(0,size).map(row=><article key={row.id} className="ts-event ts-line">
      <div><b>{label(events,row.event,"Operazione sul portale")}</b>
        <small>{when(row.at)}</small></div>
      <div><strong>{row.actor||"Accesso non identificato"}</strong>
        <small>{[row.device,row.center].filter(Boolean).join(" · ")}</small></div>
      <span className={"tc-state "+(row.success?"live":"rejected")}>{row.success?"Riuscito":"Non riuscito"}</span>
    </article>)}
    {recent.length>size&&<button className="tc-link" onClick={()=>setSize(n=>n+12)}>Mostra altri eventi</button>}
  </section>;
}

export default function Security({account,Icon}){
  const [data,setData]=useState(null),[busy,setBusy]=useState(true),[action,setAction]=useState(null);
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[auth,setAuth]=useState(false);
  const active=useRef(null);
  const load=useCallback(async change=>{
    if(active.current||account.role!=="admin"||account.desk)return;
    const controller=new AbortController();
    active.current=controller;
    const timer=setTimeout(()=>controller.abort(),20000);
    setError("");setNotice("");setBusy(true);
    let completed=false;
    try{
      if(change){
        const {row,type}=change;
        if(type==="revoke"&&row.current)return;
        await call(account.id,{type,...(row?{id:row.id}:{})},controller.signal);
        completed=true;
      }
      const result=await call(account.id,{type:"overview"},controller.signal);
      if(!Array.isArray(result.sessions)||!Array.isArray(result.events)||!Array.isArray(result.alerts)||!result.backup)
        throw Error("Dati incompleti.");
      if(active.current!==controller)return;
      setData(result);setAuth(false);
      if(change)setNotice(change.type==="dismiss"?"Avviso letto.":change.type==="revoke"?"Sessione revocata.":"Altre sessioni personali revocate.");
    }catch(err){
      if(active.current!==controller)return;
      setData(null);
      setAuth(!!err.login);
      if(!err.login)setError(completed?"Operazione confermata. Aggiorna il pannello per vedere i nuovi dati.":
        change?"Esito da verificare. Aggiorna prima di riprovare.":"Non riesco a caricare i dati di sicurezza. Riprova tra poco.");
    }finally{
      clearTimeout(timer);
      if(active.current===controller){
        active.current=null;setBusy(false);setAction(null);
      }
    }
  },[account.id,account.role,account.desk]);
  useEffect(()=>{
    load();
    return ()=>{active.current?.abort();active.current=null};
  },[load]);
  if(account.role!=="admin"||account.desk)return null;
  const backup=data?.backup;
  const alerts=[...(data?.alerts||[])].sort(dateOrder("at"));
  const unread=alerts.filter(x=>!x.read),read=alerts.filter(x=>x.read);
  const sessions=[...(data?.sessions||[])].sort((a,b)=>Number(!!b.current)-Number(!!a.current)||dateOrder("lastSeen")(a,b));
  return <div className="tc ts">
    <div className="tc-night">
      <header className="tc-wrap tc-spread">
        <a href="/" className="tc-mark" aria-label="Tap&Play home"><img src={brand.mark} width="36" alt=""/><span>{brand.name}</span></a>
        <nav className="tc-row"><a href="/area?vista=centri"><Icon name="chevronLeft"/>Direzione</a>
          <button onClick={()=>logout().catch(()=>setError("Uscita non riuscita. Riprova."))}>Esci</button></nav>
      </header>
      <div className="tc-wrap tc-head tc-spread">
        <div><span className="tc-kicker"><Icon name="shield"/>Direzione Tap&amp;Play</span><h1>Sicurezza</h1></div>
        <button className="tc-button tc-lime" disabled={busy} onClick={()=>load()}><Icon name="refresh"/>{busy?"Attendi…":"Aggiorna"}</button>
      </div>
    </div>
    <main className="tc-wrap" aria-busy={busy}>
      {notice&&<p role="status" className="tc-success">{notice}</p>}
      {error&&<p role="alert">{error}</p>}
      {busy&&!data&&<p role="status">Verifica dell’accesso e caricamento dei dati…</p>}
      {auth&&<section className="tc-card tc-stack ts-pair">
        <h2><Icon name="shield" size={22}/>Verifica la tua identità</h2>
        <p>Per consultare la sicurezza accedi come Super Admin e conferma con l’app di autenticazione. Se è la prima volta, abbinala al tuo account.</p>
        <a className="tc-button" href={pair}>Accedi e verifica l’app</a>
      </section>}
      {data&&<>
        {account.mfaPending&&<a className="tc-link" href={pair}>Configura l’app di autenticazione</a>}
        <div className="ts-summary">
          <section className="tc-card">
            <div className="tc-spread"><h2><Icon name="bell" size={22}/>Avvisi</h2>
              <span className={"tc-state "+(unread.length?"pending":"live")}>{count(unread.length,"nuovo","nuovi")}</span></div>
            {!unread.length&&<p>Nessun avviso da leggere.</p>}
            {unread.map(row=><article className="ts-line ts-alert" key={row.id}>
              <div><strong>{alertTitle(row.kind)}</strong><small>{when(row.at)}</small></div>
              <button className="tc-link" disabled={busy} onClick={()=>setAction({type:"dismiss",row})}>Segna come letto</button>
            </article>)}
            {!!read.length&&<details><summary>Avvisi letti ({read.length})</summary>
              {read.map(row=><p key={row.id}>{alertTitle(row.kind)} · {when(row.at)}</p>)}</details>}
            <p className="ts-push">{count(data.pushCount,"dispositivo con notifiche attive","dispositivi con notifiche attive")}</p>
          </section>
          <section className="tc-card">
            <h2><Icon name="history" size={22}/>Copie di sicurezza</h2>
            <Backup name="Agenda interna" status={!backup.internalAt?"waiting":backup.internalOk?"verified":"failed"} at={backup.internalAt} total={backup.bookings}/>
            <Backup name="Copia esterna" status={backup.externalStatus} at={backup.externalAt} total={backup.externalBookings}/>
          </section>
        </div>
        <section className="tc-card ts-sessions">
          <div className="tc-spread">
            <h2><Icon name="users" size={22}/>Sessioni attive ({sessions.length})</h2>
            <button className="tc-button tc-secondary" disabled={busy} onClick={()=>setAction({type:"revokeOthers"})}>Disconnetti le mie altre sessioni</button>
          </div>
          <p>Sessioni rilevate negli ultimi 30 giorni. Tutti gli orari sono italiani.</p>
          {!sessions.length&&<p>Nessuna sessione rilevata.</p>}
          {sessions.map(row=><article className="ts-line ts-session" key={row.id}>
            <div><strong>{row.actor||"Utente Tap&Play"}</strong><small>{label(roles,row.role,"Portale")} · {row.device||"Dispositivo"}</small></div>
            <div><span>Ultima attività · {when(row.lastSeen)}</span><small>Accesso · {when(row.createdAt)}</small></div>
            {row.current?<span className="tc-state live">Questa sessione</span>:
              <button className="tc-link tc-red" disabled={busy} onClick={()=>setAction({type:"revoke",row})}>Disconnetti</button>}
          </article>)}
        </section>
        <Activity items={data.events} Icon={Icon}/>
      </>}
      {action&&<Confirm action={action} onClose={()=>setAction(null)} onConfirm={()=>load(action)} busy={busy}/>}
    </main>
  </div>;
}
