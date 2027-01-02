// Isolated practice sandbox. Timestamps are minutes in the site's local day.
// Monetary inputs are euros, allocation scores are compared in cents.
const sum=(list,fn)=>list.reduce((v,r,i)=>v+fn(r,i),0);
const overlap=(a,b)=>a.start<b.end&&a.end>b.start;
const amount=v=>Math.round(Number(v)*100)/100;
export const nextDay=(date,i)=>new Date(Date.parse(date)+86400000*i).toISOString().slice(0,10);
export const hm=t=>String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
export const dates=date=>Array.from({length:7},(_,i)=>nextDay(date,i));
const windows=(field,date)=>field.windows?field.windows[date]||[]:[[540,1380]];
const open=(f,d,s,e)=>s>=0&&e>s&&e<=1440&&windows(f,d).some(([a,b])=>s>=a&&e<=b);
const permitted=(f,r)=>!r.fieldId||f.id===r.fieldId;
const uses=(fields,f,id)=>f.id===id||f.links?.includes(id)||fields.find(x=>x.id===id)?.links?.includes(f.id);
const byStart=(a,b)=>a.start-b.start;
export const criteria=[
  ["revenue","Incasso","Prima il valore delle richieste, poi il numero di gruppi."],
  ["teams","Più gruppi","Prima il numero di gruppi, poi il rispetto degli orari richiesti."],
  ["compact","Meno buchi","A parità di gruppi riduce il tempo libero fra due turni."],
  ["energy","Risparmio","A parità di gruppi riduce i kWh per luci e riscaldamento."]
];
const metrics={revenue:["revenue","teams","delay","gap","energy"],teams:["teams","delay","revenue","gap","energy"],compact:["teams","gap","delay","revenue","energy"],energy:["teams","energy","delay","gap","revenue"]};
const ranks=(x,y,k)=>{
  if(!y)return true;
  for(const key of metrics[k]){
    if(x[key]!==y[key])return ["teams","revenue"].includes(key)?x[key]>y[key]:x[key]<y[key];
  }
  return false;
};
const empty=()=>({lines:[],teams:0,revenue:0,gap:0,energy:0,delay:0});
function add(a,b){
  return {lines:[...a.lines,...b.lines],teams:a.teams+b.teams,revenue:a.revenue+b.revenue,
    gap:a.gap+b.gap,energy:a.energy+b.energy,delay:a.delay+b.delay};
}
export const defaults={lights:3,heat:9,lead:30,trialLead:15,unit:0.26,fixed:250,staff:12,delta:5,loss:0,sunday:0,investment:45000,more:5,weeks:36};
function union(rows){
  const merged=[];
  for(const r of rows.slice().sort(byStart)){
    const last=merged.at(-1);
    if(last&&r.start<=last.end)last.end=Math.max(last.end,r.end);
    else merged.push({start:r.start,end:r.end});
  }
  return merged;
}
const duration=rows=>sum(rows,r=>r.end-r.start);
function usage(rows,field,setup=defaults,lead=setup.lead){
  const shifts=union(rows.filter(e=>!e.block));
  const lit=sum(shifts,r=>Math.max(0,r.end-Math.max(r.start,1020)));
  const heated=field.indoor?duration(union(shifts.map(r=>({...r,start:Math.max(0,r.start-lead)})))):0;
  return (lit*setup.lights+heated*setup.heat)/60;
}
function gaps(rows,field,date){
  const occupied=union(rows);
  return sum(windows(field,date),([a,b])=>{
    const inBand=occupied.filter(r=>r.end>a&&r.start<b);
    return sum(inBand,(r,i)=>i?r.start-inBand[i-1].end:0);
  });
}
function score(lines,fixed,field,date,costs){
  const merged=[...fixed,...lines];
  return {lines:[...lines],teams:lines.length,revenue:sum(lines,l=>Math.round(l.price*100)),delay:sum(lines,l=>l.delay),
    gap:gaps(merged,field,date),energy:Math.round(usage(merged,field,costs)*1000)};
}
function options(r,f,fixed,min){
  if(!permitted(f,r)||!f.sports.includes(r.sport))return [];
  const found=[];
  for(let delta=-r.flex;delta<=r.flex;delta+=30){
    const start=r.start+delta,end=start+r.duration;
    if(start>=min&&open(f,r.date,start,end)&&!fixed.some(x=>overlap(x,{start,end})))
      found.push({...r,start,end,fieldId:f.id,delay:Math.abs(delta)});
  }
  return found.sort((a,b)=>a.delay-b.delay);
}
export function sampleRequests(fields,date){
  if(!fields.length)return [];
  const field=fields[0],base=field.rate||60;
  const make=(id,name,start,duration,factor,flex=0)=>({id,name,sport:field.sports[0],fieldId:field.id,date:nextDay(date,2),
    start,duration,flex,price:amount(base*factor)});
  return [make(1,"Academy Blu",1080,120,2.4),make(2,"Real Stella",1080,60,1),
    make(3,"Oratorio Verde",1140,60,1),make(4,"Sporting",1230,60,1.1,60)];
}
export function validRequests(list,fields,date){
  const days=dates(date);
  return list.length>0&&list.length<=6&&new Set(list.map(r=>r.id)).size===list.length&&list.every(r=>
    r.name.trim()&&days.includes(r.date)&&Number.isInteger(r.start)&&r.start>=0&&r.start+r.duration<=1440&&
    [60,90,120].includes(r.duration)&&[0,30,60].includes(r.flex)&&r.price!==""&&Number.isFinite(+r.price)&&
    +r.price>=0&&+r.price<=5000&&fields.some(f=>permitted(f,r)&&f.sports.includes(r.sport)));
}
// Preserve placements on shared playing surfaces until all related fields are processed.
function bucket(map,mask,pending){
  const signature=mask+"|"+JSON.stringify(pending.map(r=>[r.fieldId,r.start,r.end]));
  if(!map.has(signature))map.set(signature,{mask,pending,best:{}});
  return map.get(signature).best;
}
// Exact weekly optimisation. Enumerate at most 6^6 alternatives per field/day.
// Combine disjoint request masks so one flexible team can never occupy two fields.
export function allocate(list,fields,week,date,minute=0,costs=defaults){
  if(!validRequests(list,fields,date))return null;
  const keys=criteria.map(([k])=>k);
  const plans=Object.fromEntries(keys.map(k=>[k,empty()]));
  const possible=new Set();
  for(const day of dates(date)){
    const rows=list.filter(r=>r.date===day);
    if(!rows.length)continue;
    let combined=new Map();
    for(const k of keys)bucket(combined,0,[])[k]=empty();
    for(const [index,f] of fields.entries()){
      const blocked=week.filter(e=>e.date===day&&uses(fields,f,e.fieldId));
      const fixed=blocked.filter(e=>e.fieldId===f.id);
      const opts=rows.map(r=>options(r,f,blocked,day===date?minute:0));
      const shared=fields.some(other=>other.id!==f.id&&uses(fields,other,f.id));
      const later=fields.slice(index+1);
      const optionsByMask=new Map(),placed=[];
      function walk(n,mask){
        if(n===rows.length){
          const value=score(placed,fixed,f,day,costs);
          const best=bucket(optionsByMask,mask,shared?value.lines:[]);
          for(const k of keys)if(ranks(value,best[k],k))best[k]=value;
          return;
        }
        walk(n+1,mask);
        for(const candidate of opts[n]){
          if(placed.some(x=>overlap(x,candidate)))continue;
          possible.add(candidate.id);
          placed.push(candidate);walk(n+1,mask|(1<<n));placed.pop();
        }
      }
      walk(0,0);
      const merged=new Map();
      for(const prev of combined.values())for(const unit of optionsByMask.values()){
        if(prev.mask&unit.mask)continue;
        if(prev.pending.some(a=>uses(fields,f,a.fieldId)&&unit.pending.some(b=>overlap(a,b))))continue;
        const pending=[...prev.pending,...unit.pending].filter(r=>later.some(g=>uses(fields,g,r.fieldId)));
        const best=bucket(merged,prev.mask|unit.mask,pending);
        for(const k of keys){
          const v=add(prev.best[k],unit.best[k]);
          if(ranks(v,best[k],k))best[k]=v;
        }
      }
      combined=merged;
    }
    for(const k of keys){
      let best;
      for(const row of combined.values())if(ranks(row.best[k],best,k))best=row.best[k];
      plans[k]=add(plans[k],best);
    }
  }
  for(const plan of Object.values(plans)){
    plan.lines.sort((a,b)=>a.date.localeCompare(b.date)||byStart(a,b));
    plan.excluded=list.filter(r=>!plan.lines.some(l=>l.id===r.id)).map(r=>({...r,conflict:possible.has(r.id)}));
    plan.energy/=1000;plan.revenue/=100;
  }
  return plans;
}
export function booking(line,id){
  return {id,title:line.name.trim(),fieldId:line.fieldId,date:line.date,start:line.start,end:line.end,sport:line.sport,
    price:amount(line.price),paid:0,people:line.sport==="Calcio a 7"?14:10,room:"",bgt:false,flex:false,block:false};
}
// Keep the assigned field and weekday throughout the season. Recheck each date
// against openings, the full agenda, local holds and other proposed activities.
export function season(lines,weeks,fields,busy,date,minute=0){
  const accepted=[],exceptions=[];
  const days=new Map();
  for(const entry of busy){
    if(!days.has(entry.date))days.set(entry.date,[]);
    days.get(entry.date).push(entry);
  }
  for(let n=0;n<weeks;n++)for(const r of lines){
    const occurrence=nextDay(r.date,n*7),f=fields.find(field=>field.id===r.fieldId);
    const item=booking({...r,date:occurrence},"p-week-"+occurrence+"-"+r.id);
    const existing=days.get(occurrence)||[];
    const reason=!f?.sports.includes(r.sport)||!open(f,occurrence,r.start,r.end)?"fuori orario o chiuso":
      occurrence<date||occurrence===date&&r.start<minute?"orario trascorso":
      existing.some(e=>uses(fields,f,e.fieldId)&&overlap(item,e))?"campo occupato":"";
    if(reason)exceptions.push({...item,reason});
    else{
      accepted.push(item);
      days.set(occurrence,[...existing,item]);
    }
  }
  return {accepted,exceptions,total:amount(sum(accepted,e=>e.price))};
}

export function exchangeChoices(fields,events,date,minute=0){
  return events.flatMap(row=>{
    if(!row.flex||row.bgt||row.block||row.start<minute||row.date!==date||row.end<=row.start)return [];
    const f=fields.find(x=>x.id===row.fieldId);
    if(!f?.sports.includes(row.sport)||!open(f,date,row.start,row.end))return [];
    const occupied=events.filter(e=>e.date===date&&uses(fields,f,e.fieldId)&&e.id!==row.id);
    if(occupied.some(e=>overlap(e,row)))return [];
    const span=row.end-row.start;
    return [-span,span].flatMap(d=>{
      const start=row.start+d,end=start+span;
      if(start<minute||!open(f,date,start,end)||occupied.some(e=>overlap(e,{start,end})))return [];
      return [{id:row.id,title:row.title,sport:row.sport,date,fieldId:row.fieldId,start,end,from:row.start,until:row.end,
        key:JSON.stringify([row.id,row.title,row.sport,row.fieldId,date,row.start,row.end,start,row.price])}];
    });
  });
}
// Recalculate both slots, the field and the details accepted by each team at commit.
export function exchange({key,first,second,name,price},fields,events,date,minute){
  if(first!==true||second!==true||!name?.trim()||price===""||!Number.isFinite(+price)||price<0||price>5000)return null;
  const opt=exchangeChoices(fields,events,date,minute).find(o=>o.key===key);
  if(!opt||name.trim().toLowerCase()===opt.title.trim().toLowerCase())return null;
  const {start,end,fieldId,id}=opt;
  const guest=booking({...opt,name,price,start:opt.from,end:opt.until},"p-swap-"+date+"-"+id);
  if(events.some(e=>e.id===guest.id))return null;
  return {extra:guest,move:{start,end,fieldId},id};
}
export function capacitySunday(fields,week,date,minute=0){
  const day=dates(date).find(d=>new Date(d+"T12:00Z").getUTCDay()===0);
  const taken=week.filter(e=>e.date===day);
  return fields.map(f=>{
    let count=0;
    for(const [a,b] of windows(f,day)){
      let t=Math.max(a,day===date?minute:0);
      const busy=union(taken.filter(e=>uses(fields,f,e.fieldId)&&e.end>a&&e.start<b));
      for(const row of [...busy,{start:b,end:b}]){
        const n=Math.floor(Math.max(0,row.start-t)/60);
        count+=n;
        if(n)taken.push({start:t,end:t+60*n,fieldId:f.id});
        t=Math.max(t,row.end);
      }
    }
    return {field:f.id,hours:count};
  });
}
export function forecast(fields,week,date,costs,minute=0){
  const c={...defaults,...costs};
  const sunday=capacitySunday(fields,week,date,minute);
  const usable=week.filter(e=>!e.block&&e.end>e.start);
  const daily=dates(date).map(day=>{
    const rows=usable.filter(e=>e.date===day);
    const hours=duration(rows)/60;
    const nightHours=sum(rows,e=>!e.bgt?Math.max(0,e.end-Math.max(1080,e.start)):0)/60;
    const revenue=sum(rows,e=>e.price);
    const dynamic=sum(rows,e=>{
      if(e.bgt||e.end<=1080)return e.price;
      const share=(e.end-Math.max(1080,e.start))/(e.end-e.start);
      return e.price*(1-share)+Math.max(0,e.price*share+(e.end-e.start)*share/60*c.delta)*(1-c.loss/100);
    });
    let extra=0,extraSales=0,extraKwh=0;
    if(new Date(day+"T12:00Z").getUTCDay()===0){
      for(const [i,f] of fields.entries()){
        const n=Math.min(Math.max(0,c.sunday-extra),sunday[i].hours);
        extra+=n;
        extraSales+=n*f.rate;
        extraKwh+=n*(c.lights+(f.indoor?c.heat*(1+c.trialLead/60):0));
      }
    }
    const afterHours=hours-nightHours*c.loss/100+extra;
    const kwh=sum(fields,f=>usage(rows.filter(e=>e.fieldId===f.id),f,c));
    const afterKwh=extraKwh+sum(fields,f=>usage(rows.filter(e=>e.fieldId===f.id),f,c,c.trialLead));
    return {day,hours,afterHours,nightHours,revenue,expected:dynamic+extraSales,kwh,afterKwh,extra};
  });
  const val=k=>sum(daily,r=>r[k]);
  const margin=(cash,km,hr)=>amount(cash-km*c.unit-hr*c.staff-c.fixed);
  const base=margin(val("revenue"),val("kwh"),val("hours"));
  const projected=margin(val("expected"),val("afterKwh"),val("afterHours"));
  const covers=fields.filter(f=>!f.indoor).map(f=>{
    const net=amount((f.rate-c.staff-(c.heat*(1+c.trialLead/60)+c.lights)*c.unit)*c.more*c.weeks);
    return {...f,net,years:net>0?c.investment/net:null};
  });
  return {daily,base,projected,change:amount(projected-base),expenses:amount(val("revenue")-base),
    estimatedExpenses:amount(val("expected")-projected),covers,hours:val("hours"),afterHours:val("afterHours"),
    kwh:val("kwh"),afterKwh:val("afterKwh"),sales:amount(val("revenue")),expected:amount(val("expected")),
    extra:val("extra"),nightHours:val("nightHours"),sunday:sum(sunday,x=>x.hours)};
}
