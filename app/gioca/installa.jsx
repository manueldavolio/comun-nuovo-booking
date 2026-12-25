"use client";

import {useEffect,useState} from "react";
import {usePathname} from "next/navigation";
import {brand} from "./brand.mjs";

const dismissed="tapandplay:install:hide-until";
const standalone=()=>window.matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;

export default function Installa(){
  const path=usePathname();
  const [device,setDevice]=useState("");
  const [prompt,setPrompt]=useState(null);
  const [closed,setClosed]=useState(false);
  const [tips,setTips]=useState(false);
  useEffect(()=>{
    // La registrazione non attiva le notifiche e non chiede autorizzazioni.
    if(location.hostname!=="tapandplay.it"||!("serviceWorker" in navigator)||!window.isSecureContext)return;
    navigator.serviceWorker.register("/tap-sw.js",{scope:"/",updateViaCache:"none"}).catch(()=>{});
    if(standalone())return;
    try{if(Number(localStorage.getItem(dismissed))>Date.now())return}catch{}
    const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1;
    const android=/Android/.test(navigator.userAgent);
    if(ios||android)setDevice(ios?"ios":"android");
    function installable(event){
      // Lascia al browser la scelta sui dispositivi dove non mostriamo il banner.
      if(standalone())return;
      event.preventDefault();
      setPrompt(event);
      setTips(false);
    }
    function installed(){setClosed(true);setPrompt(null)}
    window.addEventListener("beforeinstallprompt",installable);
    window.addEventListener("appinstalled",installed);
    return ()=>{
      window.removeEventListener("beforeinstallprompt",installable);
      window.removeEventListener("appinstalled",installed);
    };
  },[]);
  function dismiss(){
    setClosed(true);
    try{localStorage.setItem(dismissed,String(Date.now()+7*86400000))}catch{}
  }
  async function install(){
    if(!prompt){setTips(!tips);return}
    const current=prompt;
    setPrompt(null);
    try{
      await current.prompt();
      if((await current.userChoice).outcome==="accepted")setClosed(true);
      else dismiss();
    }catch{setTips(true)}
  }
  if(!["/","/gioca"].includes(path)||closed||(!device&&!prompt&&!tips))return null;
  return <aside className="tp-install" aria-label="Installa Tap&Play">
    <div>
      <img src="/gioca/icon-180.png" alt="" width="34" height="34"/>
      <strong>{brand.name} sulla Home</strong>
      <button type="button" className="tp-install-primary" onClick={install}
        aria-expanded={prompt?undefined:tips} aria-controls={prompt?undefined:"tp-install-help"}>
        {tips?"Chiudi guida":"Installa"}
      </button>
      <button type="button" aria-label="Nascondi invito all’installazione" onClick={dismiss}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 6 12 12M6 18 18 6"/></svg>
      </button>
      <p id="tp-install-help" hidden={!tips}>
        {device==="ios"?"In Safari apri Condividi, scegli Aggiungi alla schermata Home e conferma con Aggiungi.":"Apri il menu del browser e seleziona Installa app o Aggiungi a schermata Home, se disponibile."}
      </p>
    </div>
  </aside>;
}
