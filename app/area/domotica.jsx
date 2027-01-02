"use client";
import {useEffect,useState,useRef} from "react";
import ArenaDemo from "./arena-demo.jsx";
import Setup from "./domotica-setup.jsx";
import {Icon,sportArt} from "./hub-art.jsx";
import {at,demoCourts,dryRun,duration,icon,readout,rehearse,time,title,variants} from "./domotica.mjs";
import "./domotica.css";

const range=b=>time(b.start)+" – "+time(b.end);
const fmt=n=>n.toLocaleString("it-IT",{maximumFractionDigits:2});
const names={lighting:["Spente","Accese"],access:["Scaduto","Valido"],heating:["Spento","Acceso"]};
const short={heating:"Clima",lighting:"Luci",access:"Ingresso"};
function Transport({pause=false}){
  return <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
    <path d={pause?"M5 4h5v16H5zM14 4h5v16h-5z":"M6 3.8Q6 2 7.8 3L21 11Q22.5 12 21 13L7.8 21Q6 22 6 20z"}/>
  </svg>;
}
function Fleet({courts,now,current,state,choose,failed}){
  if(courts.length<2)return null;
  return <section className="da-fleet hn-panel">
    <div className="hn-split"><h3>Impianti alle {time(now)}</h3><span className="da-muted">Simulazione</span></div>
    {courts.map(c=>{
      const active=c===current;
      const isOn=k=>active?state[k]:at(c.schedule[k],now);
      return <button key={c.id} aria-pressed={active} onClick={()=>choose(c.id)}>
        <span><b>{c.report.venue}</b><small>{c.field.name}</small></span>
        {["heating","access","lighting"].map(k=>{
          const available=c.keys.includes(k),error=k==="lighting"&&active&&failed;
          const txt=title[k]+" · "+(!available?"Assente":error?"Guasto":names[k][Number(isOn(k))]);
          return <i className={error?"da-bad":!available?"da-none":isOn(k)?"da-on-"+k:""} key={k} title={txt} aria-label={txt} role="img"><Icon name={icon[k]} size={15}/></i>;
        })}
        <Icon name="chevronRight" size={15}/>
      </button>;
    })}
    <small>Gli altri campi seguono l’agenda. Selezionane uno per provare le sue prenotazioni.</small>
  </section>;
}
function Energy({model}){
  const [kw,power]=useState("4"),[rate,tariff]=useState("0.25");
  const valid=kw!==""&&rate!==""&&+kw>=0&&+kw<=1000&&+rate>=0&&+rate<=10;
  const kWh=model.lightMinutes/60*Number(kw);
  return <section className="hn-panel da-cost">
    <h3>Consumi della giornata</h3>
    <div className="da-data">
      <div><small>Luci</small><b>{duration(model.lightMinutes)}</b></div>
      {model.keys.includes("heating")&&<div><small>Riscaldamento</small><b>{duration(model.heatMinutes)}</b></div>}
      <div><small>Solo luci</small><b>{valid?fmt(kWh)+" kWh":"—"}</b></div>
      <div><small>Costo luci</small><b>{valid?(kWh*+rate).toLocaleString("it-IT",{style:"currency",currency:"EUR"}):"—"}</b></div>
    </div>
    <details><summary>Modifica i valori di esempio</summary>
      <div className="da-tariffs">
        <label>Potenza luci (kW)<input type="number" step="any" min="0" max="1000" value={kw} onChange={e=>power(e.target.value)}/></label>
        <label>Prezzo (€/kWh)<input type="number" step="any" min="0" max="10" value={rate} onChange={e=>tariff(e.target.value)}/></label>
      </div>
    </details>
    <small>{valid?"Stima con "+fmt(+kw)+" kW a "+fmt(+rate)+" €/kWh.":"Inserisci 0–1.000 kW e 0–10 €/kWh."} Il piano comprende l’agenda e la prova, senza guasti o interventi manuali.</small>
  </section>;
}
function Trace({court,model,now,manual,fault}){
  const example=dryRun(court,model,now,manual,fault);
  if(!example)return null;
  function download(){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([JSON.stringify(example,null,2)],{type:"application/json"}));
    a.download="TapPlay-prova-"+example.date+"-"+example.scenario+".json";
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  return <details className="hn-panel da-trace">
    <summary>Registro della simulazione · {example.asOf}</summary>
    <p>Richieste e risposte simulate per lo scenario selezionato, fino all’ora indicata. Cambiando orario si ricalcola il registro e si azzerano le prove manuali.</p>
    {!example.trace.length?<p>Nessun evento impianto in questa parte della prova.</p>:example.trace.map((row,i)=>
      <div key={i} className="da-entry">
        <time>{row.time}</time><b>{title[row.service]}</b>
        <span>{row.source==="manual"?"Manuale":row.source==="initial"?"Già attivo":"Da piano"}</span>
        <span>{row.requested?"Attiva":"Disattiva"}</span>
        <strong className={row.observed===null?"da-alert":""}>{row.observed===null?"Senza risposta":"Confermato"}</strong>
      </div>)}
    <button className="hn-btn" onClick={download}><Icon name="download" size={16}/>Scarica prova JSON</button>
  </details>;
}
function Rehearsal({court,courts,focus,choose,kind}){
  const [scene,setScene]=useState("normal");
  const player=useRef(null);
  function reveal(){
    if(player.current?.getBoundingClientRect().top<0)player.current.scrollIntoView({block:"start"});
  }
  const [manual,setManual]=useState({}),[fault,setFault]=useState(false);
  const model=rehearse(court,focus,scene);
  const {start,end,events,keys}=model;
  const [now,setTime]=useState(start),[running,play]=useState(false);
  const {expected,state,temperature,failed}=readout(model,now,manual,fault);
  const next=events.find(e=>e.t>now)?.t;
  const step=events.findLastIndex(e=>e.t<=now);
  const {following,delayed}=variants(court,focus);
  const hasManual=Object.keys(manual).length>0;
  const last=next==null;
  const captions={
    normal:focus.extra?"Partita di esempio aggiunta solo alla simulazione.":"Questa partita proviene dall’agenda demo.",
    delay:"Inizio posticipato di 30 minuti. Anticipi e spegnimenti seguono il nuovo orario.",
    cancel:"Partita rimossa dalla prova. Restano attive solo le fasce richieste dalle altre prenotazioni.",
    pair:"Secondo turno "+(following?range(following):"")+". Al cambio le luci restano accese."
  };
  function jump(t){
    play(false);setTime(t);setManual({});setFault(false);reveal();
  }
  function change(key){
    const plan=rehearse(court,focus,key);
    setScene(key);jump(plan.start);
  }
  function togglePlay(){
    if(running){play(false);return}
    if(last)setTime(start);
    setFault(false);setManual({});play(true);
  }
  useEffect(()=>{
    if(!running||next==null)return;
    const id=setTimeout(()=>{
      setTime(next);if(next===end)play(false);
    },1900);
    return ()=>clearTimeout(id);
  },[running,next,end]);
  function alarm(){
    if(fault){setFault(false);reveal();return}
    const atLight=model.active.windows.find(w=>w.service==="lighting");
    if(!atLight)return;
    jump(atLight.start);setFault(true);
  }
  function flip(k){
    play(false);
    setManual(m=>{
      const changed={...m};
      if(k in changed)delete changed[k];
      else changed[k]=!expected[k];
      return changed;
    });
  }
  const mainLabel=failed?"Luci senza conferma":hasManual?"Comando manuale":
    events[Math.max(0,step)].list.map(i=>i.label).join(" · ");
  const choices=[
    ["normal","Partita",true],["pair","Due turni",!!following],
    ["delay","+30 min",!!delayed],["cancel","Disdetta",true]
  ];
  return <>
    <div className="da-stage">
      <section className="da-player" ref={player}>
        <div className="da-screen">
          <div className="da-brow"><span><i/> Simulazione</span><span>{court.field.indoor?"Coperto":"Scoperto"}</span></div>
          <div className="da-picture"><ArenaDemo {...state} fault={failed} indoor={court.field.indoor} occupied={state.booking} kind={kind}/></div>
          <div className="da-time">
            <strong>{time(now)}</strong>
            <div aria-live="polite"><b>{mainLabel}</b>
              <span>{temperature!==null?fmt(temperature)+" °C indicativi · ":""}{state.booking?"Campo occupato":"Campo libero"}</span>
            </div>
          </div>
        </div>
        <div className="da-readouts">
          {keys.map(k=>{
            const error=failed&&k==="lighting";
            return <div key={k} className={error?"da-bad":state[k]?"da-on-"+k:""}>
              <i><Icon name={icon[k]} size={18}/></i><div><span>{k==="access"?"Pass":short[k]}</span>
                <strong>{error?"Guasto":k==="access"&&!state[k]?"Inattivo":names[k][Number(state[k])]}</strong></div>
            </div>;
          })}
        </div>
        <div className="da-transport">
          <div className="da-scrub"><span>{time(start)}</span>
            <input type="range" min={start} max={end} value={now} step="1" onChange={e=>jump(Number(e.target.value))}
              style={{"--pos":(now-start)*100/(end-start)+"%"}} aria-label="Orario simulato" aria-valuetext={time(now)}/>
            <span>{time(end)}</span></div>
          <div className="da-controls">
            <button type="button" className="da-play" onClick={togglePlay}><Transport pause={running}/>{running?"Pausa":last?"Rivedi demo":now===start?"Avvia demo":"Riprendi"}</button>
            <button type="button" onClick={()=>jump(next)} disabled={last} aria-label="Evento successivo">Avanti <Icon name="chevronRight" size={15}/></button>
            <button type="button" onClick={()=>change("normal")} aria-label="Ripristina simulazione" title="Ripristina simulazione"><Icon name="refresh" size={16}/></button>
          </div>
        </div>
      </section>
      <section className="da-script hn-panel">
        <div className="hn-split"><h3>Prova uno scenario</h3><span className="da-range">{range(model.active)}</span></div>
        <div className="da-choices">{choices.map(([key,text,ok])=>
          <button key={key} disabled={!ok} aria-pressed={scene===key} onClick={()=>change(key)}>{text}</button>)}</div>
        <p>{captions[scene]}{(!following||!delayed)?" Le opzioni in grigio non rientrano negli spazi liberi.":""}</p>
        <div className="da-events">
          {events.map(({t,list},i)=><button key={t} onClick={()=>jump(t)} aria-current={i===step?"step":undefined} className={i<step?"da-done":""}>
            <time>{time(t)}</time><i><Icon name={i<step?"check":icon[list[0].key]} size={14}/></i>
            <span>{i===step&&(failed||hasManual)?mainLabel:list.map(x=>x.label).join(" · ")}</span></button>)}
        </div>
        <button className="da-fault" disabled={scene==="cancel"} aria-pressed={fault} onClick={alarm}>
          <Icon name={failed?"refresh":"bell"} size={16}/>{failed?"Ripristina le luci":"Simula guasto luci"}</button>
        {failed&&<p className="da-alert" role="alert">L’impianto non conferma l’accensione. Il custode dovrebbe verificare sul posto. Nessun avviso inviato.</p>}
      </section>
    </div>
    <div className="da-more">
      <section className="da-manual hn-panel"><h3>Comandi di prova</h3>
        <p>Nessun impianto collegato. Al prossimo evento torna la modalità automatica.</p>
        {keys.filter(k=>k!=="access").map(k=><div key={k} className="hn-split"><div><Icon name={icon[k]} size={17}/> {title[k]}</div>
          <button type="button" className="da-switch hi-switch" disabled={failed&&k==="lighting"} role="switch" aria-checked={state[k]} onClick={()=>flip(k)}
            aria-label={"Simula "+title[k]}>{k in manual?"Manuale":"Auto"}<span/></button>
        </div>)}
        <small>Il pass è solo illustrativo. Nessun codice generato.</small>
      </section>
      <Energy model={model}/>
      <Fleet {...{courts,now,current:court,state,choose,failed}}/>
    </div>
    <Trace {...{court,model,now,manual,fault}}/>
  </>;
}

export function DemoTabs({board,change}){
  return <div className="da-tabs" role="group" aria-label="Domotica">
    {[["demo","bolt","Simulatore"],["plan","calendar","Piano orari"],["setup","settings","Scheda tecnica"]].map(([key,symbol,text])=>
      <button key={key} type="button" aria-pressed={key===board} onClick={()=>change(key)}><Icon name={symbol} size={16}/>{text}</button>)}
  </div>;
}

export default function Domotica({items,rows,uid,sites,board,picked,pick}){
  const [selected,select]=useState(null);
  const courts=demoCourts(rows,items);
  const target=courts.find(c=>c.id===picked)||courts.find(c=>c.field.indoor&&c.preferred?.extra&&c.preferred.start===1260)||
    courts.find(c=>c.field.indoor&&c.preferred)||courts.find(c=>c.preferred)||courts[0];
  if(!target)return <p className="hi-panel hi-message">Nessun campo disponibile nella giornata.</p>;
  const {field,report,scope,options}=target;
  const focus=options[selected]||target.preferred;
  const resource=sites.find(s=>s.id===scope)?.courts.find(r=>r.name===field.name);
  const kind=field.indoor?sportArt({courts:resource?[resource]:[]}):"grass";
  const choose=id=>{
    pick(id);select(null);
    window.scrollTo(0,0);
  };
  return <>
    <div className="da-selectors">
      <label><Icon name="building" size={16}/>
        <select value={target.id} aria-label="Campo della simulazione" onChange={e=>choose(e.target.value)}>
          {courts.map(c=><option key={c.id} value={c.id}>{c.report.venue} · {c.field.name}</option>)}
        </select><Icon name="chevronDown" size={15}/>
      </label>
      {board==="demo"&&focus&&<label><Icon name="calendar" size={16}/>
        <select aria-label="Prenotazione da simulare" value={options.indexOf(focus)} onChange={e=>select(Number(e.target.value))}>
          {options.map((b,i)=><option key={i} value={i}>{range(b)} · {b.extra?"Esempio":"Agenda demo"}</option>)}
        </select><Icon name="chevronDown" size={15}/>
      </label>}
    </div>
    {board==="setup"?<Setup {...{report,field,uid,scope,Icon}}/>:
      !focus?<section className="hi-panel hi-message"><h3>{report.closed?"Centro chiuso":"Nessuna partita disponibile"}</h3>
        <p>{field.review?"Verifica gli orari delle prenotazioni nell’agenda demo.":"Prova un’altra data o seleziona un campo diverso. Nessuna accensione prevista."}</p></section>:
        <Rehearsal key={target.id+"-"+focus.start} court={target} {...{courts,focus,choose,kind}}/>}
  </>;
}
