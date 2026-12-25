"use client";
import {useState,useEffect} from "react";
import "../../gioca/area/area.css";
const labels={pending:"Da verificare",approved:"Approvato",rejected:"Correzioni richieste",suspended:"Sospeso"};
export default function Control(){
  const [rows,update]=useState([]),[status,message]=useState(""),[busy,wait]=useState(true);
  async function send(input){
    const res=await fetch("/api/admin/tapplay",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
    const data=await res.json(); if(!res.ok)throw Error(data.error);
    return data;
  }
  async function load(decision){
    wait(true);message("");
    try{
      if(decision)await send(decision);
      update((await send({type:"list"})).items);
      if(decision)message("Esito salvato nell’anteprima.");
    }catch(e){message(e.message)}
    finally{wait(false)}
  }
  useEffect(()=>{load()},[]);
  return <main className="tp-area"><a href="/gioca">‹ Tap&amp;Play</a><h1>Verifica dei centri</h1>
    <p>Anteprima privata. Prima di approvare verifica il referente e l’indirizzo. La scheda è visibile agli altri utenti di prova solo se il gestore ha richiesto la pubblicazione.</p>
    <button disabled={busy} onClick={()=>load()}>Aggiorna elenco</button>
    <p role="status">{status|| (busy?"Caricamento…":!rows.length?"Nessuna richiesta ricevuta.":"")}</p>
    {rows.map(v=><form key={v.id+v.revision} onSubmit={e=>{e.preventDefault();load({id:v.id,revision:v.revision,reason:e.currentTarget.elements.reason.value,type:e.nativeEvent.submitter.value})}}>
      <b>{labels[v.status]} · {v.listed?"In catalogo":v.requested?"Visibilità richiesta":"Privato"}</b>
      <h2>{v.name}</h2><p>{v.address}, {v.city}<br/>{v.contact}</p>
      <ul>{v.fields.map((f,i)=><li key={i}>{f.name} · {f.sports.join(", ")}</li>)}</ul>
      <label>Nota per il gestore<input name="reason" maxLength={250} defaultValue={v.reason||""}/></label>
      <div><button disabled={busy} value="approved">Approva</button> <button disabled={busy} value="rejected">Chiedi correzioni</button> <button disabled={busy} value="suspended">Sospendi</button></div>
    </form>)}</main>
}
