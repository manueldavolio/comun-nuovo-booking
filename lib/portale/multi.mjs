import {operations} from "./ops.mjs";
import {facilities} from "./facilities.mjs";
import {portfolio} from "./portfolio.mjs";
import {playerDemand} from "./ops-demand.mjs";
import {serviceRequest} from "./services.mjs";
import {withArrivals} from "./visits.mjs";
import {configureEntrance,entranceSettings} from "./entrance.mjs";
import {calendarSettings,setupCalendar} from "./setup.mjs";
import {bookingImport} from "./booking-import.mjs";
import {changeOperator,operatorAction,replyToOperatorInvite} from "./operator.mjs";
import {closureOn} from "../centri/book.mjs";
import {center,context} from "../centri/hub.mjs";
import {reply,platform} from "../centri/api.mjs";
import {importAction} from "../centri/import.mjs";
import {assigned,eligible,localClub,managesOperators,operatorInvite,published,status,venueId} from "./venues.mjs";

const deny=(message="Operazione non autorizzata",code=403)=>reply({error:message},code);
const stale=()=>deny("Il centro è cambiato. Aggiorna i dati prima di confermare.",409);
const inputError=message=>deny(message,400);
const person=a=>({id:a.id,name:a.name,email:a.email});
const active=c=>c.resources.filter(r=>r.active&&r.public!==false&&r.sports?.length);
function stats(c,clock){
  const confirmed=c.bookings.filter(b=>b.status==="confirmed"&&!b.paused&&!closureOn(c,b.date));
  const sum=f=>confirmed.reduce((v,b)=>v+f(b),0);
  return {bookings:confirmed.length,future:confirmed.filter(b=>b.date+b.end>clock.today+clock.time).length,
    volume:sum(b=>b.total||0),commissions:sum(b=>Math.round((b.total||0)*(b.tapCommissionBps||0)/10000))};
}
async function overview(store,account,clock,users,desk){
  const admin=account.role==="admin";
  const cards=[],invites=[],counts=new Map(),operators=new Map();
  const ids=(await store.all()).filter(c=>assigned(c,account)||operatorInvite(c,account,clock.now)).map(c=>c.id);
  async function read(index){
    const row=await store.load(ids[index]),c=row?.data;
    if(c?.id!==ids[index])return;
    // L'indice sceglie quali sedi leggere. Solo i permessi riletti danno accesso.
    const role=assigned(c,account);
    if(!role){
      const invite=operatorInvite(c,account,clock.now);
      if(invite)invites[index]={id:c.id,name:c.name,city:c.city,operatorId:invite.id,until:invite.inviteUntil};
      return;
    }
    if(role==="operator"){
      cards[index]={id:c.id,name:c.name,city:c.city,address:c.address,role};
      return;
    }
    for(const m of c.members)counts.set(m.id,(counts.get(m.id)||0)+1);
    const fields=active(c).map(({name,sports})=>({name,sports}));
    const contact=c.members.find(m=>m.role==="owner")?.email||"";
    const item={id:c.id,name:c.name,city:c.city,address:c.address,contact,role,revision:row.revision,
      fields,status:status(c),reason:c.application?.reason||"",listed:published(c),
      commissionBps:c.commissionBps||0,stats:stats(c,clock)};
    if(item.status==="practice"){
      item.networkName=c.networkName;
      item.hint=c.hint;
      const examples=c.bookings.filter(b=>b.seriesId&&b.status==="confirmed").sort((a,b)=>a.date.localeCompare(b.date));
      if(examples.length)item.demoDate=examples[Math.floor(examples.length/2)].date;
    }
    cards[index]=item;
    if(managesOperators(role)){
      item.campaigns={regular:!!c.returnCampaigns?.regular,inactive:!!c.returnCampaigns?.inactive};
      item.entrance=entranceSettings(c);
      if(item.status==="practice")item.entrance.canSecure=false;
      Object.assign(item,calendarSettings(c,clock));
      item.operators=(c.operators||[]).map(({id,name,email,userId,inviteUntil})=>{
        if(userId)operators.set(userId,(operators.get(userId)||0)+1);
        return {id,name,email,active:!!userId,...(inviteUntil?{inviteUntil,expired:inviteUntil<=clock.now}:{})};
      });
      item.directGrant=admin&&c.id===localClub;
      if(item.directGrant&&desk)item.desk=await desk.read();
    }
  }
  // Ogni richiesta ha la propria coda. I risultati mantengono l'ordine dell'indice.
  let next=0;
  async function worker(){
    while(next<ids.length)await read(next++);
  }
  try{
    await Promise.all(Array.from({length:Math.min(4,ids.length)},worker));
  }finally{
    next=ids.length; // In caso di errore non avviare altre letture.
  }
  const items=cards.filter(Boolean),invitations=invites.filter(Boolean);
  items.sort((a,b)=>Number(b.status==="pending")-Number(a.status==="pending")||a.name.localeCompare(b.name,"it"));
  if(!admin)return reply({items,...(invitations.length?{invitations}:{})});
  const people=(await users()).map(u=>{
    const director=u.role==="admin",centers=director?items.length:counts.get(u.id)||0;
    return {name:u.name,email:u.email,role:director?"admin":centers?"manager":operators.has(u.id)?"operator":"player",centers:centers+(director?0:operators.get(u.id)||0)};
  });
  const sum=key=>items.reduce((v,x)=>v+x.stats[key],0);
  return reply({items,users:people,stats:{users:people.length,bookings:sum("bookings"),future:sum("future"),volume:sum("volume"),commissions:sum("commissions")}});
}

export async function directory(store,account,input,{clock=context(),users=async()=>[],desk}={}){
  if(!account?.id||!account.email)return deny();
  const type=input?.type;
  if(type==="ops")return operations(store,account,input,clock);
  if(type==="portfolio")return portfolio(store,account,input,clock);
  if(type==="facilities")return facilities(store,account,input,clock);
  if(type==="list")return overview(store,account,clock,users,desk);
  if(account.desk)return deny();
  if(type==="demand.choices"||type==="demand.signal")return playerDemand(store,account,input,clock);
  if(["operator.add","operator.remove"].includes(type))return changeOperator(store,account,input,clock,users);
  if(["operator.accept","operator.decline"].includes(type))return replyToOperatorInvite(store,account,input,clock);
  if(["desk.rotate","desk.disable"].includes(type)){
    if(!desk||account.role!=="admin"||input.id!==localClub||!Number.isSafeInteger(input.version))return deny();
    const result=await desk.change(account,input);
    return result?reply(result):stale();
  }
  if(type==="campaigns.save"){
    if(!venueId(input.id))return deny();
    const row=await store.load(input.id),c=row?.data;
    if(c?.id!==input.id||!managesOperators(assigned(c,account)))return deny();
    if(row.revision!==input.revision)return stale();
    if(typeof input.inactive!=="boolean"||typeof input.regular!=="boolean")return inputError("Controlla le campagne.");
    const {regular,inactive}=input;
    c.returnCampaigns={regular,inactive,since:clock.now};
    c.audit.unshift({id:clock.id(),at:clock.now,actor:account.name||"Direzione",actorId:account.id,
      action:"Inviti nel centro notifiche",detail:[regular?"Abituali":"",inactive?"Inattivi":""].filter(Boolean).join(" · ")||"Disattivati"});
    return await store.save(c,row.revision)?reply({ok:true}):stale();
  }
  if(type==="entrance"){
    if(!venueId(input.id))return deny();
    const row=await store.load(input.id),c=row?.data;
    if(c?.id!==input.id||!managesOperators(assigned(c,account)))return deny();
    if(row.revision!==input.revision)return stale();
    try{
      configureEntrance(c,input.entrance,clock);
    }catch(error){return inputError(error.name==="Error"?error.message:"Verifica le impostazioni di ingresso.")}
    c.audit.unshift({id:clock.id(),at:clock.now,actor:account.name||"Direzione",actorId:account.id,
      action:"Accesso al centro",detail:c.entrance.enabled?"PIN attivo":"Impostazioni aggiornate. PIN inattivo."});
    return await store.save(c,row.revision)?reply({ok:true}):stale();
  }
  if(type==="calendar"){
    if(!venueId(input.id))return deny();
    const row=await store.load(input.id),c=row?.data;
    if(!["admin","owner","manager"].includes(assigned(c,account)))return deny();
    if(row.revision!==input.revision)return stale();
    if(!Array.isArray(input.schedule))return inputError("Imposta gli orari settimanali.");
    try{
      const review=setupCalendar(c,input,clock,account);
      if(review)return reply(review);
    }catch(error){return inputError(error.name==="Error"?error.message:"Controlla gli orari.")}
    return await store.save(c,row.revision)?reply({ok:true}):stale();
  }
  if(type==="apply"){
    if(!input.portal?.fields?.length||typeof input.address!=="string"||!input.address.trim())return inputError("Indica l’indirizzo e almeno un campo.");
    let c;
    try{
      c=center(person(account),{name:input.name,city:input.city,address:input.address,portal:{fields:input.portal.fields,listed:false}},clock);
      setupCalendar(c,input,clock,account,true);
      configureEntrance(c,input.entrance??{mode:"free"},clock,true);
    }catch(e){return inputError(e.name==="Error"?e.message:"Controlla i dati del centro.")}
    const key=x=>[x.name,x.city,x.address].join("|").toLocaleLowerCase("it-IT").replace(/\s+/g," ");
    if((await store.all()).some(x=>eligible(x)&&key(x)===key(c)&&(published(x)||assigned(x,account))))return deny("Questo centro risulta già registrato. Controlla l’elenco dei centri.",409);
    c.id="tp-venue-"+c.id;
    c.application={status:"pending",at:clock.now,reason:""};
    c.commissionBps=0;
    await store.init([c]);
    return reply({id:c.id});
  }
  if(!["approved","rejected","suspended","commission","resubmit"].includes(type))return inputError("Operazione non riconosciuta.");
  if(type!=="resubmit"&&account.role!=="admin")return deny();
  if(!venueId(input.id))return deny();
  const row=await store.load(input.id),c=row?.data;
  if(!assigned(c,account)||!["admin","owner","manager"].includes(assigned(c,account)))return deny();
  if(row.revision!==input.revision)return stale();
  const reason=typeof input.reason==="string"?input.reason.trim().slice(0,250):"";
  const before=status(c);
  if(type==="commission"){
    const value=input.commissionBps;
    if(!Number.isInteger(value)||value<0||value>10000)return inputError("La commissione deve essere compresa tra 0 e 100%.");
    c.commissionBps=value;
  }else{
    if(type==="approved"&&!active(c).length)return inputError("Serve almeno un campo pubblico attivo.");
    if(["suspended","rejected"].includes(type)&&!reason)return inputError("Aggiungi una motivazione.");
    if(type==="resubmit"&&before!=="rejected")return deny();
    if(type==="rejected"&&before!=="pending")return inputError("La richiesta non è in attesa.");
    c.application={at:clock.now,status:type==="resubmit"?"pending":type,reason:type==="approved"||type==="resubmit"?"":reason};
    c.listed=type==="approved";
    if(!c.listed&&c.entrance)c.entrance.enabled=false;
  }
  c.audit.unshift({id:clock.id(),at:clock.now,actor:account.name||"Tap&Play",action:type==="commission"?"Commissione Tap&Play":"Verifica centro",
    detail:type==="commission"?String(c.commissionBps/100)+"%":c.application.status+" "+c.application.reason});
  if(!await store.save(c,row.revision))return stale();
  return reply({ok:true});
}

// Never persist an administrator's temporary membership or expose management data in player mode.
function scoped(store,account,manage,clock){
  const alertKey="ca-alerts-"+account.id;
  const originals=new Map();
  const visible=c=>manage?["admin","owner","manager","staff"].includes(assigned(c,account)):published(c);
  const project=c=>{
    const memberships=manage?c.members.filter(m=>m.id!==account.id):[];
    if(manage)memberships.push({...person(account),role:account.role==="admin"?"owner":assigned(c,account)});
    const {operators,entrance,...shared}=c;
    return {...shared,members:memberships,invites:[],listed:published(c)};
  };
  return {
    preserveStaff:!manage,
    inboxScope:manage?"staff":"bookings",
    all:async()=>(await store.all()).filter(visible).map(project),
    has:async id=>id===alertKey&&store.has(id),
    init:async items=>{
      if(items.length!==1||items[0].id!==alertKey||items[0].alertOwner!==account.id||!items[0].market)throw Error("Registro non valido");
      await store.init(items);
    },
    load:async id=>{
      if(id===alertKey)return store.load(id);
      if(!venueId(id))return null;
      const row=await store.load(id);
      if(!visible(row?.data))return null;
      const c=row.data;
      originals.set(id,{entrance:c.entrance,operators:c.operators,members:c.members,invites:c.invites,listed:c.listed,status:status(c),profile:[c.name,c.address,c.city,c.logo].join("\n")});
      return {...row,data:project(c)};
    },
    save:async (c,revision)=>{
      if(c.id===alertKey&&c.alertOwner===account.id&&c.market)return store.save(c,revision);
      const old=originals.get(c.id);
      if(!old)return false;
      const saved={...c,members:old.members,invites:old.invites,listed:old.listed};
      if(old.entrance)saved.entrance=old.entrance;
      if(old.operators)saved.operators=old.operators;
      if(manage&&account.role!=="admin"&&old.status==="approved"&&old.profile!==[c.name,c.address,c.city,c.logo].join("\n")){
        saved.application=c.application={status:"pending",at:clock.now,reason:"Profilo aggiornato. In attesa di verifica."};
        saved.listed=c.listed=false;
      }else c.listed=saved.listed=old.status==="approved"&&old.listed;
      if(!saved.listed&&saved.entrance)saved.entrance.enabled=false;
      return store.save(saved,revision);
    }
  };
}

export async function portalAction(store,account,input,{clock=context(),afterBooking,canMessage=false,afterOther}={}){
  if(!account?.id||!account.email)return deny();
  const {workspace="play",centerId,revision,action}=input||{};
  if(workspace==="services")return serviceRequest(store,account,input,clock);
  if(workspace==="operator")return operatorAction(store,account,input,clock);
  if(account.desk)return deny();
  if(!["play","manage"].includes(workspace)||typeof action?.type!=="string")return inputError("Richiesta non valida.");
  const manage=workspace==="manage";
  const type=action.type;
  if(["bookingPreview","bookingApply"].includes(type)){
    if(!manage||!venueId(centerId))return deny();
    return bookingImport(store,account,input,clock);
  }
  if((centerId&&!venueId(centerId))||type.startsWith("net.")||["newCenter","invite","remove","accept","checkout","sendSocial","bgt.hours"].includes(type))return deny();
  if(!manage&&["importPreview","importApply","schedule","branding","settings","plan","applyPlan"].includes(type))return deny();
  const a={...action};
  if(!manage){
    a.asPlayer=true;
    if(type==="book"){
      // An old tab cannot confirm a new price it has never shown.
      if(!Number.isSafeInteger(a.expectedTotal)||a.expectedTotal<0)
        return inputError("Ricarica la pagina per verificare il totale prima di prenotare.");
      a.customerEmail=account.email;
    }
  }
  if(centerId!==localClub)a.whatsapp=false;
  const proxy=new Request("https://tapandplay.it/api/portale/area",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:a,revision,centerId})});
  let confirmed;
  const result=await platform(proxy,scoped(store,account,manage,clock),person(account),{
    clock,privateOffice:true,importer:importAction,canMessage:id=>id===localClub&&canMessage,
    staffBookings:manage?withArrivals:undefined,
    onBooking:(c,id)=>{
      const b=c.bookings.find(item=>item.id===id);
      if(!manage){
        b.customerEmail=account.email;
        b.tapCommissionBps=c.commissionBps||0;
      }
      confirmed={...b,paymentPlace:c.settings?.paymentPlace,fieldName:c.resources.find(r=>r.id===b.resourceId).name,centerName:c.name,centerId:c.id};
    }
  });
  if(result.ok&&confirmed){
    let delivery;
    try{
      if(centerId===localClub)delivery=await afterBooking?.(confirmed);
      else if(!manage)await afterOther?.(confirmed);
    }catch{console.error("Conferma da verificare")}
    // The booking has already been saved. A channel failure is never a booking error.
    if(centerId===localClub&&confirmed.whatsapp&&delivery?.whatsapp!=="accepted"){
      const body=await result.clone().json();
      const status=delivery?.whatsapp;
      body.result.whatsappIssue=manage&&status==="meta190"?"meta190":
        ["meta190","rejected","unavailable"].includes(status)?"notSent":"unconfirmed";
      return reply(body);
    }
  }
  return result;
}

