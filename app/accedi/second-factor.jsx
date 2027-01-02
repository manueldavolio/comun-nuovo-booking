"use client";
import {useEffect,useRef,useState} from "react";
import {enter,factorStep,logout} from "../gioca/account";
import {brand} from "../gioca/brand.mjs";

const titles={
  mail:"Proteggi l’accesso",
  code:"Controlla la tua email",
  pair:"Abbina l’app",
  verify:"Conferma con l’app",
  recover:"Assistenza per l’accesso"
};
export default function SecondFactor({initial}){
  const [state,setState]=useState(initial);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const submitting=useRef(false),heading=useRef(null);
  const {step,existing}=state;
  const email=step==="code",pair=step==="pair";
  const method=step==="mail"?"send":email?"enroll":"verify";
  const label=step==="mail"?"Invia codice via email":email?existing?"Continua":"Configura l’app":pair?"Conferma abbinamento":"Verifica ed entra";
  useEffect(()=>{
    heading.current?.focus({preventScroll:true});
    const clear=()=>{
      // Remove the enrollment material before a navigation can cache this page.
      if(pair)setState({step:"mail"});
    };
    const restore=e=>{if(e.persisted)location.reload()};
    window.addEventListener("pagehide",clear);
    window.addEventListener("pageshow",restore);
    return ()=>{
      window.removeEventListener("pagehide",clear);
      window.removeEventListener("pageshow",restore);
    };
  },[step,pair]);
  async function submit(action,code){
    if(submitting.current)return;
    submitting.current=true;
    setBusy(true);setError("");
    try{
      if(action==="logout"||action==="switchOperator")return await logout(action==="switchOperator");
      const result=await factorStep(action,code);
      if(result?.mfa)setState(result.mfa);
      else enter(result);
    }catch(e){setError(e.message||"Riprova tra poco.")}
    finally{submitting.current=false;setBusy(false)}
  }
  return <div className="ta-mfa">
    <h1 id="ta-title" tabIndex={-1} ref={heading}>{titles[step]}</h1>
    {step==="mail"&&<p>Prima di entrare nella gestione conferma la tua identità. Invieremo un codice alla casella di sicurezza del tuo profilo.</p>}
    {email&&<p role="status">{state.securityMailbox?"Controlla la casella di sicurezza della direzione. ":""}Il codice di 8 cifre è valido per 5 minuti in questo browser. Non comunicarlo a nessuno.</p>}
    {pair&&<>
      <p>Apri la tua app di autenticazione, ad esempio Google Authenticator o Microsoft Authenticator. Aggiungi un account e inquadra il codice QR.</p>
      {state.qr&&<img className="ta-qr" width="216" height="216" alt="Codice QR per abbinare Tap&Play" src={state.qr}/>}
      <details open={!state.qr}>
        <summary>Stai usando lo stesso telefono?</summary>
        <p>Scegli l’inserimento manuale nell’app e usa questa chiave con la modalità basata sul tempo.</p>
        <code>{state.secret}</code>
      </details>
      <small>Tieni riservati il QR e la chiave. Completa l’abbinamento entro 10 minuti.</small>
    </>}
    {step==="verify"&&<p>Apri la tua app di autenticazione e inserisci il codice temporaneo di Tap&amp;Play.</p>}
    {step!=="recover"&&<form key={step} onSubmit={e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      submit(e.nativeEvent.submitter?.value==="later"?"later":method,data.get("code"));
    }} aria-busy={busy}>
      <fieldset disabled={busy}>
        {step!=="mail"&&<label>{email?"Codice email":"Codice dell’app"}
          <input name="code" type="text" inputMode="numeric" required autoComplete="one-time-code"
            pattern={email?"[0-9]{8}":"[0-9]{6}"} maxLength={email?8:6} placeholder={email?"8 cifre":"6 cifre"}/>
        </label>}
        {error&&<p role="alert">{error}</p>}
        <button className="ta-submit" type="submit">{busy?"Attendi…":label}</button>
        {email&&state.canDefer&&<>
          <button type="submit" value="later">Entra con il codice email per ora</button>
          <small>Accesso temporaneo per 12 ore. Per la sezione Sicurezza serve l’app di autenticazione.</small>
        </>}
        {email&&<button type="button" onClick={()=>submit("send")}>Invia un nuovo codice</button>}
        {pair&&<button type="button" onClick={()=>submit("send")}>Ricomincia dalla verifica email</button>}
      </fieldset>
    </form>}
    {["recover","verify"].includes(step)&&<details open={step==="recover"}>
      <summary>Hai perso l’accesso all’app?</summary>
      <p>Contatta la direzione a <a href={"mailto:"+brand.contact}>{brand.contact}</a> per la verifica dell’identità. Non inviare password, codici o QR. Il cambio password non rimuove il secondo fattore.</p>
    </details>}
    {step==="recover"&&error&&<p role="alert">{error}</p>}
    {(step==="mail"||step==="verify")&&<details>
      <summary>Devi aprire l’agenda al banco?</summary>
      <p>Questo profilo richiede la verifica. Usa le credenziali personali da operatore o quelle del bar.</p>
      <button type="button" disabled={busy} onClick={()=>submit("switchOperator")}>Esci e passa a Operatore</button>
    </details>}
    <button className="ta-exit" disabled={busy} type="button" onClick={()=>submit("logout")}>Esci</button>
  </div>;
}
