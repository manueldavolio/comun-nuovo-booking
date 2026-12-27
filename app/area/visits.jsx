"use client";
import {useEffect,useRef,useState} from "react";
import {scanVisitFrame,visitQR} from "../../lib/portale/visit-qr.mjs";

const categories=["Struttura","Spogliatoi","Superficie di gioco","Servizi"];
const date=value=>value.split("-").reverse().join("/");
const hour=iso=>new Date(iso).toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Rome"});
const rating=n=>n.toLocaleString("it-IT",{maximumFractionDigits:1,minimumFractionDigits:1});
function Slot({item}){
  return <><h3>{item.sport} · {item.field}</h3>
    <p className="muted">{date(item.date)} · {item.start}–{item.end}</p></>;
}
function Scan({onRead,onStop}){
  const video=useRef(null), [error,setError]=useState("");
  useEffect(()=>{
    let stream, timer, done=false;
    const stop=()=>{
      done=true;
      clearTimeout(timer);
      stream?.getTracks().forEach(track=>track.stop());
    };
    const closeIfHidden=()=>{if(document.hidden){stop();onStop()}};
    document.addEventListener("visibilitychange",closeIfHidden);
    async function start(){
      try{
        let reader;
        if(window.BarcodeDetector){
          try{reader=new window.BarcodeDetector({formats:["qr_code"]})}catch{}
        }
        const canvas=document.createElement("canvas");
        canvas.width=canvas.height=384;
        const frame=canvas.getContext("2d",{willReadFrequently:true});
        stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
        if(done||!video.current)return stop();
        video.current.srcObject=stream;
        await video.current.play();
        async function read(){
          if(done)return;
          try{
            const source=video.current;
            if(reader){
              try{
                const items=await reader.detect(source);
                if(done)return;
                const code=items.find(item=>/^[A-F0-9]{16}$/.test(item.rawValue));
                if(code){stop();onRead(code.rawValue);return}
              }catch{reader=null}
            }
            if(done)return;
            if(!reader&&frame){
              const {videoWidth:w,videoHeight:h}=source, side=Math.min(w,h);
              if(side){
                frame.drawImage(source,(w-side)/2,(h-side)/2,side,side,0,0,384,384);
                const code=scanVisitFrame(frame.getImageData(0,0,384,384));
                if(code){stop();onRead(code);return}
              }
            }
          }catch{
            if(done)return;
            stop();setError("Non riesco a leggere il QR. Inserisci il codice a mano.");return;
          }
          timer=setTimeout(read,250);
        }
        read();
      }catch{
        if(done)return;
        stop();setError("Fotocamera non disponibile. Inserisci il codice a mano.");
      }
    }
    start();
    return ()=>{stop();document.removeEventListener("visibilitychange",closeIfHidden)};
  },[onRead,onStop]);
  return <div>
    {error?<p role="status">{error}</p>:<><p className="muted">Tieni il QR dritto e al centro del riquadro.</p><video aria-label="Inquadra il QR di Tap&Play" ref={video} muted playsInline
      style={{width:"100%",maxWidth:320,aspectRatio:"1",objectFit:"cover",borderRadius:12}}/></>}
    <button className="secondary" type="button" onClick={onStop}>Chiudi fotocamera</button>
  </div>;
}

function Desk({visits,run,busy}){
  const [code,setCode]=useState(""), [scanning,setScanning]=useState(false);
  const inputCode=code.replace(/[ -]/g,"").toUpperCase();
  const canScan=typeof window!=="undefined"&&navigator.mediaDevices?.getUserMedia;
  const [reader]=useState(()=>({
    onRead:value=>{setCode(value);setScanning(false)},
    onStop:()=>setScanning(false)
  }));
  async function submit(event){
    event.preventDefault();setScanning(false);
    if(await run({type:"visit.check",code:inputCode})){
      setCode("");
    }
  }
  return <>
    <article>
      <h2>Registra un arrivo</h2>
      {scanning?<Scan {...reader}/>:canScan?
        <button type="button" className="secondary" disabled={busy} onClick={()=>{setScanning(true);setCode("")}}>Inquadra QR</button>:
        <p className="muted">Il browser non supporta la scansione. Usa il codice sotto il QR.</p>}
      <form onSubmit={submit}>
        <label>Codice del giocatore<input required value={code} autoComplete="off" autoCapitalize="characters" maxLength={24}
          spellCheck={false} onChange={e=>{setCode(e.target.value.toUpperCase())}} placeholder="16 caratteri"/></label>
        <button type="submit" disabled={busy||scanning||!/^[A-F0-9]{16}$/.test(inputCode)}>Conferma presenza</button>
      </form>
    </article>
    <article><h2>Arrivi di oggi · {visits.arrivals.length}</h2>
      {visits.arrivals.length===0&&<p className="muted">Ancora nessun ingresso registrato.</p>}
      {visits.arrivals.map((v,i)=><p key={i}><strong>{hour(v.at)} · {v.name}</strong> · {v.field} · {v.sport} delle {v.start}</p>)}
    </article>
  </>;
}

const timestamp=iso=>new Date(iso).toLocaleString("it-IT",{
  timeZone:"Europe/Rome",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"
});

function EntrancePin({item,reveal}){
  const {from,until,available}=item.entrance;
  const [value,setValue]=useState(""), [loading,setLoading]=useState(false), [error,setError]=useState("");
  const ref=useRef(null);
  function close(){
    const job=ref.current;
    ref.current=null;
    if(job){job.controller.abort();clearTimeout(job.timer)}
    setValue("");setLoading(false);setError("");
  }
  useEffect(()=>{
    function sessionChanged(event){if(event.key==="tap-session-changed")close()}
    function visibility(){if(document.hidden)close()}
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("storage",sessionChanged);
    window.addEventListener("pagehide",close);
    window.addEventListener("beforeprint",close);
    return ()=>{
      document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("storage",sessionChanged);
      window.removeEventListener("pagehide",close);
      window.removeEventListener("beforeprint",close);
      const job=ref.current;
      if(job){job.controller.abort();clearTimeout(job.timer)}
      ref.current=null;
    };
  },[]);
  async function show(){
    if(!available||document.hidden||ref.current)return;
    const job={controller:new AbortController()};
    ref.current=job;
    setError("");setLoading(true);
    job.timer=setTimeout(()=>{
      if(job!==ref.current)return;
      close();setError("La richiesta è scaduta. Riprova.");
    },12000);
    try{
      const answer=await reveal(item.bookingId,job.controller.signal);
      if(ref.current!==job||document.hidden)return;
      const delay=Math.min(30000,Math.min(Date.parse(until),Date.parse(answer.until))-Date.now());
      if(!(delay>0)||typeof answer.pin!=="string"||!answer.pin.length)throw Error();
      clearTimeout(job.timer);
      job.timer=setTimeout(close,delay);
      setValue(answer.pin);setLoading(false);
    }catch{
      if(job!==ref.current)return;
      close();setError("PIN non disponibile. Aggiorna la prenotazione o contatta il centro.");
    }
  }
  return <div className="tpplus-entrance">
    <strong>PIN d’ingresso</strong>
    <p className="muted">Visibile nell’app dal {timestamp(from)} al {timestamp(until)} (ora italiana). L’apertura del varco è gestita dal centro.</p>
    {value?<div className="tpplus-secret">
      <strong translate="no" dir="ltr">{value}</strong>
      <button type="button" className="secondary" onClick={close}>Nascondi subito</button>
      <p className="muted">Il PIN si nasconde entro 30 secondi. Non condividerlo.</p>
    </div>:available?<button type="button" onClick={show} disabled={loading}>{loading?"Recupero PIN…":"Mostra PIN d’ingresso"}</button>:
      <p className="muted">Durante la fascia indicata premi Aggiorna per vedere il pulsante.</p>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}

function Ticket({item,busy,run,reveal}){
  const path=item.code?visitQR(item.code).map((row,y)=>row.map((dark,x)=>
    dark?"M"+x+" "+y+"h1v1h-1z":"").join("")).join(""):"";
  return <article>
    <Slot item={item}/>
    {item.entrance&&!busy&&<EntrancePin key={[item.bookingId,item.entrance.from,item.entrance.until].join("/")} item={item} reveal={reveal}/>}
    {item.entrance&&!item.ended&&<strong>Check-in di presenza</strong>}
    {!item.ended&&(item.checkedAt?<p><strong>Presenza verificata alle {hour(item.checkedAt)}</strong></p>:
      !item.active?<p className="muted">Il QR sarà disponibile da un’ora prima dell’inizio. Premi Aggiorna quando arrivi.</p>:
      item.code?<div style={{textAlign:"center"}}>
        <svg role="img" aria-label="Codice QR per il banco del centro" width="232" height="232" style={{maxWidth:"100%",height:"auto"}}
          shapeRendering="crispEdges" viewBox="-4 -4 29 29">
          <rect x="-4" y="-4" width="29" height="29" fill="white"/><path d={path} fill="black"/>
        </svg>
        <div style={{fontFamily:"monospace",fontSize:"1.15em",letterSpacing:"0.02em"}}>{item.code.match(/.{4}/g).join(" ")}</div>
        <p className="muted">Mostra il codice al banco entro le {item.end}. Poi premi Aggiorna per vedere la conferma.</p>
      </div>:<button type="button" disabled={busy} onClick={()=>run({type:"visit.issue",bookingId:item.bookingId})}>Mostra QR di presenza</button>)}
  </article>;
}

function Review({item,run,busy}){
  const [scores,setScores]=useState([0,0,0,0]);
  return <article>
    <Slot item={item}/>
    <form onSubmit={e=>{e.preventDefault();run({type:"visit.rate",bookingId:item.bookingId,scores})}}>
      {categories.map((name,i)=><div key={name} role="group" aria-label={name}>
        <strong>{name}</strong>
        <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:6,marginTop:6}}>
          {[1,2,3,4,5].map(n=><button type="button" key={n} aria-label={name+", "+n+" su 5"}
            aria-pressed={scores[i]===n} className={scores[i]===n?"":"secondary"}
            style={{padding:"9px 0",minWidth:0}} disabled={busy}
            onClick={()=>setScores(scores.map((s,k)=>k===i?n:s))}>{n}</button>)}
        </div>
      </div>)}
      <p className="muted">1 = scarso, 5 = ottimo. Il voto è definitivo.</p>
      <button type="submit" disabled={busy||scores.includes(0)}>Invia la valutazione</button>
    </form>
  </article>;
}
export default function Visits({data,run,busy,tab,reveal}){
  const {visits,manager,staff,desk}=data;
  if(!visits.enabled)return <article>Check-in e valutazioni saranno disponibili dopo l’apertura del centro.</article>;
  if(tab==="reviews")return <>
    <article>
      <h2>Recensioni verificate</h2>
      {visits.count?<><p><strong style={{fontSize:"1.7em"}}>{rating(visits.average)} / 5</strong> · {visits.count} {visits.count===1?"valutazione":"valutazioni"}</p>
        {categories.map((name,i)=><div key={name} style={{display:"grid",gridTemplateColumns:"minmax(0,1.3fr) 1fr auto",alignItems:"center",gap:10}}>
          <span>{name}</span><meter aria-label={name} min="0" max="5" value={visits.means[i]} style={{width:"100%"}}/>
          <strong>{rating(visits.means[i])}</strong>
        </div>)}</>:<p>Ancora nessuna valutazione.</p>}
      <p className="muted">Le medie includono solo chi ha fatto il check-in al banco. Puoi votare una volta per attività, dopo la fine.</p>
    </article>
    {!!visits.ready.length&&<><h2>Come ti sei trovato?</h2>
      <div className="cards">{visits.ready.map(item=><Review key={item.bookingId} {...{item,run,busy}}/>)}</div></>}
  </>;
  return <>
    {(staff||desk||manager)&&<Desk {...{visits,run,busy}}/>}
    {!desk&&<>
      <h2>I miei ingressi</h2>
      {visits.entranceMode==="free"?
        <p className="muted">Ingresso libero. Il QR è facoltativo e serve per registrare la presenza al banco.</p>:
        visits.entranceMode==="pin"?
        <p className="muted">Solo chi ha prenotato può vedere il PIN d’ingresso. Il QR serve separatamente per registrare la presenza al banco.</p>:
        <p className="muted">Mostra il QR al banco per registrare la presenza.</p>}
      {visits.mine.length===0?<article>Non hai attività in programma in questo centro.</article>:
        <div className="cards">{visits.mine.map(item=><Ticket key={item.bookingId} {...{item,run,busy,reveal}}/>)}</div>}
    </>}
  </>;
}
