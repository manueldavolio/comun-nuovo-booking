// Amounts in cents. Attribute prepaid visits to the date of service, not to the sale.
const keys=["energy","staff","maintenance","other","hourly"];
const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5));
const validMonth=s=>typeof s==="string"&&/^20\d\d-(0[1-9]|1[012])$/.test(s);
export function saveCosts(c,u,a,ctx){
  if(!u.manager||u.desk||a.type!=="profit.save")throw Error("Operazione riservata al gestore.");
  if(!validMonth(a.month)||!c.resources.some(r=>r.id===a.field))throw Error("Controlla il mese e il campo.");
  if(!keys.every(k=>Number.isSafeInteger(a[k])&&a[k]>=0&&a[k]<=100_000_000))
    throw Error("Inserisci importi da 0 a 1.000.000 €.");
  const item={field:a.field,month:a.month,updatedAt:ctx.now,...Object.fromEntries(keys.map(k=>[k,a[k]]))};
  c.fieldCosts=(c.fieldCosts||[]).filter(x=>x.month!==item.month||x.field!==item.field);
  c.fieldCosts.push(item);
  return {notice:"Costi del mese salvati."};
}

export function profitView(c,u,ctx,month){
  if(!u.manager||u.desk)return null;
  if(!validMonth(month))month=ctx.today.slice(0,7);
  const rows=new Map(c.resources.map(r=>[r.id,{id:r.id,name:r.name,minutes:0,received:0,
    pending:0,lessons:0,rentals:0,advance:0,unverified:0,
    costs:c.fieldCosts?.find(x=>x.field===r.id&&x.month===month)||null}]));
  const adjustment=new Map();
  for(const p of c.passes||[])for(const use of p.uses){
    adjustment.set(use.bookingId,(adjustment.get(use.bookingId)||0)+use.allocated-use.amount);
  }
  const done=b=>b.date+b.end<=ctx.today+ctx.time;
  for(const b of c.bookings){
    if(!b.date?.startsWith(month)||b.status!=="confirmed"||b.paused||b.refunded||b.deletedAt)continue;
    const r=rows.get(b.resourceId);
    if(!r)continue;
    const paid=(b.paid||0)+(adjustment.get(b.id)||0);
    if(!done(b)){r.advance+=paid;continue}
    if(!b.noShowAt&&!b.noShow)r.minutes+=minutes(b.end)-minutes(b.start);
    r.rentals+=paid;
    if(b.originTable&&b.total>b.paid)r.unverified+=b.total-b.paid;
    else r.pending+=Math.max(0,b.total-(b.paid||0));
  }
  for(const l of c.courses?.lessons||[]){
    if(l.cancelledAt||!l.date.startsWith(month))continue;
    const r=rows.get(l.resourceId);
    if(!r)continue;
    const paid=l.members.reduce((n,m)=>n+m.paid,0)+(adjustment.get(l.bookingId)||0);
    if(!done(l)){r.advance+=paid;continue}
    r.minutes+=minutes(l.end)-minutes(l.start);
    r.lessons+=paid;
    r.pending+=l.members.reduce((n,m)=>n+Math.max(0,l.price-m.paid),0);
  }
  for(const r of rows.values()){
    const s=r.costs;
    r.received=r.lessons+r.rentals;
    r.expenses=s?s.energy+s.staff+s.maintenance+s.other+Math.round(s.hourly*r.minutes/60):null;
    r.margin=s?r.received-r.expenses:null;
  }
  return {month,rows:[...rows.values()]};
}
