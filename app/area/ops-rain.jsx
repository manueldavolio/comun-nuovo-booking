"use client";
import {useState} from "react";
import "./ops-rain.css";

const price=n=>(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const range=b=>b.start+"–"+b.end;
const day=d=>d.split("-").reverse().join("/");
const group=b=>b.venue+" · "+b.field;

function Review({data,b,option:t,run,busy,practice,cancel,Icon}){
  const [yes,accept]=useState(false),[format,approve]=useState(false),[copied,mark]=useState(false);
  const changed=t.changed;
  const agreement="Per il "+day(b.date)+" possiamo proporre "+t.sport+" al coperto a "+t.venue+", "+t.field+
    ", dalle "+t.start+" alle "+t.end+"."+(changed?" Passeremmo dal calcio a 7 al calcetto a 5.":"")+
    (t.reason?" La segreteria deve prima verificare le condizioni.":" Il prezzo resta "+price(b.total)+", pagamento "+t.at+".")+
    " Può andarvi bene? Disponibilità da ricontrollare alla conferma.";
  async function copy(){
    try{await navigator.clipboard.writeText(agreement);mark(true)}catch{mark("manual")}
  }
  async function confirm(){
    const {id,date,start,end,sport,resourceId,total}=b;
    await run("move",{original:{id,date,start,end,sport,resourceId,total},option:t,confirmed:true,accepted:yes,acceptedChange:format});
  }
  return <section className="op-box or-box or-review">
    <div className="op-line or-spread"><h3>Verifica la proposta</h3>
      <button className="op-btn" disabled={busy} onClick={cancel}>Torna alle alternative</button>
    </div>
    <div className="or-transfer">
      <div><small>Partenza · {day(b.date)}</small><b>{data.venue} · {b.field}</b><span>{b.sport} · {range(b)}</span></div>
      <i><Icon name="arrow" size={18}/></i>
      <div><small>Al coperto · {day(t.date)}</small><b>{group(t)}</b><span>{t.sport} · {range(t)}</span></div>
    </div>
    <div className="or-price">
      <strong>Prezzo originale · {price(b.total)}</strong>
      <span>Tariffa della nuova fascia · {price(t.price)}</span>
    </div>
    <details>
      <summary>Testo da proporre al cliente</summary>
      <p className="or-text">{agreement}</p>
      <div className="op-line"><button className="op-btn" type="button" onClick={copy}><Icon name="copy" size={16}/>Copia testo</button>
        <span className="op-tip" role="status">{copied===true?"Testo copiato.":copied?"Seleziona il testo e copialo.":"Nessun invio automatico."}</span></div>
    </details>
    {t.reason?<p className="or-note">Solo proposta · {t.reason}</p>:<>
      <p className="op-tip">Il campo iniziale tornerà libero. Restano da pagare {price(b.total)} {t.at}. Non verranno inviati messaggi o eseguiti addebiti.</p>
      <label className="or-accept"><input type="checkbox" checked={yes} onChange={e=>accept(e.target.checked)}/>
        {practice?"Simulo l’accettazione di sede, orario e prezzo da parte del cliente.":"Il cliente ha accettato sede, orario e prezzo invariato."}</label>
      {changed&&<label className="or-accept"><input type="checkbox" checked={format} onChange={e=>approve(e.target.checked)}/>
        {practice?"Simulo il consenso del gruppo a giocare a cinque.":"Il gruppo ha accettato di passare dal calcio a 7 al calcetto a 5."}</label>}
      <div className="op-line"><button type="button" className="op-btn op-main" disabled={busy||!yes||changed&&!format} onClick={confirm}>
        {practice?"Conferma nella demo":"Conferma spostamento"}</button></div>
    </>}
  </section>;
}

function Options({data,b,Icon,...rest}){
  const [alternate,change]=useState(false),[option,choose]=useState(null);
  const same=b.options.filter(x=>!x.changed),different=b.options.filter(x=>x.changed);
  const options=alternate?different:same;
  if(option)return <Review {...{data,b,Icon,option,...rest}} cancel={()=>choose(null)}/>;
  return <section className="op-box or-box">
    <div className="or-spread op-line">
      <h3>Campi coperti disponibili</h3>
      <span className="or-count">{options.length} {options.length===1?"fascia":"fasce"}</span>
    </div>
    {b.reason&&<p className="or-note">Solo proposte · {b.reason}</p>}
    {b.sport==="Calcio a 7"&&<div className="or-toggle">
      <button aria-pressed={!alternate} onClick={()=>change(false)}>Calcio a 7 · {same.length}</button>
      <button aria-pressed={alternate} onClick={()=>change(true)}>Calcetto a 5 · {different.length}</button>
    </div>}
    {alternate&&<p className="or-note">Cambia la formula di gioco. Verifica che il numero di giocatori sia adatto e che il gruppo sia d’accordo.</p>}
    {!options.length?<div className="or-empty">
      <strong>Nessun campo coperto per {alternate?"il calcetto a 5":b.sport} in questa fascia.</strong>
      {!alternate&&different.length>0?<button className="op-btn" onClick={()=>change(true)}>Valuta il calcetto a 5 <Icon name="arrow" size={16}/></button>:
        <p className="op-tip">La prenotazione originale è invariata. Verifica un altro giorno in agenda.</p>}
    </div>:<>
      <p className="op-tip">Prima la stessa sede, poi le altre strutture della rete. Le fasce restano prenotabili fino alla conferma.</p>
      <div className="or-list">{options.map(t=><button type="button" key={[t.siteId,t.resourceId,t.start].join(":")} onClick={()=>choose(t)}>
        <div><strong>{range(t)}</strong><small>{!t.offset?"Stessa ora":(t.offset>0?"+":"")+t.offset+" min"}</small></div>
        <div><b>{group(t)}</b><small>{t.local?"Stessa sede":"Altra sede"} · {t.sport}{t.reason?" · Solo proposta":""}</small></div>
        <span>{price(t.price)}<small>Tariffa</small></span><Icon name="chevronRight" size={18}/>
      </button>)}</div>
    </>}
  </section>;
}

function Plan({data:d,Icon,date,...rest}){
  const [key,select]=useState(d.bookings[0]?.id),[undo,ask]=useState("");
  const b=d.bookings.find(item=>item.id===key)||d.bookings[0];
  return <div className="or-wrap">
    <section className="op-box or-box">
      <div className="or-top">
        <svg viewBox="0 0 42 42" width="46" height="46" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M10 26a7 7 0 0 1 .3-14 11 11 0 0 1 21.3 2 6 6 0 0 1 .6 12z"/>
          <path d="m15 31-2 5m10-5-2 5m10-5-2 5" stroke="#bcf967"/>
        </svg>
        <div><h2>Piano pioggia</h2><span>{d.venue} · {day(date)}</span></div>
        <div><strong>{d.covered}</strong><span>{d.covered===1?"sede coperta":"sedi coperte"}</span></div>
      </div>
      {b?<><label>Partita all’aperto<select value={b.id} onChange={e=>select(e.target.value)}>
        {d.bookings.map(x=><option key={x.id} value={x.id}>{range(x)} · {x.field} · {x.sport}</option>)}
      </select></label>
      <div className="op-line or-spread"><strong>Totale {price(b.total)} · Saldato {price(b.paid)}</strong>
        <span className="op-tip">Stessa durata, fino a due ore prima o dopo.</span></div></>:
      <p className="op-tip">Nessuna partita all’aperto ancora da iniziare in questa sede. Seleziona un’altra data o una sede con campi scoperti.</p>}
    </section>
    {b&&<Options key={b.id} {...{data:d,b,Icon,...rest}}/>}
    {d.history.length>0&&<section className="op-box or-box"><h3>{rest.practice?"Spostamenti e trasferimenti da ripristinare":"Spostamenti di questa giornata"}</h3>
      {d.history.map(h=><div key={h.id} className="op-line"><span>{day(h.date)} · {h.fromName} · {h.sport} {h.start}</span>
        <Icon name="arrow" size={16}/><b>{h.toName} · {h.nextSport} {h.nextStart}</b>
        {h.paired&&(h.reversible?undo===h.id?<div className="op-line">
          <span>Riportare la prenotazione alla sede iniziale?</span>
          <button type="button" className="op-btn" disabled={rest.busy} onClick={()=>ask("")}>Indietro</button>
          <button type="button" className="op-btn op-main" disabled={rest.busy}
            onClick={()=>rest.run("reverse",{moveId:h.id,confirmed:true})}>Conferma ripristino</button>
        </div>:<button type="button" className="op-btn" disabled={rest.busy} onClick={()=>ask(h.id)}>Annulla trasferimento demo</button>:
          <p className="or-note">Verifica che il campo originario sia libero e che la prenotazione non sia cambiata.</p>)}
      </div>)}
    </section>}
  </div>;
}

export default function Rain(props){
  const key=JSON.stringify([props.data.id,props.date,props.data.revisions]);
  return <Plan key={key} {...props}/>;
}
