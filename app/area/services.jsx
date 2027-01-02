"use client";
import {useEffect,useRef,useState} from "react";
import {loginPage,logout} from "../gioca/account";
import {practiceId} from "../../lib/portale/venues.mjs";
import {deskIdleMs} from "../../public/centri/desk-time.mjs";
import Courses from "./courses";
import Visits from "./visits";
import Passes from "./passes";
import Profit from "./profit";
import "./services.css";

const titles={courses:"Corsi e istruttori",checkin:"Ingresso e QR",passes:"Gift card e carnet",reviews:"Recensioni",profit:"Redditività"};
async function request(account,params,signal){
  let response;
  try{
    response=await fetch("/api/portale/area",{method:"POST",cache:"no-store",credentials:"same-origin",signal,
      headers:{"Content-Type":"application/json","X-Tap-Profile":account.id,...(account.desk?{"X-Tap-Active":"1"}:{})},
      body:JSON.stringify({workspace:"services",...params})});
  }catch{throw Error("Connessione interrotta. Aggiorna i dati per verificare l’esito prima di riprovare.")}
  const body=await response.json().catch(()=>null);
  if(response.status===401){loginPage();throw Error("Accedi di nuovo.")}
  if(!response.ok||!body)throw Object.assign(Error(body?.error||"Servizio non disponibile. Riprova."),{status:response.status});
  return body;
}

export default function Services({account,initial,center,office,counter}){
  const [centers,setCenters]=useState([]),[data,setData]=useState(null);
  const [tab,setTab]=useState(initial),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [busy,setBusy]=useState(true),[locked,setLocked]=useState(false);
  const pending=useRef(null),dead=useRef(false);
  const [pinSession,clearPin]=useState(0);
  // PIN responses never enter the regular agenda state, messages or URL.
  function reveal(bookingId,signal){
    return request(account,{office:false,centerId:data.id,action:{type:"entrance.reveal",bookingId}},signal);
  }
  const practice=practiceId(center);
  const back=practice?"/area?vista=centri&pannello=demo":counter?"/area?vista=operatore&center="+encodeURIComponent(center||""):office?"/area?vista=centri":"/area?vista=mine";
  function address(id,key){
    const params=new URLSearchParams({vista:"servizi",center:id,pannello:key});
    if(office)params.set("da",counter?"banco":"gestore");
    return "/area?"+params;
  }
  useEffect(()=>{
    if(!account.desk)return;
    let timer,last=Date.now();
    function check(event){
      if(dead.current)return;
      clearTimeout(timer);
      if(Date.now()-last>=deskIdleMs){
        dead.current=true;pending.current?.abort();setLocked(true);setData(null);
        logout(true).catch(()=>{});return;
      }
      if(event?.isTrusted&&event.type!=="visibilitychange")last=Date.now();
      timer=setTimeout(check,Math.max(1,last+deskIdleMs-Date.now()));
    }
    const events=["keydown","pointerdown","wheel","touchstart","visibilitychange"];
    events.forEach(e=>document.addEventListener(e,check,{capture:true,passive:true}));
    check();
    return ()=>{clearTimeout(timer);events.forEach(e=>document.removeEventListener(e,check,true))};
  },[account.desk]);
  async function run(action={type:"services.view"},month=data?.profit?.month){
    if(pending.current||dead.current)return false;
    const controller=new AbortController();
    const send=body=>request(account,{office:!!office,counter:!!counter,...body},controller.signal);
    pending.current=controller;
    setBusy(true);setError("");setNotice("");
    try{
      let id=data?.id;
      if(!id){
        const result=await send({...(practice?{centerId:center}:{}),action:{type:"services.list"}});
        if(controller.signal.aborted)return false;
        setCenters(result.centers);
        if(!result.centers.length)throw Error("Non ci sono centri disponibili per questo profilo.");
        id=center||result.centers[0].id;
        if(!result.centers.some(c=>c.id===id))throw Error("Centro non disponibile. Scegli un’altra sede.");
      }
      const result=await send({centerId:id,action,month,revision:data?.revision});
      if(controller.signal.aborted)return false;
      setData(result.data);setNotice(result.notice);
      return true;
    }catch(e){
      if(!controller.signal.aborted){
        if(e.status===403)setData(null);
        setError(e.message);
      }
      return false;
    }finally{
      if(pending.current===controller){pending.current=null;setBusy(false)}
    }
  }
  useEffect(()=>{
    run();
    return ()=>{pending.current?.abort();pending.current=null};
  },[]);
  const keys=data?.desk?["checkin","passes"]:Object.keys(titles).filter(k=>k!=="profit"||data?.manager);
  const current=keys.includes(tab)?tab:keys[0];
  const props={data,busy,run};
  if(locked)return <div className="tpplus"><main>Postazione bloccata per inattività. <a href="/accedi">Accedi di nuovo</a></main></div>;
  return <div className="tpplus">
    <header><div className="row">
      <a className="tpplus-logo" href={account.desk?back:"/"}><img src="/portale/simbolo.svg" alt="" width="31"/>Tap&amp;Play</a>
      <a href={back}>{practice?"Centri demo":counter?"Agenda":office?"I miei centri":"Prenotazioni"}</a>
      <button onClick={()=>{clearPin(n=>n+1);logout().catch(()=>setError("Verifica la connessione per uscire."))}}>Esci</button>
    </div></header>
    <main aria-busy={busy}>
      <div className="row tpplus-top">
        <div><small>{practice?"Demo privata · operazioni simulate":office?(data?.desk?"Banco":"Gestione centro"):"Servizi del centro"}</small>
          {centers.length>1?<select disabled={busy} aria-label="Centro" value={data?.id||""}
            onChange={e=>{clearPin(n=>n+1);location.assign(address(e.target.value,current))}}>
            {!data&&<option value="">Scegli un centro</option>}
            {centers.map(c=><option key={c.id} value={c.id}>{c.name} · {c.city}</option>)}
          </select>:<h1>{data?.name||"Tap&Play"}</h1>}</div>
        <button className="secondary" disabled={busy} onClick={()=>run()}>Aggiorna</button>
      </div>
      {data&&<nav aria-label="Servizi del centro">{keys.map(k=><button key={k} disabled={busy}
        aria-current={current===k?"page":undefined} onClick={()=>{
          setError("");setNotice("");setTab(k);history.replaceState(history.state,"",address(data.id,k));
        }}>{titles[k]}</button>)}</nav>}
      {error?<div className="tpplus-status" role="alert">{error} <button disabled={busy} onClick={()=>run()}>Ricarica</button></div>
        :notice?<div className="tpplus-status" role="status">{notice}<button onClick={()=>setNotice("")} aria-label="Chiudi avviso">×</button></div>:null}
      {!data&&busy&&<p role="status">Apro i servizi…</p>}
      {data&&<section aria-label={titles[current]}>
        {current==="courses"?<Courses {...props}/>:current==="passes"?<Passes key={data.id} {...props}/>:
          current==="profit"?<Profit {...props}/>:<Visits key={[current,data.id,account.id,pinSession].join("/")} {...props} tab={current} reveal={reveal}/>}
      </section>}
    </main>
  </div>;
}
