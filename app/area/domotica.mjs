// Local, deterministic rehearsal. Accepts a practice plan, never addresses or device IDs.
export const services=["heating","access","lighting"];
export const title={lighting:"Luci",heating:"Riscaldamento",access:"Accesso",booking:"Campo"};
export const icon={lighting:"bulb",heating:"heat",access:"lock",booking:"calendar"};
export const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
export const time=t=>String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
export const duration=n=>n<60?n+" min":Math.floor(n/60)+" h"+(n%60?" "+n%60+" min":"");
export const at=(bands,t)=>bands.some(w=>w.start<=t&&w.end>t);
const total=bands=>bands.reduce((a,b)=>a+b.end-b.start,0);
const period=x=>({start:minutes(x.start),end:minutes(x.end)});
const between=(a,b)=>a.start>=b.start&&a.end<=b.end;
const overlaps=(a,b)=>a.start<b.end&&a.end>b.start;
export function union(rows){
  const out=[];
  for(const {start,end} of [...rows].sort((a,b)=>a.start-b.start)){
    if(end<=start)continue;
    const prev=out.at(-1);
    if(prev&&prev.end>=start)prev.end=Math.max(prev.end,end);
    else out.push({start,end});
  }
  return out;
}
export function consolidate(rows){
  const result={booking:union(rows)};
  for(const k of services)result[k]=union(rows.flatMap(r=>r.windows.filter(w=>w.service===k)));
  return result;
}
function proposal(court,others,start,end){
  const range={start,end};
  const opening=court.openings.find(w=>between(range,w));
  if(!opening||start>=end||others.some(b=>overlaps(b,range)))return null;
  const windows=court.keys.map(service=>({
    service,start:Math.max(opening.start,start-court.margins[service].before),
    end:Math.min(opening.end,end+court.margins[service].after)
  }));
  return {...range,windows,extra:true};
}
export function demoCourts(results,items){
  return results.flatMap(({data},index)=>{
    if(!data?.simulation||data.practice!==true||!items[index])return [];
    return data.fields.map(field=>{
      const sessions=(field.sessions||[]).map(b=>({...period(b),windows:b.windows.map(w=>({...period(w),service:w.service}))}));
      const court={id:items[index].id+"-"+field.number,scope:items[index].id,field,report:data,
        sessions,keys:services.filter(k=>field.indoor||k!=="heating"),margins:data.margins,
        openings:data.closed?[]:(field.openings||[]).map(period)};
      // Offer a repeatable example without inserting a booking. Prefer 21–22.
      let example=null;
      if(!field.review&&!sessions.some(b=>b.start===1260)){
        for(let i=0;i<48&&!example;i++){
          const start=(1260-i*30+1440)%1440;
          example=proposal(court,sessions,start,start+60);
        }
      }
      court.schedule=consolidate(sessions);
      court.options=example?[example,...sessions]:sessions;
      court.preferred=court.options.find(b=>b.start===1260)||sessions[0]||example;
      return court;
    });
  });
}
export function variants(court,focus){
  const others=court.sessions.filter(b=>b!==focus);
  const next=others.find(b=>b.start===focus.end);
  const following=next||proposal(court,court.sessions,focus.end,focus.end+60);
  const delayed=proposal(court,others,focus.start+30,focus.end+30);
  return {others,following,delayed};
}
const first=b=>Math.min(b.start,...b.windows.map(w=>w.start));
const last=b=>Math.max(b.end,...b.windows.map(w=>w.end));
const labels={
  heating:["Parte il riscaldamento","Riscaldamento spento"],
  access:["Ingresso abilitato","Accesso scaduto"],
  lighting:["Luci accese","Luci spente"],
  booking:["Inizia la partita","Finisce la partita"]
};
export function rehearse(court,focus,scenario){
  const {others,following,delayed}=variants(court,focus);
  const active=scenario==="delay"&&delayed?delayed:focus;
  const pair=scenario==="pair"?following:null;
  const rows=scenario==="cancel"?[...others]:[...others,active];
  if(pair?.extra)rows.push(pair);
  const slots=consolidate(rows);
  const start=Math.max(0,Math.min(first(focus),first(active))-5);
  const end=Math.min(1440,Math.max(last(focus),last(active),pair?last(pair):0)+5);
  const changes=new Map();
  function add(t,key,label){
    if(t<start||t>end)return;
    const group=changes.get(t)||[];
    group.push({key,label});changes.set(t,group);
  }
  if(scenario==="cancel"){
    add(start,"booking","Prenotazione annullata");
    add(focus.start,"booking",at(slots.booking,focus.start)?"Altra attività in corso":"Orario liberato");
  }else if(scenario==="delay")add(start,"booking","Partita spostata alle "+time(active.start));
  for(const key of [...court.keys,"booking"]){
    for(const w of slots[key]){
      if(w.start<end)add(w.start,key,labels[key][0]);
      if(w.end>start)add(w.end,key,labels[key][1]);
    }
  }
  if(scenario!=="cancel"&&at(slots.booking,active.end))add(active.end,"booking","Cambio turno senza interruzione");
  if(scenario!=="cancel"&&active.start>0&&at(slots.booking,active.start-1))add(active.start,"booking","Cambio turno senza interruzione");
  if(!changes.has(start))add(start,"booking","Prima della partita");
  if(!changes.has(end))add(end,"booking","Fine simulazione");
  const events=[...changes.entries()].sort(([a],[b])=>a-b).map(([t,list])=>({t,list}));
  return {slots,events,start,end,active,pair,scenario,keys:court.keys,lightMinutes:total(slots.lighting),heatMinutes:total(slots.heating)};
}
export function readout(model,t,overrides={},fault=false){
  const expected=Object.fromEntries([...model.keys,"booking"].map(k=>[k,at(model.slots[k],t)]));
  const failed=fault&&expected.lighting;
  const state={...expected};
  for(const k of ["lighting","heating"]){
    if(model.keys.includes(k)&&typeof overrides[k]==="boolean")state[k]=overrides[k];
  }
  if(failed)state.lighting=false;
  // Illustrative temperature scale only. No sensor data, no setpoint.
  const heat=model.slots.heating.find(w=>w.start<=t&&w.end>t);
  const previous=model.slots.heating.filter(w=>w.end<=t).at(-1);
  const rise=m=>Math.min(3,m/15);
  const residual=previous?Math.max(0,rise(previous.end-previous.start)-(t-previous.end)/25):0;
  const temperature=model.keys.includes("heating")?Math.round((16+Math.min(3,residual+(heat?rise(t-heat.start):0)))*10)/10:null;
  return {expected,state,failed,temperature};
}

// A read-only trace to compare with the installer's simulator. No transport,
// network targets, access credentials or writes. A missing reply means unknown.
export function dryRun(court,model,now,overrides={},fault=false){
  if(court.report.practice!==true||court.report.simulation!==true||
    !Number.isInteger(now)||now<model.start||now>model.end)return null;
  const rows=[];
  const point=readout(model,now,overrides,fault);
  const append=(key,t,requested,source,missing=false)=>{
    rows.push({time:time(t),service:key,source,requested,
      observed:missing?null:requested,status:missing?"no_feedback":"simulated"});
  };
  for(const key of model.keys){
    const periods=model.slots[key];
    if(at(periods,model.start))append(key,model.start,true,"initial");
    for(const {start,end} of periods){
      if(start>model.start&&start<=now)append(key,start,true,"schedule");
      if(end>model.start&&end<=now)append(key,end,false,"schedule");
    }
    if(key==="lighting"&&point.failed){
      const last=rows.at(-1);
      if(last?.service===key&&last.time===time(now)&&last.requested)rows.pop();
      append(key,now,true,"schedule",true);
    }else if(point.state[key]!==point.expected[key])append(key,now,point.state[key],"manual");
  }
  const plan=Object.fromEntries(model.keys.map(key=>[key,model.slots[key].map(w=>({start:time(w.start),end:time(w.end)}))]));
  return {format:"tapplay.facilities.rehearsal",version:1,simulation:true,actuationEnabled:false,
    date:court.report.date,timezone:"Europe/Rome",asOf:time(now),scenario:model.scenario,
    plan,trace:rows.sort((a,b)=>a.time.localeCompare(b.time))};
}
