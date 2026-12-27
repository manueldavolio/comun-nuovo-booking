import {createHmac,timingSafeEqual} from "node:crypto";
import {slots} from "../centri/book.mjs";
import {assigned,published,venueId} from "./venues.mjs";

const respond=proof=>Response.json({proof},{headers:{"Cache-Control":"private, no-store"}});
const dayBefore=(day,n)=>new Date(Date.parse(day)-n*86400000).toISOString().slice(0,10);
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const time=/^(?:[01]\d|2[0-3]):(?:00|30)$/;
const sign=(secret,purpose,...parts)=>createHmac("sha256",secret)
  .update("tap/bergamo-tornei/v1/"+purpose+"/").update(JSON.stringify(parts)).digest("base64url");
const receipt=(secret,user,center,slot,date,at)=>sign(secret,"selection",user,center,
  slot.resourceId,slot.sport,slot.date,slot.start,slot.end,date,at);

function offered(c,slot,clock){
  const field=c.resources.find(r=>r.id===slot.resourceId&&r.active&&r.public!==false);
  if(!field?.sports?.includes(slot.sport)||typeof slot.date!=="string"||
    !/^\d{4}-\d\d-\d\d$/.test(slot.date)||slot.date<clock.today||
    Date.parse(slot.date)-Date.parse(clock.today)>21*86400000||
    typeof slot.start!=="string"||!time.test(slot.start)||
    typeof slot.end!=="string"||(!time.test(slot.end)&&slot.end!=="24:00"))return false;
  const minutes=minute(slot.end)-minute(slot.start);
  if(![60,90].includes(minutes))return false;
  try{
    return slots(c,{role:"player",id:""},{resourceId:slot.resourceId,date:slot.date,minutes},clock).includes(slot.start);
  }catch{return false}
}

// Authenticated openings of a tagged time slot, not impressions on the BGT site.
// No per-user visit history. The de-duplication codes change per centre and day
// and are discarded on the next daily Club cleanup.
export async function registerBgtVisit({client,store,account,input,clock,read,save,secret=process.env.TAP_SECURITY_SECRET}){
  if(!account?.id||account.desk||account.role!=="player"||!venueId(input?.centerId)||
     input.source!=="bgt"||!secret||secret.length<32)return respond(null);
  const {centerId}=input,{today:date,now:at}=clock;
  const key=sign(secret,"daily",account.id,centerId,date);
  const proof={date,at,tag:receipt(secret,account.id,centerId,input,date,at)};
  for(let n=0;n<3;n++){
    const venue=await store.load(centerId),c=venue?.data;
    if(!published(c)||assigned(c,account)||!offered(c,input,clock))return respond(null);
    const row=await read(client),studio=row.data.studio??={};
    const totals=studio.bgtVisits??=[];
    let day=totals.find(x=>x.date===date&&x.centerId===centerId);
    if(!day){day={date,centerId,count:0,seen:[]};totals.push(day)}
    if(day.seen?.includes(key))return respond(proof);
    (day.seen??=[]).push(key);
    day.count++;
    if(await save(client,row,{[centerId]:venue.revision}))return respond(proof);
  }
  return respond(null);
}

// Written in the same revision as a successful player booking. The association
// stays outside the booking, staff views, confirmation messages and payments.
// An absent, expired or unrelated receipt never prevents the reservation.
export function markBgtSource(c,booking,proof,clock,secret=process.env.TAP_SECURITY_SECRET){
  if(!proof||!secret||secret.length<32||!booking.userId||booking.status!=="confirmed")return;
  const {at,date,tag}=proof;
  if(typeof at!=="string"||typeof tag!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(tag)||
    (date!==clock.today&&date!==dayBefore(clock.today,1)))return;
  const age=Date.parse(clock.now)-Date.parse(at);
  if(!Number.isFinite(age)||age<0||age>45*60000)return;
  const expected=receipt(secret,booking.userId,c.id,booking,date,at);
  if(!timingSafeEqual(Buffer.from(tag),Buffer.from(expected)))return;
  const first=dayBefore(clock.today,29);
  c.bgtSources=(c.bgtSources||[]).filter(row=>row.date>=first&&row.id!==booking.id);
  c.bgtSources.push({id:booking.id,date});
}

export function bgtReport(c,ctx,valid){
  const today=ctx.clock.today;
  const first=new Map(),sales=[];
  const sources=new Map((c.bgtSources||[]).map(row=>[row.id,row.date]));
  for(const b of c.bookings){
    if(!valid(b)||!b.userId)continue;
    // A prior reservation with no trustworthy creation time rules out a
    // "new account" claim. Match only the booking owner's account at this venue.
    const ms=Date.parse(b.createdAt),t=Number.isFinite(ms)?ms:-Infinity;
    if(!first.has(b.userId)||t<first.get(b.userId).t)first.set(b.userId,{id:b.id,t});
    const day=sources.get(b.id);
    if(day&&day<=today&&Number.isFinite(ms))sales.push({b,day});
  }
  const visits=(ctx.db.studio?.bgtVisits||[]).filter(v=>v.centerId===c.id&&v.date<=today);
  return [7,30].map(days=>{
    const from=dayBefore(today,days-1),accounts=new Set();
    const result={days,from,visits:visits.reduce((n,v)=>n+(v.date>=from?v.count:0),0),
      bookings:0,minutes:0,received:0,total:0,newClients:0};
    for(const {b,day} of sales){
      if(day<from)continue;
      result.bookings++;
      result.minutes+=minute(b.end)-minute(b.start);
      result.received+=b.paid||0;
      result.total+=b.total||0;
      if(first.get(b.userId)?.id===b.id)accounts.add(b.userId);
    }
    result.newClients=accounts.size;
    return result;
  });
}
