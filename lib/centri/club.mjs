import {foodAction} from "./food.mjs";
import {closureOn} from "./book.mjs";

const kinds=["Sponsor","Azienda","CRAL","ASD"];
const occasions=["Terzo tempo","Cena di squadra","Festa","Aperitivo"];
const empty=()=>({packages:[],partners:[],joins:[],claims:[]});
const member=u=>!!u?.id&&!u.id.startsWith("ospite-");
const staff=(c,u)=>member(u)&&c.members?.some(m=>m.id===u.id&&["owner","manager","staff"].includes(m.role));
const manager=(c,u)=>staff(c,u)&&c.members.some(m=>m.id===u.id&&["owner","manager"].includes(m.role));
const check=(ok,message="Operazione riservata al centro.")=>{if(!ok)throw Error(message)};
const clean=(value,n)=>{
  check(typeof value==="string"&&value.trim()&&value.trim().length<=n&&!/[\x00-\x1f]/.test(value),"Controlla i dati inseriti.");
  return value.trim();
};
const key=raw=>clean(raw,30).replace(/[ -]/g,"").toUpperCase();
const byId=(a,id)=>a.find(t=>t.id===id);
const valid=(p,x)=>!!p?.active&&p.until>=x.today;
const live=(db,p,x)=>valid(p,x)&&(!p.sponsorId||valid(byId(db.partners,p.sponsorId),x));
const joined=(db,p,u)=>p.kind==="Sponsor"||db.joins.some(j=>j.partnerId===p.id&&j.uid===u.id);
function generate(db){
  const codes=new Set([...db.partners.map(p=>p.code),...db.claims.map(p=>p.code)]);
  for(let i=0;i<5;i++){
    const code=crypto.randomUUID().replaceAll("-","").slice(0,12).toUpperCase();
    if(!codes.has(code))return code;
  }
  throw Error("Riprova tra poco.");
}
function note(c,x,uid,text){
  (c.notifications??=[]).push({kind:"club",userId:uid,id:x.id(),at:x.now,text});
}
const availableMenu=c=>c.food?.enabled?c.food.menu.filter(p=>p.active):[];
function mealDetails(c,p){
  const m=availableMenu(c);
  const items=p.menu.map(id=>byId(m,id));
  const ready=items.every(Boolean);
  return {...p,ready,items:items.filter(Boolean).map(({name,id,price})=>({id,name,price})),
    perPerson:ready?items.reduce((sum,t)=>sum+t.price,0):0};
}
function match(c,u,p,bookingId,x){
  return c.bookings.find(b=>b.id===bookingId&&b.userId===u.id&&b.status==="confirmed"&&b.date>=x.today&&b.date<=p.until&&
    b.sport===p.sport&&!closureOn(c,b.date));
}
export function clubView(c,u,x){
  const db=c.club||empty(),manage=!!manager(c,u),desk=!!staff(c,u);
  const partners=[];
  for(const p of db.partners){
    const online=live(db,p,x);
    const mine=member(u)&&joined(db,p,u);
    const owner=member(u)&&db.joins.some(j=>j.partnerId===p.id&&j.uid===u.id);
    if(!manage&&!(online&&mine)&&!owner)continue;
    const claim=mine&&db.claims.find(j=>j.partnerId===p.id&&j.uid===u.id);
    const {id,kind,name,sport,benefit,until,active}=p;
    const card={id,kind,name,sport,benefit,until,active,online,mine,
      sponsor:byId(db.partners,p.sponsorId)?.name||"",redeemed:claim?.redeemed||""};
    if(online&&claim&&!claim.redeemed){
      card.code=claim.code;
      card.recheck=!!sport&&!match(c,u,p,claim.bookingId,x);
    }
    if(manage){
      card.invitation=p.code;
      card.members=db.joins.filter(j=>j.partnerId===p.id).length;
      card.uses=db.claims.filter(j=>j.partnerId===p.id&&j.redeemed).length;
    }
    partners.push(card);
  }
  const packages=db.packages.map(p=>mealDetails(c,p)).filter(p=>manage||p.active&&p.ready);
  return {club:{partners,packages,occasions,kinds,member:member(u),manage,desk}};
}
function reserve(c,u,a,x,db){
  const p=byId(db.packages,a.id);
  check(p?.active,"Pacchetto non disponibile.");
  const offer=mealDetails(c,p);
  check(offer.ready,"Controlla il menu, il pacchetto non è più disponibile.");
  check(Number.isInteger(a.guests)&&a.guests>=1&&a.guests<=100,"Indica da 1 a 100 persone.");
  const b=a.bookingId&&c.bookings.find(b=>b.id===a.bookingId&&b.status==="confirmed"&&b.userId===u.id);
  check(!a.bookingId||b&&b.date===a.date&&a.start>=b.end,"Seleziona un turno dopo la tua partita.");
  check(b||p.kind!=="Terzo tempo","Scegli una tua prenotazione confermata.");
  const base=offer.perPerson*a.guests;
  const total=base-(b?Math.round(base*c.food.discount/100):0);
  check(a.expected===total,"Il prezzo del menu è cambiato. Ricontrolla il riepilogo.");
  const items=offer.menu.map(id=>({id,qty:a.guests}));
  return foodAction(c,u,{type:"food.reserve",name:a.name,phone:a.phone,date:a.date,start:a.start,guests:a.guests,
    note:p.kind+" · "+p.title,items,bookingId:b?.id||""},x);
}
function createPartner(c,db,a,x){
  const {kind,until}=a,name=clean(a.name,70),benefit=clean(a.benefit,230);
  check(kinds.includes(kind),"Scegli il tipo di convenzione.");
  check(typeof until==="string"&&/^\d{4}-\d\d-\d\d$/.test(until)&&until>=x.today&&Number.isFinite(Date.parse(until))&&
    new Date(until).toISOString().slice(0,10)===until,"Scegli una scadenza valida.");
  const sport=a.sport?clean(a.sport,50):"";
  check(!sport||c.resources.some(r=>r.active&&r.public!==false&&r.sports.includes(sport)),"Sport non disponibile.");
  const sponsor=a.sponsorId&&byId(db.partners,a.sponsorId);
  check(!a.sponsorId||kind!=="Sponsor"&&sponsor?.kind==="Sponsor"&&valid(sponsor,x)&&sponsor.until>=until,
    "Controlla la validità dello sponsor.");
  const id=x.id();
  db.partners.push({id,kind,name,benefit,sport,until,active:true,sponsorId:sponsor?.id||"",code:kind==="Sponsor"?"":generate(db)});
  return {id};
}
export function clubAction(c,u,a,x){
  check(member(u),"Accedi al tuo account per usare il Club.");
  const db=c.club||empty();
  let result={};
  if(a.type==="club.reserve")return reserve(c,u,a,x,db);
  if(a.type==="club.package"){
    check(manager(c,u));
    const {kind,menu}=a;
    check(occasions.includes(kind),"Tipo di pacchetto non disponibile.");
    check(Array.isArray(menu)&&menu.length>=1&&menu.length<=12&&new Set(menu).size===menu.length&&
      menu.every(id=>byId(availableMenu(c),id)),"Seleziona da 1 a 12 prodotti attivi.");
    const id=x.id();
    db.packages.push({id,title:clean(a.title,65),kind,menu:[...menu],active:true});
    result={id};
  }else if(a.type==="club.partner"){
    check(manager(c,u));
    result=createPartner(c,db,a,x);
  }else if(a.type==="club.packageToggle"||a.type==="club.partnerToggle"||a.type==="club.rotate"){
    check(manager(c,u));
    const p=byId(a.type==="club.packageToggle"?db.packages:db.partners,a.id);
    check(p,"Scheda non disponibile.");
    if(a.type==="club.rotate"){
      check(p.kind!=="Sponsor","Questa offerta è pubblica.");
      p.code=generate(db);
    }else p.active=!p.active;
  }else if(a.type==="club.activate"){
    const code=key(a.code);
    const p=db.partners.find(p=>p.code&&p.code===code&&live(db,p,x));
    check(p&&a.consent===true,"Controlla il codice e conferma l’adesione.");
    check(!joined(db,p,u),"Convenzione già attiva per il tuo account.");
    db.joins.push({uid:u.id,partnerId:p.id,at:x.now});
    result={id:p.id};
  }else if(a.type==="club.exit"){
    const p=byId(db.partners,a.id);
    check(p&&p.kind!=="Sponsor"&&joined(db,p,u),"Adesione non trovata.");
    db.joins=db.joins.filter(j=>j.uid!==u.id||j.partnerId!==p.id);
    db.claims=db.claims.filter(j=>j.uid!==u.id||j.partnerId!==p.id||j.redeemed);
  }else if(a.type==="club.claim"||a.type==="club.cancel"){
    const p=byId(db.partners,a.id);
    check(p&&joined(db,p,u),"Convenzione non disponibile.");
    const old=db.claims.find(j=>j.uid===u.id&&j.partnerId===p.id);
    if(a.type==="club.cancel"){
      check(old&&!old.redeemed,"Codice non revocabile.");
      db.claims=db.claims.filter(j=>j!==old);
    }else{
      check(a.consent===true&&live(db,p,x)&&!old,"Vantaggio non disponibile o già richiesto.");
      check(!p.sport||match(c,u,p,a.bookingId,x),"Scegli una tua prenotazione confermata per lo sport e il periodo indicati.");
      const code=generate(db);
      db.claims.push({uid:u.id,partnerId:p.id,bookingId:p.sport?a.bookingId:"",code,at:x.now});
    }
  }else if(a.type==="club.verify"||a.type==="club.redeem"){
    check(staff(c,u));
    const code=key(a.code);
    const ticket=db.claims.find(j=>j.code===code&&!j.redeemed);
    const p=ticket&&byId(db.partners,ticket.partnerId);
    check(p&&live(db,p,x)&&joined(db,p,{id:ticket.uid})&&ticket.uid!==u.id,"Codice non valido, già utilizzato o personale.");
    check(!p.sport||match(c,{id:ticket.uid},p,ticket.bookingId,x),"La prenotazione associata non è più valida.");
    if(a.type==="club.verify")return {id:p.id,name:p.name,benefit:p.benefit,sport:p.sport};
    check(a.id===p.id&&a.confirm===true,"Verifica l’offerta prima di confermare.");
    ticket.redeemed=x.now;ticket.by=u.id;ticket.code="";
    note(c,x,ticket.uid,"Vantaggio confermato in sede · "+p.name);
  }else throw Error("Operazione Club non disponibile.");
  c.club=db;
  return result;
}
