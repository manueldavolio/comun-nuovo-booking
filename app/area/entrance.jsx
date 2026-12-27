"use client";

const modes = [
  ["free", "No, accesso libero"],
  ["qr", "No, check-in QR al banco"],
  ["pin", "Sì, PIN del centro"],
  ["automation", "Sì, domotica da collegare"]
];
const notice = [30,60,90,120,180,240];
const windows = [0,15,30,45,60];
const published = item => item?.status==="approved" && item.listed===true;
const ready = item => item?.entrance?.canSecure===true;
const valid = digits => /^[0-9]{4,12}$/.test(digits);

export function initialEntrance(item) {
  const x = item?.entrance || {};
  const mode = modes.some(([key])=>key===x.mode) ? x.mode : "free";
  return {
    mode,
    noticeMinutes:notice.includes(x.noticeMinutes)?x.noticeMinutes:120,
    beforeMinutes:windows.includes(x.beforeMinutes)?x.beforeMinutes:30,
    afterMinutes:windows.includes(x.afterMinutes)?x.afterMinutes:30,
    enabled:mode==="pin" && published(item) && ready(item) && !!x.hasPin && x.enabled===true,
    edit:false, remove:false, validInput:false
  };
}

export function entrancePayload(item, value, form) {
  const {mode,noticeMinutes,beforeMinutes,afterMinutes}=value;
  const config={mode,noticeMinutes,beforeMinutes,afterMinutes};
  if(!item)return config;
  const hasPin=!!item.entrance?.hasPin;
  const remove=hasPin && (mode!=="pin" || value.remove);
  if(remove && !form.has("confirmPinRemoval"))throw Error("Conferma la rimozione del PIN salvato.");
  if(remove)config.removePin=true;
  const enter=mode==="pin" && !remove && ready(item) && (!hasPin || value.edit);
  const pin=enter?String(form.get("entryCode")||""):"";
  if(pin && !valid(pin))throw Error("Il PIN deve contenere da 4 a 12 cifre.");
  if(enter && hasPin && !pin)throw Error("Inserisci il nuovo PIN o annulla la sostituzione.");
  if(pin)config.pin=pin;
  config.enabled=mode==="pin" && !remove && !!(pin || hasPin) && ready(item) && published(item) && value.enabled===true;
  return config;
}

function Timing({label,minutes,options,onChange,zero}) {
  return <label>{label}
    <select value={minutes} onChange={event=>onChange(Number(event.target.value))}>
      {options.map(n=><option key={n} value={n}>{!n?zero:n===60?"1 ora":n%60===0?n/60+" ore":n+" min"}</option>)}
    </select>
  </label>;
}

export default function Entrance({item,value,change}) {
  const {mode,edit,remove,enabled,validInput}=value;
  const code=mode==="pin", automation=mode==="automation";
  const hasPin=!!item?.entrance?.hasPin;
  const deleting=hasPin && (!code || remove);
  const canEnable=ready(item) && published(item) && !deleting && (hasPin&&!edit || validInput);
  const update=patch=>change({...value,...patch});
  const clear={enabled:false,edit:false,remove:false,validInput:false};
  return <section className="tc-stack tc-entrance" aria-labelledby="tc-entry-question">
    {item && <div className="tc-spread"><h3>{item.name}</h3>
      {code && <span className={"tc-state "+(enabled?"live":"")}>{enabled?"PIN attivo":"PIN disattivato"}</span>}
    </div>}
    <label><span id="tc-entry-question">Serve un codice per entrare nel centro?</span>
      <select value={mode} onChange={event=>update({...clear,mode:event.target.value})}>
        {modes.map(([key,text])=><option key={key} value={key}>{text}</option>)}
      </select>
    </label>
    <p>{mode==="qr"?"Il giocatore presenta il QR al banco e l’operatore conferma l’arrivo.":"Il check-in QR al banco resta disponibile in ogni modalità."}</p>
    {automation && <p className="tc-note">Questa scelta salva solo la predisposizione. Fino al collegamento della domotica, Tap&amp;Play non genera codici, non apre il varco e non invia avvisi di accesso.</p>}
    {code && <>
      <p>È un PIN condiviso. Imposta lo stesso codice sulla tastiera del centro. Gli orari qui sotto regolano solo quando il PIN è visibile nell’app e non modificano la tastiera.</p>
      {!item && <p className="tc-note">Dopo la registrazione apri “Accesso al centro” per impostare il PIN. Potrai attivarlo dopo la pubblicazione.</p>}
    </>}
    {(code||automation) && <div className="tc-stack tc-field">
      <Timing label="Avviso prima dell’inizio" minutes={value.noticeMinutes} options={notice} onChange={noticeMinutes=>update({noticeMinutes})}/>
      <div className="tc-pair">
        <Timing label="Visibile prima dell’inizio" minutes={value.beforeMinutes} options={windows} zero="Dall’inizio" onChange={beforeMinutes=>update({beforeMinutes})}/>
        <Timing label="Visibile dopo la fine" minutes={value.afterMinutes} options={windows} zero="Fino alla fine" onChange={afterMinutes=>update({afterMinutes})}/>
      </div>
      <p>Quando il servizio è attivo, l’avviso va a chi ha prenotato il campo e ha attivato le notifiche delle prenotazioni. Il messaggio non contiene il codice.</p>
    </div>}
    {item && code && <>
      {!ready(item) && <p className="tc-note">La configurazione tecnica è in attesa. Puoi salvare una bozza, ma per ora non puoi inserire o attivare il PIN.</p>}
      {hasPin && <div className="tc-stack">
        <p>PIN salvato. Per sicurezza il codice non viene mostrato.</p>
        <div className="tc-row">
          {ready(item) && !remove && <button type="button" className="tc-link" onClick={()=>update({...clear,edit:!edit})}>
            {edit?"Mantieni il PIN attuale":"Sostituisci PIN"}
          </button>}
          {!edit && <button type="button" className={"tc-link"+(remove?"":" tc-red")} onClick={()=>update({...clear,remove:!remove})}>
            {remove?"Mantieni il PIN attuale":"Rimuovi PIN"}
          </button>}
        </div>
      </div>}
      {ready(item) && (!hasPin || edit) && <label>{edit?"Nuovo PIN":"PIN del centro (facoltativo)"}
        <input type="password" autoComplete="off" name="entryCode" inputMode="numeric" pattern="[0-9]{4,12}"
          minLength={4} maxLength={12} required={edit} placeholder="Da 4 a 12 cifre" title="Usa da 4 a 12 cifre"
          onChange={event=>update({enabled:false,validInput:valid(event.target.value)})}/>
      </label>}
      {!deleting && <>
        {!published(item) && <p>Puoi attivare il PIN solo quando il centro sarà pubblicato.</p>}
        <label className="tc-entry-check">
          <input type="checkbox" checked={canEnable && enabled} disabled={!canEnable} onChange={event=>update({enabled:event.target.checked})}/>
          <span>Mostra il PIN a chi ha prenotato il campo e attiva gli avvisi di accesso</span>
        </label>
        {!enabled && <p className={item.entrance?.enabled?"tc-note":undefined}>{item.entrance?.enabled?"Il salvataggio disattiverà il PIN nell’app e i relativi avvisi.":"Se lasci la casella vuota salverai una bozza disattivata."}</p>}
      </>}
    </>}
    {deleting && <label key={mode} className="tc-entry-check tc-note">
      <input type="checkbox" name="confirmPinRemoval" required/>
      <span>Confermo che al salvataggio il PIN verrà eliminato da Tap&amp;Play. La tastiera del centro rimarrà invariata.</span>
    </label>}
  </section>;
}
