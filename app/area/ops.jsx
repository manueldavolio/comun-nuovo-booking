"use client";
import {useEffect,useRef,useState} from "react";
import {Court} from "./hub-art.jsx";
import Season from "./ops-season.jsx";
import Rain from "./ops-rain.jsx";
import Fields from "./ops-fields.jsx";
import Pass from "./ops-pass.jsx";
import Maintenance from "./ops-maintenance.jsx";
import Planning from "./planning.jsx";
import Demand from "./ops-demand.jsx";
import "./ops.css";

const panels=[
  ["bgt","trophy","Gare BGT",Calendar],["rain","rain","Piano pioggia",Rain],["season","repeat","Stagione",Season],
  ["fields","court","Campi e +30′",Fields],["pass","ticket","Carnet ore",Pass],["staff","users","Turni",Season],
  ["maintenance","settings","Manutenzione",Maintenance],["demand","chart","Richieste",Demand],["town","building","Convenzioni",Season]
];
const fmt=(d,full=false)=>new Date(d+"T12:00Z").toLocaleDateString("it-IT",{day:"numeric",month:"short",...(full?{year:"numeric"}:{weekday:"short"})});
const labels={all:"Tutte le gare",free:"Da applicare",present:"In agenda",busy:"Occupate",field:"Senza campo",review:"Da verificare"};
function Binding({link,run,busy,practice}){
  const [field,set]=useState(link.current),[ask,confirm]=useState(false);
  return <div className="op-binding"><strong>{link.origin}</strong>
    {!link.resources.length&&<p className="op-tip">Nessun campo {link.indoor?"coperto":"all’aperto"} compatibile attivo in questa sede.</p>}
    {(!!link.resources.length||link.exists)&&<div className="op-line"><select aria-label={"Campo per "+link.origin} value={field} onChange={e=>{set(e.target.value);confirm(false)}}>
      <option value="">Nessun collegamento</option>
      {link.resources.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
    </select>
    {!ask?<button className="op-btn" disabled={busy||field===link.current&&!!link.current===link.exists} onClick={()=>confirm(true)}>Modifica</button>:<>
      <p className="op-tip">{practice?"Vale solo per la demo.":field?"Conferma se la struttura e il calendario corrispondono. Con la sincronizzazione attiva le gare occuperanno gli orari liberi.":"Il collegamento si interrompe. Le gare già inserite restano in agenda."}</p>
      <button disabled={busy} className="op-btn op-main" onClick={()=>run("bind",{binding:link.id,field,confirmed:true})}>Conferma</button>
      <button disabled={busy} className="op-btn" onClick={()=>confirm(false)}>Annulla</button>
    </>}</div>}
  </div>;
}
function Calendar({data:d,run,busy,date,practice,id,Icon}){
  const [filter,pick]=useState("all"),[ask,confirm]=useState(""),[query,search]=useState(""),[day,choose]=useState(false),[limit,more]=useState(12);
  if(!d.supported)return <div className="op-box"><h2>Bergamo Tornei</h2><p>Non ci sono campi collegati per questa sede. Le altre funzioni restano disponibili.</p></div>;
  const rows=d.rows.filter(x=>(filter==="all"||filter===x.state)&&(!day||x.date===date)&&
    (x.title+" "+x.field+" "+x.competition+" C"+x.mode).toLowerCase().includes(query.trim().toLowerCase()));
  const title=practice?"Applica nella demo":"Sincronizza ora",count=d.stats.free;
  const action=async()=>{
    const result=await run(ask,{confirmed:true,...(ask==="sync"?{expected:d.expected,preview:d.preview}:{})});
    if(result){confirm("");pick("all");more(12)}
  };
  return <div className="op-cal">
    <section className="op-hero">
      <Court kind="grass"/>
      <div>
        <span className="op-badge"><i/>{practice?"Demo privata":d.enabled?"Automatico · ogni 5 min":"Automatismo sospeso"}</span>
        <h2>Bergamo Tornei</h2>
        <p>Dal {fmt(d.from,true)} al {fmt(d.until,true)} · Calcio a 5 e a 7</p>
        <div className="op-line">
          {d.control&&d.source==="feed"&&<>
            <button disabled={busy||!count} className="op-btn op-lime" onClick={()=>{pick("free");search("");choose(false);confirm("sync")}}><Icon name="calendarCheck" size={16}/>{title} · {count}</button>
            {!practice&&<button disabled={busy} className="op-btn op-glass" onClick={()=>confirm(d.enabled?"pause":"enable")}>{d.enabled?"Metti in pausa":"Riattiva"}</button>}
          </>}
          <a className="op-btn op-glass" href="https://www.bergamotornei.org/calendari" target="_blank" rel="noopener noreferrer">Fonte BGT <Icon name="external" size={14}/></a>
        </div>
      </div>
    </section>
    {ask&&<section className="op-box op-confirm"><b>{ask==="sync"?"Confermi le "+count+" variazioni elencate?":ask==="pause"?"Sospendere gli aggiornamenti automatici?":"Riprendere gli aggiornamenti automatici?"}</b>
      <p>{ask==="sync"?practice?"Solo l’agenda di prova della sede selezionata verrà modificata.":"I nuovi orari riservati avranno l’importo da concordare. Le prenotazioni manuali restano invariate.":"Le prenotazioni esistenti rimangono in agenda."}</p>
      <div className="op-line"><button className="op-btn op-main" disabled={busy} onClick={action}>Conferma</button>
        <button className="op-btn" disabled={busy} onClick={()=>confirm("")}>Annulla</button></div></section>}
    <div className="op-stats">
      {Object.keys(labels).filter(k=>k!=="review"||d.stats.review).map(k=><button key={k} className={"op-"+k} aria-pressed={filter===k} onClick={()=>{pick(k);more(12);confirm("");choose(false);search("")}}>
        <small>{labels[k]}</small><b>{k==="all"?d.rows.length:d.stats[k]}</b></button>)}
    </div>
    {!!d.bindings?.length&&<details className="op-box op-links"><summary>Collegamenti dei campi · {d.bindings.filter(x=>!x.current).length} da completare</summary>
      {d.bindings.map(link=><Binding key={link.id+JSON.stringify(d.revisions)} {...{link,run,busy,practice}}/>)}
    </details>}
    <div className="op-box op-list">
      <div className="op-line op-toolbar"><h3>{labels[filter]}</h3>
        <input aria-label="Cerca squadra, torneo o campo" type="search" placeholder="Squadra, torneo o campo" value={query} onChange={e=>{search(e.target.value);more(12)}}/>
        <button className="op-btn" aria-pressed={day} onClick={()=>{choose(!day);more(12)}}>{fmt(date)}</button></div>
      <p className="op-tip">{practice?"Prova isolata. Nessun aggiornamento automatico, avviso o incasso.":"Si riservano solo campi liberi e identificati con certezza. Importo da concordare."} {d.source!=="feed"?"Fonte secondaria, sola lettura.":""} {d.checked?"Ultima registrazione "+new Date(d.checked).toLocaleString("it-IT",{timeZone:"Europe/Rome",dateStyle:"short",timeStyle:"short"})+".":""}</p>
      {rows.slice(0,limit).map(r=><article className={"op-fixture op-"+r.state} key={r.key}>
        <div className="op-when"><b>{fmt(r.date)}</b><small>{r.start} – {r.end}</small></div>
        <div className="op-team"><strong>{r.title}</strong><small>{r.competition} · C{r.mode} · {r.field}</small></div>
        <div className="op-condition"><b>{r.reason}</b>{r.localTime&&(r.state==="busy"||r.state==="review")&&<small>Agenda · {fmt(r.localDate)} alle {r.localTime}</small>}</div>
        <a aria-label={"Apri agenda "+r.title} className="op-open" href={"/area?"+new URLSearchParams({vista:"admin",center:id,data:r.localDate||r.date,ora:r.localTime||r.start})+(r.bookingId&&r.state!=="free"?"#slot="+encodeURIComponent(r.bookingId):"")}><Icon name="chevronRight"/></a>
      </article>)}
      {!rows.length&&<p className="op-tip">Nessuna gara con questi filtri.</p>}
      {rows.length>limit&&<button className="op-btn" onClick={()=>more(limit+24)}>Mostra altre gare · {rows.length-limit}</button>}
    </div>
  </div>;
}

function Panel({id,uid,request,section,practice,date,Icon,changed,Body}){
  const [data,set]=useState(null),[error,fail]=useState(""),[busy,lock]=useState(true),[notice,say]=useState(""),[version,reload]=useState(0);
  const gate=useRef(false),banner=useRef(null);
  useEffect(()=>{
    const abort=new AbortController();
    lock(true);fail("");
    request(uid,{type:"ops",id,practice,date,module:section,op:"load"},abort.signal)
      .then(x=>{if(!abort.signal.aborted)set(x)})
      .catch(e=>{if(!abort.signal.aborted)fail(e.message)})
      .finally(()=>{if(!abort.signal.aborted)lock(false)});
    return ()=>abort.abort();
  },[uid,request,section,id,date,practice,version]);
  useEffect(()=>{if(error)banner.current?.scrollIntoView({block:"center",behavior:"smooth"})},[error]);
  async function run(op,payload={}){
    if(!data||gate.current||busy)return null;
    gate.current=true;lock(true);fail("");say("");
    try{
      const answer=await request(uid,{...payload,type:"ops",id,date,practice,module:section,op,revisions:data.revisions});
      if(answer.saved){
        changed();
        say((answer.count?answer.count+" variazioni registrate. ":"")+(practice?"Salvato nella demo privata.":"Modifiche salvate."));
        reload(n=>n+1);
      }else{
        if(section==="planning"&&op==="preview"&&answer.revisions)set(last=>({...last,revisions:answer.revisions}));
        lock(false);
      }
      return answer;
    }catch(e){fail(e.message);lock(false);return null}finally{gate.current=false}
  }
  return <div className="op-body" aria-busy={busy}>
    {error&&<div className="op-box op-error op-line" role="alert" ref={banner}>{error}<button className="op-btn" onClick={()=>reload(v=>v+1)}>Aggiorna dati</button></div>}
    {notice&&<div className="op-notice" role="status"><Icon name="check"/> {notice}</div>}
    {!data&&busy&&<div role="status" className="op-box op-line"><Icon name="refresh"/> {section==="bgt"?"Confronto il calendario BGT con l’agenda…":"Carico i dati della sede…"}</div>}
    {data&&<Body {...{data,run,busy,section,date,practice,Icon,id}}/>}
  </div>;
}

export default function Operations({sites,uid,request,practice,date,Icon,changed,planning=false}){
  const [current,select]=useState(""),[section,show]=useState(planning?"planning":"bgt"),[reload,update]=useState(0);
  const id=sites.find(x=>x.id===current)?.id||sites[0]?.id;
  const [, ,label,Body]=planning?["planning","download","Sede di destinazione",Planning]:panels.find(x=>x[0]===section);
  if(!id)return null;
  return <div className="op-zone">
    {!planning&&<nav aria-label="Organizzazione sportiva" className="op-nav">{panels.map(([key,icon,name])=>
      <button key={key} aria-pressed={section===key} onClick={()=>show(key)}>
        {icon==="rain"?<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M5 15a4 4 0 0 1 1-8 6.5 6.5 0 0 1 12.5 1A4 4 0 0 1 19 15M9 14l-2 5m7-5-3 8m7-6-1 3"/></svg>:<Icon name={icon} size={18}/>}
        {name}</button>)}</nav>}
    <div className="op-line op-head">
      <h2>{label}</h2>
      {sites.length>1?<select aria-label="Sede di lavoro" value={id} onChange={e=>select(e.target.value)}>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>:<strong>{sites[0].name}</strong>}
      <button className="op-btn" aria-label="Ricarica sezione" title="Ricarica sezione" onClick={()=>update(v=>v+1)}><Icon name="refresh" size={16}/></button>
    </div>
    <Panel key={[section,id,date,reload].join("/")} {...{id,uid,request,section,practice,date,Icon,changed,Body}}/>
  </div>;
}
