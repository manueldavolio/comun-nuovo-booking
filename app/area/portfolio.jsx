"use client";
import {useEffect,useState} from "react";
import "./portfolio.css";

const eur=n=>(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:0});
const label=d=>new Date(d+"T12:00Z").toLocaleDateString("it-IT",{day:"numeric",month:"short",timeZone:"Europe/Rome"});
const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
const agenda=(id,date)=>"/area?"+new URLSearchParams({vista:"admin",center:id,data:date});
function download(rows,from,until){
  const cell=v=>'"'+(/^[=+@\-\s]/.test(String(v))?"'":"")+String(v).replaceAll('"','""')+'"';
  const lines=[["Dal","Al","Sede","Campi","Prenotazioni","Ore prenotate","Ore disponibili","Occupazione %","Totale EUR","Saldato EUR","Residuo EUR","Disdette","Da verificare"],
    ...rows.map(x=>[from,until,x.name,x.fields,x.count,...[x.occupiedMinutes/60,x.availableMinutes/60].map(n=>n.toFixed(2).replace(".",",")),x.percent??"",
      ...[x.total,x.paid,x.due].map(n=>(n/100).toFixed(2).replace(".",",")),x.cancelled,x.review])];
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob(["\uFEFF"+lines.map(row=>row.map(cell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  a.download="TapPlay-"+from+"-"+until+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
export default function Portfolio({uid,request,practice=false}){
  const [date,setDate]=useState(()=>{
    if(!practice||typeof window==="undefined")return "";
    const value=new URLSearchParams(window.location.search).get("data");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||"")||!Number.isFinite(Date.parse(value))||
      Math.abs(Date.parse(value)-Date.now())>365*86400000||shift(value,0)!==value)return "";
    return value;
  }),[days,setDays]=useState(7),[site,setSite]=useState("");
  const [version,update]=useState(0),[data,setData]=useState(null),[error,setError]=useState("");
  useEffect(()=>{
    const ctrl=new AbortController();setError("");setData(null);
    request(uid,{type:"portfolio",practice,days,...(date?{date}:{})},ctrl.signal).then(result=>{
      if(!ctrl.signal.aborted){
        setSite(id=>result.sites.some(s=>s.id===id)?id:"");
        setData(result);
      }
    }).catch(err=>{if(!ctrl.signal.aborted)setError(err.message)});
    return ()=>ctrl.abort();
  },[uid,practice,date,days,version,request]);
  const rows=(data?.sites||[]).filter(s=>!site||s.id===site);
  const sum=k=>rows.reduce((n,x)=>n+x[k],0),cap=sum("availableMinutes");
  const totals=[["Prenotazioni",sum("count")],["Occupazione",cap?Math.round(sum("occupiedMinutes")*100/cap)+"%":"—"],
    ["Valore",eur(sum("total"))],["Incassato",eur(sum("paid"))],["Da incassare",eur(sum("due"))]];
  return <section className="tc-card tc-stack tf" aria-label="Riepilogo sedi">
    <div className="tc-spread"><h2>Quadro delle sedi</h2><div className="tc-row">
      {date&&<button className="tc-link" onClick={()=>setDate("")}>Oggi</button>}<button className="tc-link" onClick={()=>update(v=>v+1)}>Aggiorna</button></div></div>
    <div className="tf-nav">
      <label>Dal<input lang="it" type="date" min={data?shift(data.today,-366):undefined} max={data?shift(data.today,366):undefined} value={date||data?.from||""} onChange={e=>setDate(e.target.value)}/></label>
      <label>Periodo<select value={days} onChange={e=>setDays(Number(e.target.value))}>{[1,7,30].map(n=><option key={n} value={n}>{n===1?"1 giorno":n+" giorni"}</option>)}</select></label>
      <label>Sede<select value={site} onChange={e=>setSite(e.target.value)}><option value="">Tutte le sedi</option>{data?.sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <button className="tc-button tc-secondary" disabled={!rows.length} onClick={()=>download(rows,data.from,data.until)}>Esporta CSV</button>
    </div>
    {error?<p role="alert">{error}</p>:!data?<p role="status">Calcolo le disponibilità…</p>:<>
      <div className="tf-metrics">{totals.map(([k,v])=><div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
      <p className="tf-caption">{label(data.from)} – {label(data.until)} · {sum("fields")} campi · {sum("cancelled")} disdette · {sum("review")} da verificare per chiusura. Gli importi si riferiscono alle prenotazioni del periodo, anche se pagate in altre date.</p>
      {rows.map(x=><section key={x.id} className="tf-site">
        <div className="tc-spread"><h3><a href={agenda(x.id,data.from)}>{x.name} ↗</a></h3><strong>{x.count} prenotazioni · {x.percent===null?"Chiuso":x.percent+"% occupato"}</strong></div>
        <div className="tf-bar"><i style={{width:(x.percent||0)+"%"}}/></div>
        <div className="tc-spread"><span>{eur(x.paid)} incassati · {eur(x.due)} da incassare</span>
        {data.from>=data.today&&<span>{label(data.from)} · {x.first.length?"Prima disponibilità "+x.first[0].start+" · "+x.first[0].field:"Nessun orario libero"}</span>}</div>
        <div className="tf-days" aria-label={"Prenotazioni giornaliere di "+x.name}>{x.daily.map(d=><a key={d.date} href={agenda(x.id,d.date)} aria-label={x.name+" · "+label(d.date)+" · "+(d.closed?"Chiuso":d.count+" prenotazioni")}>
          {label(d.date)}<b>{d.closed?"Chiuso":d.count}</b></a>)}</div>
      </section>)}
    </>}
  </section>;
}
