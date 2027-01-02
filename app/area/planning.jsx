"use client";
import {useEffect,useRef,useState} from "react";
import {openPlanning,downloadTemplate} from "./planning-files.mjs";
import {readPlanning} from "./planning-read.mjs";
import {drafts,euros,italianDay,types,labels,fillRows,expand,matchSport,homeTeams} from "./planning-model.mjs";
import "./planning.css";

const caption={ready:"Disponibile",conflict:"Conflitto",same:"Già presente",invalid:"Da correggere"};
const options=list=>list.map(x=><option key={x.id} value={x.id}>{x.name}</option>);
const buttons=Object.entries(types).map(([v,n])=><option key={v} value={v}>{n}</option>);
const refLabel=r=>(r.page?"Pag. "+r.page+" · ":"")+"Riga "+r.line;
const link=(id,date)=>"/area?"+new URLSearchParams({vista:"admin",center:id,data:date});
function Steps({step,Icon}){
  return <ol className="pl-steps">{["Documento","Controllo","Conferma"].map((item,i)=><li key={item} aria-current={step===i?"step":undefined} className={step>i?"done":""}>
    <span>{step>i?<Icon name="check" size={14}/>:i+1}</span>{item}</li>)}</ol>;
}
function FileBox({open,template,Icon}){
  const [drag,over]=useState(false);
  return <>
    <div className="pl-feature">
      <div className="pl-copy"><span>PLANNING · PDF ED EXCEL</span><h2>Squadre CSI e corsi</h2>
        <p>Carica il calendario, abbina i campi e scegli le date da aggiungere all’agenda.</p>
        <button className="op-btn op-lime" onClick={template}><Icon name="download" size={17}/>Scarica modello Excel</button>
      </div>
      <label className={"pl-drop"+(drag?" is-over":"")} onDragOver={e=>{e.preventDefault();over(true)}} onDragLeave={()=>over(false)}
        onDrop={e=>{e.preventDefault();over(false);open(e.dataTransfer.files[0])}}>
        <input aria-label="Carica PDF o Excel" type="file" accept=".pdf,.xls,.xlsx,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)open(f)}}/>
        <span className="pl-docs" aria-hidden="true"><i>PDF</i><i>XLS</i></span>
        <strong>Scegli o trascina un file</strong><small>PDF, XLS o XLSX · fino a 10 MB</small>
        <span className="op-btn op-main"><Icon name="plus" size={16}/>Carica documento</span>
      </label>
    </div>
    <div className="pl-notes">{[
      ["trophy","Squadre CSI","Una partita o un allenamento per riga. Anche con orari come le 20:45."],
      ["repeat","Corsi settimanali","Indica la prima data e le settimane. Puoi riservare il campo o aprire le iscrizioni."],
      ["shield","Verifica prima di inserire","L’originale resta sul dispositivo. I conflitti e i doppioni vengono esclusi."]
    ].map(([icon,title,text])=><article key={icon}><Icon name={icon} size={20}/><b>{title}</b><p>{text}</p></article>)}</div>
    <details className="op-box pl-guide"><summary>Come preparare il file</summary>
      <p>Puoi caricare un calendario già pronto. Con Excel selezioni un foglio alla volta. Il modello include due fogli, uno per le squadre e uno per i corsi.</p>
      <p>Servono nome o squadre, data con anno, inizio e fine. Puoi completare campo, sport e durata in seguito. I prezzi sono in euro. Per una ricorrenza settimanale indica quante date inserire, inclusa la prima.</p>
      <p>Usa un file per sede. Per un calendario con più centri seleziona solo le righe della sede attiva. Fino a 200 appuntamenti per conferma, entro i prossimi 365 giorni.</p>
      <p>Per i PDF scansionati puoi avviare la lettura delle immagini sul dispositivo. Controlla sempre il testo estratto. Non inserire recapiti o elenchi di tesserati.</p>
    </details>
  </>;
}

function Mapping({parsed,apply}){
  const [values,set]=useState(parsed.columns);
  if(parsed.headers.length<2)return null;
  return <details className="pl-guide op-box">
    <summary>Associa le colonne · {parsed.headerLine?"intestazione alla riga "+parsed.headerLine:"intestazione non rilevata"}</summary>
    <div className="op-grid">{Object.entries(labels).map(([key,title])=><label key={key}>{title}
      <select value={values[key]??-1} onChange={e=>set({...values,[key]:Number(e.target.value)})}><option value={-1}>Ignora</option>
        {parsed.headers.map((name,i)=><option key={i} value={i}>{i+1} · {name.slice(0,60)}</option>)}
      </select>
    </label>)}</div>
    <p>Rileggere le colonne sostituisce le correzioni fatte a mano su questo foglio.</p>
    <div className="op-line"><button className="op-btn op-main" onClick={()=>apply(values)}>Rileggi colonne</button>
      <button className="op-btn" onClick={()=>apply()}>Rilevamento automatico</button></div>
  </details>;
}
function Inputs({r,data,patch,bulk=false}){
  const f=data.fields.find(x=>x.id===r.resourceId);
  function input(k,label,attrs={}){
    return <label>{label}<input type="text" value={r[k]??""} onChange={e=>patch({[k]:e.target.value})} {...attrs}/></label>
  }
  return <div className="op-grid pl-inputs">
    <label>Attività<select value={r.kind} onChange={e=>patch({kind:e.target.value})}>
      {bulk&&<option value="">Come nel file</option>}{buttons}</select></label>
    {!bulk&&input("name","Squadra, gara o corso",{className:"pl-full"})}
    {!bulk&&input("date","Prima data",{type:"date"})}
    {!bulk&&input("start","Inizio",{type:"time",step:60})}
    {!bulk&&input("end","Fine",{placeholder:"es. 21:45",maxLength:5})}
    <label>Campo<select value={r.resourceId} onChange={e=>{
      const v=e.target.value,field=data.fields.find(x=>x.id===v);
      patch({resourceId:v,sport:matchSport(field,r.sport||r.originSport)||matchSport(field,"")});
    }}><option value="">{bulk?"Come nel file":"Scegli un campo"}</option>{options(data.fields)}</select></label>
    <label>Sport<select value={r.sport} disabled={!f} onChange={e=>patch({sport:e.target.value})}>
      <option value="">{bulk?"Come nel file":"Scegli lo sport"}</option>{f?.sports.map(x=><option key={x}>{x}</option>)}</select></label>
    {bulk&&input("duration","Durata se manca la fine",{type:"number",min:1,max:999,placeholder:"Minuti"})}
    {input("weeks","Settimane",{type:"number",min:1,max:52,placeholder:"Come nel file"})}
    {!bulk&&input("externalId","Codice gara o lezione",{maxLength:120})}
    {r.kind==="lesson"&&<>
      <label>Istruttore<select value={r.coachId} onChange={e=>patch({coachId:e.target.value})}>
        <option value="">{data.coaches.length?"Scegli istruttore":"Nessun istruttore attivo"}</option>{options(data.coaches)}</select></label>
      {input("capacity","Posti",{type:"number",min:1,max:100})}
    </>}
    {r.kind!=="course"&&input("price",r.kind==="lesson"?"Quota a persona (€)":"Prezzo (€)",{inputMode:"decimal",placeholder:r.kind==="lesson"?"0 se gratuita":bulk?"Come nel file":"Tariffa del campo"})}
  </div>;
}
function Bulk({data,fill,needed,count}){
  const initial={kind:"",resourceId:"",sport:"",duration:"",weeks:"",coachId:"",capacity:"",price:"",replace:false};
  const [v,set]=useState(initial);
  return <details className="op-box pl-guide" open={needed||undefined}>
    <summary>Completa più righe insieme</summary>
    <Inputs r={v} data={data} bulk patch={changes=>set({...v,...changes})}/>
    <p>Il tipo di attività e le settimane, se scelti, si applicano a tutte le righe selezionate. La durata completa solo gli orari senza fine.</p>
    {v.kind==="lesson"&&!data.coaches.length&&<p>Prima di aprire le iscrizioni aggiungi un istruttore in Corsi e servizi.</p>}
    <label className="pl-check"><input type="checkbox" checked={v.replace} onChange={e=>set({...v,replace:e.target.checked})}/>
      Sostituisci anche i valori presenti, compresi i campi con un nome diverso</label>
    <button className="op-btn" disabled={!count} onClick={()=>{fill(v);set(initial)}}>Applica a {count} righe selezionate</button>
  </details>;
}
function Draft({r,patch,data}){
  const field=data.fields.find(x=>x.id===r.resourceId);
  const unknown=(!r.resourceId||!r.sport||!r.date||!r.name||!r.start||!r.end||r.start>=r.end||!r.weeks||
    r.kind==="lesson"&&(!r.coachId||!r.capacity||!r.price));
  return <div className={"pl-record"+(!r.include?" pl-muted":"")}>
    <input type="checkbox" aria-label={"Seleziona riga "+r.line} checked={r.include} disabled={r.canceled} onChange={e=>patch({include:e.target.checked})}/>
    <details><summary>
      <span><small>{refLabel(r)} · {types[r.kind]}</small><b>{r.name||"Nome mancante"}</b></span>
      <span><b>{italianDay(r.date)}{Number(r.weeks)>1?" × "+r.weeks:""}</b><small>{r.start||"?"} – {r.end||"?"}</small></span>
      <span><b>{field?.name||r.field||"Scegli il campo"}</b><small>{r.sport||r.originSport||"Sport mancante"}</small></span>
      <span className={"pl-tag "+(unknown||r.review?"invalid":"edit")}>{r.canceled?"Esclusa":unknown?"Completa":r.review?"Controlla":"Modifica"}</span>
    </summary>
    <div className="pl-editor">
      <p className="pl-raw"><b>Dal file</b> {r.raw}</p>
      {r.warning&&<p className="pl-warn">Lettura iniziale · {r.warning}</p>}
      {!r.canceled&&<>
        <Inputs r={r} patch={patch} data={data}/>
        {r.kind==="lesson"&&!data.coaches.length&&<p className="pl-warn">Per aprire le iscrizioni devi prima aggiungere un istruttore in Corsi e servizi.</p>}
        <button className="op-btn" onClick={e=>{e.currentTarget.closest("details").open=false}}>Chiudi modifica</button>
      </>}
    </div></details>
  </div>;
}
function Review({view,data,back,run,busy,practice,done,Icon}){
  const rows=view.rows;
  const ready=rows.filter(x=>x.status==="ready");
  const [selection,pick]=useState(()=>new Set(ready.filter(x=>!x.review).map(x=>x.line)));
  const [publish,allow]=useState(false),[filter,setFilter]=useState(""),[page,setPage]=useState(0);
  const selected=ready.filter(x=>selection.has(x.line)),lessons=selected.some(x=>x.entry.kind==="lesson");
  const shown=rows.filter(x=>!filter||x.status===filter);
  const amount=selected.reduce((sum,r)=>sum+(r.entry.kind==="csi"?r.total:0),0);
  function toggle(r){
    const next=new Set(selection);
    if(next.has(r.line))next.delete(r.line);else next.add(r.line);
    pick(next);allow(false);
  }
  async function apply(){
    const entries=selected.map(r=>({...r.entry,expectedTotal:r.total}));
    const answer=await run("apply",{entries,confirmed:true,publish});
    if(answer)done({count:answer.count,first:entries.map(x=>x.date).sort()[0],skipped:rows.length-answer.count,
      courses:entries.filter(e=>e.kind!=="csi").length});
  }
  return <div className="pl-grid" aria-live="polite">
    <div className="pl-status">{Object.entries(caption).map(([state,text])=>
      <button aria-pressed={filter===state} key={state} className={state} onClick={()=>{setFilter(filter===state?"":state);setPage(0)}}>
        <small>{text}</small><strong>{rows.filter(x=>x.status===state).length}</strong>
      </button>)}</div>
    <section className="op-box pl-grid">
      <div className="op-line"><h3>Verifica · {data.venue}</h3><button className="op-btn" disabled={busy} onClick={back}>Correggi righe</button></div>
      <p className="op-tip">Il campo rimane libero fino alla conferma. {ready.some(r=>r.review)?"Seleziona singolarmente le righe contrassegnate da controllare.":""}</p>
      <label className="pl-check"><input type="checkbox" disabled={busy||!ready.some(r=>!r.review)}
        checked={ready.some(r=>!r.review)&&ready.filter(r=>!r.review).every(r=>selection.has(r.line))}
        onChange={e=>{pick(new Set(e.target.checked?ready.filter(x=>!x.review).map(x=>x.line):[]));allow(false)}}/>Seleziona le disponibili senza avvisi</label>
      <div>{shown.slice(page*25,(page+1)*25).map(r=><label className="pl-result" key={r.line}>
        <input type="checkbox" aria-label={"Inserisci "+r.entry.name+" "+r.entry.date} checked={selection.has(r.line)} onChange={()=>toggle(r)} disabled={busy||r.status!=="ready"}/>
        <span><small>{refLabel(r.source)} · {types[r.entry.kind]}</small><b>{r.entry.name||"Senza nome"}</b>
          <small>{italianDay(r.entry.date)} · {r.entry.start} – {r.entry.end} · {data.fields.find(x=>x.id===r.entry.resourceId)?.name} · {r.entry.sport}</small>
          {r.status==="ready"&&r.entry.kind!=="course"&&<small>{r.entry.kind==="lesson"?"Quota a persona":"Prezzo prenotazione"} · {euros(r.total)}</small>}
          {r.status==="ready"&&r.review&&<span className="pl-warn">Controlla il testo originale · {r.source.raw}</span>}
          {r.reason&&<span className="pl-warn">{r.reason}</span>}
        </span><span className={"pl-tag "+r.status}>{caption[r.status]}</span>
      </label>)}</div>
      {!shown.length&&<p>Nessuna riga con questo filtro.</p>}
      <Pager {...{page,setPage,count:shown.length}}/>
    </section>
    <div className="op-box pl-grid pl-actions">
      <strong>{selection.size} di {rows.length} appuntamenti · {data.venue}</strong>
      <p className="op-tip">{amount>0?"Valore delle prenotazioni CSI "+euros(amount)+". ":""}{practice?"Solo agenda privata di prova. ":""}Nessun addebito o invio di messaggi.</p>
      {lessons&&<label className="pl-check"><input type="checkbox" checked={publish} onChange={e=>allow(e.target.checked)}/>
        {practice?"Simulo l’apertura alle iscrizioni solo nella demo.":"Confermo le lezioni con iscrizioni. Saranno prenotabili se il centro è pubblicato."}</label>}
      <button className="op-btn op-main" onClick={apply} disabled={!selection.size||busy||lessons&&!publish}>
        <Icon name="calendarCheck" size={17}/>{busy?"Salvataggio…":(practice?"Conferma nella demo":"Inserisci nel planning")+" · "+selection.size}
      </button>
    </div>
  </div>;
}
function Pager({page,setPage,count}){
  return count>25?<div className="op-line"><button className="op-btn" disabled={!page} onClick={()=>setPage(page-1)}>Precedenti</button>
    <span>{1+page} / {Math.ceil(count/25)}</span>
    <button className="op-btn" disabled={(page+1)*25>=count} onClick={()=>setPage(page+1)}>Successive</button></div>:null;
}
export default function Planning({data,run,busy,practice,id,Icon}){
  const [book,setBook]=useState(null),[file,setFile]=useState(null),[index,setIndex]=useState(0);
  const [rows,setRows]=useState([]),[parsed,setParsed]=useState(null),[page,setPage]=useState(0);
  const [progress,tell]=useState(""),[error,fail]=useState(""),[view,preview]=useState(null),[receipt,done]=useState(null);
  const [query,search]=useState(""),[counter,refresh]=useState(0);
  const controller=useRef(null),top=useRef(null);
  const sheet=book?.sheets?.[index];
  const scroll=()=>requestAnimationFrame(()=>top.current?.scrollIntoView({block:"start"}));
  useEffect(()=>()=>controller.current?.abort(),[]);
  function message(e){fail(e.message||"Verifica i dati e riprova.");scroll()}
  function read(source,i,columns){
    setIndex(i);preview(null);setPage(0);setParsed(null);setRows([]);done(null);fail("");search("");refresh(n=>n+1);
    const group=source?.sheets[i];
    if(!group)return;
    try{
      const result=readPlanning(group.grid,{columns,kind:/cors[oi]|lezion/i.test(group.name)?"course":"csi"});
      setParsed(result);setRows(drafts(result,data,group));
    }catch(e){message(e)}
  }
  async function open(chosen,ocr=false){
    if(!chosen||busy)return;
    controller.current?.abort();
    const ctrl=new AbortController();controller.current=ctrl;
    fail("");tell("Apro il documento…");
    try{
      const result=await openPlanning(chosen,s=>{if(!ctrl.signal.aborted)tell(s)},ctrl.signal,ocr);
      if(ctrl.signal.aborted)return;
      setFile(chosen);setBook(result);read(result,ocr?result.sheets.length-1:0);scroll();
    }catch(e){if(!ctrl.signal.aborted)message(e)}
    finally{if(controller.current===ctrl)tell("")}
  }
  function reset(){
    controller.current?.abort();tell("");setFile(null);setBook(null);read(null,0);scroll();
  }
  function reviewBack(){preview(null);scroll()}
  const visible=rows.filter(r=>!query||[r.raw,r.name,r.field,r.date].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const count=rows.filter(r=>r.include).length,teams=homeTeams(rows);
  function chooseHome(key){
    const team=teams[Number(key)];
    if(!key||!team)return;
    setRows(rows.map(r=>({...r,include:team.lines.has(r.line)})));
    setPage(0);search("");
  }
  function selectVisible(include){
    const target=new Set(visible.map(r=>r.line));
    setRows(rows.map(r=>target.has(r.line)&&!r.canceled?{...r,include}:r));
  }
  async function checkRows(){
    fail("");
    try{
      const {entries,lookup}=expand(rows);
      const result=await run("preview",{entries});
      if(!result)return;
      preview({rows:result.rows.map((r,i)=>({...r,entry:entries[i],source:lookup.get(r.line),review:lookup.get(r.line).review}))});
      scroll();
    }catch(e){message(e)}
  }
  const step=receipt?3:view?2:book?1:0;
  const more=book?.sheets?.length>1;
  return <div className="pl-grid" ref={top}>
    {receipt?<section className="op-box pl-success">
      <Icon name="calendarCheck" size={40}/><h2>{receipt.count} {receipt.count===1?"appuntamento inserito":"appuntamenti inseriti"}</h2>
      <p>{data.venue} · {practice?"Agenda di prova":"Agenda del centro"} · {receipt.courses} corsi o lezioni · {receipt.skipped} righe non inserite.</p>
      <div className="op-line"><a className="op-btn op-main" href={link(id,receipt.first)}>Apri l’agenda del {italianDay(receipt.first)}</a>
        {more&&<button className="op-btn" onClick={()=>read(book,(index+1)%book.sheets.length)}>Altro foglio dello stesso file</button>}
        <button className="op-btn" onClick={reset}>Nuovo documento</button></div>
    </section>:<>
      <Steps {...{step,Icon}}/>
      {error&&<div role="alert" className="op-box op-error">{error}</div>}
      {progress?<div className="op-box op-line" role="status"><Icon name="refresh"/>{progress}
        <button className="op-btn" onClick={()=>{controller.current?.abort();tell("")}}>Annulla</button></div>:
       !book?<FileBox open={open} Icon={Icon} template={()=>downloadTemplate().catch(message)}/>:<>
        <div className="op-box op-line pl-file">
          <Icon name="list"/><strong>{file.name}</strong>
          {more&&<label>Foglio<select aria-label="Foglio" value={index} disabled={busy||!!view} onChange={e=>{
            if(window.confirm("Cambiare foglio? Le correzioni non confermate di questo foglio andranno perse."))read(book,Number(e.target.value));
          }}>{book.sheets.map((s,i)=><option key={i} value={i}>{s.name}</option>)}</select></label>}
          <button disabled={busy} className="op-btn" onClick={reset}>Cambia file</button>
        </div>
        {view?<Review {...{view,data,run,busy,practice,Icon}} back={reviewBack} done={result=>{done(result);scroll()}}/>:<fieldset className="pl-grid" disabled={busy}>
          {!!book.empty?.length&&<div className="op-box pl-grid">
            <h3>PDF con pagine senza testo</h3>
            <p>Le pagine {book.empty.join(", ")} non sono state lette. {book.empty.length>5?"Dividi la scansione in gruppi di massimo cinque pagine.":"Puoi riconoscere il testo sul dispositivo. Verifica le squadre e gli orari. Le pagine scansionate formano un foglio separato."}</p>
            {book.empty.length<=5&&<button className="op-btn op-main" onClick={()=>open(file,true)}>Leggi la scansione</button>}
          </div>}
          {sheet?.ocr&&<p className="op-box pl-warn">Testo riconosciuto da immagini. Controlla ogni riga prima di selezionarla in conferma.</p>}
          {parsed&&<Mapping key={counter} parsed={parsed} apply={columns=>read(book,index,columns)}/>}
          {parsed&&!rows.length&&<p className="op-box">Nessun appuntamento riconosciuto. Associa le colonne o usa il modello Excel con data, orario e nome della gara o del corso.</p>}
          {!!rows.length&&<>
            <Bulk key={counter} data={data} count={count} needed={rows.some(x=>x.include&&(!x.resourceId||!x.end))} fill={v=>{setRows(fillRows(rows,data,v));fail("")}}/>
            <div className="op-box pl-grid">
              <div className="op-line pl-toolbar"><h3>{rows.length} righe · {data.venue}</h3>
                <input type="search" aria-label="Filtra righe" value={query} placeholder="Squadra, campo o data" onChange={e=>{search(e.target.value);setPage(0)}}/></div>
              <p className="op-tip">Tocca una riga per correggerla. I corsi interni bloccano solo il campo. Le lezioni con iscrizioni richiedono un istruttore, i posti e la quota.</p>
              {!!teams.length&&<label>Seleziona solo le gare in casa di
                <select value="" onChange={e=>chooseHome(e.target.value)}>
                  <option value="">Scegli squadra · {count} righe selezionate</option>
                  {teams.map((team,i)=><option value={i} key={team.name}>{team.name} · {team.lines.size}</option>)}
                </select>
              </label>}
              <div className="op-line"><button className="op-btn" onClick={()=>selectVisible(true)}>Seleziona {query?"filtrate":"tutte"}</button>
                <button className="op-btn" onClick={()=>selectVisible(false)}>Deseleziona {query?"filtrate":"tutte"}</button></div>
              <div>{visible.slice(page*25,(page+1)*25).map(r=><Draft key={r.line} {...{r,data}}
                patch={changes=>setRows(previous=>previous.map(a=>a.line===r.line?{...a,...changes}:a))}/>)}</div>
              {!visible.length&&<p>Nessun risultato con questo filtro.</p>}
              <Pager {...{page,setPage,count:visible.length}}/>
            </div>
            <div className="op-box pl-actions op-line">
              <span><b>{count} righe selezionate su {rows.length}</b><small>{query?"Anche quelle fuori dal filtro. ":""}Fino a 200 appuntamenti per volta.</small></span>
              <button disabled={!count||busy} className="op-btn op-main" onClick={checkRows}>{busy?"Verifica in corso…":"Verifica disponibilità"}<Icon name="arrow" size={16}/></button>
            </div>
          </>}
        </fieldset>}
      </>}
    </>}
  </div>;
}
