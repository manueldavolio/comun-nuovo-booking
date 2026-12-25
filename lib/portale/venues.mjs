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
  if(c.id===localClub&&c.operators?.some(o=>o.userId===account.id&&o.email===account.email?.toLowerCase()))return "operator";
  return null;
}
