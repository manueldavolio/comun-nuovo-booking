"use client";
import {useState} from "react";

const stack={display:"grid",gap:14,minWidth:0};
const short=d=>d.split("-").reverse().join("/");
const weekday=d=>new Date(d+"T12:00Z").toLocaleDateString("it-IT",{weekday:"short",day:"numeric",timeZone:"Europe/Rome"});
const day=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const times=Array.from({length:48},(_,i)=>String(Math.floor(i/2)).padStart(2,"0")+(i%2?":30":":00"));
const totals=rows=>rows.reduce((t,x)=>({waiting:t.waiting+x.waiting,calls:t.calls+x.calls,web:t.web+Number(x.web)}),{waiting:0,calls:0,web:0});
const volume=t=>t.waiting+t.calls;
function Phone({data,days,run,busy}){
  const [when,date]=useState(days[0]),[start,time]=useState("20:00"),[sport,choose]=useState(data.sports[0]);
  const old=data.sites.find(s=>s.id===data.id)?.cells.find(x=>x.date===when&&x.start===start&&x.sport===sport)?.calls||0;
  if(!data.sports.length)return null;
  return <form className="op-box" style={stack} onSubmit={async e=>{
    e.preventDefault();
    const calls=Number(new FormData(e.currentTarget).get("calls"));
    await run("calls",{sport,when,start,calls,confirmed:true});
  }}>
    <h3>Richieste telefoniche · {data.name}</h3>
    <p className="op-tip">Registra le richieste rimaste senza posto, senza riportare nomi o recapiti. Inserisci il totale per la fascia. Il nuovo numero sostituisce il precedente, zero lo elimina.</p>
    <div className="op-grid">
      <label>Sport<select value={sport} onChange={e=>choose(e.target.value)}>{data.sports.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Giorno richiesto<select value={when} onChange={e=>date(e.target.value)}>{days.map(d=><option key={d} value={d}>{short(d)}</option>)}</select></label>
      <label>Inizio<select value={start} onChange={e=>time(e.target.value)}>{times.map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Totale telefonate<input key={[when,start,sport,old].join("/")} type="number" step="1" min="0" max="999" required name="calls" defaultValue={old}/></label>
    </div>
    <div className="op-line"><button className="op-btn op-main" disabled={busy}>Salva totale</button><small>Già registrate · {old}</small></div>
  </form>;
}
export default function Demand(props){
  return <MapView key={[props.data.id,props.data.from].join("/")} {...props}/>;
}
function MapView({data,run,busy,practice}){
  const [network,select]=useState(false),[sport,filter]=useState(""),[focus,pick]=useState("");
  const days=Array.from({length:7},(_,i)=>day(data.from,i));
  const sites=data.sites.filter(s=>network||s.id===data.id);
  const rows=sites.flatMap(s=>s.cells.map(x=>({...x,site:s})));
  const sports=[...new Set([...data.sports,...rows.map(x=>x.sport)])].sort();
  const active=rows.filter(x=>!sport||x.sport===sport);
  const total=totals(active);
  const grouped=new Map();
  for(const x of active){
    const key=x.date+x.start;
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key).push(x);
  }
  const peak=Math.max(1,...Array.from(grouped.values(),group=>volume(totals(group))));
  const occupied=new Set(active.map(x=>x.start));
  const selection=grouped.has(focus)?focus:"";
  const detail=(selection?grouped.get(selection):active).slice().sort((a,b)=>
    volume(b)-volume(a)||(a.date+a.start).localeCompare(b.date+b.start));
  return <div style={stack}>
    <section className="op-box" style={stack}>
      <div className="op-line"><h2>Domanda non soddisfatta</h2><strong>{short(data.from)} – {short(data.until)}</strong></div>
      <div className="op-grid">
        {data.sites.length>1&&<label>Perimetro<select value={network?"all":"one"} onChange={e=>{select(e.target.value==="all");filter("");pick("")}}>
          <option value="one">{data.name} · {data.city}</option><option value="all">Tutte le sedi gestite</option></select></label>}
        <label>Sport<select value={sport} onChange={e=>{filter(e.target.value);pick("")}}><option value="">Tutti gli sport</option>
          {sports.map(s=><option key={s}>{s}</option>)}</select></label>
      </div>
      <div className="op-grid">{[["In lista senza prenotazione",total.waiting],["Richieste telefoniche",total.calls],["Fasce segnalate online",total.web]].map(([title,n],i)=>
        <div key={title} style={{padding:14,borderRadius:14,background:["#ebf2ff","#ecfaf3","#f3efff"][i],color:"#183359"}}>
          <strong style={{display:"block",fontSize:24}}>{n}</strong>{title}</div>)}</div>
      <p className="op-tip">La lista include richieste in attesa, offerte e scadute senza prenotazione per lo stesso sport e orario. Le telefonate sono inserite dal gestore. Una persona può aver usato più canali.</p>
      <p className="op-tip">{practice?"Nella demo le segnalazioni pubbliche sono disattivate. Prova a registrare una richiesta telefonica.":"I giocatori possono segnalare una ricerca senza posti. Ogni sede, sport e orario vale una sola fascia online, indipendentemente da quante persone la segnalano."}</p>
      {active.length?<><h3>Orari richiesti</h3>
        <p className="op-tip">Il blu mostra le richieste in lista e al telefono. Il simbolo ◆ indica almeno una preferenza online. Seleziona una cella per vedere il dettaglio.</p>
        <div className="op-scroll"><table style={{minWidth:470,width:"100%",textAlign:"center"}}>
          <thead><tr><th>Ore</th>{days.map(d=><th key={d}>{weekday(d)}</th>)}</tr></thead>
          <tbody>{times.filter(t=>occupied.has(t)).map(t=><tr key={t}><th scope="row">{t}</th>{days.map(d=>{
            const id=d+t,list=grouped.get(id),n=list?totals(list):null;
            return <td key={id} style={{padding:3}}>{n?<button type="button" aria-pressed={selection===id}
              aria-label={short(d)+" ore "+t+" · "+volume(n)+(volume(n)===1?" richiesta e ":" richieste e ")+n.web+(n.web===1?" fascia online":" fasce online")}
              onClick={()=>pick(selection===id?"":id)}
              style={{width:"100%",minWidth:46,minHeight:38,borderRadius:8,fontWeight:700,cursor:"pointer",
                border:selection===id?"2px solid #142240":"2px solid transparent",color:volume(n)/peak>.55?"#fff":"#15325b",
                background:volume(n)/peak>.55?"#244fc4":volume(n)?"#bed4ff":"#eee8ff"}}>{volume(n)||""}{n.web?" ◆":""}</button>:"–"}</td>;
          })}</tr>)}</tbody>
        </table></div>
        <div className="op-line"><h3>Dettaglio per sede</h3>{selection&&<button type="button" className="op-btn" onClick={()=>pick("")}>Mostra tutte le fasce</button>}</div>
        <div className="op-scroll" style={{maxHeight:390}}><table>
          <thead><tr><th>Centro e comune</th><th>Sport</th><th>Giorno</th><th>Ora</th><th>Lista</th><th>Telefono</th><th>Online</th></tr></thead>
          <tbody>{detail.map(x=><tr key={[x.site.id,x.sport,x.date,x.start].join("/")}><td>{x.site.name} · {x.site.city}</td>
            <td>{x.sport}</td><td>{short(x.date)}</td><td>{x.start}</td><td>{x.waiting}</td><td>{x.calls}</td><td>{x.web?"Sì":"–"}</td></tr>)}</tbody>
        </table></div>
      </>:<strong>Nessuna richiesta registrata per questi filtri.</strong>}
    </section>
    <Phone {...{data,days,run,busy}}/>
  </div>;
}
