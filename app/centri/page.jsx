"use client";
import { useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';

let auth;
function accounts() {
  const url=process.env.NEXT_PUBLIC_CENTRI_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_CENTRI_SUPABASE_KEY;
  if (!url || !key) return null;
  if (!auth) auth=createClient(url,key,{auth:{storageKey:'campiaperti-centri-session'}}).auth;
  return {
    token:async()=> (await auth.getSession()).data.session?.access_token || "",
    sign:async(create,{email,password,name})=>{
      const {data,error}=create
        ?await auth.signUp({email,password,options:{data:{name:name?.trim()},emailRedirectTo:location.origin+"/centri/apri"}})
        :await auth.signInWithPassword({email,password});
      if(error)throw new Error(create?"Registrazione non riuscita. Verifica email e password.":"Verifica i dati di accesso e la conferma via email.");
      return !data.session;
    },
    logout:async()=>auth.signOut({scope:"local"})
  };
}

export default function Courts(){
  useEffect(()=>{
    window.courtsAuth=accounts();
    if(!window.courtsAuth){
      document.querySelector("#courts main").textContent="Campi Aperti · Questa anteprima richiede la configurazione dell’archivio multicentro.";
      return;
    }
    const tag=document.createElement("script");tag.type="module";tag.src="/centri/index.mjs";
    tag.onload=()=>window.dispatchEvent(new Event('start-centri'));document.head.appendChild(tag);
    return ()=>{delete window.courtsAuth;tag.remove();window.dispatchEvent(new Event('stop-centri'))};
  },[]);
  return <>
    <link rel="manifest" href="/centri/app.webmanifest"/>
    <link rel="apple-touch-icon" sizes="180x180" href="/centri/icon-180.png"/>
    <link rel="icon" type="image/svg+xml" href="/centri/mark.svg"/>
    <meta name="theme-color" content="#0962ea"/>
    <meta name="apple-mobile-web-app-title" content="Campi Aperti"/>
    <meta name="mobile-web-app-capable" content="yes"/>
    <link rel="stylesheet" href="/centri/base.css"/>
    <link rel="stylesheet" href="/centri/admin.css"/>
    <link rel="stylesheet" href="/centri/games.css"/>
    <link rel="stylesheet" href="/centri/team.css"/>
    <link rel="stylesheet" href="/centri/manage.css"/>
    <link rel="stylesheet" href="/centri/network.css"/>
    <link rel="stylesheet" href="/centri/onboard.css"/>
    <link rel="stylesheet" href="/centri/food.css"/>
    <link rel="stylesheet" href="/centri/studio.css"/>
    <link rel="stylesheet" href="/centri/finance.css"/>
    <div id="courts"><main style={{padding:32}}>Caricamento dei campi…</main></div>
  </>
}
