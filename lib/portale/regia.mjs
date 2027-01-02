import {dayWindows} from "../../public/centri/schedule.mjs";
import {closureOn} from "../centri/book.mjs";
import {practiceSites} from "./ops-network.mjs";

const min=s=>Number(s.slice(0,2))*60+Number(s.slice(-2));
const add=(date,n)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10);
// Projection requested only inside the AAL2 practice portfolio. Never include contact
// details, order details, access codes, free-text notes or customer names.
export function previewAgenda(c,from){
  const n=practiceSites.indexOf(c.id);
  if(n<0||c.listed!==false||c.application?.status!=="practice")return null;
  const dates=Array.from({length:366},(_,i)=>add(from,i));
  const open=dates.filter(d=>!closureOn(c,d));
  const publicFields=c.resources.filter(r=>r.active&&r.public!==false&&r.sports?.length);
  const fields=publicFields.map(r=>{
    const windows=Object.fromEntries(open.map(d=>[d,dayWindows(c,d,r.id).map(w=>[min(w.start),min(w.end)])]));
    return {id:r.id,name:r.name,sports:r.sports,indoor:r.indoor===true,rate:(r.rates?.[r.sports[0]]||0)/100,
      windows,links:(c.fieldGroups||[]).flatMap(g=>g.whole===r.id?g.parts:g.parts.includes(r.id)?[g.whole]:[])};
  });
  const ids=new Set(fields.map(f=>f.id)),previous=add(from,-7),last=dates.at(-1),weekEnd=dates[6];
  let prevPaid=0;
  const entries=[],busy=[];
  for(const b of c.bookings){
    if(!ids.has(b.resourceId)||b.paused||!["block","confirmed"].includes(b.status)||b.date<previous||b.date>last)continue;
    if(closureOn(c,b.date))continue;
    if(b.date<from){if(b.status==="confirmed")prevPaid+=b.paid||0;continue}
    const start=min(b.start),end=min(b.end),fieldId=b.resourceId;
    if(b.date>weekEnd){busy.push({fieldId,date:b.date,start,end});continue}
    const block=b.status==="block",fixture=b.bgtSync?.fixture;
    const teams=fixture?.home&&fixture?.away?[fixture.home,fixture.away].map(t=>String(t).slice(0,60)).join(" - "):"";
    const title=block?(b.courseId?"Corso":"Indisponibile"):teams||(b.csv?.kind==="csi"?"Gara CSI":b.sport||"Prenotazione");
    entries.push({id:b.id,title,fieldId,date:b.date,start,end,sport:b.sport||"",price:(b.total||0)/100,
      paid:(b.paid||0)/100,block,bgt:!!b.bgtSync,flex:false,people:b.sport==="Calcio a 7"?14:10});
  }
  return {scene:["swap","delay","rooms"][n],fields,entries,busy,prevPaid:prevPaid/100};
}
