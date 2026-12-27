"use client";
const euro=n=>n==null?"—":(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const inputs={energy:"Energia",staff:"Personale",maintenance:"Manutenzione",other:"Altri costi",hourly:"Costo aggiuntivo per ora"};
const hours=mins=>(mins/60).toLocaleString("it-IT",{maximumFractionDigits:2})+" h";
const num=n=>(n/100).toFixed(2);
function CostForm({row,month,busy,run}){
  async function submit(e){
    e.preventDefault();
    const form=e.currentTarget, values=new FormData(form);
    const amounts=Object.fromEntries(Object.keys(inputs).map(k=>[k,Math.round(Number(values.get(k))*100)]));
    if(await run({type:"profit.save",month,field:row.id,...amounts}))form.closest("details")?.removeAttribute("open");
  }
  return <details>
    <summary>{row.costs?"Modifica costi":"Inserisci costi del mese"}</summary>
    <form onSubmit={submit}>
      <p className="muted">Importi in euro per il solo campo selezionato. Inserisci ciascuna spesa una volta, nel totale mensile oppure nella quota oraria.</p>
      {Object.entries(inputs).map(([k,label])=><label key={k}>{label} (€)
        <input required name={k} type="number" min="0" max="1000000" inputMode="decimal" step="0.01"
          defaultValue={num(row.costs?.[k]||0)}/></label>)}
      <button disabled={busy}>Salva costi</button>
    </form>
  </details>;
}
function download(rows,month){
  const cell=v=>'"'+String(v).replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const csv=[["Campo","Ore","Affitti","Corsi","Da incassare","Storico da verificare","Anticipi","Energia","Personale","Manutenzione","Altri costi","Aggiunta oraria","Totale costi","Margine"].join(";"),
    ...rows.map(r=>[cell(r.name),(r.minutes/60).toFixed(2).replace(".",","),
      ...[r.rentals,r.lessons,r.pending,r.unverified,r.advance,...Object.keys(inputs).map(k=>r.costs?.[k]),r.expenses,r.margin]
      .map(n=>n==null?"":num(n).replace(".",","))].join(";"))].join("\r\n");
  const link=document.createElement("a");
  link.download="Campi-"+month+".csv";
  link.href=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
export default function Profit({data,busy,run}){
  const {month,rows}=data.profit;
  const sum=k=>rows.reduce((s,r)=>s+r[k],0);
  const complete=rows.every(r=>r.costs);
  return <>
    <article>
      <div className="row"><label>Mese attività
        <input type="month" value={month} disabled={busy} min="2000-01" max="2099-12"
          onChange={e=>{if(e.target.value)run({type:"services.view"},e.target.value)}}/></label>
        <button className="secondary" onClick={()=>download(rows,month)}>Esporta CSV</button></div>
      <dl className="totals">{[["Ore",hours(sum("minutes"))],["Ricavi incassati",euro(sum("received"))],
        ["Costi",complete?euro(sum("expenses")):"—"],["Margine stimato",complete?euro(sum("margin")):"—"]]
        .map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {!complete&&<p>Completa i costi per ogni campo per vedere il margine del centro.</p>}
      <p className="muted">Il calcolo usa attività concluse e importi saldati, inclusi gli extra. Per i carnet conta il prezzo di vendita ripartito sugli ingressi. I costi mensili sono interi anche a mese in corso. Anticipi, saldi aperti e bar sono esclusi.</p>
    </article>
    <div className="cards">{rows.map(r=><article key={r.id}>
      <h2>{r.name}</h2><p>{hours(r.minutes)} · {r.minutes?euro(Math.round(r.received*60/r.minutes))+" per ora":"Nessuna ora svolta"}</p>
      <dl>{[["Affitti",r.rentals],["Lezioni",r.lessons],["Da incassare",r.pending],["Costi",r.expenses],
        ...(r.advance?[["Anticipi",r.advance]]:[]),...(r.unverified?[["Storico da verificare",r.unverified]]:[])]
        .map(([k,v])=><div className="row" key={k}><dt>{k}</dt><dd>{euro(v)}</dd></div>)}</dl>
      <div className={"margin"+(r.margin<0?" loss":"")}>Margine stimato <strong>{euro(r.margin)}</strong></div>
      <CostForm key={month+":"+(r.costs?.updatedAt||"")} row={r} month={month} busy={busy} run={run}/>
    </article>)}</div>
  </>;
}
