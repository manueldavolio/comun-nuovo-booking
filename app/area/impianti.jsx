"use client";
import {useEffect,useState} from "react";
import {defaultMargins,facilitiesCsv,facilityLabels} from "../../public/centri/facilities.mjs";
import "./impianti.css";
import Domotica,{DemoTabs} from "./domotica.jsx";

const services={access:["access"],energy:["lighting","heating"]};
const symbols={access:"gate",lighting:"bulb",heating:"heat"};
const rome=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"});
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(-2));
const amount=n=>n<60?n+" min":Math.floor(n/60)+" h"+(n%60?" "+n%60+" min":"");
const quantity=(n,one,many)=>n+" "+(n===1?one:many);
const reportKey=(items,uid,practice,date,margins,version)=>JSON.stringify([uid,practice,date,margins,version,items.map(x=>[x.id,x.revision])]);

function exportPlans(reports,mode,format){
  const csv=format==="csv";
  let contents;
  if(csv){
    const files=reports.map(facilitiesCsv);
    contents=[files[0],...files.slice(1).map(text=>text.split("\r\n").slice(1).join("\r\n")).filter(Boolean)].join("\r\n");
  }else contents=JSON.stringify(reports,null,2);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([contents],{type:(csv?"text/csv":"application/json")+";charset=utf-8"}));
  a.download="TapPlay-"+(reports[0].practice?"demo-":"")+(mode==="energy"?"impianti":"accessi")+"-"+reports[0].date+"."+format;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function selectServices(report,keys){
  return {
    simulation:true,practice:report.practice,venue:report.venue,date:report.date,timezone:report.timezone,
    asOf:report.asOf,closed:report.closed,margins:Object.fromEntries(keys.map(k=>[k,report.margins[k]])),
    fields:report.fields.map(({number,name,indoor,count,review,windows})=>({number,name,indoor,count,review,
      windows:windows.filter(w=>keys.includes(w.service)&&(indoor||w.service!=="heating"))
        .map(({service,start,end,minutes})=>({service,start,end,minutes}))}))
  };
}
function MarginEditor({keys,margins,save,cancel,Icon}){
  function apply(event){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const next={...margins};
    for(const k of keys)next[k]={before:Number(form.get(k+"-before")),after:Number(form.get(k+"-after"))};
    save(next);
  }
  return <form className="hi-editor" onSubmit={apply}>
    {keys.map(k=><div className="hi-editor-row" key={k}>
      <strong><Icon name={symbols[k]} size={17}/>{facilityLabels[k]}</strong>
      {["before","after"].map((key,i)=>{
        const title=i?"Coda (min)":"Anticipo (min)";
        return <label key={key}>{title}<input type="number" aria-label={facilityLabels[k]+" · "+title}
          name={k+"-"+key} min="0" max="180" required step="1" defaultValue={margins[k][key]}/></label>;
      })}
    </div>)}
    <p>Da 0 a 180 minuti. Il piano rispetta aperture, pause e blocchi di ciascun campo.</p>
    <div className="hi-actions">
      <button className="hi-btn" type="button" onClick={cancel}>Annulla</button>
      <button className="hi-btn hi-primary"><Icon name="check" size={16}/>Applica margini</button>
    </div>
  </form>;
}

function ManualSwitch({slot,label,Icon}){
  const [on,setOn]=useState(()=>{
    try{return sessionStorage.getItem(slot)==="1"}catch{return false}
  });
  function toggle(){
    setOn(!on);
    try{if(on)sessionStorage.removeItem(slot);else sessionStorage.setItem(slot,"1")}catch{/* session storage can be disabled */}
  }
  return <button type="button" className="hi-switch" role="switch" aria-checked={on}
    aria-label={"Simula "+label} onClick={toggle}>
    <Icon name="power" size={14}/>{on?"Acceso":"Spento"}<span aria-hidden="true"/>
  </button>;
}

function Timeline({windows,scale}){
  const position=t=>100*(t-scale.from)/(1440-scale.from)+"%";
  return <div className="hi-timeline" aria-hidden="true">
    <div className="hi-scale">
      {scale.ticks.map(t=><span key={t}>{String(t/60).padStart(2,"0")}</span>)}
    </div>
    <div className="hi-track" style={{"--hi-step":100/(scale.ticks.length-1)+"%"}}>
      {windows.map(w=><i key={w.start} title={w.start+" – "+w.end}
        style={{left:position(minute(w.start)),right:100*(1440-minute(w.end))/(1440-scale.from)+"%"}}/>)}
      {scale.now!==null&&scale.now>=scale.from&&<b className="hi-now" style={{left:position(scale.now)}}/>}
    </div>
  </div>;
}

function SitePlan({report,keys,scale,scope,Icon}){
  const {fields}=report;
  const counts=fields.reduce((n,f)=>n+f.count,0),review=fields.reduce((n,f)=>n+f.review,0);
  const totals=k=>fields.reduce((n,f)=>n+f.windows.reduce((v,w)=>v+(w.service===k?w.minutes:0),0),0);
  return <section className="hi-panel hi-site">
    <div className="hi-head">
      <div className="hi-site-name">
        <h3>{report.venue}</h3>
        <p>{quantity(fields.length,"campo","campi")}<span>·</span>{report.closed?"Centro chiuso":quantity(counts,"prenotazione","prenotazioni")}</p>
      </div>
      <div className="hi-totals">{keys.filter(k=>k!=="heating"||fields.some(f=>f.indoor)).map(k=>
        <div className={"hi-total hi-"+k} key={k}>
          <div className="hi-symbol"><Icon name={symbols[k]} size={19}/></div>
          <div><small>{facilityLabels[k]}</small><strong>{amount(totals(k))}</strong></div>
        </div>)}
      </div>
    </div>
    {review>0&&<p className="hi-warning">Da verificare in agenda · {quantity(review,"prenotazione esclusa","prenotazioni escluse")} per orari o chiusure.</p>}
    {!fields.length&&<p className="hi-message">Nessun campo attivo in questa sede.</p>}
    {fields.map(field=><div className="hi-field" key={field.number}>
      <div className="hi-field-title">
        <h4>{field.name}</h4>
        <div>{field.indoor?"Coperto":"Scoperto"}</div>
      </div>
      <div className="hi-lines">
        {keys.filter(k=>k!=="heating"||field.indoor).map(k=>{
          const windows=field.windows.filter(w=>w.service===k);
          const slot="tp:impianti:"+JSON.stringify([...scope,field.number,k]);
          return <div className={"hi-line hi-"+k+(report.practice?" da-base":"")} key={k}>
            <div className="hi-service"><Icon name={symbols[k]} size={16}/>{facilityLabels[k]}</div>
            <Timeline windows={windows} scale={scale}/>
            <div className="hi-intervals">
              {windows.length?windows.map(w=><span key={w.start}>{w.start} – {w.end}</span>):"Nessuna fascia prevista"}
            </div>
            {!report.practice&&k!=="access"&&<ManualSwitch key={slot} slot={slot} label={facilityLabels[k]+" · "+field.name+" · "+report.venue} Icon={Icon}/>}
          </div>;
        })}
      </div>
    </div>)}
  </section>;
}

export default function Impianti({uid,request,practice=false,items,date,mode,Icon,sites}){
  const demo=practice&&mode==="energy";
  const [board,change]=useState("demo"),[picked,pick]=useState("");
  const [margins,updateMargins]=useState(defaultMargins);
  const [editing,edit]=useState(false),[version,reload]=useState(0);
  const [snapshot,replace]=useState(null);
  const [stamp,setStamp]=useState(()=>rome.format(new Date()));
  const keys=demo?["lighting","heating","access"]:services[mode];
  const signature=reportKey(items,uid,practice,date,margins,version);
  useEffect(()=>{
    const timer=setInterval(()=>setStamp(rome.format(new Date())),30000);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    const [profile,demo,day,settings,,sites]=JSON.parse(signature);
    const controller=new AbortController();
    const results=[];
    let index=0;
    async function worker(){
      while(index<sites.length&&!controller.signal.aborted){
        const i=index++,[id]=sites[i];
        try{
          const data=await request(profile,{type:"facilities",id,practice:demo,date:day,margins:settings},controller.signal);
          if(!data?.simulation||data.date!==day||data.practice!==demo)throw Error("Ricarica il piano della giornata.");
          results[i]={data};
        }catch(e){results[i]={error:e.message||"Impossibile leggere il piano."}}
        if(!controller.signal.aborted)replace({signature,results:results.slice()});
      }
    }
    for(let i=0;i<Math.min(3,sites.length);i++)worker();
    return ()=>controller.abort();
  },[signature,request]);
  const rows=snapshot?.signature===signature?snapshot.results:[];
  const busy=items.some((s,i)=>!rows[i]);
  const reports=rows.map(r=>r?.data&&selectServices(r.data,keys));
  const hasWindows=reports.some(r=>r?.fields.some(f=>f.windows.length));
  const canExport=!busy&&hasWindows&&reports.every(Boolean);
  const early=reports.some(r=>r?.fields.some(f=>f.windows.some(w=>w.start<"06:00")));
  const from=early?0:360;
  const scale={from,ticks:Array.from({length:7},(_,i)=>from+i*(1440-from)/6),now:stamp.startsWith(date+" ")?minute(stamp.slice(-5)):null};
  function save(next){updateMargins(next);edit(false)}
  return <div className={"hi-wrap hi-"+mode}>
    {demo&&<DemoTabs board={board} change={change}/>}
    {demo&&board!=="plan"?(busy?<p className="hi-panel hi-message" role="status">Calcolo delle fasce di prova…</p>:
      rows.some(r=>r?.error)?<div className="hi-panel hi-message" role="alert">Non ho potuto caricare tutti gli impianti. <button className="hn-btn" onClick={()=>reload(v=>v+1)}>Riprova</button></div>:
      <Domotica key={signature} {...{items,rows,uid,sites,board,picked,pick}}/>):<>
    <section className="hi-panel hi-tools">
      <div className="hi-toolbar">
        <div className="hi-title">
          <h2>Piano della giornata</h2>
          <p><i aria-hidden="true"/>{mode==="energy"?"Simulazione · nessun dispositivo collegato":"Solo pianificazione · accesso con personale"}</p>
        </div>
        <div className="hi-actions">
          <button type="button" className="hi-btn" aria-expanded={editing} onClick={()=>edit(v=>!v)}><Icon name="settings" size={16}/>Margini</button>
          <button type="button" className="hi-btn hi-square" disabled={busy} title="Aggiorna il piano" aria-label="Aggiorna il piano" onClick={()=>reload(v=>v+1)}><Icon name="refresh" size={17}/></button>
          {["csv","json"].map(ext=><button type="button" className="hi-btn" key={ext}
            aria-label={"Esporta "+ext.toUpperCase()} disabled={!canExport} onClick={()=>exportPlans(reports,mode,ext)}>
            <Icon name="download" size={16}/>{ext.toUpperCase()}</button>)}
        </div>
      </div>
      {editing?<MarginEditor keys={keys} margins={margins} save={save} cancel={()=>edit(false)} Icon={Icon}/>:<div className="hi-legend">
        <div><Icon name="clock" size={15}/>Ora di Roma</div>
        {keys.map(k=><div key={k}><strong>{facilityLabels[k]}</strong>{margins[k].before} min prima · {margins[k].after} min dopo</div>)}
      </div>}
    </section>
    {!items.length&&<p className="hi-message hi-panel">Nessuna sede disponibile per questo profilo.</p>}
    {items.map((item,i)=>reports[i]?<SitePlan key={item.id} report={reports[i]} keys={keys} scale={scale} scope={[uid,practice,item.id]} Icon={Icon}/>:
      <section className="hi-panel hi-message" key={item.id}>
        <h3>{item.name}</h3>
        {rows[i]?.error?<p role="alert">{rows[i].error} Aggiorna il piano per riprovare.</p>:<p role="status">Calcolo delle fasce in corso…</p>}
      </section>)}
    {items.length>0&&<p className="hi-caption">Le fasce consecutive e sovrapposte sono unite per campo. I totali sommano il tempo dei singoli campi.
      {demo?" Gli esempi aggiunti nel simulatore sono esclusi. Le modifiche ai margini valgono anche per la simulazione.":mode==="energy"&&" I comandi manuali restano in questa scheda e non cambiano il piano."}</p>}
    </>}
  </div>;
}
