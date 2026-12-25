"use client";
import {useEffect,useRef,useState} from "react";
import {makeQR,scanQR} from "../qr";
import {laboratorio} from "../../../lib/portale/prova.mjs";
import {brand} from "../brand.mjs";
import "./prova.css";

const styles = ["base","admin","spazi","club","passaporto","servizi","analisi","richieste","scopri","stasera","sfide","lastminute","games","team","manage","network","onboard","food","studio","finance","community","sport","academy"];
const users = [["gestore","Gestore"],["alex","Alex"],["sam","Sam"]];
const when = date => new Date(date+"T12:00Z").toLocaleDateString("it-IT",{day:"numeric",month:"long"});
export default function Prova(){
  const lab=useRef(null);
  const [who,role]=useState("");
  const [selected,select]=useState("");
  const [empty,blank]=useState(true);
  const [problem,fail]=useState("");
  const [reset,ask]=useState(false);
  const [loading,busy]=useState(false);
  const [sample,offer]=useState("");
  useEffect(()=>{
    try{
      const data=laboratorio(sessionStorage);
      lab.current=data;
      role(data.ruolo());
      blank(!data.archivi().length);
      select(new URLSearchParams(location.search).get("center")||"");
      window.courtsAuth={
        single:false, makeQR,scanQR,token:async()=>"", logout:async()=>data.cambia("gestore"),
        prova: async input=>{
          const response=await data.esegui(input);
          if(response.ok && input.action.type==="newCenter") blank(false);
          if(response.ok && input.centerId && !input.action.type.startsWith("alerts.")){
            const {center} = await response.clone().json();
            if(center){
              select(center.id);
              const promo=center.studio?.find(i=>i.type==="offer"&&i.available&&i.status==="live"&&i.title==="Calcetto in promo");
              offer(promo?when(promo.date)+" alle "+promo.start+" · "+promo.field:"");
            }
          }
          return response;
        }
      };
      const tag=document.createElement("script");tag.type="module";tag.src="/centri/index.mjs";
      tag.onload=()=>window.dispatchEvent(new Event('start-centri'));
      tag.onerror=()=>fail("Ricarica la pagina per avviare la prova.");
      document.head.appendChild(tag);
      return ()=>{
        tag.onload=tag.onerror=null;tag.remove();
        window.dispatchEvent(new Event('stop-centri'));
        delete window.courtsAuth;
      };
    }catch{fail("Per la prova serve lo spazio di archiviazione della scheda. Apri il link nel browser.")}
  },[]);
  function go(id,center=selected,view){
    lab.current.cambia(id);
    const query=new URLSearchParams({vista:view||(id==="gestore"?"admin":"book")});
    if(center) query.set("center",center);
    location.replace("/gioca/prova?"+query);
  }
  async function example(){
    if(loading||!lab.current)return;
    busy(true);
    try{
      const {centerId}=await lab.current.esempio(true);
      go("gestore",centerId,"scopri");
    }catch(e){fail(e.message);busy(false)}
  }
  return <>
    {styles.map(s=><link key={s} rel="stylesheet" href={"/centri/"+s+".css"}/>)}
    <section className="lab-top" aria-label="Controlli di prova">
      <div>
        <div className="lab-line">
          <a href="/gioca">‹ {brand.name}</a>
          <strong>Prova privata</strong>
          <div className="lab-roles" aria-label="Scegli il profilo di prova">
            {users.map(([id,name])=><button key={id} disabled={!who||loading||empty&&id!=="gestore"} aria-pressed={who===id} onClick={()=>go(id)}>{name}</button>)}
          </div>
          {!empty&&!reset&&<button className="lab-reset" onClick={()=>ask(true)}>Ricomincia</button>}
        </div>
        {reset?<div className="lab-line"><span>Eliminare i dati di prova di questa scheda?</span>
          <button onClick={()=>{lab.current.azzera();location.replace("/gioca/prova")}}>Azzera la prova</button>
          <button onClick={()=>ask(false)}>Annulla</button></div>:
        <p>Solo dati fittizi, salvati in questa scheda. Nessun invio o addebito. Per il telefono usa 00000000.</p>}
        {problem&&<p role="alert">{problem}</p>}
      </div>
    </section>
    {empty&&who==="gestore"&&<section className="lab-setup">
      <span>INIZIA DA QUI</span><h1>Prova il tuo centro</h1>
      <p>Prova tre campi, una partita a cui manca un portiere, una League e i corsi. Cambia tra Gestore, Alex e Sam per vedere cosa succede.</p>
      <div><button disabled={loading} onClick={example}>{loading?"Preparo i campi…":"Crea centro di esempio"}</button></div>
    </section>}
    {!empty&&sample&&<p className="lab-info">Promo del {sample}. {who==="gestore"?"Passa a Sam e apri Amichevoli e League per proporre una sfida.":"Apri Stasera gioco per cercare un portiere."}</p>}
    <div id="courts" data-lab="" data-player={who!=="gestore"?"yes":"no"}>
      <main className="ca-main" role="status">Apro la prova…</main>
    </div>
  </>;
}
