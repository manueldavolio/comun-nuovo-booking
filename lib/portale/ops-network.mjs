import {published,practiceId} from "./venues.mjs";

export const practiceSites=[1,2,3].map(n=>"tp-venue-d3e00000-0000-4000-8000-00000000000"+n);
function owner(site){
  const list=site.members?.filter(m=>m.role==="owner");
  const key=list?.length===1?list[0].id:null;
  return /^tp-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)?key:null;
}
// Neither an administrator's access nor the centre's editable name defines a group.
export function sameNetwork(a,b,practice){
  if(!a?.id||!b?.id||practiceId(a.id)!==practice||practiceId(b.id)!==practice)return false;
  if(practice)return practiceSites.includes(a.id)&&practiceSites.includes(b.id)&&!!a.networkName&&a.networkName===b.networkName;
  return a.id===b.id||!!(published(a)&&published(b)&&owner(a)&&owner(a)===owner(b));
}
export function linked(c){
  return c.rainHistory?.some(m=>m.from!==m.to&&!m.reversedAt)||
    c.networkPass?.some(p=>p.uses?.some(u=>u.siteId!==c.id&&!u.voided))||
    c.bookings?.some(b=>b.networkRedemption&&b.networkRedemption.issuerId!==c.id);
}
