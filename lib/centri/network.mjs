import {studioView,studioPublic} from "./studio.mjs";
import {slots,closureOn} from "./book.mjs";

export const marketId="ca-network";
const networkKey=(demo,auth)=>demo?marketId+"-"+auth.id:marketId;
const can=(ok,msg="Operazione riservata alla direzione della rete")=>{if(!ok)throw Object.assign(new Error(msg),{name:"NetworkError"})};
const text=(v,max=100,optional=false)=>{
  can(typeof v==="string"&&v.length<=max&&(optional||v.trim())&&!/[\x00-\x08\x0e-\x1f]/.test(v),"Verifica i testi inseriti");
  return v.trim();
};
const number=(v,min=0,max=100000000)=>{
  can(Number.isSafeInteger(v)&&v>=min&&v<=max,"Verifica gli importi e le quantità");return v;
};
function validDay(d,today){
  can(typeof d==="string"&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&d>=today,"Verifica la data");return d;
}
function months(d,offset){
  const [y,m,k]=d.split("-").map(Number);
  return new Date(Date.UTC(y,m-1+offset,Math.min(k,new Date(Date.UTC(y,m+offset,0)).getUTCDate()))).toISOString().slice(0,10);
}
const categories=["Sport","Bevande","Alimentari","Sanitario","Luce e gas","Attrezzature","Servizi","Altro"];
function blank(id,ctx,demo){
  const n={id,name:"Rete",listed:false,members:[],invites:[],resources:[],market:true,offers:[],sessions:[],pins:[],audit:[]};
  if(demo){
    for(const [category,title,description,unit,min,price] of [
      ["Sanitario","Kit bordo campo","Ghiaccio istantaneo, tape e materiale di primo intervento.","kit",20,1800],
      ["Bevande","Acquisto collettivo per il bar","Fornitura di acqua in bottiglia con consegna ai centri della rete.","casse",60,420],
      ["Luce e gas","Confronto forniture sportive","Raccogliamo le adesioni per richiedere preventivi comuni per le strutture sportive.","centri",5,0]]){
      n.offers.push({id:ctx.id(),company:"Fornitore dimostrativo",category,title,description,unit,min,price,until:months(ctx.today,3),status:"live",joins:[],fee:0,bps:0,example:true});
    }
    const next=new Date(Date.parse(ctx.today)+14*86400000).toISOString().slice(0,10);
    for(const [i,title] of ["Gestire il bar del centro","Incontro sulla gestione fiscale","Formazione BLSD","Degustazione per i gestori"].entries()){
      n.sessions.push({id:ctx.id(),title,date:months(next,i*2),time:"19:30",place:"Sede da definire",description:"Esempio di serata riservata ai gestori.",capacity:24,price:0,joins:[],example:true});
    }
  }
  return n;
}
function proposal(c,item){
  return {centerId:c.id,venue:c.name,city:c.city,itemId:item.id,title:item.title,description:item.description||"",date:item.date,
    start:item.start||"",end:item.end||"",sport:item.sport||"",type:item.type,price:item.price??null,resourceId:item.resourceId||""};
}
function activePin(c,pin,ctx,demo){
  if(!c||(!c.listed&&!demo)||pin.status!=="live")return null;
  const item=c.studio?.find(i=>i.id===pin.itemId&&i.status==="live");
  if(!item||item.date<ctx.today||item.date===ctx.today&&item.start&&item.start<=ctx.time)return null;
  if(!studioView(c,{id:"",role:"player"},ctx).studio.some(i=>i.id===item.id&&i.available))return null;
  const card=proposal(c,item);
  if(Object.keys(card).some(k=>card[k]!==pin[k]))return null;
  if(item.type==="offer"){
    const r=c.resources.find(r=>r.id===item.resourceId&&r.active&&r.sports.includes(item.sport));
    if(!r)return null;
    const time=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
    if(!slots(c,{id:"",role:"player"},{date:item.date,minutes:time(item.end)-time(item.start),resourceId:r.id},ctx).includes(item.start))return null;
  }
  return card;
}
async function publicFeed(store,n,ctx,demo,auth){
  const result=[],cache=new Map();
  for(const p of n.pins.filter(x=>x.status==="live"&&x.date>=ctx.today)){
    if(!cache.has(p.centerId))cache.set(p.centerId,(await store.load(p.centerId))?.data);
    const c=cache.get(p.centerId);
    if(demo&&!c?.members?.some(m=>m.id===auth.id))continue;
    const item=activePin(c,p,ctx,demo);
    if(item)result.push(item);
  }
  return result.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
}
function networkView(n,c,auth,director,ctx){
  const clean=row=>{
    const {joins,owner,contact,fee,bps,reference,...pub}=row;
    return {...pub,quantity:joins.reduce((t,j)=>t+j.qty,0),centers:joins.length,
      mine:c?joins.find(j=>j.centerId===c.id)?.qty||0:0,...(director?{joins,fee,bps,reference,contact}:{})};
  };
  return {director,
    offers:n.offers.filter(o=>director||c&&o.status==="live"&&o.until>=ctx.today).map(clean),
    sessions:n.sessions.filter(s=>director||c&&!s.cancelled&&s.date+s.time>ctx.today+ctx.time).map(clean).sort((a,b)=>a.date.localeCompare(b.date)),
    pins:n.pins.filter(p=>director||p.centerId===c?.id),logs:director?n.audit.slice(0,20):[]};
}
function record(n,auth,ctx,event,title){
  n.audit.unshift({at:ctx.now,actor:auth.name||"Account",event,title});
}
export async function network(store,auth,id,a,ctx,{demo=false,networkAdmins=[]}={}){
  const key=networkKey(demo,auth);
  const rec=await store.load(key);
  const n=rec?.data||blank(key,ctx,demo);
  can(n.market,"Archivio rete non disponibile");
  if(!rec&&demo){
    const sample=(await store.load("comun-"+auth.id))?.data;
    const slot=sample?.demo&&sample.studio?.find(i=>i.type==="offer"&&i.sample&&i.status==="live");
    if(slot)n.pins.push({...proposal(sample,slot),id:ctx.id(),status:"live"});
  }
  if(a.type==="net.feed")return {items:await publicFeed(store,n,ctx,demo,auth)};
  can(auth.id,"Accedi prima di continuare");
  const director=demo||networkAdmins.includes(auth.id);
  if(a.type==="net.mine")return {offers:n.offers.filter(o=>o.owner===auth.id).map(o=>({title:o.title,until:o.until,status:o.status,quantity:o.joins.reduce((v,j)=>v+j.qty,0)}))};
  const candidate=id&&(await store.load(id))?.data;
  const c=candidate?.members?.some(m=>m.id===auth.id&&["owner","manager","staff"].includes(m.role))?candidate:null;
  const show=()=>({...networkView(n,c,auth,director,ctx),revision:rec?.revision||0});
  if(a.type==="net.get"){
    can(c||director,"Area riservata ai centri");
    if(!rec&&demo){await store.init([n]);return {...show(),revision:1}}
    return show();
  }
  if(a.type!=="net.pitch")can(a.version===(rec?.revision||0),"La rete è cambiata. Riapri la sezione e riprova.");
  const offer=n.offers.find(x=>x.id===a.id),session=n.sessions.find(x=>x.id===a.id),pin=n.pins.find(x=>x.id===a.id);
  let title="";
  switch(a.type){
    case "net.pitch":{
      can(categories.includes(a.category),"Seleziona la categoria");
      can(n.offers.filter(o=>o.owner===auth.id&&o.status==="pending").length<8,"Hai già otto proposte da valutare");
      title=text(a.title);
      n.offers.unshift({id:ctx.id(),company:text(a.company),category:a.category,description:text(a.description,700),title,
        owner:auth.id,contact:auth.email,until:validDay(a.until,ctx.today),unit:text(a.unit,28),min:number(a.min,1,100000),
        price:number(a.price),status:"pending",joins:[],fee:0,bps:0});
      break;
    }
    case "net.approve":{
      can(director&&offer&&offer.status==="pending"&&offer.until>=ctx.today);
      can(a.received===true,"Verifica prima l’incasso della sponsorizzazione");
      Object.assign(offer,{fee:number(a.fee,1),bps:number(a.bps,0,10000),reference:text(a.reference,80),status:"live"});
      title=offer.title;break;
    }
    case "net.close":{
      can(director&&offer);offer.status="closed";title=offer.title;break;
    }
    case "net.order":{
      can(director&&offer);const j=offer.joins.find(x=>x.centerId===a.centerId);
      can(j&&!j.settled,"Adesione già rendicontata o assente");
      j.volume=number(a.volume,1);j.commission=Math.round(j.volume*offer.bps/10000);j.settled=true;
      j.reference=text(a.reference,80);title=offer.title;break;
    }
    case "net.event":{
      can(director);title=text(a.title);
      const date=validDay(a.date,ctx.today);
      can(typeof a.time==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a.time)&&date+a.time>ctx.today+ctx.time,"Verifica l’orario");
      const count=number(a.count,1,6);
      for(let i=0;i<count;i++){
        const d=months(date,i*2);
        can(!n.sessions.some(s=>!s.cancelled&&s.date===d&&s.time===a.time&&s.title===title),"Incontro già inserito");
        n.sessions.push({id:ctx.id(),title,date:d,time:a.time,place:text(a.place),description:text(a.description,700,true),price:number(a.price),capacity:number(a.capacity,1,10000),joins:[]});
      }
      break;
    }
    case "net.stop":{
      can(director&&session);session.cancelled=true;title=session.title;break;
    }
    case "net.join":{
      const row=offer||session;
      can(c&&row,"Scegli un centro autorizzato");
      can(offer?offer.status==="live"&&offer.until>=ctx.today:!session.cancelled&&session.date+session.time>ctx.today+ctx.time,"Adesioni chiuse");
      const qty=number(a.qty,0,100000);
      can(!row.joins.find(j=>j.centerId===c.id)?.settled,"Ordine già confermato");
      row.joins=row.joins.filter(j=>j.centerId!==c.id);
      if(session)can(qty+row.joins.reduce((v,j)=>v+j.qty,0)<=row.capacity,"Posti insufficienti");
      else can(c.members.some(m=>m.id===auth.id&&m.role!=="staff"),"Chiedi al responsabile del centro");
      if(qty)row.joins.push({centerId:c.id,name:c.name,contact:auth.email,qty});
      title=row.title;break;
    }
    case "net.propose":{
      can(c&&(c.listed||demo),"Prima rendi visibile il centro");
      const item=c.studio?.find(i=>i.id===a.id&&i.status==="live"&&i.date>=ctx.today&&["training","tournament","offer","event"].includes(i.type));
      can(item,"Scegli una proposta sportiva attiva e futura");
      can(studioPublic(c,item),"Campo o durata non disponibili online");
      can(!closureOn(c,item.date),"Centro chiuso nella data selezionata");
      n.pins=n.pins.filter(x=>x.centerId!==c.id||x.itemId!==item.id);
      n.pins.unshift({...proposal(c,item),id:ctx.id(),status:"pending"});title=item.title;break;
    }
    case "net.pin":{
      can(pin&&(director||c?.id===pin.centerId&&a.status==="closed"));
      can(["live","closed"].includes(a.status));
      if(a.status==="live"){
        can(pin.status==="pending","Proponi di nuovo il contenuto prima di attivarlo");
        const source=(await store.load(pin.centerId))?.data;
        can(activePin(source,{...pin,status:"live"},ctx,demo),"Offerta cambiata o campo occupato. Ripeti la proposta.");
      }
      pin.status=a.status;title=pin.title;break;
    }
    default:can(false,"Operazione rete non prevista");
  }
  record(n,auth,ctx,a.type,title);
  if(rec)can(await store.save(n,rec.revision),"Un altro operatore ha aggiornato la rete. Riapri la sezione.");
  else await store.init([n]);
  return a.type==="net.pitch"?{submitted:true}:{...show(),revision:(rec?.revision||0)+1};
}
