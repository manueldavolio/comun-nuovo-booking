"use client";
import {useId,useState} from "react";
import "./ops-season.css";

const weekdays=["Lunedì","Martedì","Mercoledì","Giovedì","Venerdì","Sabato","Domenica"];
const weekday=d=>(new Date(d+"T12:00Z").getUTCDay()+6)%7;
const day=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
const short=d=>d.slice(8)+"/"+d.slice(5,7);
const format=d=>short(d)+"/"+d.slice(0,4);
const dateLabel=d=>weekdays[weekday(d)].slice(0,3)+" "+short(d);
const number=n=>n.toLocaleString("it-IT",{maximumFractionDigits:2});
const amount=n=>number(n/100)+" €";
const hours=n=>n===null?"—":number(n/60)+" h";
const sum=(values,key)=>values.reduce((n,x)=>n+(x[key]||0),0);
const duration=n=>Math.floor(n/60)+" h"+(n%60?" "+n%60+" min":"");
const interval=b=>b.start+"–"+b.end;
const toChoice=(weekday,start)=>({weekday,start});
const minuteOptions=Array.from({length:47},(_,i)=>String(Math.floor(i/2)).padStart(2,"0")+(i%2?":30":":00"));
function file(name,rows){
  const cell=v=>'"'+(/^[\s]*[=@+\-\t\r]/.test(String(v))?"'":"")+String(v??"").replaceAll('"','""')+'"';
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(row=>row.map(cell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  a.download=name+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function Numbers({items}){
  return <div className="os-metrics">{items.map(([name,value])=><div key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>;
}

function NewRequest({data:d,date,run,busy,practice}){
  const from=date>=d.today?date:d.today;
  const [choices,setChoices]=useState([toChoice(weekday(from),"18:00")]);
  const [network,setNetwork]=useState(d.venues>1);
  const sports=network?d.sports:d.localSports;
  function edit(index,patch){setChoices(choices.map((p,n)=>n===index?{...p,...patch}:p))}
  async function submit(event){
    event.preventDefault();
    const form=event.currentTarget,f=new FormData(form);
    const ok=await run("add",{name:f.get("name"),category:f.get("category"),sport:f.get("sport"),priority:Number(f.get("priority")),
      from:f.get("from"),until:f.get("until"),duration:Number(f.get("duration")),network,choices});
    if(ok){form.reset();setChoices([toChoice(weekday(from),"18:00")])}
  }
  return <form className="op-box os-box" onSubmit={submit}>
    <h3>Nuova richiesta settimanale</h3>
    <div className="op-grid">
      <label>Ente o squadra<input name="name" required maxLength={64} placeholder={practice?"Es. ASD Girasole":"Nome della società"}/></label>
      <label>Categoria<select name="category">{d.categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Priorità<select name="priority" defaultValue="3">{[1,2,3,4,5].map(i=><option key={i} value={i}>{i}{i===1?" · più alta":i===5?" · più bassa":""}</option>)}</select></label>
      <label>Ricerca<select value={network?"network":"local"} onChange={e=>setNetwork(e.target.value==="network")}>
        <option value="local">Solo questa sede</option>{d.venues>1&&<option value="network">Anche nelle altre sedi</option>}
      </select></label>
      <label>Sport<select name="sport" required>{sports.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Durata<select name="duration">{[60,90,120,150,180,240].map(n=><option key={n} value={n}>{duration(n)}</option>)}</select></label>
      <label>Dal<input name="from" type="date" min={d.today} defaultValue={from} required/></label>
      <label>Al<input name="until" type="date" min={d.today} defaultValue={day(from,27)} required/></label>
    </div>
    <div className="os-pref">{choices.map((p,n)=><div key={n} className="os-choice">
      <b>{n+1}ª</b>
      <label>Giorno<select aria-label={"Giorno preferenza "+(n+1)} value={p.weekday} onChange={e=>edit(n,{weekday:Number(e.target.value)})}>
        {weekdays.map((name,i)=><option key={name} value={i}>{name}</option>)}</select></label>
      <label>Ora<select aria-label={"Ora preferenza "+(n+1)} value={p.start} onChange={e=>edit(n,{start:e.target.value})}>
        {minuteOptions.map(t=><option key={t}>{t}</option>)}</select></label>
      {choices.length>1&&<button type="button" className="op-btn" aria-label={"Togli preferenza "+(n+1)} onClick={()=>setChoices(choices.filter((_,k)=>n!==k))}>×</button>}
    </div>)}</div>
    <div className="op-line">
      {choices.length<3&&<button type="button" className="op-btn" disabled={busy} onClick={()=>setChoices([...choices,toChoice((choices.at(-1).weekday+1)%7,choices.at(-1).start)])}>+ Preferenza</button>}
      <button className="op-btn op-main" disabled={busy||!sports.length}>Aggiungi alla graduatoria</button>
    </div>
    <p className="op-tip">Una data a settimana, da lunedì a domenica. Per ogni preferenza proviamo prima {d.venue}{network?" e poi le altre sedi":""}. Il campo resta libero fino alla tua conferma.</p>
  </form>;
}

function Proposal({q,data:d,practice,run,busy}){
  const current=q.slots.filter(s=>s.siteId===d.id),price=sum(current,"total");
  const [archive,confirm]=useState(false);
  return <article className="op-box os-box">
    <div className="op-line os-between"><h3>{q.name}</h3><span className="os-chip">Priorità {q.priority}</span></div>
    <p className="op-tip">{q.category} · {q.sport} · {q.home}{q.network?" e rete":""} · {format(q.from)} – {format(q.until)}</p>
    <div className="op-line">{q.choices.map((p,n)=><span className="os-preftag" key={n}>{n+1}ª · {weekdays[p.weekday]} {p.start}</span>)}<span className="op-tip">{duration(q.duration)}</span></div>
    {q.restricted?<p className="os-alert">Servono i permessi su tutte le sedi della richiesta.</p>:<>
      <div className="os-spread"><b>{q.assigned} confermate</b><b>{q.slots.length} proposte</b><b>{q.missed.length} settimane scoperte</b></div>
      {!!q.missed.length&&<details><summary>Settimane senza disponibilità</summary><p className="op-tip">Lunedì di riferimento · {q.missed.map(format).join(", ")}</p></details>}
      {!!q.slots.length&&<details>
        <summary>Controlla date e prezzi</summary>
        <div className="os-proposals">
          {q.slots.map(b=><div key={b.week} className={b.siteId===d.id?"os-local":""}>
            <strong>{dateLabel(b.date)} · {interval(b)}</strong>
            <span>{b.venue} · {b.field} · {b.choice}ª scelta</span>
            <b>{amount(b.total)}</b>
          </div>)}
        </div>
        {!!current.length&&<div className="os-approval">
          <p>Registri {current.length} prenotazioni {practice?"di prova":"in agenda"} a {d.venue} per {amount(price)}, senza addebiti o invii.</p>
          <button type="button" className="op-btn op-main" disabled={busy} onClick={()=>run("approve",{key:q.id,slots:current,confirm:true})}>Conferma {current.length} a {d.venue}</button>
        </div>}
      </details>}
      {q.slots.length>current.length&&<p className="op-tip">Per confermare le date di un’altra sede selezionala in alto.</p>}
    </>}
    {q.local&&(archive?<div className="op-line"><span>Le prenotazioni già confermate resteranno in agenda.</span>
      <button className="op-btn" disabled={busy} onClick={()=>confirm(false)}>Annulla</button>
      <button className="op-btn" disabled={busy} onClick={()=>run("remove",{key:q.id})}>Conferma archiviazione</button>
    </div>:<button className="os-remove" disabled={busy} onClick={()=>confirm(true)}>Archivia richiesta</button>)}
  </article>;
}

function Season(props){
  const {data:d}=props;
  return <>
    <Numbers items={[["Richieste attive",d.requests.length],["Date proposte",d.requests.reduce((n,q)=>n+q.slots.length,0)],["Date confermate",sum(d.requests,"assigned")]]}/>
    <NewRequest {...props}/>
    <div className="os-heading"><h3>Graduatoria della rete</h3><p className="op-tip">Prima la priorità più alta, poi l’ordine di arrivo. La graduatoria si aggiorna con l’agenda.</p></div>
    {d.requests.length?d.requests.map(q=><Proposal key={q.id} q={q} {...props}/>):<p className="op-box op-tip">Aggiungi le richieste di scuole e associazioni per confrontare le proposte.</p>}
  </>;
}

function Staff({data:d,run,busy,date,Icon,practice}){
  const [selected,pick]=useState({date,start:"17:00",end:"22:00",role:"Presidio"});
  const [remove,setRemove]=useState("");
  const id=useId();
  const gaps=d.days.flatMap(x=>x.gaps);
  const total=gaps.reduce((a,b)=>a+Number(b.end.slice(0,2))*60+Number(b.end.slice(-2))-Number(b.start.slice(0,2))*60-Number(b.start.slice(-2)),0);
  async function add(e){
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    await run("add",{shiftDate:selected.date,start:selected.start,end:selected.end,role:selected.role,alias:f.get("alias"),travel:Number(f.get("travel"))});
  }
  const update=patch=>pick({...selected,...patch});
  const csv=()=>file("TapPlay-turni-"+date,[["Ambiente","Sede","Operatore","Mansione","Data","Inizio","Fine","Minuti trasferimento","Attenzione"],
    ...d.shifts.map(s=>[practice?"Demo":"Gestione",s.venue,s.alias,s.role,s.date,s.start,s.end,s.travel,s.warning])]);
  return <>
    <Numbers items={[["Turni in rete",d.shifts.length],["Turni in sede",d.shifts.filter(s=>s.site===d.id).length],["Presidio mancante",hours(total)]]}/>
    <section className="op-box os-box">
      <h3>Presidio a {d.venue}</h3>
      <p className="op-tip">Basta un presidio per sede durante prenotazioni e corsi. Scegli una fascia scoperta per preparare il turno.</p>
      <div className="os-week">{d.days.map(row=><div key={row.date}>
        <strong>{dateLabel(row.date)}</strong>
        {row.gaps.length?row.gaps.map(gap=><button type="button" key={gap.start} aria-pressed={selected.date===row.date&&selected.start===gap.start&&selected.end===gap.end}
          onClick={()=>pick({...gap,date:row.date,role:"Presidio"})}>{interval(gap)} ＋</button>):row.needed.length?<span className="os-covered">Coperto</span>:<span>Libero</span>}
      </div>)}</div>
      <form className="os-box" onSubmit={add}>
        <div className="op-grid">
          <label>Sigla operatore<input name="alias" required maxLength={64} list={id} placeholder="Es. Operatore A" autoComplete="off"/></label>
          <datalist id={id}>{d.aliases.map(alias=><option value={alias} key={alias}/>)}</datalist>
          <label>Mansione<select value={selected.role} onChange={e=>update({role:e.target.value})}>{d.roles.map(r=><option key={r}>{r}</option>)}</select></label>
          <label>Giorno<select value={selected.date} onChange={e=>update({date:e.target.value})}>{d.days.map(x=><option key={x.date} value={x.date}>{dateLabel(x.date)}</option>)}</select></label>
          <label>Inizio<input type="time" required value={selected.start} onChange={e=>update({start:e.target.value})}/></label>
          <label>Fine<input type="time" required value={selected.end==="24:00"?"00:00":selected.end} onChange={e=>update({end:e.target.value==="00:00"?"24:00":e.target.value})}/></label>
          <label>Trasferimento (min)<input type="number" required name="travel" min="0" max="180" defaultValue="20"/></label>
        </div>
        <p className="op-tip">Usa la stessa sigla in ogni sede. Tra due sedi vale il tempo di viaggio più lungo indicato nei due turni. La fine alle 00:00 indica mezzanotte.</p>
        <div className="op-line"><button className="op-btn op-main" disabled={busy}>Registra turno a {d.venue}</button></div>
      </form>
    </section>
    <section className="op-box os-box">
      <div className="op-line os-between"><h3>Turni della rete</h3><button className="op-btn" disabled={!d.shifts.length} onClick={csv}><Icon name="download" size={16}/>CSV</button></div>
      {d.shifts.length?d.shifts.map(s=><div key={s.id} className="os-roster">
        <div><strong>{s.alias} · {s.role}</strong><p className="op-tip">{s.venue} · {dateLabel(s.date)} · {interval(s)} · {s.travel} min di viaggio</p>
          {s.warning&&<p className="os-alert">{s.warning}</p>}</div>
        {s.site===d.id&&(remove===s.id?<div className="op-line">
          <button className="op-btn" onClick={()=>setRemove("")}>Annulla</button>
          <button disabled={busy} className="os-remove" onClick={()=>run("remove",{key:s.id})}>Conferma rimozione</button>
        </div>:<button className="os-remove" onClick={()=>setRemove(s.id)}>Rimuovi</button>)}
      </div>):<p className="op-tip">Nessun turno in questi sette giorni.</p>}
    </section>
  </>;
}

const dateRange=(a,b)=>format(a)+" – "+format(b);
function Town({data:base,busy,run,practice,Icon}){
  const [shown,show]=useState(null);
  const d=shown??base;
  const [filter,select]=useState(""),[page,move]=useState(0);
  const visible=d.slots.filter(s=>!filter||s.category===filter);
  const pages=Math.ceil(visible.length/10),n=Math.max(0,Math.min(pages-1,page));
  const period={from:d.from,until:d.until};
  const problems=d.totals.at(-1).count;
  async function load(from,until){
    const value=await run("previewPeriod",{from,until});
    if(value){show(value);move(0);select("")}
  }
  async function targets(e){
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    const targets=Object.fromEntries(d.categories.map(k=>[k,f.get(k)===""?null:Math.round(Number(f.get(k))*60)]));
    if(await run("targets",{...period,targets}))show(null);
  }
  async function classify(e,key){
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    if(await run("classify",{...period,key,category:f.get("category"),attended:f.get("presence")==="yes"}))show(null);
  }
  const exportReport=()=>{
    const units=n=>n===null?"":(n/60).toFixed(2).replace(".",",");
    file("TapPlay-rendiconto-"+d.from+"-"+d.until,[["Ambiente","Sede","Dal","Al","Categoria","Attività","Ore convenzione","Ore prenotate","Ore con QR","Ore attestate in sede","Ore verificate","Ore da svolgere"],
      ...d.totals.map(t=>[practice?"Demo":"Gestione",d.venue,d.from,d.until,t.category,t.count,units(t.target),units(t.booked),units(t.qr),units(t.manual),units(t.attended),
        units(t.target===null?null:Math.max(0,t.target-t.attended))])]);
  };
  return <>
    <Numbers items={[["Ore prenotate",hours(sum(d.totals,"booked"))],["Con presenza",hours(sum(d.totals,"attended"))],["Da classificare",problems]]}/>
    <section className="op-box os-box">
      <div className="op-line os-between"><h3>Rendiconto per il Comune</h3>
        <button className="op-btn" onClick={exportReport}><Icon name="download" size={16}/>CSV aggregato</button></div>
      <p className="op-tip">{d.venue} · {dateRange(d.from,d.until)} · {practice?"Dati di prova":"Dati di gestione"}</p>
      <form className="os-period" key={d.from+d.until} onSubmit={e=>{
        e.preventDefault();const f=new FormData(e.currentTarget);load(f.get("from"),f.get("until"));
      }}>
        <label>Dal<input name="from" type="date" defaultValue={d.from} required/></label>
        <label>Al<input name="until" type="date" defaultValue={d.until} required/></label>
        <button className="op-btn" disabled={busy}>Mostra periodo</button>
      </form>
      {d.periods.length>0&&<label>Convenzioni salvate<select value="" disabled={busy} onChange={e=>{
        if(e.target.value!==""){const p=d.periods[Number(e.target.value)];load(p.from,p.until)}
      }}><option value="">Scegli periodo</option>{d.periods.map((p,k)=><option value={k} key={k}>{dateRange(p.from,p.until)}</option>)}</select></label>}
      <div className="os-totals">{d.totals.map(t=>{
        const remaining=t.target===null?null:Math.max(0,t.target-t.attended);
        return <article key={t.category}>
          <div className="op-line os-between"><b>{t.category}</b><span>{t.count} attività</span></div>
          <strong>{hours(t.attended)}</strong><small> con presenza</small>
          <div className="os-track"><i style={{width:Math.min(100,t.attended/(t.target||t.booked||1)*100)+"%"}}/></div>
          <p>Con check-in QR · {hours(t.qr)}<br/>Attestate in sede · {hours(t.manual)}<br/>Prenotate · {hours(t.booked)}</p>
          {t.target!==null&&<p className="os-target">Concordate · {hours(t.target)}<br/>{remaining?"Mancano "+hours(remaining):"Obiettivo raggiunto"}</p>}
        </article>;
      })}</div>
      <p className="op-tip">Ogni prenotazione o lezione conclusa con almeno un ingresso registrato o presenza attestata conta una volta per la durata prevista. Sono ore di campo, non minuti di permanenza. Escluse chiusure, disdette e assenze registrate.</p>
      <details>
        <summary>Imposta le ore concordate</summary>
        <form key={JSON.stringify([d.from,d.until,d.totals.map(t=>t.target)])} className="os-box" onSubmit={targets}>
          <div className="op-grid">{d.totals.slice(0,-1).map(t=><label key={t.category}>{t.category} (ore)
            <input name={t.category} type="number" step="0.25" min="0" max="100000" defaultValue={t.target===null?"":t.target/60} placeholder="Nessuna quota"/></label>)}</div>
          <p className="op-tip">Lascia vuoto per rimuovere una quota. Salvi per {dateRange(d.from,d.until)}.</p>
          <div><button className="op-btn op-main" disabled={busy}>Salva convenzione</button></div>
        </form>
      </details>
    </section>
    <section className="op-box os-box">
      <div className="op-line os-between"><h3>Registro attività</h3>
        <select value={filter} aria-label="Filtra categoria" onChange={e=>{select(e.target.value);move(0)}}>
          <option value="">Tutte le categorie</option>{d.totals.map(t=><option key={t.category}>{t.category}</option>)}
        </select>
      </div>
      {visible.slice(n*10,n*10+10).map(s=><form className="os-tag" key={s.key+s.category+s.manual} onSubmit={e=>classify(e,s.key)}>
        <div><b>{dateLabel(s.date)} · {interval(s)}</b><p className="op-tip">{s.field} · {s.sport}</p></div>
        <label>Categoria<select name="category" defaultValue={s.category}>{d.totals.map(t=><option key={t.category}>{t.category}</option>)}</select></label>
        {s.qr?<strong className="os-covered">QR verificato</strong>:s.finished?<label>Presenza<select name="presence" defaultValue={s.manual?"yes":"no"}>
          <option value="no">Non attestata</option><option value="yes">Attesto presenza</option></select></label>:<span className="op-tip">Da concludere</span>}
        <button className="op-btn" disabled={busy}>Salva</button>
      </form>)}
      {!visible.length&&<p className="op-tip">Nessuna attività nel periodo per questa selezione.</p>}
      {pages>1&&<div className="op-line os-between">
        <button className="op-btn" disabled={!n} onClick={()=>move(n-1)}>Precedente</button>
        <span>{n+1} / {pages}</span>
        <button className="op-btn" disabled={n+1>=pages} onClick={()=>move(n+1)}>Successiva</button>
      </div>}
    </section>
  </>;
}

export default function SeasonTools(props){
  const Panel={season:Season,staff:Staff,town:Town}[props.section];
  if(!Panel||!props.data)return null;
  return <div className="os-wrap"><Panel key={props.data.id+props.date} {...props}/></div>;
}
