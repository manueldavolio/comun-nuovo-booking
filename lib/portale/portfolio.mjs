import {previewAgenda} from "./regia.mjs";
import {assigned,managesOperators,practiceId,published} from "./venues.mjs";
import {reply} from "../centri/api.mjs";
import {closureOn,slots} from "../centri/book.mjs";
import {foodView} from "../centri/food.mjs";
import {studioView} from "../centri/studio.mjs";
import {withArrivals} from "./visits.mjs";
import {occupancy} from "../../public/centri/occupancy.mjs";

const day=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const sum=(list,fn)=>list.reduce((v,x)=>v+fn(x),0);
const amount=n=>Number.isSafeInteger(n)?n:0;
const due=b=>Math.max(0,amount(b.total)-amount(b.paid));
const totals=rows=>({total:sum(rows,r=>amount(r.total)),paid:sum(rows,r=>amount(r.paid)),due:sum(rows,due)});
const byTime=(a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)||a.field.localeCompare(b.field,"it");

// Solo comande con prodotti. La sala ricalcola lo sconto di quelle ancora
// aperte se la prenotazione abbinata è cambiata. Le saldate conservano il totale.
function catering(c,from,until,clock){
  const food=c.food;
  if(!food)return {orders:0,served:0,foodTotal:0,menu:0};
  const reservations=(food.reservations||[]).filter(r=>r.date>=from&&r.date<=until&&
    ["reserved","seated","served"].includes(r.status)&&r.items?.length);
  const projection={...c,food:{...food,menu:food.menu||[],reservations}};
  const rows=foodView(projection,{role:"manager"},clock).food.reservations;
  const served=rows.filter(r=>r.status==="served").length;
  return {orders:rows.length-served,served,foodTotal:sum(rows,r=>amount(r.total)),
    menu:(food.menu||[]).filter(item=>item.active===true).length};
}

function offers(c,fields,clock){
  const automatic=(c.settings?.discounts||[]).filter(r=>fields.has(r.resourceId));
  const studio=(c.studio||[]).filter(i=>i.type==="offer"&&i.status==="live"&&fields.has(i.resourceId));
  const available=studioView({...c,studio},{id:"",role:"player"},clock).studio.filter(i=>i.available);
  return automatic.length+available.length;
}

export async function portfolio(store,account,input,clock,practice=false){
  if(!account?.id||account.desk||practice&&account.role!=="admin")return reply({error:"Accesso non disponibile."},403);
  const from=input.date??clock.today,span=input.days??7;
  if(![1,7,30].includes(span)||!/^\d{4}-\d\d-\d\d$/.test(from)||!Number.isFinite(Date.parse(from))||
    day(from,0)!==from||Math.abs(Date.parse(from)-Date.parse(clock.today))>366*86400000)
    return reply({error:"Seleziona un giorno entro un anno da oggi."},400);
  const days=Array.from({length:span},(_,i)=>day(from,i)),until=days.at(-1),sites=[];
  const match=c=>c&&practiceId(c.id)===practice&&managesOperators(assigned(c,account));
  for(const entry of (await store.all()).filter(match)){
    const c=(await store.load(entry.id))?.data;
    if(!match(c)||c.id!==entry.id)continue;
    if(practice?(c.application?.status!=="practice"||c.listed!==false):c.application?.status==="practice")continue;
    const resources=c.resources.filter(r=>r.active&&r.public!==false);
    const fields=new Map(resources.map(r=>[r.id,r]));
    const courts=resources.map(r=>({name:r.name,indoor:r.indoor===true,sports:[...r.sports]}));
    const list=c.bookings.filter(b=>fields.has(b.resourceId)&&!b.paused&&b.date>=from&&b.date<=until);
    const visible=list.filter(b=>b.status==="confirmed"||b.status==="cancelled"&&b.beforeCancel!=="block");
    // Una partita con più partecipanti registrati conta un solo ingresso.
    // Verifica presenza e orario sulla revisione corrente, senza esportare i nominativi.
    const checked=new Set(withArrivals(c,visible.map(b=>({id:b.id}))).filter(b=>b.arrivals>0).map(b=>b.id));
    const schedule=visible.map(b=>({
      id:b.id,date:b.date,start:b.start,end:b.end,field:fields.get(b.resourceId).name,sport:b.sport||"",
      total:amount(b.total),paid:amount(b.paid),due:due(b),status:b.status,checkedIn:checked.has(b.id),
      noShow:!!(b.noShowAt||b.noShow),closed:!!closureOn(c,b.date)
    })).sort(byTime);
    const rows=schedule.filter(b=>b.status==="confirmed"&&!b.closed);
    const expected=rows.filter(b=>!b.noShow);
    const services={...catering(c,from,until,clock),offers:offers(c,fields,clock),
      checkins:expected.filter(b=>b.checkedIn).length,expected:expected.length};
    let availableMinutes=0,occupiedMinutes=0;
    const daily=days.map(date=>{
      const booked=rows.filter(b=>b.date===date);
      const capacity=occupancy({...c,resources},[date],list.filter(b=>b.date===date));
      availableMinutes+=capacity.availableMinutes;
      occupiedMinutes+=capacity.occupiedMinutes;
      return {date,count:booked.length,closed:!!closureOn(c,date),...totals(booked),minutes:capacity.occupiedMinutes};
    });
    const percent=availableMinutes?Math.round(100*occupiedMinutes/availableMinutes):null;
    const first=[];
    if(!closureOn(c,from)&&from>=clock.today){
      for(const field of resources){
        const minutes=c.publicMinutes?.[0]??60;
        const start=slots(c,{role:"player",id:""},{resourceId:field.id,date:from,minutes},clock)[0];
        if(start)first.push({field:field.name,start,minutes});
      }
    }
    sites.push({...(practice&&input.regia===true&&span===7?{regia:previewAgenda(c,from)}:{}),id:c.id,name:c.name,city:c.city,published:published(c)&&!practice,fields:resources.length,
      count:rows.length,cancelled:schedule.filter(b=>b.status==="cancelled").length,
      review:schedule.filter(b=>b.status==="confirmed"&&b.closed).length,
      ...totals(rows),occupiedMinutes,availableMinutes,percent,daily,schedule,services,courts,
      first:first.sort((a,b)=>a.start.localeCompare(b.start))});
  }
  if(!sites.length)return reply({error:"Nessuna sede con permessi di gestione."},403);
  sites.sort((a,b)=>a.name.localeCompare(b.name,"it"));
  return reply({from,until,today:clock.today,practice,sites});
}
