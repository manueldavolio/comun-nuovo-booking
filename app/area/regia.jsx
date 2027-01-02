"use client";
import {useEffect,useRef,useState} from "react";
import {Court,sportArt} from "./hub-art.jsx";
import VenueMap from "./regia-map.jsx";
import Plans from "./regia-plan.jsx";
import Screens from "./regia-screen.jsx";
import {tools} from "./regia-tabs.mjs";
import {ask,cascade,clashes,euros,free,hm,lockers,stage,when} from "./regia-model.mjs";
import "./regia.css";

const prompts=["Tutti i martedì liberi dalle 20 alle 22 da febbraio a maggio per una squadra CSI","Quanto abbiamo incassato questa settimana rispetto alla precedente?","Accendi tutte le luci"];
const stories={delay:"Ritardo BGT",swap:"Campo da riempire",rooms:"Cambio spogliatoio"};
const hints=["Coordina la serata","Esplora la sede","Cerca orari e incassi","Confronta i piani","Recupera un’ora","Prepara lo schermo","Evita sovrapposizioni","Prepara la cena","Calcola i margini","Crea una clip"];
const nameOf=(list,id)=>list.find(x=>x.id===id)?.name||"Da assegnare";
const span=e=>hm(e.start)+"–"+hm(e.end);
const bound=(s,min=1,max=50)=>Math.max(min,Math.min(max,Math.round(Number(s)||0)));
const meals=["Pizza margherita","Pasta al pomodoro","Panino vegetariano","Solo bibita"];
const defaults=[10,9,8,3];
const phases=["Da inviare","In cucina","Pronto","Servito"];
function Dinner({events,go,Icon,state,save,focus}){
  const list=events.filter(e=>!e.block);
  const event=list.find(e=>e.id===state.mealId)||list.find(e=>e.fieldId===focus)||list[0];
  if(!event)return <Empty go={go}/>;
  const order=state.orders?.[event.id]||{},phase=order.phase||0;
  const count=order.count??Math.min(50,event.people||10),values=order.values||{},prices=order.prices||defaults;
  function change(patch){save({orders:{...state.orders,[event.id]:{...order,...patch}}})}
  const items=Array.from({length:count},(_,i)=>values[i]??i%meals.length);
  const totals=prices.map((p,i)=>items.filter(k=>k===i).length);
  const amount=totals.reduce((n,k,i)=>n+k*prices[i],0),arrival=event.end+25;
  return <div className="rg-two">
    <section className="rg-box">
      <small className="rg-tag">Dopo gara · il tavolo</small>
      <h2>Una cena di squadra</h2>
      <div className="rg-row">
        <label>Attività<select value={event.id} onChange={e=>save({mealId:e.target.value})}>{list.map(e=><option key={e.id} value={e.id}>{hm(e.start)} · {e.title}{state.orders?.[e.id]?.phase?" · "+phases[state.orders[e.id].phase]:""}</option>)}</select></label>
        <label>Coperti<input type="number" min="1" max="50" disabled={!!phase} value={count} onChange={e=>change({count:bound(e.target.value)})}/></label>
      </div>
      <p>Le scelte iniziali sono di esempio. Personalizza il menù di ogni giocatore.</p>
      <div className="rg-people">{items.map((choice,i)=><label key={i}>Giocatore {i+1}<select disabled={!!phase} value={choice} onChange={e=>change({values:{...values,[i]:Number(e.target.value)}})}>{meals.map((name,j)=><option key={name} value={j}>{name}</option>)}</select></label>)}</div>
    </section>
    <aside className="rg-box rg-ticket">
      <small className="rg-tag">Cucina · comanda simulata</small>
      <h2>{event.title}</h2><p>{phases[phase]} · {count} coperti</p>
      <div className="rg-ticketTime"><Icon name="clock" size={22}/><div><strong>{hm(arrival)}</strong> al tavolo<p>25 minuti dopo la fine{event.delay?" · ritardo di "+event.delay+" min incluso":""}</p></div></div>
      {order.sentAt!=null&&order.sentAt!==arrival&&<p role="status">Comanda aggiornata dalle {hm(order.sentAt)} alle {hm(arrival)}.</p>}
      {meals.map((m,i)=><div className="rg-line" key={m}><b>{totals[i]} × {m}</b><label>€ <input type="number" aria-label={"Prezzo "+m} min="0" max="200" value={prices[i]} disabled={!!phase} onChange={e=>change({prices:prices.map((p,j)=>j===i?bound(e.target.value,0,200):p)})}/></label></div>)}
      <div className="rg-line"><b>Totale</b><h2>{euros(amount)}</h2></div>
      {phase<3&&<button className="rg-cta" onClick={()=>change({phase:phase+1,...(!phase?{sentAt:arrival}:{})})}>{["Invia alla cucina demo","Segna come pronto","Segna come servito"][phase]} <Icon name="arrow" size={16}/></button>}
      {phase>0&&<button className="rg-sub" onClick={()=>change({phase:0,sentAt:null})}>Riapri comanda</button>}
    </aside>
  </div>;
}
function Empty({go}){
  return <section className="rg-box"><h2>Nessuna attività per questa data</h2><p>Cambia giorno o scegli «Serata guidata» per provare un esempio.</p><button className="rg-sub" onClick={()=>go("mappa")}>Esplora la piantina</button></section>;
}
function Dressing({events,rooms,clean,state,save,Icon,go}){
  const list=events.filter(e=>!e.block),config=state.lock||{},issues=list.filter(e=>e.roomIssue);
  const change=patch=>save({lock:{...config,...patch}});
  return <section className="rg-box">
    <div className="rg-line"><div><small className="rg-tag">Turnazione · locali indicativi</small><h2>{issues.length?issues.length+" assegnazioni da rivedere":"Spogliatoi e pulizie"}</h2></div>
      <button className="rg-cta" onClick={()=>change({fixed:{},auto:true})}><Icon name="sparkles" size={17}/>Riassegna tutti</button></div>
    <p>Un locale per gruppo da 20 minuti prima a 20 minuti dopo l’attività. Il riordino richiede altri {clean} minuti. Modifica le capienze per provare la tua configurazione.</p>
    <div className="rg-caps">{rooms.map((r,i)=><label key={r.id}>{r.name}<span><input type="number" value={r.capacity} min="0" max="50" onChange={e=>change({caps:{...config.caps,[i]:bound(e.target.value,0)}})}/> posti</span></label>)}
      <label>Pulizia<span><input type="number" min="0" max="90" value={clean} onChange={e=>change({clean:bound(e.target.value,0,90)})}/> min</span></label>
    </div>
    {!list.length&&<p>Nessun gruppo in agenda per questa data.</p>}
    {list.map(e=><div key={e.id} className="rg-lock">
      <div><h3>{e.title}</h3><p>{span(e)} · {e.sport}</p></div>
      <label>Persone<input type="number" min="1" max="50" value={e.people} onChange={ev=>change({people:{...config.people,[e.id]:bound(ev.target.value)}})}/></label>
      <label>Assegnazione<select value={e.room} onChange={ev=>change({fixed:{...config.fixed,[e.id]:ev.target.value},auto:true})}>
        <option value="">Automatica</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
      </select></label>
      <div><b>{hm(e.roomStart)}–{hm(e.roomEnd)}</b><p className={e.roomIssue?"rg-warn":""}>{e.roomIssue||"Pronto alle "+hm(e.roomEnd+clean)}</p></div>
    </div>)}
    <button className="rg-sub" onClick={()=>go("mappa")}>Controlla sulla piantina <Icon name="arrow" size={17}/></button>
  </section>;
}
function Assistant(props){
  const {fields,busy,state,save,go,Icon}=props;
  const [q,set]=useState(prompts[0]),[result,answer]=useState(null),[omit,exclude]=useState([]),[voice,record]=useState(false),mic=useRef(null);
  useEffect(()=>()=>{mic.current?.abort()},[]);
  const run=value=>{set(value);answer(ask(value,props));exclude([])};
  const picks=(result?.choices||[]).filter(e=>!omit.includes(e.id));
  const engine=typeof window!=="undefined"&&(window.SpeechRecognition||window.webkitSpeechRecognition);
  function listen(){
    if(voice){mic.current?.stop();return}
    const fail=()=>{record(false);answer({message:"Dettatura non disponibile. Prova il microfono della tastiera o scrivi la richiesta."})};
    try{
      const r=mic.current=new engine();
      r.lang="it-IT";r.interimResults=false;r.onresult=e=>run(e.results[0][0].transcript);
      r.onend=()=>record(false);r.onerror=fail;r.start();record(true);
    }catch{fail()}
  }
  function apply(){
    if(result.targets){
      const devices={...state.devices};
      for(const f of result.targets)devices[f.id]={...devices[f.id],[result.key]:result.on};
      save({devices});answer({message:"Comando simulato. Controlla gli interruttori sulla piantina."});return;
    }
    if(!picks.every(e=>free(fields.find(f=>f.id===e.fieldId),e.date,e.start,e.end,busy))){run(q);return}
    save({holds:[...(state.holds||[]),...picks]});
    answer({message:picks.length+" date aggiunte alla simulazione di questa sede. Nessun invio alle squadre."});
  }
  return <div className="rg-two">
    <section className="rg-box"><small className="rg-tag">Assistente · comandi guidati</small><h2>Chiedi alla regia</h2>
      <textarea aria-label="Richiesta" value={q} maxLength={300} onChange={e=>{set(e.target.value);answer(null)}}/>
      <div className="rg-row"><button className="rg-cta" disabled={!q.trim()} onClick={()=>run(q)}>Analizza <Icon name="arrow" size={16}/></button>
        {engine&&<button className="rg-sub" onClick={listen}>{voice?"Ferma dettatura":"Detta a voce"}</button>}</div>
      <p>{engine?"La dettatura può usare il servizio vocale del browser. Evita dati personali.":"Per dettare, usa il microfono della tastiera."}</p>
      {result&&<div className="rg-result" role="status"><h3>{result.message}</h3>
        {result.choices?.length>0&&<><div className="rg-dates">{result.choices.map(e=><label key={e.id}>
          <input type="checkbox" checked={!omit.includes(e.id)} onChange={ev=>exclude(ev.target.checked?omit.filter(x=>x!==e.id):[...omit,e.id])}/>
          {when(e.date)} · {nameOf(fields,e.fieldId)} · {e.sport}
        </label>)}</div><p>{picks.length} selezionate · {euros(picks.reduce((n,e)=>n+e.price,0))} stimati alla tariffa base.</p></>}
        {(result.targets||picks.length>0)&&<button className="rg-cta" onClick={apply}>{result.targets?"Conferma comando demo":"Conferma date in prova"}</button>}
      </div>}
    </section>
    <aside className="rg-box"><small className="rg-tag">Esempi da provare</small><h2>Parti da una domanda</h2>
      {prompts.map(p=><button className="rg-prompt" key={p} onClick={()=>run(p)}>{p}<Icon name="chevronRight" size={15}/></button>)}
      <button className="rg-sub" onClick={()=>go("mappa")}>Vai alla piantina</button>
      {!!state.holds?.length&&<details><summary>{state.holds.length} date in prova</summary><div className="rg-dates">{state.holds.map(e=><p key={e.id}>{when(e.date)} · {span(e)} · {nameOf(fields,e.fieldId)}</p>)}</div>
        <button className="rg-sub" onClick={()=>{save({holds:[]});answer(null)}}>Rimuovi date di prova</button></details>}
    </aside>
  </div>;
}
function Director({fields,events,rooms,scene,site,minute,go,Icon,state,save,guided,clean}){
  const [preview,review]=useState(false);
  const match=events.find(e=>e.delay),plan=cascade(match,events,fields);
  const swaps=state.plan?.swapDone;
  const issues=events.filter(e=>e.roomIssue),fix=lockers(events,{...state.lock,fixed:{}});
  const groups=events.filter(e=>!e.block),live=groups.filter(e=>e.start<=minute&&minute<e.end);
  const collision=events.some((a,i)=>events.slice(i+1).some(b=>a.fieldId===b.fieldId&&clashes(a,b)));
  const attention=match&&!state.moves?"delay":issues.length?"rooms":guided&&scene==="swap"&&!swaps?"swap":"";
  const solved=(guided||state.moves)&&!attention&&!collision;
  const shifted=groups.filter(e=>state.moves?.[e.id]);
  function approve(){
    if(attention==="delay"&&plan)save({moves:plan.moves});
    if(attention==="rooms"&&!fix.events.some(e=>e.roomIssue))save({lock:{...state.lock,fixed:{},auto:true}});
    review(false);
  }
  return <>
    {!guided&&groups.length>0&&!state.moves&&<div className="rg-hour">
      <b>Simula un ritardo</b>
      <select aria-label="Attività in ritardo" value={state.lateId||""} onChange={e=>{review(false);save({lateId:e.target.value})}}>
        <option value="">Nessun ritardo</option>
        {groups.filter(e=>!state.plan?.moves?.[e.id]).map(e=><option key={e.id} value={e.id}>{hm(e.start)} · {nameOf(fields,e.fieldId)} · {e.title}</option>)}
      </select>
    </div>}
    <div className="rg-two rg-dashboard">
      <section className="rg-hero">
        <div className="rg-hd"><span className="rg-signal"/> {site.name} · {hm(minute)}</div>
        <h2>{attention==="delay"?"La "+(match.bgt?"gara BGT":"prenotazione")+" finirà "+match.delay+" minuti dopo":attention==="swap"?"Si è liberata l’ora delle 20":attention==="rooms"?"Due gruppi, uno spogliatoio":collision?"Verifica i turni in conflitto":solved?"Serata riallineata":groups.length?"Nessun conflitto rilevato":"Nessuna partita in agenda"}</h2>
        {attention==="delay"?<>
          <p>{match.title} termina alle {hm(match.end)}. {plan?.affected.length?"Il prossimo gruppo è atteso sullo stesso campo alle "+hm(plan.affected[0].start)+".":plan?"Nessun altro turno da spostare.":""}</p>
          <div className="rg-lag" role="group" aria-label="Ritardo partita">{[10,20,30].map(n=><button key={n} aria-pressed={match.delay===n} onClick={()=>{review(false);save({delay:n})}}>+{n} min</button>)}</div>
        </>:<p>{attention==="swap"?"Il gruppo delle 21 è flessibile. Proponi l’anticipo e verifica se la squadra in lista d’attesa accetta le 21.":
          attention==="rooms"?"Gli orari di utilizzo o di pulizia si sovrappongono, oppure lo spazio è insufficiente. Verifica una nuova assegnazione.":
          collision?"C’è una sovrapposizione sul campo. Verifica gli orari prima di procedere.":
          solved&&state.moves?(shifted.length?"Attività successiva alle "+hm(shifted[0].start)+". ":"")+"Luci, spogliatoi e arrivo in cucina seguono il nuovo orario.":
          solved&&scene==="swap"?"Entrambi i gruppi hanno accettato nella prova. Il nuovo turno vale "+euros(swaps.extra.price)+".":
          solved?"Le assegnazioni rispettano le capienze e lasciano "+clean+" minuti di pulizia.":
          "Esplora la sede o prova un comando. Per simulare gli imprevisti scegli Serata guidata."}</p>}
        {attention==="swap"?<button className="rg-lime" onClick={()=>go("scambi")}>Proponi lo scambio <Icon name="arrow" size={16}/></button>:
          attention&&!(attention==="delay"&&!plan)?<button className="rg-lime" aria-expanded={preview} onClick={()=>review(!preview)}>{preview?"Chiudi anteprima":"Vedi proposta"} <Icon name="chevronDown" size={16}/></button>:
          <button className="rg-lime" onClick={()=>go("mappa")}>Apri piantina <Icon name="arrow" size={16}/></button>}
        {attention==="delay"&&!plan&&<p>Una gara fissa, un blocco o la chiusura impediscono lo spostamento. Nessuna modifica applicata.</p>}
        {preview&&attention&&<div className="rg-preview">
          {attention==="delay"&&plan&&!plan.affected.length&&<p>{match.title} · spogliatoio fino alle {hm(match.end+20)} · tavolo alle {hm(match.end+25)}</p>}
          {attention==="delay"&&plan?.affected.map(e=><div key={e.id}>
            <strong>{e.title} · {nameOf(fields,e.fieldId)}</strong>
            <p>{span(e)} → {hm(e.to)}–{hm(e.until)}</p>
            <p>Accesso allo spogliatoio dalle {hm(e.to-20)} · luci fino alle {hm(e.until+10)} · tavolo alle {hm(e.until+25)}</p>
          </div>)}
          {attention==="rooms"&&fix.events.filter(e=>!e.block).map(e=><p key={e.id}>{e.title} → {e.roomIssue||nameOf(rooms,e.room)} · {hm(e.roomStart)}–{hm(e.roomEnd)}</p>)}
          {attention==="rooms"&&fix.events.some(e=>e.roomIssue)?<button className="rg-lime" onClick={()=>go("spogliatoi")}>Verifica capienze</button>:
            <button className="rg-lime" onClick={approve}>Conferma nella demo <Icon name="arrow" size={16}/></button>}
        </div>}
      </section>
      <section className="rg-box rg-evening">
        <button className="rg-art" onClick={()=>go("mappa")}><Court kind={sportArt({fields})}/><span><Icon name="map" size={16}/>Piantina 3D</span></button>
        <div className="rg-line"><h3>In agenda</h3><span>{live.length} in corso</span></div>
        <div className="rg-stream">{events.map(e=><button key={e.id} onClick={()=>go("mappa",e.fieldId)}>
          <b>{hm(e.start)}</b><span className={e.start<=minute&&minute<e.end?"rg-now":""}><b>{e.title}</b><small>{nameOf(fields,e.fieldId)} · fino alle {hm(e.end)}</small></span><Icon name="chevronRight" size={15}/>
        </button>)}{!events.length&&<p>Seleziona un altro giorno o la serata guidata.</p>}</div>
      </section>
    </div>
    <div className="rg-line"><h2>Esplora la demo</h2><small>10 funzioni</small></div>
    <nav className="rg-explore">{tools.map(([key,icon,short],i)=><button key={key} aria-current={i===0?"page":undefined} onClick={()=>go(key)}><Icon name={icon} size={22}/><b>{short}</b><small>{hints[i]}</small></button>)}</nav>
  </>;
}

function Studio({tab,site,guided,date,state,save,Icon,navigate}){
  const info=stage(site.regia,date,state,guided);
  const {events,fields}=info,minute=state.minute??1090;
  const devices=Object.fromEntries(fields.map(f=>{
    const near=minutes=>events.some(e=>!e.block&&e.fieldId===f.id&&minute>=e.start-minutes&&minute<e.end+10);
    return [f.id,{light:near(10),heat:f.indoor&&near(30),...state.devices?.[f.id]}];
  }));
  function toggle(id,key){save({devices:{...state.devices,[id]:{...state.devices?.[id],[key]:!devices[id][key]}}})}
  function go(next,focus){
    save({focus});
    navigate(next);
  }
  const props={...info,site,tab,date,state,save,Icon,go,guided,focus:state.focus,minute,devices,toggle};
  return <>
    <nav className="rg-tabs" aria-label="Strumenti della demo">
      {tools.slice(0,2).map(([k,icon,name])=><button key={k} aria-current={tab===k?"page":undefined} onClick={()=>go(k)}><Icon name={icon} size={16}/>{name}</button>)}
      <select aria-label="Tutte le funzioni" value={["regia","mappa"].includes(tab)?"":tab} onChange={e=>go(e.target.value)}><option value="" disabled>Altri strumenti</option>{tools.map(([k,,short])=><option key={k} value={k}>{short}</option>)}</select>
      <label className="rg-time"><Icon name="clock" size={16}/><b>{hm(minute)}</b><Icon name="chevronDown" size={14}/><input aria-label="Ora simulata" lang="it" type="time" onClick={e=>{try{e.currentTarget.showPicker?.()}catch{}}} value={hm(minute)} onChange={e=>{if(e.target.value){const [h,m]=e.target.value.split(":");save({minute:60*h+Number(m)})}}}/></label>
    </nav>
    {tab==="mappa"&&<div className="rg-hour">
      <b>{hm(minute)}</b><input aria-label="Scorri la giornata" type="range" min="0" max="1439" value={minute} onChange={e=>save({minute:+e.target.value})}/>
      <button onClick={()=>save({devices:{}})}>Ripristina luci e clima automatici</button>
    </div>}
    {tab==="regia"?<Director {...props}/>:tab==="mappa"?<VenueMap {...props}/>:
      tab==="assistente"?<Assistant {...props}/>:tab==="spogliatoi"?<Dressing {...props}/>:tab==="terzotempo"?<Dinner {...props}/>:
      ["tv","replay"].includes(tab)?<Screens {...props} state={state.screen||{}} save={patch=>save({screen:{...state.screen,...patch}})}/>:
      <Plans {...props} state={state.plan||{}} save={patch=>save({plan:{...state.plan,...patch}})}/>}
  </>;
}
export default function Regia({tab,sites,selected,select,date,go,Icon}){
  const [guided,guide]=useState(true),[store,write]=useState({});
  const options=sites.filter(s=>s.regia?.fields?.length);
  const site=options.find(s=>s.id===selected)||options.find(s=>s.regia.scene==="delay")||options[0];
  const id=site?.id+"-"+guided;
  const [version,reset]=useState(0);
  useEffect(()=>{if(!selected&&site)select(site.id)},[selected,site,select]);
  if(!site)return <div className="hn-panel hn-empty">Nessun campo disponibile nella demo privata.</div>;
  const save=patch=>write(all=>({...all,[id]:{...all[id],...patch}}));
  return <div className="rg-base">
    <div className="rg-controls">
      <div className="rg-seg">{[true,false].map(flag=><button key={String(flag)} aria-pressed={flag===guided} onClick={()=>guide(flag)}>{flag?"Serata guidata":"Agenda demo"}</button>)}</div>
      <p>{guided?"Eventi e orari di esempio.":"Orari della demo privata."} Prove locali, senza invii o comandi reali. Cambiando giorno o uscendo dagli strumenti le prove si azzerano.</p>
      <button className="rg-reset" onClick={()=>{write(all=>({...all,[id]:{}}));reset(n=>n+1)}}><Icon name="refresh" size={15}/>Ricomincia</button>
    </div>
    <div className="rg-sites" role="group" aria-label="Sedi della regia">
      {options.map(s=><button key={s.id} aria-pressed={site.id===s.id} onClick={()=>select(s.id)}><i/><span><b>{s.name}</b><small>{guided?stories[s.regia.scene]:s.regia.fields.map(f=>f.name).join(" · ")}</small></span></button>)}
    </div>
    <Studio key={id+version} {...{site,tab,date,save,Icon,guided}} state={store[id]||{}} navigate={go}/>
  </div>;
}
