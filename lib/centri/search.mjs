import {actor} from './hub.mjs';
import {projectWaitlist,slots,quote} from './book.mjs';

const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(-2));
const endTime=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const priceOrder=(a,b)=>a.total-b.total||a.name.localeCompare(b.name,'it');
const maySee=(c,u)=>!!c.listed||actor(c,u).role!=='player';
const fold=v=>String(v||"").toLocaleLowerCase("it-IT").trim();
const matches=(c,a)=>[c.name,c.city,c.address].some(s=>fold(s).includes(fold(a.city)))&&
  c.resources.some(r=>r.active&&r.public!==false&&r.sports.some(s=>fold(s)===fold(a.sport)));
export function validSearch(a,ctx){
  return typeof a.date==='string'&&/^\d{4}-\d\d-\d\d$/.test(a.date)&&
    Number.isFinite(Date.parse(a.date))&&new Date(a.date).toISOString().slice(0,10)===a.date&&a.date>=ctx.today&&
    typeof a.start==="string"&&/^(?:09|1\d|2[0-2]):(?:00|30)$/.test(a.start)&&
    Number.isInteger(a.minutes)&&a.minutes>=60&&a.minutes<=600&&a.minutes%30===0&&minutes(a.start)+a.minutes<=1380&&
    typeof a.sport==='string'&&!!a.sport.trim()&&a.sport.length<=35&&(!a.city||typeof a.city==='string'&&a.city.length<=100);
}
export async function search(store,auth,a,ctx){
  const ids=(await store.all()).filter(c=>maySee(c,auth)&&matches(c,a)).map(c=>c.id);
  const items=[];
  for(const id of ids){
    const c=(await store.load(id))?.data;
    if(!c||!maySee(c,auth)||!matches(c,a))continue;
    const player=actor(c,auth,true);
    const projected=projectWaitlist(c,ctx);
    for(const r of c.resources){
      const sport=r.sports.find(s=>fold(s)===fold(a.sport));
      if(!r.active||r.public===false||!sport)continue;
      const slot={resourceId:r.id,sport,date:a.date,minutes:a.minutes,start:a.start,end:endTime(minutes(a.start)+a.minutes)};
      if(!slots(projected,player,slot,ctx).includes(a.start))continue;
      const {total,discount}=quote(c,player,slot,ctx);
      items.push({...slot,id:c.id,city:c.city,name:c.name,field:r.name,indoor:r.indoor,total,discount});
    }
  }
  return items.sort(priceOrder);
}
export async function overview(store,auth,ctx){
  const ids=(await store.all()).filter(c=>actor(c,auth).role!=='player').map(c=>c.id);
  const result=[];
  for(const id of ids){
    const c=(await store.load(id))?.data;
    if(!c)continue;
    const {role}=actor(c,auth);
    if(role==='player')continue;
    const list=c.bookings.filter(b=>b.date===ctx.today&&b.status==='confirmed');
    result.push({id,name:c.name,role,bookings:list.length,
      minutes:list.reduce((n,b)=>n+minutes(b.end)-minutes(b.start),0),
      value:list.reduce((n,b)=>n+b.total,0),due:list.reduce((n,b)=>n+b.total-b.paid,0),
      paid:c.payments.filter(p=>p.date===ctx.today).reduce((n,p)=>n+p.amount,0)});
  }
  return result.sort((a,b)=>a.name.localeCompare(b.name,'it'));
}
