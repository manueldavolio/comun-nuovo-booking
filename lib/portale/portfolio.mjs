import {assigned,managesOperators,practiceId,published} from "./venues.mjs";
import {reply} from "../centri/api.mjs";
import {closureOn,slots} from "../centri/book.mjs";
import {occupancy} from "../../public/centri/occupancy.mjs";

const day=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const sum=(list,fn)=>list.reduce((v,x)=>v+fn(x),0);
export async function portfolio(store,account,input,clock,practice=false){
  if(!account?.id||account.desk)return reply({error:"Accesso non disponibile."},403);
  const from=input.date??clock.today,span=input.days??7;
  if(![1,7,30].includes(span)||!/^\d{4}-\d\d-\d\d$/.test(from)||!Number.isFinite(Date.parse(from))||
    day(from,0)!==from||Math.abs(Date.parse(from)-Date.parse(clock.today))>366*86400000)
    return reply({error:"Seleziona un giorno entro un anno da oggi."},400);
  const days=Array.from({length:span},(_,i)=>day(from,i)),sites=[];
  const match=c=>c&&practiceId(c.id)===practice&&managesOperators(assigned(c,account));
  for(const entry of (await store.all()).filter(match)){
    const c=(await store.load(entry.id))?.data;
    if(!match(c)||c.id!==entry.id)continue;
    const resources=c.resources.filter(r=>r.active&&r.public!==false);
    const ids=new Set(resources.map(r=>r.id));
    const list=c.bookings.filter(b=>ids.has(b.resourceId)&&!b.paused&&b.date>=from&&b.date<=days.at(-1));
    const rows=list.filter(b=>b.status==="confirmed"&&!closureOn(c,b.date));
    const occ=occupancy({...c,resources},days,list);
    const daily=days.map(date=>{
      const booked=rows.filter(b=>b.date===date);
      return {date,count:booked.length,closed:!!closureOn(c,date)};
    });
    const first=[];
    if(!closureOn(c,from)&&from>=clock.today){
      for(const field of resources){
        const minutes=c.publicMinutes?.[0]??60;
        const start=slots(c,{role:"player",id:""},{resourceId:field.id,date:from,minutes},clock)[0];
        if(start)first.push({field:field.name,start,minutes});
      }
    }
    sites.push({id:c.id,name:c.name,city:c.city,published:published(c)&&!practice,fields:resources.length,
      count:rows.length,cancelled:list.filter(b=>b.status==="cancelled").length,
      review:list.filter(b=>b.status==="confirmed"&&closureOn(c,b.date)).length,
      total:sum(rows,b=>b.total||0),paid:sum(rows,b=>b.paid||0),due:sum(rows,b=>Math.max(0,b.total-b.paid)||0),
      ...occ,daily,first:first.sort((a,b)=>a.start.localeCompare(b.start))});
  }
  if(!sites.length)return reply({error:"Nessuna sede con permessi di gestione."},403);
  sites.sort((a,b)=>a.name.localeCompare(b.name,"it"));
  return reply({from,until:days.at(-1),today:clock.today,practice,sites});
}
