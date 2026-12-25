"use client";
import {useEffect,useState} from "react";
import {createClient} from "@supabase/supabase-js";
import {calendar} from "./calendar";
import {makeQR,scanQR} from "../qr";
import {pushDevice} from "./device";
import "./area.css";

const styles=["base","admin","spazi","club","passaporto","servizi","analisi","richieste","scopri","stasera","sfide","lastminute","games","team","manage","network","onboard","food","studio","finance","sport","academy","community"];
let auth;
function accounts(){
  if(!auth)auth=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {auth:{storageKey:"tapplay-anteprima",flowType:"pkce",detectSessionInUrl:true}}).auth;
  return auth;
}
function Courts({user}){
  useEffect(()=>{
    const token=async()=>(await accounts().getSession()).data.session?.access_token||"";
    const logout=async()=>{
      await pushDevice(false,token).catch(()=>{});
      await accounts().signOut({scope:"local"});
      localStorage.removeItem("tp-venue");
      location.replace("/gioca/area");
    };
    window.courtsAuth={single:false,token,calendar,makeQR,scanQR,logout,device:enabled=>pushDevice(enabled,token)};
    const script=document.createElement("script");script.type="module";script.src="/centri/index.mjs";
    script.onload=()=>window.dispatchEvent(new Event("start-centri"));
    script.onerror=()=>{const main=document.querySelector("#courts main");if(main)main.textContent="Ricarica la pagina per aprire il calendario."};
    document.head.appendChild(script);
    const {data}=accounts().onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||session&&session.user.id!==user.id)location.replace("/gioca/area");
    });
    return ()=>{data.subscription.unsubscribe();script.onload=script.onerror=null;script.remove();window.dispatchEvent(new Event("stop-centri"));delete window.courtsAuth};
  },[user]);
  return <>
    {styles.map(s=><link key={s} rel="stylesheet" href={"/centri/"+s+".css"}/>)}
    <div className="tp-band"><a href="/gioca">‹ Tap&amp;Play</a> <span>Centri di prova</span>
      <button onClick={()=>window.courtsAuth?.logout()}>Esci</button></div>
    <div id="courts"><main role="status" style={{padding:30}}>Apro la tua area…</main></div>
  </>;
}

export default function Access(){
  const [user,set]=useState(null), [mode,change]=useState("login"),[message,tell]=useState(""),[busy,wait]=useState(true);
  useEffect(()=>{
    let live=true;
    async function init(){
      try{
        const {data:{session}}=await accounts().getSession();
        if(live&&session?.user?.email_confirmed_at){
          if(new URLSearchParams(location.search).has("recupero"))change("password");
          else set(session.user);
        }
      }catch{if(live)tell("Accesso momentaneamente non disponibile. Riprova tra poco.")}
      finally{if(live)wait(false)}
    }
    init();return ()=>{live=false};
  },[]);
  const signup=mode==="signup",reset=mode==="reset",renew=mode==="password";
  function switchTo(value){tell("");change(value)}
  async function submit(event){
    event.preventDefault();if(busy)return;
    const values=Object.fromEntries(new FormData(event.currentTarget)),email=values.email?.trim(),password=values.password;
    wait(true);tell("");
    try{
      const api=accounts(),url=location.origin+"/gioca/area";
      const result=signup?await api.signUp({email,password,options:{data:{name:values.name.trim()},emailRedirectTo:url}}):
        reset?await api.resetPasswordForEmail(email,{redirectTo:url+"?recupero=1"}):
        renew?await api.updateUser({password}):await api.signInWithPassword({email,password});
      if(result.error)throw result.error;
      if(reset){change("login");tell("Se l’indirizzo è registrato riceverai un link per cambiare la password.");return}
      if(renew){location.replace(url);return}
      if(!result.data.session||!result.data.user?.email_confirmed_at){
        change("login");tell("Conferma l’indirizzo dal messaggio ricevuto, poi torna qui e accedi.");return;
      }
      set(result.data.user);
    }catch(error){
      tell(error.status===429?"Troppe richieste. Attendi prima di riprovare.":signup?"Registrazione non riuscita. Controlla l’indirizzo e usa almeno 10 caratteri per la password.":reset||renew?"Impossibile completare il recupero. Riprova tra poco.":"Verifica l’email, la password e la conferma dell’indirizzo.");
    }finally{wait(false)}
  }
  if(user)return <Courts user={user}/>;
  return <main className="tp-area">
    <a className="tp-word" href="/gioca"><img src="/portale/simbolo.svg" alt="" width="34"/>Tap&amp;Play</a>
    <h1>{signup?"Crea il tuo account":reset?"Recupera l’accesso":renew?"Imposta la password":"La tua area"}</h1>
    <p>Un account per tutti i centri di prova. Le prenotazioni reali di Comun Nuovo restano sul <a href="https://prenotazionicomunnuovo.vercel.app/centri/apri?vista=mine">sito del centro</a>.</p>
    <form onSubmit={submit}>
      {signup&&<label>Nome e cognome<input required name="name" autoComplete="name" maxLength={70}/></label>}
      {!renew&&<label>Email<input name="email" type="email" autoComplete="email" required maxLength={254}/></label>}
      {!reset&&<label>{renew?"Nuova password":"Password"}<input name="password" type="password" autoComplete={signup||renew?"new-password":"current-password"} minLength={signup||renew?10:1} required/>{(signup||renew)&&<small>Almeno 10 caratteri</small>}</label>}
      {message&&<p role="status">{message}</p>}
      <button disabled={busy}>{signup?"Registrati":reset?"Richiedi il link":renew?"Salva la password":"Accedi"}</button>
      {!renew&&<button type="button" className="alt" onClick={()=>switchTo(mode==="login"?"signup":"login")}>{mode==="login"?"Crea account":"Torna all’accesso"}</button>}
      {mode==="login"&&<button type="button" className="plain" onClick={()=>switchTo("reset")}>Password dimenticata?</button>}
    </form>
    <a href="/gioca/prova">Prova senza registrarti →</a>
  </main>
}
