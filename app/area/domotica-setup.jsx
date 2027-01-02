"use client";
import {useState} from "react";
import {methods,options,serviceNames,setupKeys,safeLabel,cleanSite,cleanMapping,examplePlan,questions,meetingNote} from "./domotica-setup.mjs";
import "./domotica-setup.css";

function read(key){
  try{return JSON.parse(sessionStorage.getItem(key))}catch{return null}
}
function save(key,draft){
  try{
    if(draft)sessionStorage.setItem(key,JSON.stringify(draft));
    else sessionStorage.removeItem(key);
    return true;
  }catch{return false}
}
function download(plan,report,field,ext){
  const txt=ext==="txt";
  const content=txt?"\uFEFF"+meetingNote(plan,report.venue,field.name):JSON.stringify(plan,null,2);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([content],{type:txt?"text/plain;charset=utf-8":"application/json"}));
  a.download="TapPlay-demo-"+(txt?"scheda":"piano")+"-"+plan.date+"."+ext;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
const invalid=value=>!!value.trim()&&!safeLabel(value);
function Name({label,value,update,hint}){
  return <label>{label}<input type="text" maxLength={48} autoComplete="off" spellCheck={false}
    placeholder={hint} value={value} aria-invalid={invalid(value)} onChange={e=>update(e.target.value)}/></label>;
}
function Select({label,values=options,value,update}){
  return <label>{label}<select value={value} onChange={e=>update(e.target.value)}>
    {Object.entries(values).map(([k,v])=><option key={k} value={k}>{v}</option>)}
  </select></label>;
}

const symbols={lighting:"bulb",heating:"heat",access:"gate"};
const examples={lighting:"Es. Pista centrale",heating:"Es. Zona nord",access:"Es. Ingresso A"};

function Worksheet({report,field,keys,Icon}){
  const [site,setSite]=useState(()=>cleanSite(read(keys.site)));
  const [mapping,setMapping]=useState(()=>cleanMapping(read(keys.court),field.indoor));
  const [stored,persist]=useState(true);
  const [confirm,ask]=useState(false);
  const problem=[site.vendor,site.software,...Object.values(mapping).map(m=>m.zone)].some(invalid);
  const plan=problem?null:examplePlan(report,field,site,mapping);
  const change=(nextSite,nextMapping)=>{
    ask(false);
    setSite(nextSite);setMapping(nextMapping);
    const ok=save(keys.site,cleanSite(nextSite));
    persist(save(keys.court,cleanMapping(nextMapping,field.indoor))&&ok);
  };
  function reset(){
    const ok=save(keys.site,null);
    persist(save(keys.court,null)&&ok);
    setSite(cleanSite());setMapping(cleanMapping(null,field.indoor));ask(false);
  }
  return <div className="ds-sheet">
    <section className="hi-panel ds-card">
      <div className="ds-intro">
        <h2>Scheda per il tecnico</h2><span><Icon name="lock" size={14}/>Nessun collegamento</span>
      </div>
      <p>{report.venue} · {field.name}</p>
      <p className="ds-warning">Usa solo nomi di aziende, prodotti e zone. Evita dati personali, codici, password e indirizzi di rete.</p>
      <div className="ds-site">
        <Name label="Fornitore della sede" hint="Azienda" value={site.vendor} update={vendor=>change({...site,vendor},mapping)}/>
        <Name label="Software della sede" hint="Nome del programma" value={site.software} update={software=>change({...site,software},mapping)}/>
        <Select label="Collegamento previsto" values={methods} value={site.method} update={method=>change({...site,method},mapping)}/>
      </div>
    </section>
    <section className="hi-panel ds-card">
      <h3>Zone del campo</h3>
      <p>Verifica se il programma accetta gli orari da Tap&amp;Play e se comunica lo stato effettivo dell’impianto.</p>
      {Object.entries(mapping).map(([k,row])=>{
        const edit=patch=>change(site,{...mapping,[k]:{...row,...patch}});
        return <div className={"ds-row hi-"+k} key={k} role="group" aria-label={serviceNames[k]}>
          <strong><i className="hi-symbol"><Icon name={symbols[k]} size={18}/></i>{serviceNames[k]}</strong>
          <Name label="Nome zona" value={row.zone} hint={examples[k]} update={zone=>edit({zone})}/>
          <Select label="Accetta orari" value={row.scheduling} update={scheduling=>edit({scheduling})}/>
          <Select label="Comunica lo stato" value={row.feedback} update={feedback=>edit({feedback})}/>
        </div>;
      })}
      <div className="ds-end">
        <small role="status">{stored?"Bozza solo in questa scheda del browser. Scaricala prima di chiudere.":"Salvataggio locale non disponibile. Scarica la scheda prima di uscire."}</small>
        {confirm?<div className="hi-actions"><span>Cancellare i dati della sede e le zone di questo campo?</span>
          <button type="button" className="hi-btn" onClick={()=>ask(false)}>Annulla</button>
          <button type="button" className="hi-btn" onClick={reset}>Sì, cancella</button></div>:
          <button className="ds-reset" type="button" onClick={()=>ask(true)}><Icon name="trash" size={15}/>Azzera</button>}
      </div>
      {problem&&<p className="ds-error" role="alert">Correggi i campi evidenziati. Usa nomi brevi senza contatti o codici.</p>}
    </section>
    <section className="hi-panel ds-card">
      <h3>Materiale per l’incontro</h3>
      <p>La scheda include le domande per il fornitore. Il JSON mostra le zone e le fasce del piano base del {report.date.split("-").reverse().join("/")} per questo campo. Gli scenari interattivi sono esclusi.</p>
      <details>
        <summary>Domande per il fornitore</summary>
        <ol>{questions.map(q=><li key={q}>{q}</li>)}</ol>
      </details>
      {!problem&&!plan&&<p role="alert" className="ds-error">Piano non disponibile. Aggiorna la giornata.</p>}
      <div className="hi-actions">
        <button type="button" className="hi-btn hi-primary" disabled={!plan} onClick={()=>download(plan,report,field,"txt")}><Icon name="download" size={16}/>Scarica scheda TXT</button>
        <button type="button" className="hi-btn" disabled={!plan} onClick={()=>download(plan,report,field,"json")}><Icon name="download" size={16}/>Esempio JSON</button>
      </div>
    </section>
  </div>;
}

export default function Setup({report,field,uid,scope,Icon}){
  if(!uid||!scope||!field||report?.practice!==true||report.simulation!==true)return null;
  const keys=setupKeys(uid,scope,field);
  return <Worksheet key={keys.court} {...{report,field,keys,Icon}}/>;
}
