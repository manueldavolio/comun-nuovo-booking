"use client";
import {useState} from "react";

const date=value=>new Date(value).toLocaleDateString("it-IT",{timeZone:"Europe/Rome",day:"numeric",month:"long",year:"numeric"});
const outcomes={withdrawn:"Ritirata",refused:"Diniego motivato",erased:"Cancellazione confermata",restricted:"Cancellazione con conservazione limitata"};
export function ErasureRequest({item,busy,send}){
  const [refuse,setRefuse]=useState(false);
  const review=item.state==="review";
  return <>
    <p>Pratica {item.id}</p>
    {review&&<p>Prima di procedere, aggiorna la pagina e controlla che la richiesta sia ancora valida. Segui la procedura riservata per la rimozione dell’account. Dopo la rimozione, torna qui per attestare l’esito.</p>}
    {(!review||refuse)&&<form key={String(refuse)} onSubmit={e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      send({id:item.id,type:refuse?"refuse":"prepare",from:item.state,reply:f.get("reply"),
        checked:f.has("checked"),notified:f.has("notified")},
      refuse?"Diniego registrato e visibile al richiedente.":"Pratica in lavorazione. La risposta è visibile al richiedente. Conserva il numero della pratica.");
    }}>
      <fieldset disabled={busy}>
        <label>{refuse?"Motivo del diniego e indicazioni per il richiedente":"Riscontro sulla presa in carico per il richiedente"}
          <textarea name="reply" required rows={3} maxLength={1000} placeholder={refuse?"Spiega il motivo, i diritti e le possibilità di ricorso.":"Indica come seguirai la richiesta e quali dati dovranno essere conservati."}/>
        </label>
        <label className="ti-check"><input name="checked" type="checkbox" required/>
          {refuse?"Ho verificato la richiesta e motivato il diniego.":"Ho verificato l’identità e valutato prenotazioni, incassi e obblighi di conservazione."}
        </label>
        {!refuse&&<label className="ti-check"><input name="notified" type="checkbox" required/>Ho già inviato un riscontro al recapito verificato dell’interessato, anche fuori dal portale.</label>}
        <small>Questo passaggio registra la risposta. Non invia email e non cancella l’account.</small>
        <button>{refuse?"Comunica il diniego e chiudi":"Registra la presa in carico"}</button>
      </fieldset>
    </form>}
    <button className="ti-text" type="button" disabled={busy} onClick={()=>setRefuse(!refuse)}>
      {refuse?"Torna alla pratica":"Gestisci un diniego motivato"}
    </button>
  </>;
}

export function ErasureEvidence({evidence,busy,send}){
  if(!evidence)return null;
  const {toConfirm,closed}=evidence;
  return <details open={!!toConfirm.length}>
    <summary>Direzione · Esiti da confermare ({toConfirm.length})</summary>
    {toConfirm.map(x=><article key={x.request_id}>
      <h4>Pratica {x.request_id}</h4>
      <small>Ricevuta il {date(x.opened_at)} · Presa in carico il {date(x.prepared_at)}</small>
      <p>L’identità di accesso è stata rimossa. Verifica gli altri archivi prima di chiudere.</p>
      <form onSubmit={e=>{
        e.preventDefault();
        const f=new FormData(e.currentTarget);
        send({type:"confirmErasure",id:x.request_id,outcome:f.get("outcome"),
          checked:f.has("checked"),notified:f.has("notified")},"Esito registrato.");
      }}>
        <fieldset disabled={busy}>
          <label>Esito della verifica<select name="outcome" defaultValue="" required>
            <option value="" disabled>Seleziona l’esito</option>
            <option value="erased">Cancellazione completata</option>
            <option value="restricted">Cancellazione con conservazione limitata e motivata</option>
          </select></label>
          <label className="ti-check"><input type="checkbox" name="checked" required/>Ho verificato agenda, rubrica, email, copie, fornitori e dati da conservare. Ho documentato gli eventuali vincoli.</label>
          <label className="ti-check"><input type="checkbox" name="notified" required/>Ho comunicato l’esito e le eventuali limitazioni all’interessato.</label>
          <button>Attesta l’esito e chiudi</button>
        </fieldset>
      </form>
    </article>)}
    {!toConfirm.length&&<p>Nessun esito in attesa di conferma.</p>}
    {!!closed.length&&<><h4>Ultime pratiche chiuse</h4>
      {closed.map(x=><p key={x.request_id}><b>{outcomes[x.outcome]}</b> · {date(x.finished_at)}<br/><small>{x.request_id}</small></p>)}
    </>}
  </details>;
}
