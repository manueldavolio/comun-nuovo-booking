"use client";
import {useState} from "react";
import {defaultMargins,facilityLabels,facilitiesCsv} from "../../public/centri/facilities.mjs";
import "./facilities.css";

function download(report,format){
  const a=document.createElement("a");
  const csv=format==="csv";
  a.href=URL.createObjectURL(new Blob([csv?facilitiesCsv(report):JSON.stringify(report,null,2)],
    {type:(csv?"text/csv":"application/json")+";charset=utf-8"}));
  a.download="TapPlay-"+(report.practice?"demo-":"")+"impianti-"+report.date+"."+format;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function reportDate(site){
  return site.demoDate||new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome"}).format(new Date());
}

function FacilitiesForm({uid,sites,request,practice}){
  const [id,choose]=useState(sites[0].id),[date,setDate]=useState(()=>reportDate(sites[0]));
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [filter,setFilter]=useState("");
  const selected=data&&{...data,fields:data.fields.filter(f=>!filter||f.number===Number(filter))};
  const count=selected?.fields.reduce((n,f)=>n+f.windows.length,0);
  const review=selected?.fields.reduce((n,f)=>n+f.review,0);
  async function simulate(event){
    event.preventDefault();
    if(busy)return;
    const values=new FormData(event.currentTarget);
    const margins=Object.fromEntries(Object.keys(defaultMargins).map(key=>[key,{
      before:Number(values.get(key+"-before")),after:Number(values.get(key+"-after"))
    }]));
    setBusy(true);setError("");setData(null);setFilter("");
    try{setData(await request(uid,{type:"facilities",practice,id,date,margins}))}
    catch(e){setError(e.message)}
    finally{setBusy(false)}
  }
  return <details className="tc-card tfa">
    <summary>Simula accessi, luci e riscaldamento</summary>
    <div className="tc-stack">
      <p>Solo pianificazione per il personale. Nessun dispositivo viene azionato. Il riscaldamento riguarda i campi coperti.</p>
      <form className="tc-stack" onSubmit={simulate} onChange={()=>{setData(null);setError("")}}>
        <div className="tfa-pick">
          <label>Sede<select value={id} disabled={busy} onChange={e=>{
            choose(e.target.value);
            if(practice)setDate(reportDate(sites.find(s=>s.id===e.target.value)));
          }}>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Giorno<input type="date" disabled={busy} required value={date} onChange={e=>setDate(e.target.value)}/></label>
        </div>
        <div className="tfa-grid">
          {Object.entries(defaultMargins).map(([k,m])=><div key={k}>
            <strong>{facilityLabels[k]}</strong>
            <label>Prima (min)<input type="number" aria-label={facilityLabels[k]+" · minuti prima"} name={k+"-before"} min="0" max="180" required disabled={busy} defaultValue={m.before}/></label>
            <label>Dopo (min)<input type="number" aria-label={facilityLabels[k]+" · minuti dopo"} name={k+"-after"} min="0" max="180" required disabled={busy} defaultValue={m.after}/></label>
          </div>)}
        </div>
        <p>Solo prenotazioni confermate su campi attivi. Le fasce rispettano l’apertura, le pause e i blocchi. Quelle sovrapposte o consecutive vengono unite per campo e servizio.</p>
        <button className="tc-button" disabled={busy}>{busy?"Calcolo in corso…":"Simula la giornata"}</button>
      </form>
      {error&&<p role="alert">{error}</p>}
      {selected&&<>
        <div className="tfa-result">
          <label>Campo<select value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="">Tutti i campi attivi</option>
            {data.fields.map(f=><option key={f.number} value={f.number}>{f.name}</option>)}
          </select></label>
          <button type="button" className="tc-button tc-secondary" disabled={!count} onClick={()=>download(selected,"csv")}>Esporta CSV</button>
          <button type="button" className="tc-button tc-secondary" disabled={!count} onClick={()=>download(selected,"json")}>Esporta JSON</button>
        </div>
        <p role="status">{practice?"Demo privata · ":""}{data.venue} · {data.date.split("-").reverse().join("/")} · Ora di Roma · {data.closed?"Centro chiuso":count?count+" fasce":"Nessuna fascia prevista"}.</p>
        {review>0&&<p role="alert">Prenotazioni escluse per orari o chiusure da verificare in agenda ({review}).</p>}
        {selected.fields.filter(f=>f.windows.length).map(f=><section key={f.number} className="tfa-field">
          <h3>{f.name} <small>· {f.indoor?"Coperto":"Scoperto"}</small></h3>
          {f.windows.map(w=><div key={w.service+w.start}>
            <span>{facilityLabels[w.service]}</span><b>{w.start} – {w.end}</b><small>{w.minutes} min</small>
          </div>)}
        </section>)}
        {count>0&&<small>Esportazione senza dati dei clienti. Dopo una modifica all’agenda ricalcola il piano.</small>}
      </>}
    </div>
  </details>;
}
export default function Facilities({uid,items,request,practice=false}){
  const sites=items.filter(s=>["owner","manager","admin"].includes(s.role));
  if(!sites.length)return null;
  const key=uid+sites.map(s=>s.id+"-"+s.revision).join("/");
  return <FacilitiesForm key={key} sites={sites} uid={uid} request={request} practice={practice}/>;
}
