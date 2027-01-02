"use client";
import {useState} from "react";
import {allocate,booking,criteria,dates,defaults,exchange,exchangeChoices,forecast,hm,nextDay,sampleRequests,season} from "./regia-plan.mjs";
import "./regia-plan.css";

const eur=n=>n.toLocaleString("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:0});
const num=n=>n.toLocaleString("it-IT",{maximumFractionDigits:2});
const day=d=>new Date(d+"T12:00Z").toLocaleDateString("it-IT",{weekday:"short",day:"numeric",month:"short",timeZone:"Europe/Rome"});
const span=e=>hm(e.start)+"–"+hm(e.end);
const delta=n=>(n>0?"+":"")+eur(n);
const pick=(fields,id)=>fields.find(f=>f.id===id);
const ticks=Array.from({length:47},(_,i)=>i*30);
const nameOf=(fields,id)=>pick(fields,id)?.name||"Campo compatibile";
const sectionRange=d=>day(d)+" – "+day(dates(d)[6]);
const goals=["cash","users","clock","bulb"];
const descriptions=["€ a settimana","richieste accolte","minuti di pausa","energia stimata"];
const int=(n,min,max,base)=>n===""||!Number.isFinite(+n)?base:Math.max(min,Math.min(max,Math.round(+n)));
const amount=(n,min,max,base)=>n===""||!Number.isFinite(+n)?base:Math.max(min,Math.min(max,Math.round(+n*100)/100));
function Heading({badge,title,text,children}){
  return <div className="rpo-split"><div><div className="rpo-label">{badge}</div><h3>{title}</h3>{text&&<p>{text}</p>}</div>{children}</div>;
}

function Request({r,fields,date,patch,remove,Icon}){
  const sports=[...new Set(fields.flatMap(f=>f.sports))];
  return <details className="rpo-edit"><summary>
    <div><strong>{r.name||"Nome del gruppo"}</strong><small>{day(r.date)} · {hm(r.start)} · {r.duration} min{r.flex?" · ±"+r.flex+"′":""}</small></div>
    <b>{eur(+r.price)}</b><Icon name="chevronDown" size={16}/>
  </summary>
    <div className="rpo-inputs">
      <label className="rpo-wide">Gruppo<input maxLength={54} value={r.name} onChange={e=>patch({name:e.target.value})}/></label>
      <label>Sport<select value={r.sport} onChange={e=>patch({sport:e.target.value,fieldId:""})}>{sports.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Campo<select value={r.fieldId} onChange={e=>patch({fieldId:e.target.value})}>
        <option value="">Compatibile</option>{fields.filter(f=>f.sports.includes(r.sport)).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
      </select></label>
      <label>Giorno<select value={r.date} onChange={e=>patch({date:e.target.value})}>{dates(date).map(d=><option key={d} value={d}>{day(d)}</option>)}</select></label>
      <label>Orario<select value={r.start} onChange={e=>patch({start:+e.target.value})}>{ticks.map(t=><option key={t} value={t}>{hm(t)}</option>)}</select></label>
      <label>Durata<select value={r.duration} onChange={e=>patch({duration:+e.target.value})}>{[60,90,120].map(v=><option key={v} value={v}>{v} min</option>)}</select></label>
      <label>Flessibilità<select value={r.flex} onChange={e=>patch({flex:+e.target.value})}>
        <option value="0">Orario fisso</option><option value="30">±30 min</option><option value="60">±60 min</option>
      </select></label>
      <label>€ a turno<input type="number" step=".01" min="0" max="5000" value={r.price} onChange={e=>patch({price:e.target.value})}/></label>
      <button className="rpo-link rpo-neg" onClick={remove}>Rimuovi</button>
    </div>
  </details>;
}
const costRules=[
  ["delta","Variazione €/h dalle 18",-100,100,1],["loss","Calo domanda serale %",0,100,5],
  ["lead","Anticipo attuale (min)",0,120,5],["trialLead","Nuovo anticipo (min)",0,120,5],
  ["sunday","Ore extra domenica",0,24,1],["fixed","Costi fissi €/settimana",0,100000,10],
  ["staff","Personale €/ora campo",0,1000,1],["unit","Energia €/kWh",0,10,0.01],
  ["lights","Luci per campo (kW)",0,1000,1],["heat","Riscaldamento (kW)",0,1000,1],
  ["investment","Investimento €",1,5000000,1000],["more","Nuove ore/settimana",0,168,1],["weeks","Settimane/anno",1,52,1]
];
function costValues(state){
  return Object.fromEntries(costRules.map(([k,,min,max,step])=>[k,(step>=1?int:amount)(state.costs?.[k]??defaults[k],min,max,defaults[k])]));
}
function SessionList({lines,fields}){
  return <div className="rpo-sessions">{lines.map(r=><div key={r.id} className="rpo-row">
    <div><strong>{r.title}</strong><small>{day(r.date)} · {span(r)} · {nameOf(fields,r.fieldId)}</small></div>
    <b>{r.reason||eur(r.price)}</b>
  </div>)}</div>;
}

function Optimize({fields,date,week,busy,minute,state,save,Icon,go}){
  const list=state.requests||sampleRequests(fields,date);
  const c=costValues(state);
  const [confirm,setConfirm]=useState(null);
  const weeks=int(state.weeks??30,1,52,30);
  const key=state.criterion||"revenue";
  const update=patch=>{setConfirm(null);save(patch)};
  const batch=state.batch;
  const ids=new Set(batch?.lines.map(x=>x.id)||[]);
  if(batch)return <section className="rpo-card">
    <Heading badge={batch.end?"Stagione applicata · demo":"Settimana applicata · demo"} title={batch.lines.length+" turni aggiunti"} text={(batch.end?day(date)+" – "+day(batch.end):sectionRange(date))+" · "+eur(batch.total)+" di prenotazioni simulate"}/>
    <SessionList lines={batch.lines} fields={fields}/>
    {!!batch.exceptions?.length&&<details className="rpo-edit"><summary><strong>Turni saltati</strong><b>{batch.exceptions.length}</b><Icon name="chevronDown" size={16}/></summary><SessionList lines={batch.exceptions} fields={fields}/></details>}
    <p>Il simulatore economico considera solo i primi sette giorni. Il planning del centro è invariato.</p>
    <div className="rpo-actions"><button className="rpo-button" onClick={()=>go("economia")}>Valuta i margini <Icon name="arrow" size={16}/></button>
      <button className="rpo-link" onClick={()=>save({extra:(state.extra||[]).filter(e=>!ids.has(e.id)),batch:null})}>Annulla i turni di prova</button></div>
  </section>;
  const plans=allocate(list,fields,week,date,minute,c),plan=plans?.[key];
  const available=season(plan?.lines||[],weeks,fields,busy||week,date,minute);
  const firstWeek=available.accepted.filter(r=>r.date<=dates(date)[6]);
  const selection=scope=>scope==="season"?available.accepted:firstWeek;
  const signature=scope=>JSON.stringify([key,scope,weeks,selection(scope)]);
  const pending=confirm&&confirm.signature===signature(confirm.scope)?confirm.scope:null;
  function approve(scope){
    const lines=selection(scope);
    if(!lines.length)return;
    if(scope!==pending)return setConfirm({scope,signature:signature(scope)});
    const batch={lines,total:plan.revenue};
    if(scope==="season")Object.assign(batch,{total:available.total,end:nextDay(date,weeks*7-1),exceptions:available.exceptions});
    update({extra:[...(state.extra||[]),...lines],batch,requests:list});
  }
  function addRequest(){
    const base=sampleRequests(fields,date)[0];
    const id=Math.max(0,...list.map(r=>r.id))+1;
    update({requests:[...list,{...base,id,name:"Gruppo "+id,duration:60,price:fields[0].rate,flex:30}]});
  }
  return <>
    <section className="rpo-card">
      <Heading badge={"Settimana tipo · "+sectionRange(date)} title="Qual è la tua priorità?" text="Scegli una proposta per confrontare le assegnazioni."/>
      {plan?<><div className="rpo-options" role="group" aria-label="Obiettivo del piano">
        {criteria.map(([id,label],i)=>{
          const p=plans[id];
          return <button key={id} aria-pressed={key===id} onClick={()=>update({criterion:id})}>
            <span><Icon name={goals[i]} size={16}/>{label}</span>
            <strong>{[num(p.revenue),p.teams+" / "+list.length,p.gap,num(p.energy)+" kWh"][i]}</strong>
            <small>{descriptions[i]}</small>
          </button>;
        })}
      </div>
      <p>{criteria.find(r=>r[0]===key)[2]} Tempi e consumi riguardano i giorni richiesti, inclusi i turni esistenti.</p></>:
      <p className="rpo-note">{!list.length?"Aggiungi almeno una richiesta.":"Controlla nomi, campi, prezzi da 0 a 5.000 € e orari entro mezzanotte."}</p>}
    </section>
    <div className="rpo-columns">
      <section className="rpo-card">
        <Heading badge="Proposta selezionata" title={criteria.find(r=>r[0]===key)[1]}/>
        {plan&&<div aria-live="polite">
          <div className="rpo-tags"><span>{plan.teams} gruppi</span><span>{eur(plan.revenue)}</span><span>{plan.gap} min di pausa</span><span>{num(plan.energy)} kWh</span></div>
          {plan.lines.map(l=><div className="rpo-row" key={l.id}>
            <div><strong>{l.name}</strong><small>{day(l.date)} · {nameOf(fields,l.fieldId)}</small></div>
            <div><b>{span(l)}</b><small>{l.delay?"Richieste le "+hm(list.find(r=>r.id===l.id).start):"Orario richiesto"}</small></div>
          </div>)}
          {!!plan.excluded.length&&<div className="rpo-note"><b>In attesa</b>{plan.excluded.map(r=><div key={r.id}>{r.name} · {r.conflict?"fascia assegnata ad altro gruppo":"nessuno spazio libero compatibile"}</div>)}</div>}
          <div className="rpo-summary">
            <label>Settimane<input aria-label="Settimane da stimare" type="number" min={1} max={52} value={state.weeks??30}
              onChange={e=>update({weeks:e.target.value})} onBlur={()=>update({weeks})}/></label>
            <div><small>Stagione · {weeks} settimane</small><strong>{eur(available.total)}</strong></div>
          </div>
          <p>{available.accepted.length} turni liberi su {weeks*plan.teams} negli stessi giorni, campi e orari. Le date non disponibili vengono escluse.</p>
          {!!available.exceptions.length&&<details className="rpo-edit"><summary><strong>Eccezioni da verificare</strong><b>{available.exceptions.length}</b><Icon name="chevronDown" size={16}/></summary>
            <SessionList lines={available.exceptions} fields={fields}/>
          </details>}
          {pending&&<p className="rpo-note">Aggiungere {selection(pending).length} turni {pending==="season"?"per la stagione":"per questa settimana"} alla simulazione senza inviare conferme?</p>}
          <div className="rpo-actions">
            {pending?<><button className="rpo-button" onClick={()=>approve(pending)}>Conferma nella demo <Icon name="check" size={16}/></button>
              <button className="rpo-link" onClick={()=>setConfirm(null)}>Annulla</button></>:<>
              <button disabled={!plan.teams||firstWeek.length!==plan.teams} className="rpo-button" onClick={()=>approve("week")}>Applica alla settimana <Icon name="arrow" size={16}/></button>
              {weeks>1&&<button disabled={!available.accepted.length} className="rpo-link" onClick={()=>approve("season")}>Applica alla stagione</button>}
            </>}
          </div>
        </div>}
      </section>
      <section className="rpo-card">
        <Heading badge="Modifica le richieste" title={"Gruppi · "+list.length+" / 6"} text="Apri una riga per modificare giorno, sport, campo e flessibilità."/>
        <div>{list.map(r=><Request key={r.id} {...{r,fields,date,Icon}}
          patch={patch=>update({requests:list.map(q=>r.id===q.id?{...q,...patch}:q)})}
          remove={()=>update({requests:list.filter(q=>q.id!==r.id)})}/>)}</div>
        <div className="rpo-actions"><button className="rpo-link" onClick={addRequest} disabled={list.length>=6}><Icon name="plus" size={16}/>Aggiungi gruppo</button>
          <button className="rpo-link" onClick={()=>update({requests:sampleRequests(fields,date)})}>Esempio iniziale</button>
        </div>
      </section>
    </div>
  </>;
}

function Exchange({fields,date,minute,events,state,save,go,focus,Icon}){
  const options=exchangeChoices(fields,events,date,minute).filter(o=>!state.moves?.[o.id]);
  const flow=state.exchange,prior=state.swapDone;
  const chosen=options.find(o=>o.key===flow?.key)||options.find(o=>o.fieldId===focus)||options[0];
  const clear=()=>save({exchange:null});
  const ready=!!flow?.first;
  if(flow&&flow.key!==chosen?.key)return <section className="rpo-card"><h3>Disponibilità cambiata</h3><p>La proposta è scaduta. Nessun orario è stato spostato.</p><button className="rpo-button" onClick={clear}>Ricalcola</button></section>;
  const f=pick(fields,chosen?.fieldId);
  const price=flow?.price??(chosen?Math.round(f.rate*(chosen.until-chosen.from)/60*100)/100:0);
  const name=flow?.name??"Gruppo Stella";
  const offer={key:chosen?.key,name,price};
  const valid=chosen&&exchange({...offer,first:true,second:true},fields,events,date,minute);
  function accept(){
    if(!ready||!valid)return;
    const {id,extra,move}=valid;
    save({extra:[...(state.extra||[]),extra],moves:{...state.moves,[id]:move},exchange:null,
      swapDone:{title:chosen.title,move,extra}});
  }
  return <>
    {prior&&<section className="rpo-card">
      <Heading badge="Accordo simulato" title={prior.title+" e "+prior.extra.title} text={nameOf(fields,prior.extra.fieldId)+" · "+span(prior.move)+" e "+span(prior.extra)}/>
      <div className="rpo-tags"><span>+{num((prior.extra.end-prior.extra.start)/60)} h prenotate</span><span>{delta(prior.extra.price)} previsti</span></div>
      <button className="rpo-link" onClick={()=>go("mappa",prior.extra.fieldId)}>Vedi sulla piantina <Icon name="arrow" size={16}/></button>
    </section>}
    {!chosen&&!prior&&<section className="rpo-card">
      <Heading badge="Verifica completata" title="Nessuno scambio compatibile" text="Serve un gruppo flessibile con un turno libero adiacente sullo stesso campo. Gare BGT e blocchi restano fermi."/>
      <button className="rpo-link" onClick={()=>go("regia")}>Torna alla regia <Icon name="arrow" size={16}/></button>
    </section>}
    {chosen&&<section className="rpo-card">
      <Heading badge={day(date)+" · "+f.name} title="Un turno per due gruppi" text="Un gruppo flessibile può cedere l’orario richiesto da chi aspetta."/>
      <label>Scambio disponibile<select disabled={ready} value={chosen.key} onChange={e=>save({exchange:{key:e.target.value,name}})}>
        {options.map(o=><option value={o.key} key={o.key}>{o.title} · {hm(o.from)} → {hm(o.start)} · {nameOf(fields,o.fieldId)}</option>)}
      </select></label>
      <div className="rpo-transfer">
        <div><small>Turno alternativo libero</small><strong>{span(chosen)}</strong><span>{chosen.title}</span></div>
        <div><small>Orario richiesto</small><strong>{hm(chosen.from)}–{hm(chosen.until)}</strong><span>{name||"Gruppo in attesa"}</span></div>
      </div>
      <div className="rpo-inputs">
        <label>Gruppo in attesa<input disabled={ready} maxLength="54" value={name} onChange={e=>save({exchange:{...offer,name:e.target.value}})}/></label>
        <label>Prezzo del turno (€)<input disabled={ready} min="0" max="5000" step=".01" type="number" value={price} onChange={e=>save({exchange:{...offer,price:e.target.value}})}/></label>
      </div>
      {!valid&&<p className="rpo-note">Servono due gruppi distinti e un prezzo da 0 a 5.000 €.</p>}
      <div className="rpo-tags"><span>{ready?"✓":"1"} · {chosen.title}</span><span>2 · {name||"In attesa"}</span></div>
      <p role="status">{ready?chosen.title+" ha accettato. Manca il consenso di "+name+".":"Nessuno spostamento prima delle due accettazioni. Nessun messaggio reale."}</p>
      <div className="rpo-actions">
        <button disabled={!valid} className="rpo-button" onClick={ready?accept:()=>save({exchange:{...offer,first:true}})}>
          {ready?"Simula il secondo sì e applica":"Simula il primo sì"} <Icon name="check" size={16}/>
        </button>
        {ready&&<button className="rpo-link" onClick={clear}>Simula rifiuto</button>}
      </div>
    </section>}
  </>;
}

function Economy({fields,date,week,minute,state,save,Icon,go}){
  const c=costValues(state),f=forecast(fields,week,date,c,minute);
  const ceiling=Math.max(1,...f.daily.flatMap(d=>[d.hours,d.afterHours]));
  const costs=state.costs||{};
  function inputs(from,to){
    return <div className="rpo-inputs">{costRules.slice(from,to).map(([k,label,min,max,step])=>
      <label key={k}>{label}<input type="number" value={costs[k]??c[k]} {...{min,max,step}}
        onChange={e=>save({costs:{...costs,[k]:e.target.value}})}
        onBlur={()=>save({costs:{...costs,[k]:c[k]}})}/></label>
    )}</div>;
  }
  return <>
    <section className="rpo-kpi" aria-live="polite">
      <div><small>Margine attuale</small><strong>{eur(f.base)}</strong></div>
      <div><small>Margine simulato</small><strong>{eur(f.projected)}</strong></div>
      <div className={f.change<0?"rpo-loss":""}><small>Differenza settimanale</small><strong>{delta(f.change)}</strong></div>
    </section>
    <div className="rpo-columns">
      <section className="rpo-card">
        <Heading badge={sectionRange(date)} title="Come cambia la settimana" text="Il confronto include anche le prove confermate in Scambi e Abbonamenti."/>
        <table className="rpo-ledger">
          <thead><tr><th>Indicatore</th><th>Attuale</th><th>Simulato</th></tr></thead>
          <tbody>{[
            ["Ricavi",eur(f.sales),eur(f.expected)],
            ["Costi",eur(f.expenses),eur(f.estimatedExpenses)],
            ["Consumi",num(f.kwh)+" kWh",num(f.afterKwh)+" kWh"],
            ["Ore prenotate",num(f.hours),num(f.afterHours)]
          ].map(([label,a,b])=><tr key={label}><th>{label}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
        </table>
        <div className="rpo-split"><h3>Ore campo</h3><div className="rpo-legend"><span>Attuali</span><span>Simulate</span></div></div>
        <div className="rpo-week">{f.daily.map(r=><div key={r.day}><span>{day(r.day)}</span>
          <div aria-hidden="true"><i style={{width:r.hours/ceiling*100+"%"}}/><i style={{width:r.afterHours/ceiling*100+"%"}}/></div>
          <span>{num(r.hours)} → <b>{num(r.afterHours)}</b></span></div>)}</div>
        <button className="rpo-link" onClick={()=>go("ottimizza")}>Prova un altro piano <Icon name="arrow" size={16}/></button>
      </section>
      <section className="rpo-card">
        <Heading badge="Ipotesi modificabili" title="Prezzi, energia e aperture"><button className="rpo-link" onClick={()=>save({costs:{}})}>Ripristina</button></Heading>
        {inputs(0,5)}
        <div className="rpo-tags"><span>{num(f.nightHours)} ore serali</span><span>Domenica +{f.extra} h su {f.sunday} libere</span></div>
        {c.sunday>f.extra&&<p className="rpo-note">Limite raggiunto. Contano solo i turni interi liberi di domenica.</p>}
        <p>Prezzo e domanda variano dalle 18, escluse le gare BGT. L’anticipo regola il preriscaldamento dei campi coperti.</p>
        <details className="rpo-edit"><summary><strong>Costi della struttura</strong><b>{num(c.unit)} €/kWh</b><Icon name="chevronDown" size={16}/></summary>
          {inputs(5,10)}
        </details>
        <details className="rpo-edit"><summary><strong>Come si calcola</strong><span/><Icon name="chevronDown" size={16}/></summary>
          <p>Il margine sottrae ai ricavi i costi fissi, il personale per ora prenotata e l’energia. Luci dalle 17, riscaldamento solo al coperto, senza contare due volte gli intervalli sovrapposti.</p>
          <p>Per prudenza il calo della domanda lascia invariati i consumi previsti. Le ore extra usano la tariffa base dei campi disponibili in ordine di elenco, con luci e preriscaldamento per ogni turno.</p>
        </details>
        <small>Stime con valori di esempio. Le modifiche restano nella demo.</small>
      </section>
    </div>
    {!!f.covers.length&&<section className="rpo-card">
      <Heading badge="Scenario indipendente" title="Quanto renderebbe coprire un campo?" text="Stima per singolo campo scoperto alla tariffa attuale. Valuta solo ore aggiuntive, personale, luci e riscaldamento per turno. Sono esclusi manutenzione, finanziamento e imposte."/>
      {inputs(10,13)}
      {f.covers.map(r=><div className="rpo-row" key={r.id}>
        <div><strong>{r.name}</strong><small>{eur(r.rate)} / ora</small></div>
        <div><b>{eur(r.net)} / anno</b><small>{r.years?"Rientro in "+num(r.years)+" anni":"Nessun rientro stimato"}</small></div>
      </div>)}
    </section>}
  </>;
}

export default function Plans(props){
  const {tab,site,fields,date}=props;
  if(!fields?.length)return <p>Nessun campo disponibile nella sede selezionata.</p>;
  const Panel=tab==="ottimizza"?Optimize:tab==="scambi"?Exchange:Economy;
  return <div className="rpo-root"><Panel key={site.id+date} {...props}/></div>;
}
