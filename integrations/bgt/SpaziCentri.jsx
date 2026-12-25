"use client";
import {useEffect,useState} from "react";

// Sezione facoltativa da montare nella home di Bergamo Tornei.
// origin è la destinazione Campi Aperti approvata dall'editore, configurata in fase di rilascio.
const kinds={offer:"Campo libero",tournament:"Torneo",training:"Allenamento",event:"Evento"};
const money=new Intl.NumberFormat("it-IT",{style:"currency",currency:"EUR"});
const date=new Intl.DateTimeFormat("it-IT",{weekday:"short",day:"numeric",month:"long",timeZone:"Europe/Rome"});
export default function SpaziCentri({origin}){
  const [rows,setRows]=useState([]),[status,setStatus]=useState("loading");
  const [choice,choose]=useState(""),[tick,refresh]=useState(0);
  useEffect(()=>{
    if(!origin)return;
    const controller=new AbortController();
    const update=async()=>{
      try{
        const base=new URL(origin);
        if(base.protocol!=="https:"||base.username||base.password)throw Error();
        const response=await fetch(new URL("/api/centri/bgt",base),{
          cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:controller.signal});
        if(!response.ok)throw Error();
        const {items}=await response.json();
        if(!Array.isArray(items))throw Error();
        const result=items.filter(x=>x&&Object.hasOwn(kinds,x.type)&&typeof x.centerId==="string"&&typeof x.itemId==="string"&&Number.isFinite(Date.parse(x.date))&&Number.isSafeInteger(x.price)).map(item=>{
          const link=new URL("/centri/apri",base);
          link.searchParams.set("center",item.centerId);
          link.searchParams.set("vista","board");
          link.searchParams.set("iniziativa",item.itemId);
          return {...item,link:link.href};
        });
        if(!controller.signal.aborted){setRows(result);setStatus("ready")}
      }catch{if(!controller.signal.aborted){setRows([]);setStatus("error")}}
    };
    void update();
    const timer=setInterval(()=>{if(!document.hidden)void update()},60000);
    return ()=>{clearInterval(timer);controller.abort()};
  },[origin,tick]);
  if(!origin)return null;
  const list=rows.filter(x=>!choice||x.type===choice);
  return <section aria-label="Spazi dei centri sportivi" style={{padding:18,background:"#0b2145",color:"white",borderRadius:22}}>
    <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
      <div><small style={{color:"#a9e3ff"}}>BGT · CAMPI APERTI</small><h2 style={{margin:"6px 0",color:"white"}}>Spazi liberi e allenamenti</h2></div>
      <button type="button" onClick={()=>refresh(tick+1)} style={{background:"#d9eeff",color:"#103163",padding:"10px 14px",borderRadius:12}}>Aggiorna</button>
    </header>
    <div style={{display:"flex",gap:7,overflowX:"auto",padding:"12px 0"}}>
      {Object.entries({"":"Tutto",...kinds}).map(([k,v])=><button type="button" aria-pressed={k===choice} key={k} onClick={()=>choose(k)} style={{borderRadius:20,padding:"9px 14px",whiteSpace:"nowrap",background:k===choice?"#c3f566":"#1c4175",color:k===choice?"#07183b":"#fff"}}>{v}</button>)}
    </div>
    <div role="status">{status==="error"?"Disponibilità momentaneamente non raggiungibili.":status==="loading"?"Caricamento…":!list.length?"Nessuna disponibilità in questa categoria.":""}</div>
    <div style={{display:"flex",overflowX:"auto",gap:12,scrollSnapType:"x mandatory"}}>
      {list.map(i=><a target="_blank" rel="noopener noreferrer" key={i.centerId+"/"+i.itemId} href={i.link} style={{scrollSnapAlign:"start",flex:"0 0 min(288px,90%)",background:"#fff",color:"#112346",padding:16,borderRadius:16,display:"grid",gap:9,textDecoration:"none",overflowWrap:"anywhere"}}>
        <small style={{color:"#0753b7"}}>{kinds[i.type]} · {i.city}</small>
        <strong>{i.title}</strong><span>{i.venue}</span>
        <span>{date.format(new Date(i.date+"T12:00Z"))} · {i.start}–{i.end}</span>
        <b>{i.price?money.format(i.price/100)+(i.type==="offer"?" a campo":i.type==="tournament"?" a squadra":" a persona"):"Gratis"}</b>
        <span style={{color:"#0753b7"}}>Vai al centro →</span>
      </a>)}
    </div>
  </section>;
}
