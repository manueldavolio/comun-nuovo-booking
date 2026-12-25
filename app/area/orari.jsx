"use client";

import {normalizeSchedule} from "../../public/centri/schedule.mjs";

const days=["Lunedì","Martedì","Mercoledì","Giovedì","Venerdì","Sabato","Domenica"];
const hours=Array.from({length:49},(_,i)=>String(Math.floor(i/2)).padStart(2,"0")+(i%2?":30":":00"));
const print=d=>d.split("-").reverse().join("/");
const replace=(list,i,value)=>list.map((x,j)=>i===j?value:x);
const regular=()=>[{start:"09:00",end:"23:00"}];
export function initialCalendar(item){
  return {schedule:normalizeSchedule(item?.schedule),closures:[],removeClosures:[]};
}
export function calendarPayload(data){
  const schedule=normalizeSchedule(data.schedule);
  return {...data,schedule,closures:data.closures.map(({from,until,reason})=>{
    if(!from||until&&until<from)throw Error("Controlla le date delle chiusure.");
    return {from,until:until||from,reason:reason.trim()};
  })};
}
function Time({value,list,label,change}){
  return <select value={value} aria-label={label} onChange={e=>change(e.target.value)}>
    {list.map(t=><option key={t} value={t}>{t}</option>)}
  </select>;
}
function split(row){
  const start=hours.indexOf(row.start),end=hours.indexOf(row.end);
  const mid=start<24&&end>30?26:Math.floor((start+end)/2);
  return [{start:row.start,end:hours[mid-1]},{start:hours[mid+1],end:row.end}];
}
export default function Calendar({item,value,change}){
  const {schedule,closures,removeClosures}=value;
  const set=patch=>change({...value,...patch});
  const updateDay=(i,rows)=>set({schedule:replace(schedule,i,rows)});
  const today=item?.today||new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Rome"});
  const existing=item?.closures||[];
  const enabled=schedule.filter(w=>w.length).length;
  return <div className="tc-hours tc-stack">
    <div><h3>Orari settimanali</h3>
      <p>Valgono per tutti i campi, nell’ora italiana. Puoi dividere la giornata in due fasce o chiudere un giorno fisso.</p></div>
    <div className="tc-week">
      {days.map((day,i)=>{
        const windows=schedule[i];
        const active=windows.length>0;
        return <div key={day} className="tc-week-day">
          <div className="tc-spread">
            <strong>{day}</strong>
            <button type="button" className="tc-open" role="switch" aria-checked={active} aria-label={day+" aperto"} onClick={()=>updateDay(i,active?[]:regular())}>
              {active?"Aperto":"Chiuso"}<span/>
            </button>
          </div>
          {windows.map((w,j)=>{
            const patch=updates=>updateDay(i,replace(windows,j,{...w,...updates}));
            const label=day+" · fascia "+(j+1);
            return <div key={j} className="tc-shift">
              <Time label={label+" · apertura"} value={w.start} list={hours.slice(0,-1)} change={start=>patch({start})}/>
              <span>–</span>
              <Time label={label+" · chiusura"} value={w.end} list={hours.slice(1)} change={end=>patch({end})}/>
              {windows.length===2?<button type="button" className="tc-link tc-red" aria-label={label+" · elimina"} onClick={()=>updateDay(i,[windows[1-j]])}>Rimuovi</button>
                :<button type="button" className="tc-link" aria-label={day+" · aggiungi seconda fascia"} onClick={()=>updateDay(i,split(w))}
                  disabled={hours.indexOf(w.end)-hours.indexOf(w.start)<6}>+ Fascia</button>}
            </div>;
          })}
          {i===0&&active&&<div className="tc-row">
            <button type="button" className="tc-link" onClick={()=>set({schedule:schedule.map((w,j)=>j<5?windows:w)})}>Copia fino a venerdì</button>
            <button type="button" className="tc-link" onClick={()=>set({schedule:days.map(()=>windows)})}>Copia su tutti</button>
          </div>}
        </div>;
      })}
    </div>
    {!enabled&&<p role="alert">Prevedi almeno un giorno aperto. Per una pausa usa le chiusure qui sotto.</p>}
    <div><h3>Chiusure straordinarie</h3>
      <p>Chiudi tutti i campi per un solo giorno o per un periodo, estremi inclusi. Gli impegni già registrati restano in agenda.</p></div>
    {existing.map(row=>{
      const removed=removeClosures.includes(row.id);
      return <div key={row.id} className="tc-spread tc-period">
        <div><strong>{print(row.from)}{row.until!==row.from&&" – "+print(row.until)}</strong>
          <p>{removed?"Revoca in attesa di salvataggio":row.reason}</p></div>
        <button type="button" className={"tc-link"+(removed?"":" tc-red")} onClick={()=>set({removeClosures:removed?removeClosures.filter(id=>id!==row.id):[...removeClosures,row.id]})}>{removed?"Ripristina":"Revoca"}</button>
      </div>;
    })}
    {closures.map((row,i)=>{
      const edit=patch=>set({closures:replace(closures,i,{...row,...patch})});
      return <div className="tc-field tc-stack" key={i}>
        <div className="tc-spread"><strong>Chiusura {i+1}</strong>
          <button type="button" className="tc-link tc-red" onClick={()=>set({closures:closures.filter((_,j)=>j!==i)})}>Rimuovi</button></div>
        <label>Dal giorno<input type="date" required min={today} value={row.from} onChange={e=>edit({from:e.target.value})}/></label>
        <label>Fino al giorno (lascia vuoto per un solo giorno)<input type="date" min={row.from||today} value={row.until} onChange={e=>edit({until:e.target.value})}/></label>
        <label>Motivo visibile ai clienti (facoltativo)<input placeholder="Es. Manutenzione" maxLength={100} value={row.reason} onChange={e=>edit({reason:e.target.value})}/></label>
      </div>;
    })}
    <button type="button" className="tc-button tc-secondary" onClick={()=>set({closures:[...closures,{from:"",until:"",reason:""}]})}>+ Aggiungi chiusura</button>
  </div>;
}
