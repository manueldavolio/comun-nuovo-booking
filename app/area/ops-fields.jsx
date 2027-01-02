"use client";
import {useState} from "react";
const euro=v=>(v/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const stack={display:"grid",gap:14,minWidth:0};
const control={display:"flex",alignItems:"center",gap:8};
const check={width:18,height:18,minHeight:0,appearance:"auto"};
const tile={padding:12,borderRadius:12,background:"#ecf2ff",color:"#12336e",overflowWrap:"anywhere"};
export default function Fields({data,run,busy,date,practice}){
  return <Editor key={JSON.stringify([data.id,date,data.groups,data.enabled])} {...{data,run,busy,date,practice}}/>;
}
function Editor({data,run,busy,date,practice}){
  const free=data.resources.filter(r=>r.free),available=data.resources.filter(r=>r.online);
  const [whole,pick]=useState(free[0]?.id),[split,create]=useState(true),[parts,choose]=useState([]),[percent,setPercent]=useState("50");
  const [ask,confirm]=useState(null),[preview,setPreview]=useState(null);
  const [field,select]=useState(available[0]?.id);
  const source=free.find(r=>r.id===whole),selected=available.find(r=>r.id===field);
  const option=r=><option key={r.id} value={r.id}>{r.name}</option>;
  const form=(op,values,label,message,disabled=false)=>{
    if(!ask||ask.key!==op+values.whole)return <button type="button" className="op-btn op-main" disabled={busy||disabled} onClick={()=>confirm({key:op+values.whole})}>{label}</button>;
    return <div style={stack}>
      <strong>{message}</strong>
      <div className="op-line"><button type="button" className="op-btn op-main" disabled={busy||disabled}
        onClick={async()=>{if(await run(op,{...values,confirmed:true}))confirm(null)}}>Conferma</button>
        <button type="button" className="op-btn" disabled={busy} onClick={()=>confirm(null)}>Annulla</button></div>
    </div>;
  };
  return <div style={stack}>
    <section className="op-box" style={stack} onChange={()=>confirm(null)}>
      <h2>Campi divisibili</h2>
      <p className="op-tip">Il campo intero blocca tutte le parti. Due parti diverse si possono prenotare alla stessa ora. Il collegamento vale anche per blocchi e serie.</p>
      {data.groups.map(g=><div key={g.whole} style={{...stack,...tile}}>
        <strong>{g.name}</strong><div className="op-grid">{g.parts.map(p=><div key={p.id} style={{background:"#fff",padding:10,borderRadius:8}}>{p.name}</div>)}</div>
        <div>{form("unlink",{whole:g.whole},"Scollega",g.created?"Le due metà create qui verranno disattivate. Lo storico resterà disponibile.":"I campi saranno prenotabili indipendentemente, anche alla stessa ora.")}</div>
      </div>)}
      {source?<><div className="op-grid">
        <label>Campo intero<select value={whole} onChange={e=>{pick(e.target.value);choose([])}}>{free.map(option)}</select></label>
        <label>Configurazione<select value={split?"new":"link"} onChange={e=>create(e.target.value==="new")}>
          <option value="new">Crea due metà</option><option value="link" disabled={free.length<3}>Collega parti già presenti</option>
        </select></label>
      </div>
      {split?<><label>Tariffa di ogni metà (% del campo intero)
        <input type="number" min="1" max="100" step="1" value={percent} onChange={e=>setPercent(e.target.value)}/></label>
        <div className="op-grid">{["A","B"].map(k=><div style={tile} key={k}><strong>Metà {k}</strong>
          {source.sports.map(s=><div key={s}>{s} · {euro(Math.round(source.rates[s]*Number(percent)/100))}/ora</div>)}</div>)}</div>
        <p className="op-tip">Listino base. Copiamo anche gli orari attuali e adattiamo le tariffe per fascia. In seguito potrai modificarli separatamente.</p>
      </>:<div className="op-grid">{free.filter(r=>r.id!==whole).map(r=><label key={r.id} style={control}>
        <input type="checkbox" style={check} checked={parts.includes(r.id)} onChange={e=>choose(e.target.checked?[...parts,r.id]:parts.filter(id=>id!==r.id))}/>{r.name}
      </label>)}</div>}
      <div>{split?form("split",{whole,percent:Number(percent)},"Crea le due metà",
        "Creare due campi al "+percent+"% ciascuno? "+(practice?"Restano nella demo.":source.online?"Saranno prenotabili online se la sede è pubblica.":"Restano riservati allo staff."),
        !Number.isInteger(Number(percent))||+percent<1||+percent>100):form("link",{whole,parts},"Collega i campi","Impedire prenotazioni sovrapposte tra campo intero e parti?",parts.length<2)}</div>
      </>:<p className="op-tip">Non ci sono altri campi da collegare.</p>}
    </section>
    <section className="op-box" style={stack}>
      <div className="op-line"><h2>Altri 30 minuti</h2><strong>{data.enabled?"Attivo":"Disattivato"}</strong></div>
      <p className="op-tip">Negli ultimi 10 minuti chi ha prenotato vede nell’app la proposta per continuare sullo stesso campo. Serve una mezz’ora libera. Il prezzo segue la tariffa oraria della fascia, senza nuovi extra o promozioni.</p>
      <div>{form("toggleExtra",{enabled:!data.enabled},data.enabled?"Disattiva proposta":"Attiva proposta",
        data.enabled?"Sospendere le nuove proposte per questa sede?":"Offrire la mezz’ora ai clienti della sede? Solo chi accetta vedrà il supplemento sul saldo.")}</div>
      <p className="op-tip">{date.split("-").reverse().join("/")} · Prolungamenti confermati in agenda: {data.extended}</p>
      {selected&&<form style={stack} onChange={()=>setPreview(null)} onSubmit={async e=>{
        e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));
        setPreview(await run("previewExtra",values));
      }}>
        <h3>Prova su una fascia libera</h3>
        <div className="op-grid">
          <label>Campo<select name="field" value={field} onChange={e=>select(e.target.value)}>{available.map(option)}</select></label>
          <label>Sport<select name="sport" key={"sport"+field}>{selected.sports.map(s=><option key={s}>{s}</option>)}</select></label>
          <label>Inizio partita da 60 min<select name="start" key={field} defaultValue={selected.sample}>{Array.from({length:46},(_,i)=>
            <option key={i}>{String(Math.floor(i/2)).padStart(2,"0")+":"+(i%2?"30":"00")}</option>)}</select></label>
        </div>
        <div><button className="op-btn" disabled={busy}>Simula proposta e conferma</button></div>
        {preview&&<div role="status" style={tile}>{preview.offered?<><strong>Ore {preview.at} · Ancora 30 minuti?</strong>
          <p>{preview.field} · dalle {preview.start} alle {preview.end} per {euro(preview.price)} in più.</p>
          <p>Se accetti giochi dalle {preview.from} alle {preview.end} · Nuovo totale {euro(preview.total)}.</p></>:preview.reason}</div>}
        <small>Simulazione con listino ordinario e agenda del giorno selezionato. Nessuna prenotazione, addebito o notifica.</small>
      </form>}
    </section>
  </div>;
}
