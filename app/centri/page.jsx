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
    logout:async()=>{
      const {error}=await auth.signOut({scope:"local"});
      if(error)throw new Error("Impossibile uscire dall’account. Riprova.");
    }
  };
}

function portalSession() {
  const staff=location.pathname.startsWith('/admin/') || location.pathname==='/centri/gestore';
  const account=staff?null:accounts();
  return {
    single:true,staff,
    token:account?.token || (async()=>""),
    sign:account?.sign,
    signOutAccount:account?.logout,
    logout:async()=>{
      const response=await fetch(staff?'/api/admin/logout':'/api/centri/esci',{
        method:'POST',credentials:'same-origin',cache:'no-store'
      });
      if(!response.ok){
        throw new Error('Impossibile chiudere la sessione. Riprova.');
      }
      if(account)await account.logout();
    }
  };
}

export default function Courts(){
  useEffect(()=>{
    window.courtsAuth=portalSession();
    const tag=document.createElement("script");tag.type="module";tag.src="/centri/index.mjs";
    tag.onload=()=>window.dispatchEvent(new Event('start-centri'));
    tag.onerror=()=>{
      const main=document.querySelector('#courts main');
      if(main)main.textContent='Campi Aperti non è disponibile. Controlla la connessione e ricarica la pagina.';
    };
    document.head.appendChild(tag);
    return ()=>{
      tag.onload=tag.onerror=null;tag.remove();
      window.dispatchEvent(new Event('stop-centri'));
      delete window.courtsAuth;
    };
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
    <link rel="stylesheet" href="/centri/community.css"/>
    <link rel="stylesheet" href="/centri/sport.css"/>
    <link rel="stylesheet" href="/centri/academy.css"/>
    <div id="courts" data-single=""><main style={{padding:32}} role="status">Caricamento dei campi…</main></div>
  </>
}
