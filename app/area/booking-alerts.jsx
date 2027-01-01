"use client";
import {useEffect,useRef,useState} from "react";
import {testPush} from "../../public/centri/tap-push.mjs";
import {inspectAlerts,enableAlerts} from "./booking-alerts.mjs";
import "./booking-alerts.css";

export default function BookingAlerts({uid,scope,show,onChange,onClose}){
  const [device,setDevice]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [hidden,setHidden]=useState(false);
  const mounted=useRef(false);
  const key="tap-alerts-later:"+uid+":"+scope;
  const staff=scope==="staff";
  useEffect(()=>{
    let live=true;
    mounted.current=true;
    let later=false;
    try{later=!show&&sessionStorage.getItem(key)==="1"}catch{}
    async function check(){
      try{
        const d=await inspectAlerts(uid,scope);
        if(!live||later||(!show&&d.ready))return;
        setDevice(d);
      }catch{
        if(live&&!later)setDevice({failed:true});
      }
    }
    void check();
    return ()=>{live=false;mounted.current=false};
  },[uid,scope,show,key]);

  if(hidden||!device)return null;
  const active=()=>mounted.current;
  function close(){
    if(!device.ready)try{sessionStorage.setItem(key,"1")}catch{}
    setHidden(true);
    onClose?.();
  }
  async function activate(){
    if(busy)return;
    setBusy(true);
    setMessage("");
    try{
      if(device.failed){
        setDevice(await inspectAlerts(uid,scope));
      }else if(device.ready){
        await testPush(uid,device);
        if(active())setMessage("Prova inviata. Controlla le notifiche su questo dispositivo.");
      }else{
        const next=await enableAlerts(uid,scope,device,active);
        if(!active()||!next)return;
        if(next.declined){
          setDevice(await inspectAlerts(uid,scope));
          setMessage("Permesso non concesso. Le preferenze restano invariate.");
        }else{setDevice(next);onChange?.()}
      }
    }catch(error){
      if(active()){
        setDevice({failed:true});
        setMessage(error?.name==="Error"?error.message:"Controlla la connessione e i permessi del browser.");
      }
    }finally{if(active())setBusy(false)}
  }
  const title=device.ready?"Notifiche attive su questo dispositivo":device.bellOnly?"Avvisi attivi nella campanella":
    staff?"Avvisami quando prenotano":"Avvisami sulle mie prenotazioni";
  const desc=device.failed?"Non riesco a verificare le notifiche.":device.bellOnly?"Puoi gestirli dalla campanella della tua area.":
    device.ready?"Puoi inviare una prova solo a questo dispositivo.":
    device.available?(staff?"Ricevi avvisi per nuove prenotazioni, modifiche e disdette dei centri che gestisci.":"Ricevi conferme, modifiche e promemoria anche a sito chiuso.")+
      " Se esci, dovrai riattivarli.":device.hint;
  const action=device.failed?"Riprova":device.ready?"Invia una prova":device.available?"Attiva notifiche":"Attiva solo in campanella";
  return <aside className="tap-booking-alerts" aria-label="Notifiche di prenotazione">
    <div>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" aria-hidden="true">
        <path d="M5 10a7 7 0 0 1 14 0v3l2 4H3l2-4zM10 20a2.3 2.3 0 0 0 4 0"/>
      </svg>
      <div role="status"><strong>{title}</strong><p>{desc}</p>{message&&<p className="tba-info">{message}</p>}</div>
      <div className="tba-buttons">
        {!device.bellOnly&&<button type="button" disabled={busy} onClick={activate}>{busy?"Attendi…":action}</button>}
        <button type="button" disabled={busy} onClick={close}>{device.ready||device.bellOnly||device.failed?"Chiudi":"Non ora"}</button>
      </div>
    </div>
  </aside>;
}
