// Projection for the staff rehearsal. This path cannot tick the booking engine,
// write, start a checkout, fetch third party content or dispatch reminders.
import {context} from "./hub.mjs";

const send=(body,status=200)=>Response.json(body,{status,headers:{
  "Cache-Control":"private, no-store, max-age=0",
  "Vary":"Cookie","X-Content-Type-Options":"nosniff",
  "Cross-Origin-Resource-Policy":"same-origin","X-Robots-Tag":"noindex, nofollow"
}});
const fields=(obj,keys)=>Object.fromEntries(keys.split(" ").filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
const safeName=v=>String(v||"").replace(/\S+@\S+/g,"…").replace(/[+]?\d[\d /.()-]{7,}\d/g,"…");
const common="id resourceId date start end sport status total";
export function projectReview(row,ctx){
  const c=row?.data,s=row?.summary;
  if(row?.id!=="comun-nuovo"||c?.id!==row.id||c.readOnly!==true||c.listed!==false||c.demo!==false||
     !Number.isSafeInteger(row.revision)||!Number.isFinite(Date.parse(s?.snapshot))||
     c.bookings.length!==s.bookings+s.blocks||c.series.length!==s.series||
     c.payments.length!==s.payments||c.payments.reduce((v,p)=>v+p.amount,0)!==s.paidCents||
     c.resources.filter(r=>r.active).length!==s.fields)throw Error("Copia incoerente");
  const center={
    id:c.id,name:c.name,city:c.city,address:c.address,listed:false,readOnly:true,
    resources:c.resources.filter(r=>r.active).map(r=>fields(r,"id name active sports public indoor rates")),
    bookings:c.bookings.map(b=>({...fields(b,common+" seriesId paid offGrid originalStart originalEnd"),name:safeName(b.name),
      phone:"",note:"",extras:{},shares:[],parts:1})),
    series:c.series.map(b=>({...fields(b,common+" until interval"),name:safeName(b.name),phone:"",note:""})),
    payments:c.payments.map(p=>fields(p,"id bookingId date at amount method part actor")),
    closures:c.closures.map(d=>fields(d,"id from until reason")),
    closings:[],waitlist:[],members:[],invites:[],audit:[],studio:[],notifications:[],settings:{discounts:[]}
  };
  return {center,u:{id:"cn-review",name:"Gestore",role:"owner"},today:ctx.today,time:ctx.time,now:ctx.now,
    summary:fields(s,"snapshot bookings future series futureSeries paidCents payments customers legacyHours blocks fields withoutSport futureWithoutSport overrides"),
    revision:row.revision};
}
export async function reviewResponse(req,{preview,verify,read,clock}) {
  if(!preview)return send({error:"Non disponibile"},404);
  if(req.method!=="GET")return send({error:"Sola lettura"},405);
  const site=req.headers.get("sec-fetch-site");
  if(site && !["none","same-origin"].includes(site))return send({error:"Origine non ammessa"},403);
  try{
    if(!await verify())return send({error:"Accesso riservato"},401);
    return send(projectReview(await read(),clock||context()));
  }catch{return send({error:"Riepilogo temporaneamente non disponibile"},503)}
}
