import {closureOn} from "./book.mjs";

const check=(v,message)=>{if(!v)throw Error(message)};
const role=(c,u)=>u?.id&&c.members?.find(m=>m.id===u.id&&m.role===u.role)?.role;
const canManage=(c,u)=>["owner","manager"].includes(role(c,u));
const canCheck=(c,u)=>["owner","manager","staff"].includes(role(c,u));
const account=u=>!!u.id&&!u.guest&&!u.id.startsWith("ospite-");
const categories=["campo","sala","palestra","festa","piscina","altro"];
const clean=(s,max,optional=false)=>{
  check(typeof s==="string"&&s.trim().length<=max&&(optional||s.trim())&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s),
    "Controlla i testi inseriti.");
  return s.trim();
};
const resource=(c,id)=>c.resources.find(r=>r.id===id&&r.active!==false&&r.public!==false);
const state=(g,ctx)=>g.usedAt?"used":g.revokedAt?"revoked":g.until<ctx.today?"expired":g.claimedBy?"claimed":"available";
const blank=()=>({profiles:[],gifts:[]});
function ticket(g,ctx,reveal=false){
  return {id:g.id,title:g.title,until:g.until,state:state(g,ctx),...(reveal?{code:g.code}:{})};
}
export function spaziView(c,u,ctx){
  const source=c.spazi||blank(),manage=canManage(c,u),verify=canCheck(c,u);
  const profiles=source.profiles.filter(p=>resource(c,p.resourceId));
  const gifts=manage?source.gifts.map(g=>ticket(g,ctx,state(g,ctx)==="available")):[];
  const mine=account(u)?source.gifts.filter(g=>g.claimedBy===u.id).map(g=>ticket(g,ctx,state(g,ctx)==="claimed")):[];
  return {spazi:{profiles,manage,verify,gifts,mine,registered:account(u)}};
}
function receiptByCode(db,raw,ctx){
  const code=clean(raw,60).replace(/[\s-]/g,"").toUpperCase();
  const g=db.gifts.find(g=>g.code===code);
  check(g&&["available","claimed"].includes(state(g,ctx)),"Buono non valido, scaduto o già utilizzato.");
  return g;
}
function generate(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
}

export function spaziAction(c,u,a,ctx){
  const db=c.spazi||blank();
  const manage=canManage(c,u),verify=canCheck(c,u);
  const audit=(action,detail)=>{
    c.spazi=db;
    (c.audit??=[]).unshift({id:ctx.id(),at:ctx.now,actor:u.name||"Staff",action,detail});
  };
  if(a.type==="spazi.save"){
    check(manage,"Modifica riservata al titolare o al responsabile del centro.");
    const r=resource(c,a.resourceId);
    check(r,"Scegli una risorsa pubblica attiva.");
    check(categories.includes(a.category),"Seleziona un tipo di spazio.");
    check(Number.isInteger(a.capacity)&&a.capacity>0&&a.capacity<=100000,"Indica una capienza da 1 a 100.000 persone.");
    const equipment=[...new Set(clean(a.equipment||"",320,true).split(",").map(s=>s.trim()).filter(Boolean))];
    check(equipment.length<=20&&equipment.every(s=>s.length<=60),"Inserisci al massimo 20 dotazioni di 60 caratteri ciascuna.");
    const profile={resourceId:r.id,category:a.category,capacity:a.capacity,equipment,accessible:a.accessible===true,
      description:clean(a.description||"",280,true)};
    db.profiles=db.profiles.filter(p=>p.resourceId!==r.id).concat(profile);
    audit("Scheda spazio",r.name);
    return {resourceId:r.id};
  }
  if(a.type==="spazi.issue"){
    check(manage,"Solo il titolare o il responsabile può offrire un servizio.");
    const title=clean(a.title,90),until=a.until;
    check(typeof until==="string"&&/^\d{4}-\d\d-\d\d$/.test(until)&&Number.isFinite(Date.parse(until))&&
      new Date(until).toISOString().slice(0,10)===until&&until>=ctx.today&&Date.parse(until)-Date.parse(ctx.today)<=366*86400000,
      "Scegli una scadenza da oggi ai prossimi 366 giorni.");
    check(db.gifts.filter(g=>["available","claimed"].includes(state(g,ctx))).length<500,"Raggiunti 500 omaggi attivi.");
    let code;
    do{code=generate()}while(db.gifts.some(g=>g.code===code));
    const g={id:ctx.id(),title,until,code,issuedAt:ctx.now};
    db.gifts.unshift(g);audit("Servizio omaggio",title);
    return ticket(g,ctx,true);
  }
  if(a.type==="spazi.revoke"){
    check(manage,"Operazione riservata al responsabile.");
    const g=db.gifts.find(g=>g.id===a.id);
    check(g&&state(g,ctx)==="available"&&a.confirm===true,"È possibile revocare solo un omaggio libero.");
    g.revokedAt=ctx.now;audit("Omaggio revocato",g.title);
    return {id:g.id};
  }
  if(a.type==="spazi.claim"){
    check(account(u)&&!verify,"Accedi con il tuo profilo di giocatore.");
    const g=receiptByCode(db,a.code,ctx);
    check(!g.claimedBy,"Omaggio già associato a un profilo.");
    g.claimedBy=u.id;g.claimedAt=ctx.now;
    c.spazi=db;
    return {id:g.id};
  }
  check(verify&&["spazi.check","spazi.redeem"].includes(a.type),"Operazione riservata allo staff del centro.");
  const g=receiptByCode(db,a.code,ctx);
  if(a.type==="spazi.check")return ticket(g,ctx);
  check(a.confirm===true&&a.id===g.id,"Verifica l’omaggio prima di confermare.");
  check(!closureOn(c,ctx.today),"Centro chiuso. L’omaggio non è stato utilizzato.");
  g.usedAt=ctx.now;g.usedBy=u.id;audit("Omaggio utilizzato",g.title);
  return {id:g.id};
}
