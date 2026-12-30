// The existing calendar is retained. Every other venue originates from an approved application.
export const deskLogin="bar.comunnuovo@tapandplay.it";
export const localClub="comun-nuovo";
export const venueId=id=>typeof id==="string"&&(id===localClub||/^tp-venue-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
export const eligible=c=>!!c&&venueId(c.id)&&!c.market&&!c.demo&&!c.readOnly;
export const status=c=>c.application?.status||(c.id===localClub?"approved":"pending");
export const published=c=>eligible(c)&&c.listed===true&&status(c)==="approved";
export function assigned(c,account){
  if(!eligible(c)||!account?.id)return null;
  if(account.desk)return c.id===localClub&&account.email===deskLogin?"operator":null;
  if(account.role==="admin")return "admin";
  const member=c.members?.find(m=>m.id===account.id);
  if(["owner","manager","staff"].includes(member?.role))return member.role;
  if(c.operators?.some(o=>o.userId===account.id&&o.email===account.email?.toLowerCase()))return "operator";
  return null;
}
export const managesOperators=role=>["admin","owner","manager"].includes(role);
// Invitations do not grant any access until the verified recipient accepts.
export function operatorInvite(c,account,now){
  if(!eligible(c)||!account?.id||!account.email||account.desk||assigned(c,account))return;
  return c.operators?.find(o=>!o.userId&&o.email===account.email.toLowerCase()&&o.inviteUntil>now);
}
// Open a single operator agenda directly. With more venues or pending invites
// the directory remains the starting point. Every agenda request rechecks access.
export function venueAccess(entries,account,now){
  if(account.role==="admin")return {managed:true};
  const managed=entries.filter(c=>assigned(c,account));
  if(!managed.length)return {managed:false};
  if(managed.some(c=>assigned(c,account)!=="operator"))return {managed:true};
  const access={managed:true,operatorOnly:true};
  if(managed.length===1&&!entries.some(c=>operatorInvite(c,account,now)))access.operatorCenter=managed[0].id;
  return access;
}


export const practiceId=id=>typeof id==="string"&&/^tp-venue-d3e00000-0000-4000-8000-[0-9a-f]{12}$/.test(id);
