"use client";
import {useState} from "react";

const stack={display:"grid",gap:14,minWidth:0};
const short=s=>s.split("-").reverse().join("/");
const dateTime=t=>new Date(t).toLocaleString("it-IT",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Rome"});
const hours=n=>Math.floor(n/60)+" h"+(n%60?" "+n%60+" min":"");
const end=(t,n)=>new Date(Date.parse("2000-01-01T"+t+":00Z")+n*60000).toISOString().slice(11,16).replace(/^00:00$/,"24:00");
const tile={...stack,gap:9,padding:15,borderRadius:14,overflowWrap:"anywhere"};
function FieldCard({r,active,onSelect}){
  const limit=r.hours*60,over=r.hours&&r.minutes>=limit;
  const tone=over?"#c04730":r.due?"#b5630a":"#176654";
  const progress=n=>Math.min(100,100*n/limit)+"%";
  return <button type="button" aria-pressed={active} onClick={onSelect} style={{...tile,textAlign:"left",cursor:"pointer",
    background:active?"#eff4ff":"#fff",border:"1px solid "+(active?"#315eda":"#dbe3ee"),alignContent:"start"}}>
    <b>{r.name}{!r.active?" · Disattivato":""}</b>
    <div><strong style={{fontSize:21}}>{hours(r.minutes)}</strong>{r.hours&&" / "+r.hours+" h"}</div>
    {r.hours&&<div aria-hidden="true" style={{height:7,background:"#dfe6f3",borderRadius:8,overflow:"hidden",position:"relative"}}>
      <div style={{height:7,background:"#acc5ff",width:progress(r.minutes+r.future)}}/>
      <div style={{position:"absolute",top:0,height:7,background:tone,width:progress(r.minutes)}}/>
    </div>}
    <b style={{color:tone}}>{over?"Soglia raggiunta":r.due?"Prevista il "+short(r.due):r.hours?hours(limit-r.minutes)+" alla soglia":"Soglia da definire"}</b>
    <small>Prossimi 30 giorni · {hours(r.future)}</small>
    {r.planned>0&&<small>Interventi in agenda · {r.planned}</small>}
  </button>;
}
export default function Maintenance(props){
  return <Dashboard key={props.data.id} {...props}/>;
}
function Dashboard({data,run,busy,date,practice}){
  const [picked,pick]=useState(null);
  const current=data.fields.find(r=>r.id===picked)||data.fields[0];
  return <div style={stack}>
    <section className="op-box" style={stack}>
      <h2>Manutenzione per ore di utilizzo</h2>
      <p className="op-tip">Stima sull’agenda fino a oggi e proiezione sui prossimi 30 giorni. Contiamo prenotazioni confermate e corsi, escludendo chiusure, disdette e assenze registrate. Due metà occupate insieme valgono una sola fascia sul campo intero.</p>
      {current?<div className="op-grid">{data.fields.map(r=>
        <FieldCard key={r.id} r={r} active={r===current} onSelect={()=>pick(r.id)}/>)}</div>:<p>Nessun campo disponibile.</p>}
    </section>
    {current&&<Editor key={JSON.stringify([current.id,date,current.hours,data.revisions])}
      {...{run,busy,date,practice,data}} r={current} jobs={data.jobs.filter(j=>j.field===current.id)}/>}
  </div>;
}
function Editor({r,jobs,run,busy,date,data,practice}){
  const [minutes,change]=useState(60),[result,display]=useState(null),[chosen,choose]=useState("");
  const [tech,assign]=useState(""),[task,select]=useState(data.tasks[0]),[ask,confirm]=useState(null);
  const [when,start]=chosen.split("/");
  const details={minutes,task,technician:tech,when,start};
  const action=(op,payload,text,question,disabled=false)=>{
    const selected=ask===op+(payload.job||"");
    return selected?<div style={{...tile,background:"#edf3ff"}}><strong>{question}</strong>
      <div className="op-line"><button type="button" className="op-btn op-main" disabled={busy||disabled}
        onClick={async()=>{if(await run(op,{field:r.id,...payload,confirmed:true})){confirm(null);display(null);choose("")}}}>Conferma</button>
        <button type="button" className="op-btn" disabled={busy} onClick={()=>confirm(null)}>Indietro</button></div></div>:
      <button type="button" className={"op-btn"+(op==="plan"?" op-main":"")} disabled={busy||disabled}
        onClick={()=>confirm(op+(payload.job||""))}>{text}</button>;
  };
  return <div style={stack} onChange={()=>confirm(null)}>
    {r.active&&<section className="op-box" style={stack}>
      <h2>{r.name}</h2>
      <p className="op-tip">{r.last?"Contatore azzerato il "+dateTime(r.last):"Calcolo dall’inizio dello storico disponibile."} La soglia è un promemoria interno. Non blocca il campo da sola.</p>
      <form className="op-line" onSubmit={async e=>{
        e.preventDefault();
        await run("set",{field:r.id,hours:Number(new FormData(e.currentTarget).get("hours")),confirmed:true});
      }}>
        <label>Soglia in ore<input name="hours" required type="number" min="1" max="10000" step="1" placeholder="Ore di utilizzo" defaultValue={r.hours||""}/></label>
        <button className="op-btn" disabled={busy}>Salva soglia</button>
      </form>
      <h3>Organizza un intervento</h3>
      <div className="op-grid">
        <label>Attività<select value={task} onChange={e=>select(e.target.value)}>{data.tasks.map(t=><option key={t}>{t}</option>)}</select></label>
        <label>Tecnico o squadra<input maxLength={55} placeholder="Nome, senza contatti" value={tech} onChange={e=>assign(e.target.value)}/></label>
        <label>Durata<select disabled={busy} value={minutes} onChange={e=>{change(Number(e.target.value));display(null);choose("")}}>
          {[30,60,90,120,180].map(n=><option key={n} value={n}>{n} min</option>)}</select></label>
      </div>
      <p className="op-tip">L’assegnazione resta nel registro interno. Nessun messaggio al tecnico. {practice?"I blocchi interessano solo la demo.":"Il blocco rende il campo indisponibile in agenda."}</p>
      <div className="op-line">
        <button type="button" className="op-btn op-main" disabled={busy} onClick={async()=>{
          confirm(null);choose("");display(await run("previewSlots",{field:r.id,minutes}));
        }}>Cerca 7 giorni dal {short(date<data.today?data.today:date)}</button>
        {action("register",{task,technician:tech},"Registra lavoro già svolto","Registrare l’intervento di "+tech+" e azzerare ora le ore di "+r.name+"? L’agenda resta invariata.",tech.trim().length<2)}
      </div>
      {result&&(result.days.length?<div style={{...tile,background:"#f1f5ff"}}>
        <label>Fasce libere<select value={chosen} onChange={e=>choose(e.target.value)}>
          <option value="">Scegli giorno e orario</option>
          {result.days.map(d=><optgroup key={d.date} label={short(d.date)}>{d.starts.map(t=>
            <option key={t} value={d.date+"/"+t}>{short(d.date)} · {t} – {end(t,minutes)}</option>)}</optgroup>)}
        </select></label>
        {tech.trim().length<2&&<small>Inserisci il nome del tecnico per pianificare.</small>}
        {chosen&&<div>{action("plan",details,"Pianifica e blocca campo",
          "Bloccare "+r.name+" il "+short(when)+" dalle "+start+" alle "+end(start,minutes)+" per "+tech+"?",tech.trim().length<2)}</div>}
      </div>:<p role="status">Nessuna fascia libera. Prova con un’altra durata o cambia la data in alto.</p>)}
    </section>}
    <section className="op-box" style={stack}>
      <h3>Registro interventi · {r.name}</h3>
      {!jobs.length&&<p className="op-tip">Nessun intervento registrato per questo campo.</p>}
      {jobs.map(j=><article key={j.id} style={{...tile,background:j.review?"#fff1db":"#f4f7fc"}}>
        <b>{short(j.date)} · {j.start}{j.end&&" – "+j.end} · {j.task}</b>
        <div>{j.technician} · {j.done?"Eseguito il "+dateTime(j.done):j.status==="cancelled"?"Annullato":j.review?"Blocco modificato o rimosso. Controlla l’agenda.":"Pianificato"}</div>
        {j.status==="planned"&&<div className="op-line">
          {j.canComplete&&action("complete",{job:j.id},"Segna eseguito","Azzerare il contatore ora? Il campo resta bloccato per tutta la fascia prevista.")}
          {action("cancel",{job:j.id},j.review?"Archivia come annullato":"Annulla intervento",
            j.review?"Archiviare senza modificare il blocco in agenda?":"Annullare l’intervento e rimuovere il blocco dall’agenda?")}
        </div>}
      </article>)}
    </section>
  </div>;
}
