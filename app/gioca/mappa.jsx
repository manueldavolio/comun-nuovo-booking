"use client";

import {useId,useState} from "react";
import "./mappa.css";

function MapIcon(){
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16"/>
  </svg>;
}

function Times({venue,sport,when,inTime,money,select}){
  const [picked,setPicked]=useState("");
  if(venue.until)return <p className="tp-map-note" role="status">Centro chiuso fino al {venue.until.split("-").reverse().join("/")} compreso.</p>;
  const slots=venue.fields.filter(f=>f.sports.includes(sport)).flatMap(field=>
    field.options.filter(o=>o.sport===sport&&inTime(o.start,when)).map(item=>({
      key:JSON.stringify([field.id,item.sport,item.start,item.end]),field,item,
      promo:field.promos?.some(p=>p.sport===item.sport&&p.start===item.start)
    }))
  ).sort((a,b)=>a.item.start.localeCompare(b.item.start)||a.item.total-b.item.total);
  if(!slots.length)return <p className="tp-map-note" role="status">Nessun orario libero per {sport.toLowerCase()} nella fascia scelta.</p>;
  const current=slots.find(s=>s.key===picked)||(!when&&slots.find(s=>s.item.start>="16:00"))||slots[0];
  return <div className="tp-map-pick">
    <label>{sport} · {slots.length===1?"1 disponibilità":slots.length+" disponibilità"}
      <select value={current.key} onChange={e=>setPicked(e.target.value)}>
        {slots.map(({field,item,key,promo})=><option key={key} value={key}>
          {item.start}–{item.end} · {field.name} · {promo?"Promo ":""}{money(item.total)}
        </option>)}
      </select>
    </label>
    <button className="tp-btn" type="button" onClick={()=>select(venue,current.field,current.item)}>Vedi riepilogo</button>
  </div>;
}

export default function Mappa({list,sport,when,inTime,money,select}){
  const [opened,setOpened]=useState(false);
  const [selected,setSelected]=useState("");
  const id=useId();
  if(!list.length)return null;
  const venue=list.find(v=>v.id===selected)||list[0];
  // Solo dati pubblicati dal catalogo. Non chiediamo la posizione del visitatore.
  const address=[...new Set([venue.address,venue.city].filter(Boolean))].join(", ");
  const query=encodeURIComponent([venue.name,address].filter(Boolean).join(", "));
  const maps="https://www.google.com/maps";
  return <section className="tp-map" aria-label="Centri sulla mappa">
    <button type="button" className="tp-map-toggle" aria-expanded={opened} aria-controls={id} onClick={()=>setOpened(!opened)}>
      <MapIcon/>
      <span>{opened?"Nascondi mappa":"Mostra mappa"}<small>{opened?"Google Maps":"Apre Google Maps in questa pagina"}</small></span>
      <span className="tp-map-count">{list.length===1?"1 centro":list.length+" centri"}</span>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <div id={id} hidden={!opened}>
      {opened&&<div className="tp-map-body">
        {list.length>1&&<label>Centro sulla mappa
          <select value={venue.id} onChange={e=>setSelected(e.target.value)}>
            {list.map(v=><option key={v.id} value={v.id}>{v.name} · {v.city}</option>)}
          </select>
        </label>}
        <div className="tp-map-info">
          <div aria-live="polite"><h3>{venue.name}</h3><small>{address}</small></div>
          <a target="_blank" rel="noopener noreferrer" href={maps+"/search/?api=1&query="+query}>Apri su Google Maps <span aria-hidden="true">↗</span></a>
        </div>
        {address&&<iframe key={query} title={"Posizione di "+venue.name+" · "+address}
          src={maps+"?q="+query+"&output=embed&hl=it"} referrerPolicy="no-referrer" loading="lazy" allowFullScreen/>}
        <Times key={JSON.stringify([venue.id,sport,when])} {...{venue,sport,when,inTime,money,select}}/>
      </div>}
    </div>
  </section>;
}
