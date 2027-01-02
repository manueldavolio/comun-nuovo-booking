"use client";
import {useEffect,useRef,useState} from "react";
import {drawAction,tour,displayEvents,eventStatus,mainEvent,clockTime,clipTime,isFootball,validClip,validScore} from "./regia-screen.mjs";
import "./regia-screen.css";

const promos=["Terzo tempo · Pizza e bibita da 13 €","Sport per tutti · Prova i corsi del centro","Partner della serata · Sport Lab"];
const dateLabel=date=>new Date(date+"T12:00Z").toLocaleDateString("it-IT",{weekday:"long",day:"numeric",month:"long",timeZone:"Europe/Rome"});
function EventPicker({games,event,select}){
  return <label className="rtv-pick">Appuntamento
    <select value={event?.id||""} onChange={e=>select(e.target.value)}>
      {games.map(g=><option key={g.id} value={g.id}>{clockTime(g.start)} · {g.title} · {g.field}</option>)}
    </select>
  </label>;
}
function Badge({name,index}){
  const letters=name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase();
  return <div className={"rtv-club rtv-side"+index}><i aria-hidden="true">{letters}</i><strong>{name}</strong></div>;
}
function Television({games,minute,state,save,Icon,site,date,go,focus,guided}){
  const [picked,select]=useState(""),[banner,setBanner]=useState(0),[rotation,rotate]=useState(true);
  const [expanded,enlarge]=useState(false),[page,setPage]=useState(0),[message,notify]=useState("");
  const ref=useRef(null);
  const event=games.find(x=>x.id===picked)||mainEvent(games,minute,focus);
  const cards=(state.tvCards||promos).filter(Boolean);
  const captions=cards.length?cards:promos;
  const scores={...state.tvScores};
  // This is the scripted fixture in the guided scenario. Official scores never change.
  const scripted=guided&&games.find(g=>g.id==="bgt"&&g.bgt&&g.start<=minute);
  if(scripted&&!scores[scripted.id])scores[scripted.id]=scripted.end<=minute?[2,0]:[1,0];
  const score=event?.bgt?scores[event.id]:null;
  const played=event&&minute>=event.start;
  const opponents=event?.teams||(event?.bgt?["Casa","Ospiti"]:null);
  const other=games.filter(g=>g.id!==event?.id);
  const pages=Math.max(1,Math.ceil(other.length/3));
  const next=other.findIndex(g=>g.end>minute);
  const showing=(page+(next<0?pages-1:Math.floor(next/3)))%pages;
  const visible=other.slice(showing*3,(showing+1)*3);
  const show=()=>{
    enlarge(true);
    const el=ref.current;
    try{el.requestFullscreen?.().catch(()=>{})}catch{/* CSS fallback */}
  };
  const hide=()=>{
    if(document.fullscreenElement===ref.current)document.exitFullscreen?.().catch(()=>{});
    enlarge(false);
  };
  useEffect(()=>{
    if(!expanded)return;
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const esc=e=>{if(e.key==="Escape")enlarge(false)};
    const normal=()=>{if(!document.fullscreenElement)enlarge(false)};
    document.addEventListener("keydown",esc);document.addEventListener("fullscreenchange",normal);
    return ()=>{document.body.style.overflow=previous;document.removeEventListener("keydown",esc);document.removeEventListener("fullscreenchange",normal)};
  },[expanded]);
  useEffect(()=>{
    if(!rotation)return;
    const timer=setInterval(()=>{setBanner(n=>n+1);setPage(n=>n+1)},10000);
    return ()=>clearInterval(timer);
  },[rotation]);
  function record(e){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const a=String(data.get('a')),b=String(data.get('b'));
    if(!validScore(a,b)){notify("Indica due punteggi da 0 a 99.");return}
    save({tvScores:{...state.tvScores,[event.id]:[Number(a),Number(b)]}});
    notify("Risultato aggiornato solo sul tabellone di prova.");
  }
  function announcements(e){
    e.preventDefault();
    const values=new FormData(e.currentTarget).getAll("banner").map(x=>x.trim().slice(0,75));
    if(!values.some(Boolean)){notify("Inserisci almeno un messaggio.");return}
    save({tvCards:values});setBanner(0);notify("Messaggi aggiornati sulla TV di prova.");
  }
  return <div className="rtv-wrap">
    <div ref={ref} className={"rtv-screen"+(expanded?" rtv-max":"")}>
      <div className="rtv-mast">
        <div><span className="rtv-label">TAP&amp;PLAY TV <em>DEMO PRIVATA</em></span>
          <h2>{site.name}</h2></div>
        <div className="rtv-clock"><b>{clockTime(minute)}</b><span>{dateLabel(date)}</span></div>
        <button type="button" className="rtv-zoom" onClick={expanded?hide:show} aria-label={expanded?"Esci da schermo intero":"Schermo intero"}>
          <Icon name={expanded?"close":"external"} size={19}/><span>{expanded?"Esci":"Schermo intero"}</span>
        </button>
      </div>
      {event?<div className="rtv-match">
        <div className="rtv-phase"><span>{eventStatus(event,minute)}</span>{event.bgt?"Bergamo Tornei":event.sport} · {clockTime(event.start)} – {clockTime(event.end)}</div>
        {opponents?<div className="rtv-duel">
          <Badge name={opponents[0]} index={0}/>
          <div className="rtv-goals">{played&&score?score.join(" – "):played?"– : –":"VS"}</div>
          <Badge name={opponents[1]} index={1}/>
        </div>:<h2 className="rtv-title">{event.title}</h2>}
        <div className="rtv-place"><span><Icon name="court"/> {event.field}</span><span><Icon name="users"/> {event.room||"Spogliatoio da assegnare"}</span></div>
      </div>:<div className="rtv-match"><h2 className="rtv-title">Nessun appuntamento in calendario</h2></div>}
      {visible.length>0&&<div className="rtv-agenda">
        <div className="rtv-kicker">Programma della giornata {pages>1&&<span>{showing+1} / {pages}</span>}</div>
        {visible.map(g=><div key={g.id} className="rtv-row">
          <time>{clockTime(g.start)}</time><strong>{g.title}{g.bgt&&g.start<=minute&&scores[g.id]&&<i> · {scores[g.id].join(" – ")}</i>}</strong>
          <span>{g.field}</span><span>{g.end<=minute?"Conclusa":g.room||"Da assegnare"}</span></div>)}
      </div>}
      <div className="rtv-banner">
        <button type="button" onClick={()=>rotate(!rotation)} aria-label={rotation?"Ferma rotazione":"Avvia rotazione"}>{rotation?"Ⅱ":"▶︎"}</button>
        <span>{captions[banner%captions.length]}</span>
        <button type="button" aria-label="Messaggio successivo" onClick={()=>{setBanner(n=>n+1);setPage(n=>n+1)}}><Icon name="chevronRight"/></button>
      </div>
    </div>
    <div className="rtv-grid">
      <section className="rtv-panel"><h3>Regia TV</h3>
        {event&&<EventPicker {...{games,event}} select={id=>{select(id);setPage(0);notify("")}}/>}
        {event?.bgt&&played?<form key={[event.id,...(score||[])].join("-")} onSubmit={record} className="rtv-controls">
          <div className="rtv-pair">{opponents.map((team,i)=><label key={i}>{team}<input type="number" name={i?"b":"a"} min="0" max="99" defaultValue={score?.[i]??0} required/></label>)}</div>
          <button className="rtv-primary">Aggiorna risultato demo</button>
        </form>:<p>Seleziona una gara BGT già iniziata per inserire il risultato di prova.</p>}
        <div className="rtv-actions">
          <button type="button" onClick={()=>{select("");setPage(0);notify("")}}>Segui orario</button>
          <button type="button" onClick={()=>go("spogliatoi",event?.fieldId)}>Spogliatoi <Icon name="arrow" size={16}/></button>
        </div>
      </section>
      <form className="rtv-panel" onSubmit={announcements}>
        <h3>Promozioni e sponsor</h3>
        {(state.tvCards||promos).map((text,i)=><label key={i}>{["Offerta","Evento","Sponsor"][i]}<input name="banner" maxLength="75" defaultValue={text}/></label>)}
        <button className="rtv-primary">Aggiorna messaggi</button>
      </form>
    </div>
    {message&&<p role="status" className="rtv-status">{message}</p>}
    <p>Anteprima per la TV di questa sede. Orario di prova e rotazione ogni 10 secondi. Nessun aggiornamento al calendario o ai risultati ufficiali.</p>
  </div>;
}

function saveFile(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),20000);
}
function Player({event,site,Icon}){
  const [consent,allow]=useState(false),[local,choose]=useState(null),[duration,length]=useState(27);
  const [sec,position]=useState(0),[running,play]=useState(false),[busy,lock]=useState(false);
  const [marks,mark]=useState(tour),[from,cutIn]=useState(0),[to,cutOut]=useState(9),[kind,label]=useState("Gol");
  const [order,buy]=useState(""),[notice,tell]=useState(""),[speed,setSpeed]=useState(1);
  const canvas=useRef(null),video=useRef(null),file=useRef(null);
  const clock=useRef(0),end=useRef(27),job=useRef(null),frame=useRef(0),started=useRef(0);
  const seven=/\b7\b/.test(event?.sport||"");
  const canRecord=typeof MediaRecorder!=="undefined"&&typeof HTMLCanvasElement!=="undefined"&&!!HTMLCanvasElement.prototype.captureStream;
  const good=validClip(from,to,duration);
  const paint=t=>{
    const c=canvas.current,ctx=c?.getContext("2d");
    if(!ctx)return;
    if(local){
      const v=video.current;
      if(!v||v.readyState<2||!v.videoWidth)return;
      const scale=Math.min(c.width/v.videoWidth,c.height/v.videoHeight),w=v.videoWidth*scale,h=v.videoHeight*scale;
      ctx.fillStyle="#071529";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(v,(c.width-w)/2,(c.height-h)/2,w,h);
    }else drawAction(ctx,t,seven);
  };
  function stop(discard=false){
    cancelAnimationFrame(frame.current);
    video.current?.pause();play(false);
    if(job.current){
      if(discard)job.current.cancelled=true;
      if(job.current.rec.state!=="inactive")job.current.rec.stop();
    }
  }
  function seek(t){
    stop(true);clock.current=t;position(t);end.current=duration;
    if(local&&video.current)video.current.currentTime=t;
    else paint(t);
  }
  function start(a=clock.current,z=duration,exporting=false){
    if(!duration||a<0||z>duration+.001||a>=z)return;
    const rate=exporting?1:speed;
    cancelAnimationFrame(frame.current);
    const v=video.current;
    const tick=now=>{
      if(!canvas.current)return;
      const t=local?v.currentTime:a+(now-started.current)*.001*rate;
      clock.current=Math.min(t,z);position(clock.current);
      if(!local||(!v.seeking&&t>=a&&t<z))paint(clock.current);
      if(t>=z||(local&&v.ended)){stop();return}
      frame.current=requestAnimationFrame(tick);
    };
    started.current=performance.now();end.current=z;clock.current=a;position(a);play(true);
    if(local){
      v.currentTime=a;v.playbackRate=rate;
      v.play().catch(e=>{if(e.name!=="AbortError"&&video.current===v){stop(true);tell("Riproduzione non disponibile. Prova con un video MP4.")}});
    }else paint(a);
    frame.current=requestAnimationFrame(tick);
  }
  useEffect(()=>{
    if(!local)paint(0);
    return ()=>{
      cancelAnimationFrame(frame.current);
      const current=job.current;
      if(current){
        current.cancelled=true;
        if(current.rec.state!=="inactive")current.rec.stop();
        job.current=null;
      }
      if(local)URL.revokeObjectURL(local);
    };
  },[local]);
  function reset(blob=null){
    stop(true);lock(false);choose(blob);tell("");buy("");position(0);clock.current=0;
    length(blob?0:27);end.current=blob?0:27;
    cutIn(0);cutOut(blob?0:9);mark(blob?[]:tour);setSpeed(1);
    canvas.current?.getContext("2d")?.clearRect(0,0,960,500);
    if(!blob)drawAction(canvas.current.getContext("2d"),0,seven);
    if(file.current)file.current.value="";
  }
  function read(e){
    const f=e.target.files[0];
    e.target.value="";
    if(!consent||!f||busy)return;
    if(!/\.(?:mp4|mov|webm)$/i.test(f.name)||!/^video\/(mp4|quicktime|webm)$/.test(f.type)){
      tell("Scegli un video MP4, MOV o WebM.");return;
    }
    reset(URL.createObjectURL(f));
  }
  function ready(v){
    const init=()=>{
      if(v!==video.current)return;
      const d=Number.isFinite(v.duration)?v.duration:v.currentTime;
      if(!Number.isFinite(d)||d<.5||d>=1e8){reset();tell("Durata video non disponibile.");return}
      length(d);end.current=d;cutOut(Math.min(9,d));
      if(v.currentTime>0)v.currentTime=0;
      else paint(0);
    };
    // Some WebM files recorded in the browser omit duration until the last frame is read.
    if(v.duration===Infinity){
      v.addEventListener("seeked",init,{once:true});v.currentTime=1e8;
    }else init();
  }
  function add(){
    const at=Math.min(duration,clock.current),a=Math.max(0,at-6),b=Math.min(duration,at+3);
    if(!validClip(a,b,duration))return;
    const item={from:a,to:b,at,label:kind};
    mark(list=>[...list,item].sort((a,b)=>a.at-b.at));
    cutIn(a);cutOut(b);tell("Azione aggiunta alla timeline.");
  }
  function exportClip(){
    if(!consent||busy||!good||!canRecord)return;
    stop();tell("");
    let stream;
    try{
      const type=["video/webm;codecs=vp8","video/webm","video/mp4"].find(m=>MediaRecorder.isTypeSupported(m));
      if(!type)throw Error();
      const recorder=new MediaRecorder(stream=canvas.current.captureStream(30),{mimeType:type});
      const recording={rec:recorder,cancelled:false};
      const chunks=[];
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.onerror=()=>{recording.cancelled=true;if(job.current===recording)tell("Registrazione non disponibile su questo dispositivo.")};
      recorder.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop());
        if(job.current!==recording)return;
        job.current=null;lock(false);
        if(!recording.cancelled&&chunks.length){
          saveFile(new Blob(chunks,{type}),"TapPlay-clip-"+Math.floor(from)+"."+(type.includes("mp4")?"mp4":"webm"));
          tell("Clip preparata sul dispositivo.");
        }else if(!recording.cancelled)tell("Esportazione non riuscita.");
      };
      job.current=recording;lock(true);
      if(local)canvas.current.getContext("2d").clearRect(0,0,960,500);
      else paint(from);
      recorder.start();start(from,to,true);
    }catch{stream?.getTracks().forEach(t=>t.stop());job.current=null;lock(false);tell("Esportazione non supportata da questo browser.")}
  }
  function pickMark(m){
    cutIn(m.from);cutOut(m.to);start(m.from,m.to);
  }
  const exact=n=>Math.round(n*1000)/1000;
  return <div className="rtv-replay">
    <div className="rtv-preview">
      <div className="rtv-reel">
        <div className="rtv-reelhead"><strong>{event?.title||"Partita di esempio"}</strong><span>REPLAY · {local?"LOCALE":"DEMO"}</span></div>
        <canvas width="960" height="500" ref={canvas} role="img" aria-label={local?"Anteprima video locale":"Ricostruzione tattica dimostrativa, tre azioni di calcio"}/>
        {local&&<video key={local} src={local} ref={video} hidden muted playsInline preload="auto" onLoadedData={e=>ready(e.currentTarget)} onSeeked={()=>paint(clock.current)} onError={()=>{reset();tell("Video non leggibile. Prova un altro formato.")}}/>}
        <div className="rtv-transport">
          <input aria-label="Posizione replay" type="range" min="0" max={duration} step=".01" value={sec} disabled={busy||!duration} onChange={e=>seek(Number(e.target.value))}/>
          <div className="rtv-actions">
            <button type="button" className="rtv-play" aria-label={running?"Pausa replay":"Riproduci replay"} disabled={busy||!duration} onClick={()=>running?stop():start(sec>=duration-.02?0:sec)}>{running?"Ⅱ":"▶︎"}</button>
            <strong>{clipTime(sec)} / {clipTime(duration)}</strong>
            <button type="button" className="rtv-rate" disabled={busy} onClick={()=>{if(running)stop();setSpeed(speed===1 ? 0.5 : speed===0.5 ? 2 : 1)}} aria-label="Cambia velocità">{speed}×</button>
          </div>
        </div>
      </div>
      <p>{local?"Video locale senza audio. Immagini e marcatori restano sul dispositivo.":"Esempio animato con due gol e una parata. Nessuna ripresa reale o telecamera collegata."}</p>
      <div className="rtv-panel">
        <h3>Azioni salienti</h3>
        <div className="rtv-actions">
          <select aria-label="Tipo di azione" value={kind} onChange={e=>label(e.target.value)}>
            {["Gol","Parata","Assist","Tiro","Azione"].map(k=><option key={k}>{k}</option>)}
          </select>
          <button type="button" className="rtv-secondary" disabled={busy||duration<.5||marks.length>=50} onClick={add}><Icon name="plus" size={15}/>Segna a {clipTime(sec)}</button>
        </div>
        {!marks.length&&<p>Segna un’azione durante il video per rivedere i sei secondi precedenti e i tre successivi.</p>}
        {marks.map((m,i)=><div className="rtv-mark" key={i}>
          <button type="button" disabled={busy} onClick={()=>pickMark(m)}><span>▶︎</span>{m.label}<time>{clipTime(m.at)}</time></button>
          <button type="button" aria-label={"Rimuovi azione "+(i+1)} disabled={busy} onClick={()=>mark(marks.filter((_,k)=>k!==i))}><Icon name="trash" size={16}/></button>
        </div>)}
      </div>
    </div>
    <div className="rtv-controls">
      <section className="rtv-panel">
        <h3>Archivio privato</h3>
        <p>{site.name} · {event?event.field+" · "+clockTime(event.start):"Esempio scollegato dall’agenda"}</p>
        <label className="rtv-access"><input type="checkbox" checked={consent} onChange={e=>{allow(e.target.checked);if(!e.target.checked)reset()}}/>
          <span>Confermo di avere i diritti e i consensi necessari per usare il filmato.</span></label>
        <input ref={file} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={read}/>
        <button type="button" className="rtv-primary" disabled={!consent||busy} onClick={()=>file.current?.click()}><Icon name="video"/> Apri video locale</button>
        {local&&<button type="button" className="rtv-secondary" disabled={busy} onClick={()=>reset()}>Chiudi video e torna alla demo</button>}
        <p>MP4, WebM o MOV se compatibile. Il file si chiude cambiando partita o uscendo dal replay.</p>
      </section>
      <section className="rtv-panel">
        <h3>Ritaglia la clip</h3>
        <div className="rtv-pair">{[[from,cutIn,"Da (secondi)"],[to,cutOut,"A (secondi)"]].map(([value,set,text])=>
          <label key={text}>{text}<input type="number" min="0" step=".001" max={duration} value={Number.isFinite(value)?exact(value):""} disabled={busy} onChange={e=>set(e.target.valueAsNumber)}/></label>)}</div>
        {!good&&<p>Seleziona un intervallo da 0,5 a 60 secondi all’interno del filmato.</p>}
        <button type="button" className="rtv-secondary" disabled={!good||busy} onClick={()=>start(from,to)}>Prova il taglio</button>
        {busy?<button type="button" className="rtv-primary" onClick={()=>stop(true)}>Annulla esportazione</button>:
        <button type="button" className="rtv-primary" disabled={!good||!consent||!canRecord} onClick={exportClip}><Icon name="download"/> Esporta clip muta</button>}
        <p>{!canRecord?"Questo browser non supporta l’esportazione.":busy?"Riproduzione in tempo reale. Lascia la pagina aperta.":"Servono i consensi. Esportazione locale senza pubblicazione."}</p>
      </section>
      {event&&!local&&<section className="rtv-panel">
        <h3>Acquisto di prova</h3>
        <p>Video partita · 4,90 € di esempio. Nessun addebito o invio di file.</p>
        <button type="button" className="rtv-secondary" disabled={!consent||busy} onClick={()=>buy(order==="ask"?"ok":order==="ok"?"":"ask")}>
          {order==="ask"?"Conferma solo nella demo":order==="ok"?"Ripristina esempio":"Simula acquisto"}</button>
        {order==="ask"&&<button type="button" className="rtv-secondary" onClick={()=>buy("")}>Annulla</button>}
        {order==="ok"&&<p role="status" className="rtv-status">Acquisto simulato · 0 € addebitati</p>}
      </section>}
      {notice&&<p role="status" className="rtv-status">{notice}</p>}
    </div>
  </div>;
}
function Replay({games,site,date,Icon,focus,guided}){
  const entries=games.filter(isFootball);
  const [id,select]=useState("");
  const event=entries.find(x=>x.id===id)||entries.find(x=>x.fieldId===focus)||entries.find(x=>x.bgt)||entries[0];
  return <div className="rtv-wrap">
    {event&&<EventPicker games={entries} event={event} select={select}/>}
    <Player key={JSON.stringify([site.id,date,event?.id,guided])} {...{event,site,Icon}}/>
  </div>;
}
export default function Screens(props){
  const games=displayEvents(props);
  const key=JSON.stringify([props.site.id,props.date,props.guided]);
  return props.tab==="tv"?<Television key={key} {...props} games={games}/>:<Replay key={key} {...props} games={games}/>;
}
