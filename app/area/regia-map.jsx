"use client";
import {useId,useState} from "react";
import "./regia-map.css";

const seq=n=>Array.from({length:n},(_,i)=>i);
const hm=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const windowText=(a,b)=>hm(a)+"–"+hm(b);
const status={
  free:["Libero","#47dfa3"],busy:["Occupato","#68aeff"],soon:["In arrivo","#ffc464"],
  issue:["Da verificare","#ff7685"],closed:["Chiuso","#9aabc5"]
};
const roomIds=e=>e.roomIds?.length?e.roomIds:e.room?[e.room]:[];
function activity(field,events,date,minute){
  const list=events.filter(e=>e.fieldId===field.id).sort((a,b)=>a.start-b.start);
  const ahead=list.filter(e=>e.end>minute),next=ahead[0],now=ahead.filter(e=>e.start<=minute);
  const windows=field.windows?field.windows[date]||[]:[[540,1380]];
  const open=windows.find(([a,b])=>a<=minute&&minute<b);
  const overlap=ahead.find((e,i)=>i>0&&e.start<ahead[i-1].end);
  const late=now.find(e=>e.delay>0&&!e.adjusted);
  const issue=overlap?"Sovrapposizione alle "+hm(overlap.start):late?"Ritardo di "+late.delay+" min":
    now.length&&!open?"Attività fuori orario":"";
  const state=issue?"issue":now.length?"busy":next&&next.start-minute<=30?"soon":!open?"closed":"free";
  let detail=issue;
  if(state==="free")detail="Libero fino alle "+hm(Math.min(next?.start??1440,open[1]));
  if(state==="busy")detail=(next.block?"Indisponibile fino alle ":"In corso fino alle ")+hm(next.end);
  if(state==="soon")detail="Inizio tra "+(next.start-minute)+" min";
  if(state==="closed"){
    const opening=windows.find(([a])=>a>minute);
    detail=opening?"Apertura alle "+hm(opening[0]):"Chiuso in questa fascia";
  }
  return {...field,ahead,state,detail};
}

// Local coordinates on the model, with the height projected vertically.
// Every clickable surface is backed by a keyboard-accessible zone control.
const xy=(x,y,z=0)=>[x-.8*y,.38*x+.55*y-z];
const flat=(x=0,y=0,z=0)=>"matrix(1 .38 -.8 .55 "+xy(x,y,z).join(" ")+")";
const place=(x,y,z=0)=>"translate("+xy(x,y,z).join(" ")+")";
function Block({x,y,z=0,w,d,h,side="#2c4866",front="#547a99",top="#96c1d9"}){
  return <g>
    <polygon points={[xy(x,y,z),xy(x,y+d,z),xy(x,y+d,z+h),xy(x,y,z+h)].join(" ")} fill={side}/>
    <polygon points={[xy(x,y+d,z),xy(x+w,y+d,z),xy(x+w,y+d,z+h),xy(x,y+d,z+h)].join(" ")} fill={front}/>
    <rect transform={flat(x,y,z+h)} width={w} height={d} fill={top}/>
  </g>;
}
function Tree({x,y,i}){
  const s=.72+(i%4)*.11;
  return <g transform={place(x,y)+" scale("+s+")"}>
    <ellipse cx="-4" cy="0" rx="14" ry="5" fill="#04142b" opacity=".46"/>
    <path d="M0 0v-12" stroke="#455064" strokeWidth="4"/>
    <path d="M-11-8 0-36 11-8 0-4Z" fill="#148572"/>
    <path d="M-11-8 0-36 0-4Z" fill="#0b514f"/>
    <path d="M-8-16 0-39 8-16 0-12Z" fill="#21a482"/>
    <path d="M-8-16 0-39 0-12Z" fill="#167061"/>
  </g>;
}
function Lamp({x,y,on,shine}){
  return <g transform={place(x,y)} pointerEvents="none">
    <path d="M0 0v-42" stroke="#253c5d" strokeWidth="3.6"/><path d="M1 0v-41" stroke="#aac4dc" strokeWidth="1.2"/>
    <g transform="translate(0 -42) skewY(16)">
      <rect x="-9" y="-4" width="18" height="8" rx="1" fill="#375470"/>
      {on&&<ellipse rx="39" ry="28" fill={shine}/>}
      {seq(4).map(n=><rect key={n} x={n*4-7.5} y="-2.5" width="3.3" height="5" rx=".7" fill={on?"#fff":"#7d9bac"}/>)}
    </g>
  </g>;
}
function Markings({gym}){
  return <g fill="none" stroke="#f4fff5" strokeWidth="1.5" opacity=".96">
    <path d="M0 0H212V113H0Z M106 0V113"/>
    <circle cx="106" cy="56.5" r="17"/>
    <circle cx="106" cy="56.5" r="1.7" fill="white"/>
    {[0,1].map(n=><g key={n} transform={n?"translate(212 0) scale(-1 1)":""}>
      {gym?<><path d="M0 36H44V77H0" fill="#aa382a"/><circle cx="44" cy="56.5" r="16"/>
        <path d="M0 9H16A49 49 0 0 1 16 104H0M10 49V64"/><circle cx="14" cy="56.5" r="3"/></>:
        <><path d="M0 21H32V92H0 M0 39H12V74H0 M32 42a16 16 0 0 1 0 29 M5 0A5 5 0 0 1 0 5 M0 108A5 5 0 0 1 5 113"/>
          <circle cx="21" cy="56.5" r="1.25" fill="#fff"/></>}
    </g>)}
  </g>;
}
function Pitch({field:f,x,y,selected,light,heat,shine,onSelect}){
  const gym=f.sports?.includes("Basket")||f.sports?.includes("Pallavolo");
  const level=f.indoor?22:5;
  const edge=selected?"#ccfc5a":status[f.state][1];
  return <g className="rpm-surface" onClick={onSelect}>
    <rect transform={flat(x-8,y+7)} width="248" height="142" rx="6" fill="#061326" opacity=".54"/>
    <rect transform={flat(x-6,y-6,1)} width="256" height="157" rx="7" stroke={edge} strokeWidth={selected?3:2} fill={edge} fillOpacity={selected ? .17 : .05}/>
    <Block x={x} y={y} w={244} d={145} h={5} top={f.indoor?"#364d83":"#174e50"}/>
    {f.indoor&&<Block x={x+2} y={y+1} z={5} w={240} d={6} h={level} front="#506797" top="#b4cef1"/>}
    {f.indoor&&<Block x={x+236} y={y+7} z={5} w={6} d={136} h={level} side="#455780" top="#a2c2e9"/>}
    {f.indoor&&seq(13).map(i=><Block key={i} x={x+7+i*17.5} y={y+7} z={14} w={13} d={1} h={9}
      front={heat?"#ffc072":light?"#b1e6ff":"#273c68"} top="#6178a1"/>)}
    <g transform={flat(x+16,y+16,5.5)}>
      <rect x="-9" y="-9" width="230" height="131" rx="2" fill={gym?"#bd6330":f.indoor?"#2279c1":"#158451"}/>
      <g opacity={gym ? .17 : .13} fill="white">
        {seq(gym?24:6).map(i=>gym?<rect x="-9" y={i*5.45-8} width="230" height="1" key={i}/>:
          <rect x={i*38-7} y="-8" width="19" height="129" key={i}/>)}
      </g>
      <Markings gym={gym}/>
      {light&&[0,212].map(u=><ellipse key={u} cx={u?182:30} cy="55" rx="73" ry="62" fill={shine} opacity=".35"/>)}
      {!light&&<rect x="-9" y="-9" width="230" height="131" rx="2" fill="#071d44" opacity=".42"/>}
    </g>
    {[0,1].map(side=><g key={side} transform={place(x+16+212*side,y+72.5,6)}>
      {gym?<g transform={side?"scale(-1 1)":""}>
        <path d="M0 0v-19l11 4" stroke="#15315b" strokeWidth="2" fill="none"/>
        <path d="M5-15l11-8v10L5-5Z" fill="#bdd8f8" stroke="white"/>
        <ellipse cx="14" cy="-9" rx="4" ry="2" fill="none" stroke="#fd4c34" strokeWidth="1.5"/>
      </g>:<g fill="#e1fff93b" stroke="#fff" strokeWidth="1.4">
        <path d="M-8 6V-5l16-12v11Z"/>
        <path d={side?"M8-17l6 3V-3L8-6ZM-8-5l6 3V9L-8 6Z":"M-8-5l-6-3V3l6 3ZM8-17l-6-3v11l6 3Z"}/>
      </g>}
    </g>)}
    <Block x={x+2} y={y+141} z={5} d={4} w={240} h={f.indoor?6:1} top={edge} front="#456485"/>
    {f.indoor?<Block x={x+1} y={y+2} z={5} d={140} w={6} h={8} top={edge}/>:<>
      <path d={[xy(x+3,y+1,14),xy(x+240,y+1,14),xy(x+240,y+144,14)].map((p,i)=>(i?"L":"M")+p).join(" ")}
        stroke="#a2ccd2" strokeWidth="1" fill="none"/>
      {seq(13).map(i=><path key={i} d={"M"+xy(x+3+19.75*i,y+1,14)+"v10"} stroke="#bce6ed"/>)}
    </>}
    {[[4,4],[240,4],[4,143],[240,143]].map(([u,v],n)=><Lamp key={n} x={x+u} y={y+v} on={light} shine={shine}/>)}
  </g>;
}
function Pavilion({x,y,w,bar,selected,onSelect}){
  const edge=selected?"#cbfb61":bar?"#fdab6b":"#91c3ff";
  const panes=Math.floor((w-12)/12);
  return <g className="rpm-surface" onClick={onSelect}>
    <rect transform={flat(x-5,y+5)} width={w+4} height="48" rx="3" fill="#061326" opacity=".47"/>
    <Block x={x} y={y} w={w} d={42} h={25} top="#496682" side={bar?"#78463e":"#2d5477"}/>
    {seq(panes).map(i=><Block key={i} x={x+7+i*(w-12)/panes} y={y+42} z={4} w={8} d={1} h={16} front={bar?"#ffcd79":"#9ccde5"} top="#3d5775"/>)}
    <Block x={x-3} y={y-3} z={25} w={w+6} d={48} h={4} side={edge} front={edge} top={bar?"#b86845":"#6683ad"}/>
    <g transform={flat(x+4,y+3,29.3)}>
      <rect width={w-8} height="36" rx="1" fill={bar?"#ba633b":"#5179ac"}/>
      {seq(4).map(i=><rect key={i} x={i*(w-8)/4} width="2.5" height="36" fill="#fff" opacity=".16"/>)}
    </g>
    {bar&&[0,1].map(i=><g key={i} transform={place(x+18+i*(w-32),y+57)}>
      <ellipse cx="-2" cy="1" rx="11" ry="4" fill="#16293a"/>
      <path d="M0 0v-16" stroke="#faf5dd" strokeWidth="2"/>
      <path d="M-11-13 0-21 11-13 0-9Z" fill="#ffe1a3"/>
      <path d="M0-21 11-13 0-9Z" fill="#ee7b4d"/>
    </g>)}
  </g>;
}
function Gate({x,y,selected,onSelect}){
  return <g className="rpm-surface" onClick={onSelect}>
    <rect transform={flat(x-27,y-14,.2)} width="54" height="42" fill="#4a6486"/>
    {seq(6).map(i=><rect key={i} transform={flat(x-19+i*7,y+11,1)} width="3" height="14" fill="#c6d9ee"/>)}
    {[-25,15].map(i=><Block key={i} x={x+i} y={y} w={10} d={7} h={25}/>)}
    <Block x={x-28} y={y-2} z={25} w={56} d={11} h={6} top="#8db2d9" front={selected?"#cbfb61":"#e7f2fe"}/>
  </g>;
}
function Model({fields,selected,select,devices,minute,Icon}){
  const prefix="rpm"+useId().replace(/[^a-z0-9]/gi,"");
  const shine="url(#"+prefix+"-light)",land="url(#"+prefix+"-land)";
  const cols=fields.length>1?2:1,rows=Math.max(1,Math.ceil(fields.length/cols));
  const w=cols*292+32,d=rows*182+118;
  const left=.8*d+16,top=51,width=w+left+18,height=.38*w+.55*d+top+26;
  const placements=fields.map((f,i)=>({x:40+i%cols*292,y:34+Math.floor(i/cols)*182,f}));
  const y=d-78;
  const bw=Math.min(125,w*.235),margin=(w-bw)/2-w*.315;
  const night=minute>=1080||minute<420;
  const pins=[
    ...placements.map(({x,y,f},i)=>({id:f.id,x:x+122,y:y+72,z:8,code:"C"+(i+1),state:f.state,label:f.name})),
    {id:"rooms",x:margin+bw/2,y:y+21,z:29,icon:"users",label:"Spogliatoi"},
    {id:"access",x:w/2,y:d-43,z:29,icon:"gate",label:"Ingresso"},
    {id:"bar",x:w-margin-bw/2,y:y+21,z:29,icon:"dining",label:"Bar"}
  ];
  const forest=seq(cols*6).map(i=>({x:23+i*(w-48)/(cols*6-1),y:11}))
    .concat(seq(rows*6).map(i=>({x:w-13,y:38+i*29})),seq(rows*5).map(i=>({x:13,y:48+i*33})));
  return <section className={"rpm-scene"+(night?"":" rpm-day")} aria-label="Planimetria interattiva indicativa">
    <div className="rpm-island" style={{aspectRatio:width+"/"+height}}>
      <svg viewBox={[-left,-top,width,height].join(" ")} className="rpm-art" aria-hidden="true">
        <defs>
          <linearGradient id={prefix+"-land"} x1="0" x2="1" y1="0" y2="1">
            <stop stopColor={night?"#203357":"#6794af"}/><stop offset="1" stopColor={night?"#2d5367":"#82aca8"}/>
          </linearGradient>
          <radialGradient id={prefix+"-light"}>
            <stop stopColor="#fff"/><stop offset=".21" stopColor="#aeffff" stopOpacity=".84"/><stop offset="1" stopColor="#55f2ff" stopOpacity="0"/>
          </radialGradient>
        </defs>
        <Block x={0} y={0} z={-16} w={w} d={d} h={10} side="#091729" front="#112948" top="#395782"/>
        <Block x={0} y={0} z={-5} w={w} d={d} h={5} side="#3b557d" front="#416c86" top={land}/>
        <g transform={flat()}>
          <rect x="3" y="3" width={w-6} height={d-6} stroke="#bce3ed" opacity=".34" fill="none"/>
          <path d={"M6 "+(d-100)+"h"+(w-12)} stroke="#061435" opacity=".3" strokeWidth="19"/>
          <path d={"M6 "+(d-100)+"h"+(w-12)} stroke="#bfe7ff" opacity=".7" strokeWidth="1.6" strokeDasharray="9 8"/>
          <path d={"M"+w/2+" "+(d-91)+"v90"} stroke="#d7efff" opacity=".22" strokeWidth="48"/>
        </g>
        {forest.map(({x,y},i)=><Tree key={i} x={x} y={y} i={i}/>)}
        {placements.map(({x,y,f})=><Pitch key={f.id} x={x} y={y} field={f} selected={selected===f.id}
          light={devices[f.id]?.light} heat={devices[f.id]?.heat} shine={shine} onSelect={()=>select(f.id)}/>)}
        {fields.length===0&&<Tree x={w/2} y={90} i={3}/>}
        <Pavilion x={margin} y={y} w={bw} selected={selected==="rooms"} onSelect={()=>select("rooms")}/>
        <Pavilion x={w-margin-bw} y={y} w={bw} bar selected={selected==="bar"} onSelect={()=>select("bar")}/>
        {[.36,.64].map((p,i)=><Tree x={p*w} y={d-37} i={i+1} key={i}/>)}
        <Gate x={w/2} y={d-43} selected={selected==="access"} onSelect={()=>select("access")}/>
      </svg>
      {pins.map(p=>{
        const [u,v]=xy(p.x,p.y,p.z);
        return <button key={p.id} type="button" className="rpm-pin" aria-label={"Sulla piantina · "+p.label+(p.state?" · "+status[p.state][0]:"")}
          style={{left:(u+left)*100/width+"%",top:(v+top)*100/height+"%","--pin":p.state?status[p.state][1]:"#eaf3ff"}}
          aria-pressed={selected===p.id} onClick={()=>select(p.id)}>
          <span>{p.code||<Icon name={p.icon} size={16}/>}</span>
        </button>;
      })}
    </div>
    <div className="rpm-key">{Object.entries(status).filter(([id])=>id!=="closed"||fields.some(f=>f.state===id)).map(([id,[label,color]])=>
      <span key={id}><i style={{background:color}}/>{label}</span>)}</div>
  </section>;
}
const svc={rooms:"Spogliatoi",access:"Ingresso",bar:"Bar e cucina"};
function Rows({events,minute,empty}){
  const [all,more]=useState(false);
  return events.length?<div className="rpm-rows">
    {events.slice(0,all?events.length:3).map(e=><div key={e.id}>
      <time>{windowText(e.start,e.end)}</time>
      <span>{e.title}<small>{[e.sport,e.people>0?e.people+" pers.":"",e.end<=minute?"Terminato":e.delay>0?"+"+e.delay+" min":e.start<=minute?"In corso":""].filter(Boolean).join(" · ")}</small></span>
    </div>)}
    {events.length>3&&<button type="button" className="rpm-show" aria-expanded={all} onClick={()=>more(!all)}>{all?"Riduci":"Vedi altri "+(events.length-3)}</button>}
  </div>:<p className="rpm-empty">{empty}</p>;
}
function Details({field,devices,go,toggle,Icon,minute}){
  const {id,indoor,detail,state,name,sports,ahead}=field;
  const actions=[["light","bulb","Luci"],...(indoor?[["heat","heat","Riscaldamento"]]:[])];
  return <><div className="rpm-title">
    <small>{[indoor?"Coperto":"All’aperto",...(sports||[])].join(" · ")}</small>
    <h3>{name}</h3>
    <div className={"rpm-state rpm-"+state} role="status">{detail}</div>
  </div>
    <div className="rpm-group"><h4>Impianti · simulazione</h4>
      {actions.map(([key,icon,name])=>{
        const on=!!devices[id]?.[key];
        return <button key={key} type="button" className="rpm-switch" role="switch" aria-checked={on} aria-label={name} onClick={()=>toggle(id,key)}>
          <Icon name={icon} size={18}/>{name}<b>{on?"On":"Off"}</b><i/>
        </button>;
      })}
    </div>
    <div className="rpm-group"><h4>Ora e a seguire</h4><Rows events={ahead} minute={minute} empty="Nessun altro impegno in giornata."/></div>
    <div className="rpm-actions">
      <button type="button" onClick={()=>go(state==="issue"?"regia":"energy",id)}>{state==="issue"?"Verifica in regia":"Apri domotica"}<Icon name="arrow" size={16}/></button>
      <button type="button" onClick={()=>go("spogliatoi",id)}>Spogliatoi<Icon name="users" size={16}/></button>
    </div>
  </>;
}
function Services({selected,events,rooms,minute,go,Icon,clean}){
  const ordered=events.filter(e=>!e.block).sort((a,b)=>a.start-b.start);
  const arrivals=selected==="access";
  const list=ordered.filter(e=>arrivals?e.start>=minute:e.end>minute-30);
  const next=arrivals?list[0]?.start:Math.min(...list.map(e=>e.end));
  const target={rooms:["Gestisci spogliatoi","spogliatoi"],bar:["Apri terzo tempo","terzotempo"],access:["Apri accessi","access"]}[selected];
  return <>
    <div className="rpm-title"><small>Servizi della sede</small><h3>{svc[selected]}</h3></div>
    {selected==="rooms"?<div className="rpm-group">
      <h4>Disponibilità alle {hm(minute)}</h4>
      {rooms.map(r=>{
        const use=ordered.filter(e=>roomIds(e).includes(r.id)&&(e.roomStart??e.start)<=minute&&minute<(e.roomEnd??e.end)+clean);
        const cleaning=use.length===1&&minute>=(use[0].roomEnd??use[0].end);
        const [state,label]=use.length>1||use.some(e=>e.roomIssue)?["issue","Conflitto"]:cleaning?["soon","Pulizia"]:
          use.length?["busy","Occupato"]:["free","Libero"];
        return <div key={r.id} className="rpm-room">
          <div><strong>{r.name}</strong><small>{r.capacity} posti</small></div>
          <span className={"rpm-state rpm-"+state}>{label}</span>
          {use.map(e=><small key={e.id}>{minute>=(e.roomEnd??e.end)?"Pulizia fino alle "+hm((e.roomEnd??e.end)+clean):windowText(e.roomStart??e.start,e.roomEnd??e.end)+" · "+e.title}</small>)}
        </div>;
      })}
      {!rooms.length&&<p className="rpm-empty">Nessuno spogliatoio configurato.</p>}
    </div>:<div className="rpm-group">
      <h4>{arrivals?"Prossimi gruppi in agenda":"Gruppi per il dopo gara"}</h4>
      {Number.isFinite(next)&&<p className="rpm-summary">{arrivals?"Prossima attività alle "+hm(next):next>minute?"Prima fine prevista alle "+hm(next):"Un gruppo ha appena terminato."}</p>}
      <Rows events={list} minute={minute} empty={arrivals?"Nessun altro arrivo in agenda.":"Nessun gruppo in uscita."}/>
    </div>}
    <div className="rpm-actions">
      <button type="button" onClick={()=>go(target[1])}>{target[0]}<Icon name="arrow" size={16}/></button>
      <button type="button" onClick={()=>go("tv")}>Schermo TV<Icon name="video" size={16}/></button>
    </div>
  </>;
}
export default function VenueMap(props){
  return <SiteMap key={JSON.stringify([props.site.id,props.date,props.focus])} {...props}/>;
}
function SiteMap({site,fields=[],events=[],rooms=[],minute,date,go,devices={},toggle,Icon,focus,clean=10}){
  const courts=fields.map(f=>activity(f,events,date,minute));
  const first=courts.find(f=>f.id===focus)||courts.find(f=>f.state==="issue")||courts[0];
  const [zone,select]=useState(first?.id||"access");
  const selected=courts.some(f=>f.id===zone)||Object.hasOwn(svc,zone)?zone:first?.id||"access";
  const field=courts.find(f=>f.id===selected);
  const night=minute>=1080||minute<420;
  return <div className="rpm-base">
    <div className="rpm-wrap">
      <div className="rpm-view">
        <div className="rpm-banner">
          <div><small>Planimetria indicativa</small><h3>{site.name}</h3></div>
          <span><Icon name={night?"moon":"sun"} size={16}/>{hm(minute)}</span>
        </div>
        <Model {...{selected,select,minute,Icon,devices}} fields={courts}/>
        <div className="rpm-zones" role="group" aria-label="Zone della piantina">
          {courts.map((f,i)=><button type="button" key={f.id} onClick={()=>select(f.id)} aria-pressed={selected===f.id}>
            <b style={{background:status[f.state][1]}}>C{i+1}</b><span>{f.name}<small>{status[f.state][0]}{devices[f.id]?.light?" · Luci accese":""}</small></span>
          </button>)}
          {Object.entries(svc).map(([id,name],i)=><button type="button" key={id} onClick={()=>select(id)} aria-pressed={selected===id}>
            <Icon name={["users","gate","dining"][i]} size={16}/>{name}
          </button>)}
        </div>
      </div>
      <aside className="rpm-detail" aria-label="Dettagli della zona" aria-live="polite">
        {field?<Details key={selected} {...{field,devices,go,toggle,Icon,minute}}/>:<Services key={selected} {...{selected,events,rooms,minute,go,Icon,clean}}/>}
      </aside>
    </div>
  </div>;
}
