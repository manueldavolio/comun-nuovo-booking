"use client";
import {useEffect,useState,useRef,useId} from "react";
import {Icon,Court,sportArt} from "./hub-art.jsx";
import Operations from "./ops.jsx";
import Impianti from "./impianti.jsx";
import dynamic from "next/dynamic";
import {tools,toolFor} from "./regia-tabs.mjs";
const Regia=dynamic(()=>import("./regia.jsx"),{loading:()=> <div role="status" className="hn-loading">Preparo la regia…</div>});
import "./portfolio.css";

const eur=n=>(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:n%100?2:0});
const label=d=>new Date(d+"T12:00Z").toLocaleDateString("it-IT",{day:"numeric",month:"short",timeZone:"Europe/Rome"});
const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
const agenda=(id,date)=>"/area?"+new URLSearchParams({vista:"admin",center:id,data:date});
function download(rows,from,until){
  const cell=v=>'"'+(/^[=+@\-\s]/.test(String(v))?"'":"")+String(v).replaceAll('"','""')+'"';
  const lines=[["Dal","Al","Sede","Campi","Prenotazioni","Ore prenotate","Ore disponibili","Occupazione %","Totale EUR","Saldato EUR","Residuo EUR","Disdette","Da verificare"],
    ...rows.map(x=>[from,until,x.name,x.fields,x.count,...[x.occupiedMinutes/60,x.availableMinutes/60].map(n=>n.toFixed(2).replace(".",",")),x.percent??"",
      ...[x.total,x.paid,x.due].map(n=>(n/100).toFixed(2).replace(".",",")),x.cancelled,x.review])];
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob(["\uFEFF"+lines.map(row=>row.map(cell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  a.download="TapPlay-"+from+"-"+until+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
const sections=[
  ["home","grid","Panoramica"],["book","calendar","Prenotazioni"],["energy","bulb","Luci e riscaldamento"],
  ["access","gate","Accessi"],["promo","promo","Promozioni"],["food","dining","Ristorazione"],
  ["reports","chart","Incassi e report"],["sites","building","Gestione sedi"],["bgt","trophy","Sport e BGT"],["planning","download","Importa planning"]
];
const todayInRome=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome"}).format(new Date());
const human=(d,opts={weekday:"short",day:"numeric",month:"short"})=>new Date(d+"T12:00Z").toLocaleDateString("it-IT",{timeZone:"Europe/Rome",...opts});
const plural=(n,s,p)=>n+" "+(n===1?s:p);
const link=(v,id,more={})=>"/area?"+new URLSearchParams({vista:v,center:id,...more});
const detail=x=>link("admin",x.site.id,{data:x.date,ora:x.start})+"#slot="+encodeURIComponent(x.id);
const desk=(panel,id)=>link("servizi",id,{pannello:panel,da:"gestore"});
const numbers=(sites,key)=>sites.reduce((n,s)=>n+Number(s[key]||0),0);
const region=(sites,key)=>sites.reduce((n,s)=>n+Number(s.services?.[key]||0),0);
const datesFor=(sites,from,days)=>Array.from({length:days},(_,n)=>{
  const date=shift(from,n);
  const items=sites.map(s=>s.daily[n]).filter(Boolean);
  return {date,count:numbers(items,"count"),total:numbers(items,"total"),paid:numbers(items,"paid"),due:numbers(items,"due")};
});
const sortedSlots=sites=>sites.flatMap(site=>(site.schedule||[]).map(x=>({...x,site}))).sort((a,b)=>
  (a.date+a.start).localeCompare(b.date+b.start)||a.site.name.localeCompare(b.site.name,"it")||a.field.localeCompare(b.field,"it"));
const initials=(name="")=>name.trim().split(/[\s-]/).filter(Boolean).map(s=>s[0]).slice(0,2).join("").toUpperCase();
const validDay=(v,today)=>/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&shift(v,0)===v&&Math.abs(Date.parse(v)-Date.parse(today))<=366*86400000;
function start(key,practice){
  const today=todayInRome();
  let old={};
  try{old=JSON.parse(sessionStorage.getItem(key))||{}}catch{}
  const query=new URLSearchParams(location.search);
  const day=query.get("data");
  const direct=validDay(day,today);
  const cached=!direct&&old.day===today;
  const section=location.hash.slice(1);
  return {date:direct?day:cached&&validDay(old.date,today)?old.date:today,
    site:section==="planning"||practice&&toolFor(section)?(query.get("center")||""):cached&&typeof old.site==="string"?old.site:"",
    days:cached&&[1,7,30].includes(old.days)?old.days:7,
    page:sections.some(x=>x[0]===section)||practice&&toolFor(section)?section:"home"};
}
function Line({values,color}){
  const id="spark"+useId().replace(/[^a-zA-Z0-9]/g,"");
  if(values.length<2)return null;
  const max=Math.max(1,...values),coords=values.map((v,i)=>[100*i/(values.length-1),34-30*v/max]);
  const path=coords.reduce((d,[x,y],i)=>{
    if(!i)return "M0 "+y;
    const [xp,yp]=coords[i-1],m=(x+xp)/2;
    return d+" C"+m+" "+yp+" "+m+" "+y+" "+x+" "+y;
  },"");
  return <svg viewBox="-1 0 104 42" className="hn-spark" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop stopColor={color} stopOpacity=".33"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient></defs>
    <path d={path+" V42H0Z"} fill={"url(#"+id+")"}/><path d={path} fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round"/>
    <circle cx="100" cy={coords.at(-1)[1]} r="2.8" fill={color}/>
  </svg>;
}
function Gauge({percent}){
  return <svg viewBox="0 0 48 48" className="hn-gauge" aria-hidden="true">
    <circle cx="24" cy="24" r="20" fill="none" stroke="#e4edff" strokeWidth="5.5"/>
    {percent>0&&<circle cx="24" cy="24" r="20" pathLength="100" transform="rotate(-90 24 24)" strokeDasharray={Math.min(100,percent)+" 100"} stroke="#3567ef" fill="none" strokeWidth="5.5" strokeLinecap="round"/>}
  </svg>;
}
function Metrics({sites,daily,go}){
  const sum=k=>numbers(sites,k),capacity=sum("availableMinutes");
  const percent=capacity?Math.round(sum("occupiedMinutes")*100/capacity):null;
  const cards=[
    ["book","calendar","Prenotazioni",sum("count"),plural(sum("cancelled"),"disdetta","disdette"),"count","#c3fb62"],
    ["book","pie","Occupazione",percent===null?"—":percent+"%",(sum("occupiedMinutes")/60).toLocaleString("it-IT",{maximumFractionDigits:1})+" ore occupate"],
    ["reports","wallet","Valore totale",eur(sum("total")),eur(sum("paid"))+" incassati","total","#009978"],
    ["reports","clock","Da incassare",eur(sum("due")),plural(sortedSlots(sites).filter(x=>x.status==="confirmed"&&x.due>0&&!x.closed).length,"saldo aperto","saldi aperti"),"due","#f68634"]
  ];
  return <div className="hn-stats">{cards.map(([area,icon,title,value,desc,k,color],index)=>
    <button className={"hn-panel hn-stat hn-k"+index} key={title} onClick={()=>go(area)}>
      <span className="hn-iconTitle"><i><Icon name={icon} size={17}/></i>{title}</span>
      <strong>{value}</strong><small>{desc}</small>
      {k?<Line values={daily.map(d=>d[k])} color={color}/>:<Gauge percent={percent}/>}
    </button>)}</div>;
}

function CenterCard({s,date,choose}){
  return <article className="hn-site hn-panel">
    <button className="hn-photo" onClick={()=>choose(s.id)} aria-label={"Vedi "+s.name}>
      <Court kind={sportArt(s)}/>
      <span className="hn-court-count"><Icon name="court" size={15}/>{plural(s.fields,"campo","campi")}</span>
      <span className="hn-photo-icon"><Icon name="up" size={16}/></span>
      <span className="hn-sitename">{s.name}</span>
    </button>
    <div className="hn-sitebody">
      <div className="hn-split"><span>{plural(s.count,"prenotazione","prenotazioni")}</span><b>{eur(s.total)}</b></div>
      <div className="hn-meter"><span style={{width:(s.percent||0)+"%"}}/></div>
      <div className="hn-split"><small>{s.percent===null?"Chiuso":s.percent+"% occupato"}</small>
        <a className="hn-link" aria-label={"Apri agenda "+s.name} href={agenda(s.id,date)}>Apri agenda <Icon name="chevronRight" size={15}/></a>
      </div>
    </div>
  </article>;
}
function Cards({sites,date,choose}){
  return <div className="hn-cards">{sites.map(s=><CenterCard key={s.id} s={s} date={date} choose={choose}/>)}</div>;
}

function SectionTitle({title,action,onClick,count}){
  return <div className="hn-split hn-stitle"><h2>{title}{count!=null&&<span className="hn-number">{count}</span>}</h2>
    {action&&<button className="hn-link" onClick={onClick}>{action} <Icon name="arrow" size={15}/></button>}</div>;
}
function Modal({title,close,children}){
  const box=useRef(null);
  useEffect(()=>{
    const dialog=box.current;dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog className="hn-modal" ref={box} onCancel={e=>{e.preventDefault();close()}} aria-labelledby="hn-dialog-title" onClick={e=>{if(e.target===box.current)close()}}>
    <div><div className="hn-split"><h2 id="hn-dialog-title">{title}</h2><button className="hn-icon" aria-label="Chiudi" onClick={close}><Icon name="close"/></button></div>{children}</div>
  </dialog>;
}
function NewBooking({sites,date,practice,close}){
  const [day,set]=useState(date);
  return <Modal title="Nuova prenotazione" close={close}>
    <p>{practice?"La prenotazione resterà nella demo privata. ":""}Scegli una sede per inserire campo, orario e cliente.</p>
    <label className="hn-daypick">Data della partita<input type="date" lang="it" value={day} min={shift(todayInRome(),-366)} max={shift(todayInRome(),366)} onChange={e=>set(e.target.value)}/></label>
    {validDay(day,todayInRome())?sites.map(s=><a key={s.id} className="hn-pick" href={link("admin",s.id,{data:day,pannello:"nuova"})}>
      <span className="hn-thumb"><Court kind={sportArt(s)}/></span><span><b>{s.name}</b><small>{s.courts?.map(c=>c.name).join(" · ")}</small></span><Icon name="chevronRight"/></a>):<p role="alert">Scegli una data valida entro un anno.</p>}
  </Modal>;
}
const sportSymbol=s=>s==="Basket"?"basketball":s==="Pallavolo"?"volleyball":/Tennis|Padel/i.test(s)?"tennis":"ball";
function SlotList({rows,compact=false}){
  if(!rows.length)return <p className="hn-blank">Nessuna prenotazione per questa selezione.</p>;
  return <div className={"hn-events"+(compact?" hn-compact":"")}>
    {rows.map(x=>{
      const state=x.status==="cancelled"?["cancel","Disdetta"]:x.closed?["wait","Chiusura"]:x.noShow?["cancel","Assente"]:!x.due?["ok","Pagata"]:x.paid?["part","Acconto"]:["wait","Da saldare"];
      return <a key={x.site.id+x.id} className="hn-event" href={detail(x)}>
        <span className="hn-time"><b>{x.start} <span>– {x.end}</span></b><small>{human(x.date)}</small></span>
        <span className="hn-match"><i className={"hn-ball hn-"+sportSymbol(x.sport)}><Icon name={sportSymbol(x.sport)} size={19}/></i>
          <span><b>{x.site.name}</b><small>{x.field} · {x.sport}</small></span></span>
        <span className="hn-eventprice"><b>{eur(x.total)}</b>{!compact&&x.status!=="cancelled"&&x.due>0&&<small>Residuo {eur(x.due)}</small>}</span>
        <span className={"hn-status hn-"+state[0]}>{state[1]}</span><Icon name="chevronRight" size={16}/>
      </a>;
    })}
  </div>;
}
function DateBar({date,today,setDate,days,setDays,single}){
  const max=shift(today,366),min=shift(today,-366);
  const span=single?1:days;
  return <div className="hn-dates">
    <div className="hn-change">
      <button aria-label="Periodo precedente" disabled={shift(date,-span)<min} onClick={()=>setDate(shift(date,-span))}><Icon name="chevronLeft" size={16}/></button>
      <label className="hn-input"><Icon name="calendar" size={16}/>
        <span>{span===1?human(date,{day:"numeric",month:"long",year:"numeric"}):label(date)+" – "+label(shift(date,span-1))}</span>
        <input aria-label="Data iniziale" type="date" lang="it" min={min} max={max} value={date} onClick={e=>{try{e.currentTarget.showPicker?.()}catch{}}} onChange={e=>{if(validDay(e.target.value,today))setDate(e.target.value)}}/>
      </label>
      <button aria-label="Periodo successivo" disabled={shift(date,span)>max} onClick={()=>setDate(shift(date,span))}><Icon name="chevronRight" size={16}/></button>
    </div>
    {!single&&<div className="hn-opts">{[1,7,30].map(n=><button key={n} aria-pressed={days===n} onClick={()=>setDays(n)}>{n===1?"Giorno":n+" giorni"}</button>)}</div>}
    {date!==today&&<button className="hn-today" onClick={()=>setDate(today)}>Oggi</button>}
  </div>;
}
function Bookings({sites,daily,date}){
  const [day,pick]=useState(""),[mode,filter]=useState(""),[text,search]=useState(""),[limit,extend]=useState(25);
  const all=sortedSlots(sites);
  const rows=all.filter(x=>(!day||x.date===day)&&(!mode||(
    mode==="confirmed"?x.status==="confirmed"&&!x.closed:mode==="due"?x.due>0&&x.status==="confirmed"&&!x.closed:
    mode==="checked"?x.checkedIn:mode==="cancel"?x.status==="cancelled":x.closed&&x.status==="confirmed"))&&
    [x.sport,x.field,x.site.name,x.start].join(" ").toLowerCase().includes(text.toLowerCase().trim()));
  return <>
    <div className="hn-panel hn-booking">
      <div className="hn-daystrip">
        <button aria-pressed={!day} onClick={()=>pick("")}><span>Periodo</span><strong>{numbers(sites,"count")}</strong></button>
        {daily.map(d=><button key={d.date} aria-pressed={d.date===day} onClick={()=>pick(d.date===day?"":d.date)}><span>{human(d.date,{weekday:"short",day:"numeric"})}</span><strong>{d.count}</strong></button>)}
      </div>
      <div className="hn-sort">
        <label><Icon name="search" size={17}/><input aria-label="Cerca campo, sport o ora" type="search" placeholder="Campo, sport o ora" value={text} onChange={e=>search(e.target.value)}/></label>
        <select aria-label="Stato prenotazione" value={mode} onChange={e=>filter(e.target.value)}>
          <option value="">Tutti gli stati</option><option value="confirmed">Confermate</option><option value="due">Da saldare</option><option value="checked">Check-in effettuato</option><option value="cancel">Disdette</option><option value="review">Da verificare</option>
        </select>
        <small>{plural(rows.length,"risultato","risultati")}</small>
      </div>
      <SlotList rows={rows.slice(0,limit)}/>
      {rows.length>limit&&<button className="hn-btn hn-extend" onClick={()=>extend(n=>n+25)}>Mostra altre prenotazioni</button>}
    </div>
    <SectionTitle title="Agende dei centri"/><div className="hn-cards">{sites.map(s=><div key={s.id} className="hn-panel hn-detail"><h3>{s.name}</h3>
      <p>{s.courts?.map(c=>c.name).join(" · ")}</p>
      <a className="hn-btn" href={agenda(s.id,day||date)}><Icon name="calendar" size={17}/>Agenda completa</a></div>)}</div>
  </>;
}
function Reports({sites,daily,from,until}){
  const [metric,choose]=useState("total");
  const max=Math.max(1,...daily.map(d=>d[metric]));
  return <>
    <div className="hn-panel hn-report">
      <div className="hn-split"><h2>Andamento giornaliero</h2><select aria-label="Valore del grafico" value={metric} onChange={e=>choose(e.target.value)}><option value="total">Valore</option><option value="paid">Incassato</option><option value="due">Da incassare</option><option value="count">Prenotazioni</option></select></div>
      <div className="hn-bars">{daily.map(d=><div key={d.date}><div className="hn-bar"><i style={{height:100*d[metric]/max+"%"}}/><b>{metric==="count"?d[metric]:eur(d[metric])}</b></div><small>{label(d.date)}</small></div>)}</div>
    </div>
    <div className="hn-panel hn-report">
      <div className="hn-split"><h2>Ripartizione per sede</h2>
      <button className="hn-btn" onClick={()=>download(sites,from,until)}><Icon name="download" size={16}/>Esporta CSV</button></div>
      <div className="hn-table"><table><thead><tr>{["Centro","Prenotazioni","Ore occupate","Valore","Incassato","Residuo",""].map(k=><th key={k}>{k}</th>)}</tr></thead>
        <tbody>{sites.map(s=><tr key={s.id}><th>{s.name}</th><td>{s.count}</td><td>{(s.occupiedMinutes/60).toLocaleString("it-IT")}</td><td>{eur(s.total)}</td><td>{eur(s.paid)}</td><td>{eur(s.due)}</td><td><a className="hn-link" href={desk("profit",s.id)}>Redditività <Icon name="up" size={15}/></a></td></tr>)}</tbody>
      </table></div>
      <p>Gli importi si riferiscono alle prenotazioni del periodo, anche quando il pagamento avviene in una data diversa. Le comande sono conteggiate a parte in Ristorazione.</p>
    </div>
  </>;
}

function Details({sites,scope,area,date,open,save,practice,Campaigns,reset,busy}){
  return <div className="hn-cards hn-services">{sites.map(s=>{
    const item=scope.find(x=>s.id===x.id);
    if(!item)return null;
    const id=s.id,v=s.services||{};
    const role={automation:"Domotica da collegare",pin:item.entrance?.enabled?"PIN attivo":"PIN disattivato",qr:"Check-in QR",free:"Ingresso libero"};
    const row=(icon,title,href,action)=>href?<a className="hn-row" href={href}><Icon name={icon}/>{title}<Icon name="chevronRight" size={16}/></a>:
      <button className="hn-row" onClick={action}><Icon name={icon}/>{title}<Icon name="chevronRight" size={16}/></button>;
    return <article className="hn-panel hn-service" key={s.id}>
      <div className="hn-subhead"><span className="hn-thumb"><Court kind={sportArt(s)}/></span><div><h3>{s.name}</h3>
        <small>{area==="access"?role[item.entrance?.mode]||"Configura ingresso":area==="promo"?plural(v.offers,"offerta attiva","offerte attive"):area==="food"?plural(v.menu,"prodotto a menu","prodotti a menu"):practice?"Demo privata":s.published?"Pubblicato":"Privato"}</small></div>
      </div>
      {area==="access"?<>
        <div className="hn-callout"><span>Check-in</span><strong>{v.checkins} / {v.expected}</strong></div>
        {row("gate","Ingressi e verifica QR",desk("checkin",id))}
        {row("settings","Regole di accesso",null,()=>open("entrance",item))}
      </>:area==="promo"?<>
        <a className="hn-btn hn-accent" href={link("studio",id,{pannello:"nuova",data:date})}><Icon name="plus" size={17}/>Crea offerta</a>
        {row("promo","Gestisci promozioni",link("studio",id))}
        {row("ticket","Bacheca giocatore",link("board",id))}
        {row("gift","Buoni e carnet",desk("passes",id))}
        <div className="hn-camp"><Campaigns key={item.revision} item={item} save={save} practice={practice}/></div>
      </>:area==="food"?<>
        <div className="hn-callout"><span>{plural(v.orders,"comanda aperta","comande aperte")} · {v.served} saldate</span><strong>{eur(v.foodTotal)}</strong></div>
        <a className="hn-btn hn-accent" href={link("kitchen",id,{pannello:v.menu?"ordini":"menu",data:date})}><Icon name={v.menu?"dining":"plus"}/>{v.menu?"Apri comande":"Configura il menu"}</a>
        {row("coffee",v.menu?"Menu e tavoli":"Sala e comande",link("kitchen",id,{pannello:v.menu?"menu":"ordini",data:date}))}
        {row("user","Vista giocatore",link("food",id,{data:date}))}
      </>:<>
        <p>{item.address} · {item.city}</p>
        <a className="hn-btn hn-accent" href={agenda(id,date)}><Icon name="calendar"/>Apri agenda</a>
        <div className="hn-team"><a className="hn-btn" href={link("book",id)}>Giocatore</a><a className="hn-btn" href={link("operatore",id)}>Operatore</a></div>
        {row("court","Campi e tariffe",link("admin",id,{pannello:"campi"}))}
        {row("clock","Orari e chiusure",null,()=>open("calendar",item))}
        {row("wallet","Centro e pagamenti",link("settings",id))}
        {row("shield","Regole di accesso",null,()=>open("entrance",item))}
        {!practice&&row("users","Gestisci operatori",null,()=>open("operators",item))}
        {row("trophy","Corsi e servizi",desk("courses",id))}
        {row("calendar","Importa PDF o Excel",link("centri",id,{pannello:practice?"demo":"rete"})+"#planning")}
        {row("download","Importa CSV",link("import",id))}
        {practice&&<><p className="hn-tip">{item.hint}</p><button className="hn-restore" disabled={busy} onClick={()=>reset(item)}><Icon name="history" size={16}/>Ripristina esempi</button></>}
      </>}
    </article>;
  })}</div>;
}

function Overview({sites,scope,go,date,choose,practice}){
  const slots=sortedSlots(sites).filter(x=>x.status==="confirmed"&&!x.closed);
  const review=numbers(sites,"review");
  const actions=[
    ["bgt","trophy","Sport e BGT","Gare, piano pioggia, turni e carnet"],
    ["planning","download","Importa planning","Squadre CSI e corsi da PDF o Excel"],
    ["energy","bulb",practice?"Prova la domotica":"Luci e riscaldamento",practice?"Luci, riscaldamento e accessi":"Comandi e programmazione"],
    ["access","gate","Accessi",region(sites,"checkins")+" check-in su "+region(sites,"expected")+" attesi"],
    ["promo","promo","Promozioni",plural(region(sites,"offers"),"offerta attiva","offerte attive")],
    ["food","dining","Ristorazione",plural(region(sites,"orders"),"comanda aperta","comande aperte")]
  ];
  return <>
    {review>0&&<button className="hn-warn" onClick={()=>go("book")}><Icon name="info"/>{plural(review,"prenotazione da verificare","prenotazioni da verificare")} per chiusura del centro. Apri agenda <Icon name="arrow"/></button>}
    {sites.length>1?<><SectionTitle title="Le tue sedi" count={sites.length} action="Gestisci sedi" onClick={()=>go("sites")}/>
      <Cards sites={sites} date={date} choose={choose}/></>:<div className="hn-zoom">
      <CenterCard s={sites[0]} date={date} choose={()=>go("sites")}/>
      <div className="hn-panel hn-detail"><div className="hn-split"><h2>{sites[0].name}</h2><button className="hn-link" onClick={()=>go("sites")}>Gestisci sede <Icon name="arrow"/></button></div>
        <p>{scope[0]?.address} · {sites[0].city}</p>
        {sites[0].courts?.map((c,i)=><div key={i} className="hn-split hn-pitch"><div><h3>{c.name}</h3><small>{c.indoor?"Coperto":"Scoperto"} · {c.sports.join(", ")}</small></div>
          <a className="hn-link" href={agenda(sites[0].id,date)}>{sites[0].first.find(f=>f.field===c.name)?.start?"Libero alle "+sites[0].first.find(f=>f.field===c.name).start:"Vedi orari"} <Icon name="chevronRight" size={16}/></a></div>)}
      </div>
    </div>}
    <div className="hn-lower">
      <section className="hn-panel hn-list">
        <SectionTitle title="Agenda del periodo" action="Vedi tutte" onClick={()=>go("book")}/>
        <SlotList rows={slots.slice(0,5)} compact/>
      </section>
      <section className="hn-panel hn-shortcuts">
        <h2>Gestione rapida</h2>
        {actions.map(([key,icon,title,subtitle])=><button key={key} onClick={()=>go(key)}>
          <i className={"hn-tone-"+key}><Icon name={icon} size={20}/></i>
          <span><b>{title}</b><small>{subtitle}</small></span><Icon name="chevronRight" size={16}/>
        </button>)}
      </section>
    </div>
  </>;
}

export default function Portfolio({uid,request,items,practice=false,open,save,reset,busy,Campaigns,notice,error:parentError,retry}){
  const storage="tap-network:"+(practice?"demo:":"office:")+uid;
  const [initial]=useState(()=>start(storage,practice)),opsChanged=useRef(false);
  const [page,show]=useState(initial.page),[menu,toggle]=useState(false),[create,booking]=useState(false);
  const [date,setDate]=useState(initial.date),[days,setDays]=useState(initial.days),[site,setSite]=useState(initial.site);
  const [data,setData]=useState(null),[error,setError]=useState(""),[version,update]=useState(0);
  const managed=(items||[]).filter(s=>["owner","manager","admin"].includes(s.role));
  const ids=managed.map(s=>s.id+":"+s.revision).sort().join(",");
  const feature=practice&&toolFor(page),lab=!!feature;
  const today=todayInRome(),single=page==="energy"||page==="access"||page==="bgt"||page==="planning",span=lab?7:single?1:days;
  const timeKey=[date,span,ids,version,lab].join("/");
  const current=data?.key===timeKey?data:null;
  const available=current?.sites||[];
  const valid=managed.some(s=>s.id===site)&&(!current||available.some(s=>s.id===site))?site:"";
  const sites=available.filter(s=>!valid||s.id===valid);
  const scope=managed.filter(m=>sites.some(s=>s.id===m.id));
  const daily=datesFor(sites,date,span);
  const org=practice?managed[0]?.networkName||"Demo privata":"I miei centri";
  const title=feature?feature[3]:practice&&page==="energy"?"Domotica":sections.find(([key])=>page===key)[2];
  const exit=practice?"/area?vista=centri":"/area?vista=centri&pannello=elenco";
  useEffect(()=>{
    if(!ids)return;
    const ctrl=new AbortController();setError("");
    request(uid,{type:"portfolio",practice,days:span,date,...(lab?{regia:true}:{})},ctrl.signal).then(result=>{
      if(!ctrl.signal.aborted)setData({...result,key:timeKey});
    }).catch(e=>{if(!ctrl.signal.aborted){setData(null);setError(e.message)}});
    return ()=>ctrl.abort();
  },[uid,practice,date,span,ids,request,timeKey,lab]);
  useEffect(()=>{
    if(!items?.length)return;
    try{sessionStorage.setItem(storage,JSON.stringify({day:today,date,days,site:valid}))}catch{}
  },[storage,valid,days,date,today,items]);
  useEffect(()=>{
    function navigate(){
      const key=location.hash.slice(1);
      show(sections.some(([k])=>k===key)||practice&&toolFor(key)?key:"home");toggle(false);booking(false);
    }
    function esc(e){if(e.key==="Escape")toggle(false)}
    window.addEventListener("hashchange",navigate);
    window.addEventListener("keydown",esc);
    return ()=>{window.removeEventListener("hashchange",navigate);window.removeEventListener("keydown",esc)};
  },[practice]);
  useEffect(()=>{document.title=title+" · Tap&Play"},[title]);
  useEffect(()=>{
    if(page!=="bgt"&&page!=="planning"&&opsChanged.current){opsChanged.current=false;refresh();retry?.()}
  },[page]);
  function go(key){
    show(key);toggle(false);booking(false);
    const url=new URL(location.href);
    url.hash=key==="home"?"":key;
    if(url.href!==location.href)history.pushState(null,"",url);
    window.scrollTo(0,0);
  }
  function choose(id){setSite(id);go("home")}
  function refresh(){setError("");update(n=>n+1)}
  const dialogItems=available.filter(s=>!valid||s.id===valid);
  const tab=([key,icon,text])=><button key={key} aria-current={page===key?"page":undefined} onClick={()=>go(key)}><Icon name={icon} size={19}/><span>{practice&&key==="energy"?"Domotica":text}</span></button>;
  const reason=parentError||error;
  return <div className="hn">
    {menu&&<button className="hn-curtain" aria-label="Chiudi menu laterale" onClick={()=>toggle(false)}/>}
    <aside className={"hn-nav"+(menu?" hn-open":"")} aria-label="Navigazione multicentro">
      <div className="hn-brand"><a href={exit}><img alt="" src="/portale/simbolo.svg" width="32"/>Tap&amp;Play</a>
        <button aria-label="Chiudi menu" onClick={()=>toggle(false)}><Icon name="close"/></button></div>
      <nav aria-label="Gestione"><small>Gestione</small>{tab(sections[0])}{practice&&tools.slice(0,2).map(tab)}{sections.slice(1,4).map(tab)}
        <small>Attività</small>{sections.slice(4,7).map(tab)}<div className="hn-div"/>{sections.slice(7).map(tab)}
      </nav>
      <div className="hn-foot">{practice?<div className="hn-private"><Icon name="lock" size={17}/><div><strong>Demo privata</strong><small>Solo dati di prova. Nessun addebito o invio reale.</small></div></div>:<a href="/area?vista=centri&pannello=avvisi"><Icon name="bell"/>Centro notifiche</a>}
        <a href={exit}><Icon name="exit"/>{practice?"Esci dalla demo":"Elenco e amministrazione"}</a>
      </div>
    </aside>
    <div className="hn-body">
      <header className="hn-top"><div className="hn-inner hn-split">
        <div className="hn-org">
          <button className="hn-mobile" aria-label="Apri menu" aria-expanded={menu} onClick={()=>toggle(!menu)}><Icon name="menu" size={23}/></button>
          <span className="hn-monogram">{practice?initials(org.split(" · ")[0])||"D":"TP"}</span>
          <strong>{org.split(" · ")[0]}{org.includes(" · ")&&<span> · {org.split(" · ").slice(1).join(" · ")}</span>}</strong>
          {practice&&<small className="hn-badge"><Icon name="lock" size={13}/>Demo privata</small>}
        </div>
        <div className="hn-topActions">
          <label className="hn-choice"><Icon name="building" size={17}/><select aria-label="Sede" value={valid} onChange={e=>setSite(e.target.value)}>
            {!lab&&<option value="">Tutte le sedi</option>}{managed.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select><Icon name="chevronDown" size={15}/></label>
          <button aria-label="Aggiorna dati" title="Aggiorna dati" onClick={()=>retry?retry():refresh()} className="hn-icon"><Icon name="refresh" size={18}/></button>
          <div className="hn-avatar" aria-label="Profilo direzione"><Icon name="user" size={19}/></div>
        </div>
      </div></header>
      <main className="hn-inner">
        <div className="hn-heading"><h1>{title}</h1>
          {page!=="sites"&&page!=="planning"&&<DateBar date={date} today={today} setDate={setDate} days={days} setDays={setDays} single={single||lab}/>}
          {(page==="book"||page==="bgt")&&<button className="hn-btn" onClick={()=>go("planning")}><Icon name="download" size={17}/>Importa PDF o Excel</button>}
          {(page==="book"||page==="home")&&<button className="hn-btn hn-main" disabled={!dialogItems.length} onClick={()=>booking(true)}><Icon name="plus" size={18}/>Nuova prenotazione</button>}
          {page==="sites"&&!practice&&<a href={exit} className="hn-btn">Amministrazione <Icon name="arrow" size={17}/></a>}
        </div>
        {notice&&<p role="status" className="hn-notice">{notice}</p>}
        {reason?<div className="hn-panel hn-empty" role="alert">{reason}<button className="hn-btn" onClick={parentError?retry:refresh}>Riprova</button></div>:
        items&&!managed.length?<p className="hn-panel hn-empty">Non ci sono sedi da gestire.</p>:
        !current?<div className="hn-loading" role="status"><span>Carico le sedi…</span><i/><i/><i/></div>:
        !sites.length?<p className="hn-panel hn-empty">Nessuna sede disponibile.</p>:<>
          {practice&&page==="home"&&<section className="hn-regia-preview">
            <div><small>DEMO PRIVATA · 10 FUNZIONI</small><h2>Regia della serata</h2>
              <p>Prova un imprevisto, esplora gli impianti e prepara il dopo gara.</p>
            </div>
            <div><button className="hn-btn" onClick={()=>go("regia")}><Icon name="bolt"/>Apri regia</button>
              <button className="hn-btn" onClick={()=>go("mappa")}><Icon name="map"/>Piantina 3D</button></div>
          </section>}
          {lab&&<Regia key={date} tab={page} sites={available} selected={valid} select={setSite} {...{date,go,uid,Icon}}/>}
          {(page==="home"||page==="reports")&&<Metrics sites={sites} daily={daily} go={go}/>}
          {page==="home"&&<Overview {...{sites,scope,go,date,choose,practice}}/>}
          {page==="book"&&<Bookings key={[date,valid,span].join("/")} {...{sites,daily,date}}/>}
          {page==="reports"&&<Reports sites={sites} daily={daily} from={current.from} until={current.until}/>}
          {page==="food"&&<div className="hn-panel hn-highlights"><div>Comande aperte<strong>{region(sites,"orders")}</strong></div><div>Comande saldate<strong>{region(sites,"served")}</strong></div><div>Valore comande<strong>{eur(region(sites,"foodTotal"))}</strong></div></div>}
          {page==="promo"&&<div className="hn-panel hn-highlights"><div>Offerte attive<strong>{region(sites,"offers")}</strong></div><div>Inviti abituali<strong>{plural(scope.filter(s=>s.campaigns?.regular).length,"sede","sedi")}</strong></div><div>Inviti inattivi<strong>{plural(scope.filter(s=>s.campaigns?.inactive).length,"sede","sedi")}</strong></div></div>}
          {["sites","access","promo","food"].includes(page)&&<Details area={page} {...{scope,sites,date,open,save,practice,Campaigns,reset,busy}}/>}
          {(page==="bgt"||page==="planning")&&<Operations key={page} planning={page==="planning"} {...{sites,uid,request,practice,date,Icon}} changed={()=>{opsChanged.current=true}}/>}
          {single&&page!=="bgt"&&page!=="planning"&&<Impianti key={page} sites={sites} uid={uid} request={request} practice={practice} items={scope} date={date} mode={page} Icon={Icon}/>}
          {practice&&<p className="hn-disclaimer"><Icon name="shield" size={15}/>Demo riservata alla Direzione. Usa solo dati di fantasia. Nessun pagamento, messaggio o comando a dispositivi reali.</p>}
        </>}
      </main>
    </div>
    <nav className="hn-dock" aria-label="Scorciatoie">
      {[0,1,2,3].map((n,i)=>{const quick=practice&&i===3;const [key,icon]=quick?tools[0]:sections[n];return <button key={key} aria-current={quick?lab?"page":undefined:page===key?"page":undefined} onClick={()=>go(key)}><Icon name={icon} size={20}/>{quick?"Regia":["Home","Prenotazioni","Impianti","Accessi"][i]}</button>})}
      <button aria-expanded={menu} aria-current={sections.slice(4).some(([k])=>k===page)?"page":undefined} onClick={()=>toggle(!menu)}><Icon name="menu" size={20}/>Altro</button>
    </nav>
    {create&&<NewBooking sites={dialogItems} date={date} practice={practice} close={()=>booking(false)}/>}
  </div>;
}
