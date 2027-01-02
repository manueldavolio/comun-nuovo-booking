"use client";
import {useState} from "react";
import "./ops-pass.css";
const euro=v=>(v/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const hours=v=>(v/60).toLocaleString("it-IT",{maximumFractionDigits:2})+" h";
const fmt=d=>d.slice(0,10).split("-").reverse().join("/");
const method=m=>m==="cash"?"Contanti":"Carta";
const when=t=>new Date(t).toLocaleString("it-IT",{timeZone:"Europe/Rome"});
const selected=p=>({issuerId:p.issuerId,passId:p.id});
function receipt(pass,practice){
  const p=pass,lines=[
    "TAP&PLAY · CARNET MULTICENTRO",practice?"DEMO PRIVATA · Nessun incasso reale":"Riepilogo gestionale non fiscale",
    "",p.issuer,p.society,"Riferimento "+p.reference,"Emissione del "+when(p.at),
    "Monte ore "+hours(p.minutes)+" · Scadenza "+fmt(p.until),
    "Registrato "+euro(p.price)+" · "+method(p.method),"Movimento "+p.paymentId,""
  ];
  if(p.voided)lines.push("VENDITA STORNATA il "+when(p.voided.at),"Rimborso "+euro(p.price),"Movimento "+p.voided.paymentId,p.voided.reason);
  else lines.push("Ore residue "+hours(p.left),"Valore residuo "+euro(p.value));
  lines.push("","RIPARTIZIONE INTERNA · Non costituisce un nuovo incasso");
  for(const u of p.uses)lines.push([u.voided?"STORNATO":"Scalato",u.restricted?"Altra sede":fmt(u.date)+" "+u.start+" "+u.site+" · "+u.field,
    hours(u.minutes),euro(u.allocated)].join(" · "));
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob(["\uFEFF"+lines.join("\r\n")],{type:"text/plain;charset=utf-8"}));
  a.download="TapPlay-"+(practice?"demo-":"")+"carnet-"+p.reference.replace(/[^\w-]/g,"-")+".txt";
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function Issue({data,run,busy,practice,pick}){
  const [values,set]=useState(null);
  async function submit(e){
    e.preventDefault();
    const form=e.currentTarget,raw=Object.fromEntries(new FormData(form));
    if(!values){
      set({society:raw.society.trim(),reference:raw.reference.trim(),minutes:Number(raw.hours)*60,
        price:Math.round(Number(raw.price)*100),until:raw.until,method:raw.method});
      return;
    }
    const result=await run("issue",{...values,received:true,confirmed:true});
    if(result){set(null);form.reset();pick(result.passId)}
  }
  return <form className="op-box np-box" onSubmit={submit}>
    <h3>Emetti un carnet · {data.venue}</h3>
    <div className="op-grid" onChange={()=>set(null)}>
      <label>Società<input name="society" required minLength={2} maxLength={80} placeholder="Nome della società"/></label>
      <label>Riferimento univoco<input name="reference" required minLength={2} maxLength={48} placeholder="Es. SPORT-2027-01"/></label>
      <label>Ore prepagate<input name="hours" required type="number" step=".5" min=".5" max="1000" defaultValue="10"/></label>
      <label>Importo in euro<input name="price" required type="number" min=".01" max="100000" step=".01" placeholder="0,00"/></label>
      <label>Scadenza inclusa<input type="date" name="until" required min={data.today}/></label>
      <label>Metodo di incasso<select name="method">{data.methods.map(m=><option key={m} value={m}>{method(m)}</option>)}</select></label>
    </div>
    {values&&<div className="np-callout">
      <strong>{values.society} · {hours(values.minutes)} fino al {fmt(values.until)}</strong>
      <p>{practice?"La prova registra un incasso simulato.":"Conferma solo se hai già ricevuto il pagamento al banco."} La vendita compare una volta nella cassa di {data.venue}.</p>
    </div>}
    <div className="op-line"><button className="op-btn op-main" disabled={busy}>{values?
      (practice?"Simula incasso":"Confermo l’incasso")+" · "+euro(values.price)+" · "+method(values.method):"Verifica vendita"}</button>
      {values&&<button type="button" className="op-btn" disabled={busy} onClick={()=>set(null)}>Annulla</button>}</div>
  </form>;
}
function Reversal({p,use,run,busy,practice,current}){
  const [open,show]=useState(false);
  if(use&&use.siteId===p.issuerId&&current!==p.issuerId)return <small>Per lo storno seleziona la sede di emissione.</small>;
  if(!open)return <button type="button" className="op-btn" disabled={busy} onClick={()=>show(true)}>{use?"Storna utilizzo":"Registra rimborso"}</button>;
  async function submit(e){
    e.preventDefault();
    const reason=new FormData(e.currentTarget).get("reason");
    const result=await run(use?"reverse":"refund",{...selected(p),reason,confirmed:true,
      ...(use?{useId:use.id}:{expectedPrice:p.price,returned:true})});
    if(result)show(false);
  }
  return <form className="np-callout" onSubmit={submit}>
    <p>{use?"La prenotazione torna da saldare e il carnet recupera "+hours(use.minutes)+". Nessun rimborso in denaro.":
      "Lo storno registra un movimento negativo in cassa. "+(practice?"Solo una prova.":"Conferma solo dopo aver restituito l’importo al cliente.")}</p>
    <label>Causale<input name="reason" required minLength={3} maxLength={120}/></label>
    <div className="op-line"><button className="op-btn" type="submit" disabled={busy}>{use?"Conferma storno":(practice?"Simula rimborso":"Confermo il rimborso")+" · "+euro(p.price)}</button>
      <button className="op-btn" type="button" onClick={()=>show(false)}>Annulla</button></div>
  </form>;
}
function Redeem({p,data,date,run,busy}){
  const eligible=data.bookings.filter(b=>b.minutes<=p.left&&date<=p.until&&date>=p.issued&&(b.siteId!==p.issuerId||p.issuerId===data.id));
  const [choice,choose]=useState("");
  const b=eligible.find(b=>b.siteId+"/"+b.id===choice);
  const allocation=b&&Math.round(p.value*b.minutes/p.left);
  async function apply(){
    const result=await run("redeem",{...selected(p),siteId:b.siteId,bookingId:b.id,confirmed:true,authorized:true,
      expectedLeft:p.left,expectedTotal:b.total,expectedMinutes:b.minutes,expectedAllocation:allocation});
    if(result)choose("");
  }
  return <div className="np-box">
    <h3>Usa il carnet · {fmt(date)}</h3>
    <p className="op-tip">Il carnet copre l’intero turno. Puoi scegliere una prenotazione futura confermata, senza acconti, extra o pagamenti in corso.</p>
    {p.issuerId!==data.id&&<small>Per i turni di {p.issuer} seleziona la sede di emissione.</small>}
    {eligible.length?<label>Prenotazione<select value={choice} onChange={e=>choose(e.target.value)}>
      <option value="">Scegli sede e turno</option>
      {eligible.map(b=><option key={b.siteId+"/"+b.id} value={b.siteId+"/"+b.id}>{b.site} · {b.start}–{b.end} · {b.field} · {b.name}</option>)}
    </select></label>:<strong>Nessun turno compatibile. Prova un altro giorno o controlla il residuo.</strong>}
    {b&&<div className="np-callout">
      <strong>{b.site} · {b.start}–{b.end} · {b.name}</strong>
      <p>{p.society} copre {euro(b.total)} con {hours(b.minutes)}. Residuo dopo la conferma {hours(p.left-b.minutes)}.</p>
      <p>Quota interna per {b.site} · {euro(allocation)}. Nessun nuovo incasso.</p>
      <div><button type="button" className="op-btn op-main" disabled={busy} onClick={apply}>Confermo società e utilizzo · {hours(b.minutes)}</button></div>
    </div>}
  </div>;
}
export default function Pass(props){
  return <Register key={props.data.id} {...props}/>;
}
function Register({data,run,busy,practice,date}){
  const [id,pick]=useState("");
  const p=data.passes.find(x=>x.id===id)||data.passes[0];
  const shared={run,busy,practice,current:data.id};
  return <div className="np-box">
    <div className="np-hero">
      <span>Carnet multicentro · {data.hosts.length} {data.hosts.length===1?"sede":"sedi"}</span>
      <strong>Un incasso, più campi</strong>
      <span>Registra la vendita al banco. Scala le ore sulle prenotazioni delle sedi abilitate e confronta le quote di ciascuna struttura.</span>
    </div>
    <details className="op-box" open={!p}><summary>Nuovo carnet</summary><Issue {...shared} data={data} pick={pick}/></details>
    {p&&<section className="op-box np-box">
      <label>Registro della rete<select value={p.id} onChange={e=>pick(e.target.value)}>
        {data.passes.map(x=><option key={x.id} value={x.id}>{x.reference} · {x.society} · {x.issuer}{x.voided?" · Stornato":""}</option>)}
      </select></label>
      <div className="np-card">
        <span>{p.issuer} · {p.reference}</span><strong>{p.society}</strong>
        <span>{p.voided?"Vendita stornata":p.until<data.today?"Scaduto":!p.left?"Esaurito":"Valido fino al "+fmt(p.until)}</span>
        {!p.voided&&<><b>{hours(p.left)} su {hours(p.minutes)} · {euro(p.value)} residui</b><progress value={p.left} max={p.minutes} aria-label="Credito ore residuo"/></>}
        <small>{practice?"Demo · ":""}{fmt(p.issued)} · {method(p.method)} · {euro(p.price)}</small>
      </div>
      <div className="op-line"><button type="button" className="op-btn" onClick={()=>receipt(p,practice)}>Scarica riepilogo non fiscale</button>
        {p.reversible&&p.issuerId===data.id&&<Reversal key={p.id} p={p} {...shared}/>}</div>
      {p.available&&<Redeem key={[p.id,date,p.left].join("/")} p={p} {...{data,date,run,busy}}/>}
      {!!p.uses.length&&<h3>Utilizzi e storni</h3>}
      {[...p.uses].reverse().map((u,i)=><div className="np-row" key={u.id||i}>
        <div><b>{u.restricted?"Altra sede":u.site+" · "+u.field}</b>
          <p>{u.voided?"Stornato · ":""}{u.date&&fmt(u.date)+" · "+u.start+"–"+u.end+" · "}{hours(u.minutes)} · {euro(u.allocated)}</p></div>
        {u.reversible&&<Reversal p={p} use={u} {...shared}/>}
      </div>)}
    </section>}
    <section className="op-box np-box">
      <h3>Ripartizione tra le sedi</h3>
      <p className="op-tip">Tutti i carnet, inclusi i turni futuri già coperti. La quota segue il valore delle ore scalate. Gli storni sono esclusi.</p>
      <div className="op-grid">{data.hosts.map(h=><div key={h.id} className="np-callout">
        <strong>{h.name}</strong><b>{hours(h.minutes)} · {euro(h.allocated)}</b><small>Valore in agenda {euro(h.amount)}</small>
      </div>)}</div>
    </section>
  </div>;
}
