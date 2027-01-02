"use client";

import { useEffect, useRef, useState } from "react";
import { observeAccount, enter, signIn, sendCode, confirmCode, logout, operatorAgenda, operatorDestination } from "../gioca/account";
import { brand } from "../gioca/brand.mjs";
import SecondFactor from "./second-factor";
import "./accesso.css";

const headings = {
  giocatore: "Accedi",
  operatore: "Agenda operatore",
  gestore: "Accedi come gestore",
  registrati: "Crea il tuo account",
  recupero: "Recupera la password"
};

function Password({ create }) {
  const [visible, setVisible] = useState(false);
  return <div>
    <label htmlFor="tp-password">{create ? "Nuova password" : "Password"}</label>
    <div className="ta-password">
      <input id="tp-password" name="password" type={visible ? "text" : "password"} required
        autoComplete={create ? "new-password" : "current-password"}
        minLength={create ? 8 : undefined} maxLength={create ? 72 : undefined}
        aria-describedby={create ? "ta-length" : undefined}/>
      <button type="button" onClick={() => setVisible(!visible)}
        aria-label={visible ? "Nascondi password" : "Mostra password"}>{visible ? "Nascondi" : "Mostra"}</button>
    </div>
    {create && <small id="ta-length">Da 8 a 72 caratteri.</small>}
  </div>;
}

export default function Accesso() {
  const [account, setAccount] = useState(undefined);
  const [mode, setMode] = useState("giocatore");
  const [newCenter, setNewCenter] = useState(false);
  const [returnMode, setReturnMode] = useState("giocatore");
  const [email, setEmail] = useState("");
  const [verify, setVerify] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const heading = useRef(null);
  const manager = mode === "gestore";
  const agenda = mode === "operatore";
  const signup = mode === "registrati";
  const needsCode = signup || mode === "recupero";
  const director = account?.role === "admin";
  const operator = !director && account?.operatorOnly === true;
  const title = account?.mfa ? "Verifica dell’accesso" : account ? (newCenter ? "Registra il tuo centro" : "Il tuo account")
    : verify ? (signup ? "Completa la registrazione" : "Scegli una nuova password")
    : signup && newCenter ? "Registra il tuo centro" : headings[mode];

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const selected = query.get("modo");
    const creating = query.get("centro") === "nuovo";
    setNewCenter(creating);
    const initial = selected==="operatore" || query.get("vista")==="operatore" ? "operatore"
      : creating || query.get("vista")==="centri" || selected === "gestore" ? "gestore" : "giocatore";
    setMode(Object.hasOwn(headings, selected) ? selected : initial);
    setReturnMode(initial);
    return observeAccount(value => {
      if (submitting.current) return;
      const target=operatorDestination(value,location.search);
      if(target)return location.replace(target);
      setAccount(value);
    },true);
  }, []);

  useEffect(() => {
    document.title = title + " · " + brand.name;
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  function change(next) {
    if (submitting.current) return;
    const url = new URL(location.href);
    if (!needsCode) setReturnMode(mode);
    if (next === "giocatore" && newCenter) {
      url.searchParams.delete("centro");
      setNewCenter(false);
    }
    if(next==="operatore"&&mode!=="operatore"&&!needsCode){
      url.search="";
      url.hash="";
      setNewCenter(false);
    }else if (next==="giocatore"&&["centri","operatore"].includes(url.searchParams.get("vista"))||
             next==="gestore"&&url.searchParams.get("vista")==="operatore"){
      url.search="";
      url.hash="";
    }
    url.searchParams.set("modo",next);
    history.replaceState(history.state, "", url);
    setMode(next);
    setVerify(false);
    setError("");
  }

  function complete(value){
    if(value?.mfa)return setAccount(value);
    return enter(value);
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const data = new FormData(event.currentTarget);
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      if (account) {
        if (event.nativeEvent.submitter?.value === "logout") await logout();
        else await enter(account);
      } else if (verify) {
        const name = signup ? data.get("name").trim() : "";
        await complete(await confirmCode(email, data.get("code"), data.get("password"), name, data.get("totp")));
      } else if (needsCode) {
        const address = data.get("email").trim();
        await sendCode(address);
        setEmail(address);
        setVerify(true);
      } else {
        await complete(await signIn(data.get("email").trim(), data.get("password")));
      }
    } catch (reason) {
      setError(reason.message || "Operazione non riuscita. Riprova tra poco.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if(account?.desk===true)return <div className="ta"><main><section><a href={operatorAgenda}>Apri agenda</a></section></main></div>;
  const action = account ? (operator && manager ? "Apri agenda" : newCenter ? "Inserisci i dati del centro" : "Continua")
    : agenda ? "Apri agenda" : manager ? (newCenter ? "Accedi e registra il centro" : "Entra nel gestionale") : !needsCode ? "Accedi" :
    !verify ? "Invia codice" : signup ? "Crea account" : "Salva la nuova password";

  return <div className="ta">
    <header>
      <a className="ta-brand" href="/" aria-label={brand.name + " home"}>
        <img src={brand.mark} width="39" height="36" alt=""/><span>{brand.name}</span>
      </a>
      <a className="ta-home" href="/">Trova un campo</a>
    </header>
    <main>
      <section aria-labelledby="ta-title">
        {account === undefined ? <p role="status">Verifica della sessione…</p> : account?.mfa ? <SecondFactor key={account.mfa.step} initial={account.mfa}/> : <>
          {!account && !needsCode && <div className="ta-modes" role="group" aria-label="Tipo di accesso">
            <button type="button" aria-pressed={mode==="giocatore"} disabled={busy} onClick={() => change("giocatore")}>Giocatore</button>
            <button type="button" aria-pressed={agenda} disabled={busy} onClick={() => change("operatore")}>Operatore</button>
            <button type="button" aria-pressed={manager} disabled={busy} onClick={() => change("gestore")}>Gestore</button>
          </div>}
          <h1 id="ta-title" ref={heading} tabIndex={-1}>{title}</h1>
          {account ? <p>Hai effettuato l’accesso{account.name && <> come <strong>{account.name}</strong></>}.{newCenter && " Puoi usare questo account per registrare il centro."}</p>
            : agenda ? <p>Entra con l’email e la password del tuo profilo operatore o della postazione bar.</p>
            : manager ? <p>{newCenter ? "Usa il tuo account Tap&Play per registrare la struttura." : "Usa le credenziali del gestore. Per lavorare sulle prenotazioni scegli Operatore."}</p>
            : verify ? <p role="status">Inserisci il codice ricevuto su <strong>{email}</strong> per verificare il tuo account.</p>
            : signup && newCenter ? <p>Verifica la tua email con un codice. Dopo aver creato il tuo account potrai inserire i dati del centro.</p>
            : signup && ["gestore","operatore"].includes(returnMode) ? <p>Solo per la prima registrazione. Verifica l’email indicata dal gestore. Se hai già una password, torna all’accesso.</p>
            : needsCode ? <p>Ti invieremo un codice via email per verificare il tuo account.</p>
            : <p>Prenota un campo e gestisci le tue partite.</p>}
          <form key={mode + verify} onSubmit={submit} aria-busy={busy}>
            <fieldset disabled={busy}>
              {!account && !verify && <label>Email
                <input name="email" type="email" autoComplete="username" required maxLength={254}
                  defaultValue={email} onChange={e => setEmail(e.target.value)} placeholder="nome@esempio.it"/>
              </label>}
              {!account && verify && <>
                <input type="hidden" name="email" autoComplete="username" value={email}/>
                <label>Codice di verifica
                  <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" required
                    pattern="[0-9]{6,10}" minLength={6} maxLength={10} placeholder="Da 6 a 10 cifre"/>
                </label>
                {mode==="recupero"&&<label>Codice dell’app di autenticazione
                  <input name="totp" type="text" inputMode="numeric" autoComplete="off"
                    pattern="[0-9]{6}" maxLength={6} placeholder="6 cifre"/>
                  <small>Solo se hai già abbinato l’app a Tap&amp;Play.</small>
                </label>}
                {signup && <label>Nome e cognome
                  <input name="name" autoComplete="name" required maxLength={70} pattern=".*\S.*"/>
                </label>}
              </>}
              {!account && (!needsCode || verify) && <Password create={verify}/>}
              {!account && !needsCode && <button className="ta-forgot" type="button" onClick={() => change("recupero")}>Password dimenticata?</button>}
              {signup&&!account&&<p className="ta-consent">Prima di continuare leggi l’<a href="/informazioni#privacy" target="_blank" rel="noopener">informativa privacy</a>. Creando l’account accetti le <a href="/informazioni#condizioni" target="_blank" rel="noopener">condizioni di utilizzo</a>.</p>}
              {error && <p role="alert">{error}</p>}
              <button className="ta-submit" type="submit">{busy ? "Attendi…" : action}</button>
              {account ? <>
                {account.mfaPending&&<a className="ta-center" href="/accedi?modo=gestore&sicurezza=1">Configura l’app di autenticazione</a>}
                <nav className="ta-links" aria-label="Aree personali">
                  {operator ? !manager && <a href={operatorAgenda}>Agenda operatore</a> : <a href="/area?vista=centri">{director ? "Direzione Tap&Play" : account.managed ? "Gestisci i tuoi centri" : "Area gestore"}</a>}
                  <a href="/area?vista=mine">Le mie prenotazioni</a>
                  {!newCenter && !operator && <a href="/accedi?modo=registrati&centro=nuovo">Registra il tuo centro</a>}
                </nav>
                <button type="submit" value="logout">Esci</button>
              </>
                : verify ? <button type="button" onClick={() => change(mode)}>Torna indietro per reinviare il codice</button>
                : needsCode ? <button type="button" onClick={() => change(returnMode)}>{signup && newCenter ? "Hai già un account? Accedi" : "Torna all’accesso"}</button>
                : agenda ? <div className="ta-register">Non hai ancora un account? <a href="/accedi?modo=registrati&vista=operatore">Prima registrazione</a></div>
                : manager ? <div className="ta-links">
                  <button type="button" onClick={()=>change("operatore")}>Accesso operatore e bar</button>
                  <a className="ta-center" href="/accedi?modo=registrati&centro=nuovo">Registra il tuo centro</a>
                </div>
                : <div className="ta-register">Non hai un account? <button type="button" onClick={() => change("registrati")}>Registrati</button></div>}
            </fieldset>
          </form>
        </>}
        <nav className="ta-info" aria-label="Informazioni"><a href="/informazioni#privacy">Privacy</a>
          <a href="/informazioni#condizioni">Condizioni</a>
          <a href="/informazioni#assistenza">Assistenza e account</a></nav>
      </section>
    </main>
  </div>;
}
