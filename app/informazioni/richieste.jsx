"use client";
import {useEffect,useRef,useState} from "react";
import {ErasureRequest,ErasureEvidence} from "./cancellazione";
import {observeAccount} from "../gioca/account";

const kinds={help:"Assistenza sul portale",privacy:"Diritti sui dati personali",delete:"Cancellazione dell’account"};
const states={open:"Ricevuta",review:"In lavorazione",resolved:"Risposta della direzione",withdrawn:"Ritirata"};
const date=value=>new Date(value).toLocaleDateString("it-IT",{timeZone:"Europe/Rome",day:"numeric",month:"long",year:"numeric"});
async function api(account,body){
  const res=await fetch("/api/portale/assistenza",{method:"POST",cache:"no-store",credentials:"same-origin",
    headers:{"Content-Type":"application/json","X-Tap-Profile":account.id},body:JSON.stringify(body)});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw Error(data?.error||"Servizio non disponibile. Riprova.");
  return data;
}
function Requests({account}){
  const [data,setData]=useState(null),[kind,setKind]=useState("help");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[note,setNote]=useState("");
  const seq=useRef(0);
  async function send(input,success=""){
    const id=++seq.current;
    setError("");setNote("");setBusy(true);
    let saved=false;
    try{
      if(input){
        await api(account,input);saved=true;
        if(seq.current===id)setNote(success);
      }
      const result=await api(account,{type:"list"});
      if(seq.current===id)setData(result);
    }catch(e){if(seq.current===id)setError(saved?"Richiesta salvata. Aggiorna per vedere lo stato.":e.message)}
    finally{if(seq.current===id)setBusy(false)}
  }
  useEffect(()=>{send();return ()=>{seq.current++}},[]);
  const pending=x=>x.state==="open"||x.state==="review";
  const waiting=data?.mine.some(x=>x.kind===kind&&pending(x));
  const card=(x,admin=false)=><article key={x.id}>
    <small>{date(x.created_at)} · {states[x.state]}</small>
    <h4>{kinds[x.kind]}</h4>
    {admin&&<p>{x.account?.name} · {x.account?.email}</p>}
    {x.body&&<p>{x.body}</p>}
    {x.reply&&<p><b>Direzione</b> {x.reply}</p>}
    {admin&&x.kind==="delete"?<ErasureRequest item={x} busy={busy} send={send}/>:admin?<form onSubmit={e=>{e.preventDefault();send({id:x.id,type:"resolved",from:x.state,reply:e.currentTarget.elements.namedItem("reply").value},"Risposta salvata e visibile al richiedente.")}}>
      {x.state==="open"&&<button type="button" className="ti-text" disabled={busy} onClick={()=>send({id:x.id,type:"review",from:x.state},"Richiesta presa in carico.")}>Prendi in carico</button>}
      <label>Risposta visibile nella pagina di assistenza<textarea name="reply" required rows={2} maxLength={1000}/></label>
      <button disabled={busy}>Rispondi e chiudi</button>
    </form>:pending(x)&&<button type="button" className="ti-text" disabled={busy} onClick={()=>send({type:"withdraw",from:x.state,id:x.id},"Richiesta ritirata.")}>Ritira richiesta</button>}
  </article>;
  return <div className="ti-support">
    <div className="ti-tools"><b>{account.email}</b><button type="button" className="ti-text" disabled={busy} onClick={()=>send()}>Aggiorna</button></div>
    {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
    {data?.queue&&<details open={!!data.queue.length}><summary>Direzione · Richieste aperte ({data.queue.length})</summary>
      {data.queue.map(x=>card(x,true))}
      {!data.queue.length&&<p>Nessuna richiesta aperta.</p>}
    </details>}
    <ErasureEvidence evidence={data?.evidence} busy={busy} send={send}/>
    {data&&<form onSubmit={e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      send({kind,type:"create",body:f.get("body"),confirm:f.get("confirm")==="on"},"Richiesta ricevuta. Puoi seguire lo stato e leggere la risposta qui sotto.");
    }}>
      <label>Motivo della richiesta<select value={kind} onChange={e=>{setKind(e.target.value);setNote("");setError("")}}>
        {Object.entries(kinds).map(([v,label])=><option key={v} value={v}>{label}</option>)}
      </select></label>
      {waiting?<p>Hai una richiesta in corso. Trovi lo stato qui sotto.</p>:<fieldset disabled={busy} key={kind}>
        <label>Messaggio {kind==="delete"&&"(facoltativo)"}<textarea name="body" maxLength={1000} rows={3} required={kind!=="delete"} placeholder="Non inserire password, codici o dati sensibili."/></label>
        {kind==="delete"&&<><p>La direzione verificherà la richiesta e ti contatterà prima della cancellazione. L’account resta attivo durante la verifica. Le prenotazioni in programma restano valide e vanno disdette separatamente.</p>
          <label className="ti-check"><input type="checkbox" name="confirm" required/>Chiedo la cancellazione del mio account Tap&amp;Play.</label></>}
        <button type="submit">{kind==="delete"?"Richiedi cancellazione":"Invia richiesta"}</button>
      </fieldset>}
    </form>}
    {!!data?.mine?.length&&<div><h3>Le mie richieste</h3>{data.mine.map(x=>card(x))}</div>}
  </div>;
}
export default function Help(){
  const [profile,setProfile]=useState(undefined);
  useEffect(()=>observeAccount(setProfile),[]);
  if(profile===undefined)return <p role="status">Verifica dell’accesso…</p>;
  if(!profile||profile.desk)return <a className="ti-button" href="/accedi?vista=assistenza">Accedi con il tuo profilo</a>;
  return <Requests account={profile} key={profile.id+"-"+profile.role}/>;
}
