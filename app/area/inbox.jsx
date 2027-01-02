"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {renewPush} from "../../public/centri/tap-push.mjs";
import BookingAlerts from "./booking-alerts.jsx";
import {preferences} from "./booking-alerts.mjs";
import {dayLabel,destination,heading,receivedAt,selectRows} from "./inbox.mjs";
import "./inbox.css";

const filters=[["all","Tutte"],["unread","Da leggere"],["new","Prenotazioni"],["changes","Modifiche e disdette"],["reminder","Promemoria"]];
function useNotifications(uid,scope){
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const pending=useRef(null);
  const load=useCallback(async (action={type:"alerts.get"})=>{
    if(pending.current)return;
    const controller=new AbortController();
    pending.current=controller;
    const timer=setTimeout(()=>controller.abort(),15000);
    try{
      const latest=await preferences(uid,scope,{...action,history:true},controller.signal);
      if(pending.current!==controller)return;
      setData(latest);
      setError("");
      return true;
    }catch(err){
      if(pending.current!==controller)return;
      // Do not keep private rows on screen following an access change.
      if([401,403].includes(err.status)){
        setData(null);
        setError("Accesso da verificare. Riapri la tua area.");
        return;
      }
      setError(err.status===409?"Elenco aggiornato altrove. Aggiorna e riprova.":"Non riesco ad aggiornare gli avvisi. Riprova.");
    }finally{
      clearTimeout(timer);
      if(pending.current===controller)pending.current=null;
    }
  },[uid,scope]);
  useEffect(()=>{
    function refresh(){if(!document.hidden)void load()}
    refresh();
    const timer=setInterval(refresh,45000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
      pending.current?.abort();
      pending.current=null;
    };
  },[load]);
  async function mark(items){
    if(saving||!data)return;
    pending.current?.abort();
    pending.current=null;
    setSaving(true);
    try{return await load({type:"alerts.read",version:data.revision,ids:items.map(x=>x.id)})}
    finally{setSaving(false)}
  }
  return {data,error,load,mark,saving};
}

export function InboxLink({uid}){
  const {data}=useNotifications(uid,"staff");
  const unread=data?.items.filter(n=>!n.read).length;
  return <a className="tc-button ts-security-link" href="/area?vista=centri&pannello=avvisi">
    Notifiche{!!unread&&<span className="tp-inbox-badge" aria-label={unread+" da leggere"}>{unread}</span>}
  </a>;
}

export function Notice({item,selected,mark,saving}){
  const {slot,kind,changed}=item;
  const target=destination(item);
  const showOriginal=!slot||changed&&item.category!=="staff"||!["new","update","confirmation","cancel","restore","move","reminder"].includes(kind);
  const status=slot?.status==="cancelled"?"Annullata":slot?.closed?"Centro chiuso":"Confermata";
  return <li className={"ti-row"+(selected?" ti-selected":"")+(!item.read?" ti-unread":"")}>
    <div className="ti-meta">
      <span>{selected?"Avviso aperto":item.category==="staff"?"Gestione centro":item.category==="games"?"Partite":"Personale"}</span>
      <time dateTime={item.at}>{receivedAt(item.at)}</time>
    </div>
    <div className="ti-title">
      <h2>{heading(item)}</h2>{!item.read&&<span className="ti-dot">Da leggere</span>}
    </div>
    <p>{item.center}</p>
    {showOriginal&&<p className="ti-text">{item.text}</p>}
    {slot&&<div className="ti-slot">
      {changed&&<small>Situazione aggiornata</small>}
      <strong>{slot.court}{slot.sport?" · "+slot.sport:""}</strong>
      <span>{dayLabel(slot.date)}</span>
      <div><b>{slot.start}–{slot.end}</b>
        <span className={status==="Confermata"?"ti-ok":"ti-warn"}>{status}</span>
      </div>
    </div>}
    <div className="ti-actions">
      {target&&<a href={target.href} onClick={async e=>{
        if(item.read||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||saving)return;
        e.preventDefault();
        if(await mark([item]))location.assign(target.href);
      }}>{target.label}<span aria-hidden="true"> →</span></a>}
      {!item.read&&<button disabled={saving} onClick={()=>mark([item])}>Segna come letto</button>}
    </div>
  </li>;
}

export default function Inbox({uid,scope,focus,managed}){
  const {data,error,load,mark,saving}=useNotifications(uid,scope);
  const [mode,setMode]=useState("all");
  const [limit,setLimit]=useState(15);
  const [settings,setSettings]=useState(false);
  const staff=scope==="staff";
  const items=data?.items||[];
  const unread=items.filter(n=>!n.read);
  const rows=selectRows(items,mode,focus);
  const missing=data&&focus&&!items.some(n=>n.tag===focus);
  useEffect(()=>{
    document.title="Centro notifiche · Tap&Play";
    void renewPush(uid).catch(()=>{});
  },[uid]);
  return <div className="tp-inbox">
    <header>
      <div className="ti-wrap">
        <nav>
          <a href={staff?"/area?vista=centri":"/area?vista=mine"}>← {staff?"Gestione centri":"Le mie prenotazioni"}</a>
          <button aria-expanded={settings} onClick={()=>setSettings(!settings)}>Dispositivo</button>
        </nav>
        <h1>Centro notifiche</h1>
        {managed&&<div className="ti-switch">
          <a aria-current={staff?"page":undefined} href="/area?vista=centri&pannello=avvisi">Centri gestiti</a>
          <a aria-current={!staff?"page":undefined} href="/area?vista=mine&pannello=avvisi">Personali</a>
        </div>}
        <div className="ti-meta">
          <span role="status">{data?(unread.length?unread.length+" da leggere":"Tutto letto"):error?"Elenco non disponibile":"Carico gli avvisi…"}</span>
          <button disabled={saving} onClick={()=>load()}>Aggiorna</button>
        </div>
      </div>
    </header>
    {!staff&&data&&<details className="ti-wrap ti-promos"><summary>Inviti dei centri · {data.prefs.promoSince?"attivi":"disattivati"}</summary>
      <p>Acconsento a ricevere qui inviti personalizzati dai centri in cui ho prenotato. Tap&amp;Play usa le date delle mie prenotazioni per propormi di tornare dopo 30 giorni o di giocare ancora se frequento spesso il centro. Posso revocare il consenso in qualsiasi momento. Nessuna email o notifica sul telefono.</p>
      <button disabled={saving} onClick={()=>load({type:"alerts.promos",version:data.revision,enabled:!data.prefs.promoSince})}>{data.prefs.promoSince?"Revoca consenso":"Acconsento e attivo"}</button>
    </details>}
    {settings&&<BookingAlerts uid={uid} scope={scope} show onChange={()=>load()} onClose={()=>setSettings(false)}/>}
    <main className="ti-wrap">
      {error&&<p className="ti-error" role="alert">{error} <button disabled={saving} onClick={()=>load()}>Riprova</button></p>}
      {missing&&<p className="ti-info" role="status">Questo avviso non è più disponibile per il profilo attuale. Qui trovi gli ultimi aggiornamenti.</p>}
      {data&&<>
        <div className="ti-filters" role="group" aria-label="Filtra gli avvisi">
          {filters.map(([id,text])=><button key={id} aria-pressed={mode===id} onClick={()=>{setMode(id);setLimit(15)}}>{text}</button>)}
        </div>
        <div className="ti-meta ti-tools">
          <span>Ultimi 7 giorni · fino a 100 avvisi</span>
          {!!unread.length&&<button disabled={saving} onClick={()=>mark(unread)}>Segna tutti come letti</button>}
        </div>
        {rows.length?<ul>{rows.slice(0,limit).map(item=><Notice key={item.id} item={item} selected={focus===item.tag} mark={mark} saving={saving}/>)}</ul>:
          <p className="ti-info">{mode==="unread"?"Hai letto tutti gli avvisi.":mode==="all"?"Nessun avviso negli ultimi sette giorni.":"Nessun avviso per questo filtro."}</p>}
        {rows.length>limit&&<button className="ti-more" onClick={()=>setLimit(n=>n+15)}>Mostra altri avvisi</button>}
      </>}
    </main>
  </div>;
}
