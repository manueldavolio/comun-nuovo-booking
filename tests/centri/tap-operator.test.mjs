import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {bookAction} from "../../lib/centri/book.mjs";
import {directory,portalAction} from "../../lib/portale/multi.mjs";
import {bindOperator} from "../../lib/portale/operator.mjs";
import {venueAccess} from "../../lib/portale/venues.mjs";

const cn="comun-nuovo",other="tp-venue-e686d814-76a8-4dc9-a798-5fa8e37e8f20";
const admin={id:"tp-97b8acab-336b-4ce8-be32-bbb4c3136bef",name:"Direzione",email:"direzione@example.invalid",role:"admin"};
const op={id:"tp-8951c370-5d4f-4d02-bc3e-80f7bfb1ac7f",name:"Turno prova",email:"turno@example.invalid",role:"player"};
const client={id:"tp-fdacd3d4-3600-4969-82cc-f962a6ea2a1a",name:"Cliente prova",email:"cliente@example.invalid",role:"player"};
const owner={id:"cn-gestore",name:"Titolare privato",email:"privato@example.invalid",role:"owner"};
const today="2027-01-03",tomorrow="2027-01-04",past="2027-01-02";
const slot={date:today,resourceId:"pal",sport:"Calcetto",start:"18:00",end:"19:00"};
const booking={type:"book",...slot,name:"Cliente al banco",phone:"0009991111",expectedTotal:6000};
const day={type:"day"};
const add={type:"operator.add",name:op.name,email:op.email};
const pay=(id,method="cash")=>({type:"pay",date:today,id,method,expectedDue:6000});

async function ok(request){
  const res=await request;
  const body=await res.json();
  assert.ok(res.ok,JSON.stringify({status:res.status,error:body.error}));
  return body;
}
async function deny(request){
  const res=await request;
  assert.ok(res.status>=400&&res.status<500,"Atteso rifiuto della richiesta, ricevuto "+res.status);
}
function hidden(data,...values){
  const json=JSON.stringify(data);
  for(const value of values)assert.equal(json.includes(value),false,"Valore riservato esposto: "+value);
}

// Nessun account o incasso effettivo. Il salvataggio richiede la revisione letta dal chiamante.
function fixture(people=[op,client]){
  const clock=context(new Date(today+"T08:30:00Z"));
  const c=center(owner,{name:"Centro di prova",city:"Comun Nuovo"},clock);
  Object.assign(c,{id:cn,listed:true,publicMinutes:[60,90],
    resources:[{id:"pal",name:"Palazzetto",active:true,indoor:true,sports:["Calcetto"],rates:{Calcetto:6000}}],
    closures:[{id:"off",from:"2027-01-06",until:"2027-01-06",reason:"Chiusura di prova"}]});
  const branch={...structuredClone(c),id:other,name:"Altra sede",application:{status:"approved"}};
  const seed=(name,date,start,end,extra={})=>bookAction(c,owner,
    {type:"book",...slot,name,date,start,end,userId:client.id,phone:"0001112222",note:"Nota interna",...extra},clock).id;
  const booked=seed(client.name,today,"15:00","16:00");
  const block=seed("Blocco",today,"16:00","17:00",{type:"block"});
  const old=seed("Storico privato",past,"18:00","19:00");
  const future=seed("Prenotazione di domani",tomorrow,"18:00","19:00");
  const cancelled=seed("Annullata",today,"21:00","22:00");
  bookAction(c,owner,{type:"cancel",id:cancelled},clock);
  bookAction(c,owner,{type:"pay",id:old,method:"cash",amount:6000},clock);
  c.bookings.find(b=>b.id===booked).customerEmail=client.email;
  c.audit.push({id:"interno",at:clock.now,actor:owner.name,action:"Segreto di cassa"});
  const rows=new Map([c,branch].map(data=>[data.id,{id:data.id,data,revision:1}]));
  const read=(id=cn)=>structuredClone(rows.get(id)||null);
  const store={
    async all(){return [...rows.keys()].map(id=>read(id).data)},
    async load(id){return read(id)},
    async ids(){return [...rows.keys()]},
    async has(id){return rows.has(id)},
    async save(data,revision){
      if(!rows.has(data.id)||revision!==rows.get(data.id).revision)return false;
      rows.set(data.id,{id:data.id,revision:revision+1,data:structuredClone(data)});
      return true;
    }
  };
  const request=(user,input)=>directory(store,user,{id:cn,revision:read().revision,...input},
    {clock,users:async()=>structuredClone(people)});
  const run=(action,user=op,params={})=>portalAction(store,user,{workspace:"operator",centerId:cn,
    revision:read().revision,action,...params},{clock});
  const enable=async()=>{assert.equal((await ok(request(admin,add))).ok,true);return read().data.operators[0]};
  return {clock,store,read,request,run,enable,booked,block,old,future,cancelled};
}

test("La direzione conserva le abilitazioni dirette di Comun Nuovo e il ruolo resta distinto dallo staff",async()=>{
  const {request,run,read,enable}=fixture();
  const before=read();
  for(const user of [op,client])await deny(request(user,{...add,role:"admin",admin:true}));
  await deny(request(admin,{...add,id:"sede-estranea"}));
  await deny(request(admin,{...add,revision:0}));
  await deny(request(admin,{...add,email:"indirizzo errato"}));
  await deny(request(admin,{...add,email:"bar.comunnuovo@tapandplay.it"}));
  await deny(run(day,{...op,role:"operator"}));
  assert.deepEqual(read(),before);
  const entry=await enable();
  assert.ok(entry.id);
  assert.equal(entry.userId,op.id);
  assert.deepEqual(read().data.members,before.data.members);
  assert.ok(read().data.audit.length>before.data.audit.length);
  await deny(request(admin,add));
  await deny(run(day,client));
  await deny(run(day,op,{centerId:other}));
  assert.equal((await ok(run(day,admin,{centerId:other}))).name,"Altra sede");
  assert.equal((await ok(run(day,admin))).date,today);
  assert.equal((await ok(run(day))).date,today);
});

test("Invito del gestore, verifica del destinatario, accesso al banco e revoca solo per la sede corrente",async()=>{
  const {request,run,read,store,clock,enable}=fixture();
  const routing=async user=>venueAccess(await store.all(),user,clock.now);
  assert.deepEqual(await routing(op),{managed:false});
  await enable();
  assert.deepEqual(await routing(op),{managed:true,operatorOnly:true,operatorCenter:cn});
  const before=read();
  const asManager={...client,role:"player"};
  const second=read(other);
  second.data.members.push({...asManager,role:"manager"});
  const staff={...op,id:"tp-staff",email:"staff@example.invalid"};
  second.data.members.push({...staff,role:"staff"});
  assert.ok(await store.save(second.data,second.revision));
  const directoryRequest=(a,input)=>directory(store,a,{id:other,revision:read(other).revision,...input},
    {clock,users:()=>{throw Error("Non consultare l’elenco globale")},desk:{read:()=>{throw Error("Account bar fuori sede")}}});
  const list=a=>ok(directoryRequest(a,{type:"list"}));
  const item=a=>list(a).then(data=>data.items.find(row=>row.id===other));
  const desk={desk:true,id:"desk-cn",role:"operator",email:"bar.comunnuovo@tapandplay.it"};
  for(const user of [staff,desk,op])await deny(directoryRequest(user,{...add,admin:true,role:"owner"}));
  await deny(request(asManager,add));
  await deny(directoryRequest(asManager,{type:"desk.rotate",id:cn,version:1}));
  await deny(directoryRequest(owner,{...add,email:asManager.email}));
  await deny(directoryRequest(asManager,{...add,revision:0}));
  assert.deepEqual(await ok(directoryRequest(asManager,{...add,email:op.email.toUpperCase(),userId:client.id})),{ok:true,invited:true});
  const invite=(await item(owner)).operators[0];
  assert.deepEqual(await routing(op),{managed:true,operatorOnly:true});
  assert.ok(!invite.active&&!invite.expired);
  assert.equal(invite.email,op.email);
  assert.equal((await item(staff)).operators,undefined);
  assert.equal((await item(asManager)).desk,undefined);
  assert.equal((await item(op)),undefined);
  const recipient=await list(op);
  assert.deepEqual(recipient.invitations,[{id:other,name:"Altra sede",city:"Comun Nuovo",operatorId:invite.id,until:invite.inviteUntil}]);
  hidden(recipient,"stats","users",owner.email,asManager.email,staff.email);
  const accept={type:"operator.accept",operatorId:invite.id};
  await bindOperator(store,op);
  assert.equal(read(other).data.operators[0].userId,null);
  await deny(run(day,op,{centerId:other}));
  await deny(directoryRequest({...op,id:"tp-other",email:"altro@example.invalid"},{...accept,email:op.email}));
  await deny(directoryRequest(op,{...accept,id:cn}));
  await deny(directoryRequest(op,{...accept,operatorId:"errato"}));
  await ok(directoryRequest(op,{...accept,userId:asManager.id,role:"owner"}));
  await deny(directoryRequest(op,accept));
  assert.equal(read(other).data.operators[0].userId,op.id);
  assert.deepEqual(await routing(op),{managed:true,operatorOnly:true});
  assert.deepEqual(venueAccess([read(other).data],op,clock.now),{managed:true,operatorOnly:true,operatorCenter:other});
  assert.deepEqual((await list(op)).items.map(v=>v.role),["operator","operator"]);
  hidden(await item(op),"contact","stats","members","operators","payments","desk","commission");
  assert.equal((await ok(request(admin,{type:"list"}))).users.find(u=>u.email===op.email).centers,2);
  await deny(run(day,desk,{centerId:other}));
  await deny(run({type:"get"},op,{workspace:"manage",centerId:other}));
  assert.equal((await ok(run(day,op,{centerId:other}))).name,"Altra sede");
  const quoted=await ok(run({...slot,type:"quote"},op,{centerId:other}));
  const confirmed=await ok(run(booking,op,{centerId:other,revision:quoted.revision}));
  assert.equal(confirmed.bookings.length,1);
  assert.equal(read(other).data.audit[0].actorId,op.id);
  const revoke={type:"operator.remove",operatorId:invite.id};
  await deny(directoryRequest(op,revoke));
  await ok(directoryRequest(owner,revoke));
  assert.deepEqual(await routing(op),{managed:true,operatorOnly:true,operatorCenter:cn});
  await deny(run(day,op,{centerId:other}));
  await deny(run(pay(confirmed.bookings[0].id),op,{centerId:other,revision:confirmed.revision}));
  await deny(directoryRequest(op,accept));
  assert.equal(read(other).data.bookings[0].paid,0);
  assert.equal((await ok(run(day))).name,before.data.name);
  assert.deepEqual(read(),before);
});

test("Un invito rifiutato, revocato o scaduto non concede alcun accesso, nemmeno dopo un nuovo invito",async()=>{
  const {store,read,run,clock}=fixture([]);
  const post=(account,input,when=clock)=>directory(store,account,{id:other,revision:read(other).revision,...input},{clock:when});
  const invite=async()=>{
    await ok(post(owner,add));
    return {type:"operator.accept",operatorId:read(other).data.operators[0].id};
  };
  const first=await invite();
  await ok(post(op,{...first,type:"operator.decline"}));
  assert.deepEqual(read(other).data.operators,[]);
  const second=await invite();
  await deny(post(op,first));
  await ok(post(owner,{...second,type:"operator.remove"}));
  await deny(post(op,second));
  const third=await invite();
  const later=context(new Date(Date.parse(clock.now)+7*86400000));
  await deny(post(op,third,later));
  assert.equal((await ok(post(op,{type:"list"},later))).invitations,undefined);
  const list=await ok(post(owner,{type:"list"},later));
  assert.ok(list.items.find(x=>x.id===other).operators[0].expired);
  await bindOperator(store,op);
  await deny(run(day,op,{centerId:other}));
});

test("La revoca durante la conferma al banco invalida la scrittura in corso anche sulla seconda sede",async()=>{
  const {store,read,run,clock}=fixture();
  const post=(account,input)=>directory(store,account,{id:other,revision:read(other).revision,...input},{clock});
  await ok(post(owner,add));
  const operatorId=read(other).data.operators[0].id;
  await ok(post(op,{type:"operator.accept",operatorId}));
  const {revision}=await ok(run({...slot,type:"quote"},op,{centerId:other}));
  const persist=store.save;
  store.save=async(data,revision)=>{
    if(data.bookings.some(b=>b.name===booking.name)){
      store.save=persist;
      await ok(post(owner,{type:"operator.remove",operatorId}));
    }
    return persist(data,revision);
  };
  assert.equal((await run(booking,op,{centerId:other,revision})).status,409);
  assert.deepEqual(read(other).data.bookings,[]);
  assert.deepEqual(read(other).data.operators,[]);
  await deny(run(day,op,{centerId:other}));
});

test("Un invito in attesa si lega una sola volta all’ID verificato e la revoca è immediata",async()=>{
  const {store,read,request,run,enable}=fixture([]);
  const entry=await enable();
  assert.equal(entry.userId,null);
  await deny(run(day));
  await bindOperator(store,client);
  assert.equal(read().data.operators[0].userId,null);
  await bindOperator(store,{...op,email:op.email.toUpperCase()});
  assert.equal(read().data.operators[0].userId,op.id);
  const linked=read();
  await bindOperator(store,op);
  await bindOperator(store,{...client,email:op.email});
  assert.deepEqual(read(),linked);
  await deny(run(day,{...client,email:op.email}));
  await ok(run(day));
  const remove={type:"operator.remove",operatorId:entry.id};
  await deny(request(op,remove));
  await deny(request(admin,{...remove,revision:linked.revision-1}));
  await ok(request(admin,remove));
  const revoked=read();
  await bindOperator(store,op);
  await deny(run(day));
  await deny(run(booking,op,{revision:linked.revision}));
  await deny(run(booking));
  assert.deepEqual(read(),revoked);
});

test("L’operatore resta un giocatore nel portale e non accede alla gestione o alle statistiche",async()=>{
  const {run,request,enable,booked,read}=fixture();
  await enable();
  const result=await ok(request(op,{type:"list"}));
  assert.deepEqual(result.items.map(i=>[i.id,i.role]),[[cn,"operator"]]);
  hidden(result,'"stats"','"users"','"payments"','"commissionBps"','"members"',owner.email,client.email);
  const management=await ok(run({type:"list"},op,{workspace:"manage"}));
  assert.deepEqual(management.centers,[]);
  await deny(run({type:"get"},op,{workspace:"manage"}));
  const view=await ok(run({type:"get"},op,{workspace:"play"}));
  assert.equal(view.u.role,"player");
  assert.deepEqual(view.center.members,[]);
  assert.deepEqual(view.center.payments,[]);
  hidden(view,booked,client.email,client.name,owner.name,"Nota interna");
  const before=read();
  for(const type of ["list","get","overview","settings","payBatch","cancel","move","close","block","checkout","alerts.get","importApply"]){
    await deny(run({type,id:booked,date:today,role:"owner",admin:true}));
  }
  await deny(run(pay(booked),op,{workspace:"play"}));
  assert.deepEqual(read(),before);
});

test("L’agenda espone soltanto la giornata richiesta e i dati utili al banco",async()=>{
  const {run,enable,read,booked,block,old,future,cancelled,clock}=fixture();
  await enable();
  const before=read();
  const result=await ok(run(day,op,{revision:undefined}));
  assert.equal(result.date,today);
  assert.equal(result.today,today);
  assert.equal(result.time,clock.time);
  assert.equal(result.revision,before.revision);
  assert.equal(result.closure,null);
  assert.deepEqual(result.resources,[{id:"pal",name:"Palazzetto",sports:["Calcetto"]}]);
  assert.deepEqual(result.bookings.map(b=>b.id).sort(),[booked,block].sort());
  const current=result.bookings.find(b=>b.id===booked);
  assert.equal(current.name,client.name);
  assert.equal(current.hasPhone,true);
  hidden(result,"0001112222",'"phone"');
  const contact={type:"contact",id:booked,date:today};
  assert.deepEqual(await ok(run(contact)),{phone:"0001112222",revision:result.revision});
  for(const id of [block,old,cancelled,future])await deny(run({...contact,id}));
  await deny(run(contact,client));
  await deny(run(contact,op,{centerId:other}));
  await deny(run(contact,op,{revision:0}));
  assert.equal(current.total,6000);
  assert.equal(current.paid,0);
  assert.equal(result.bookings.find(b=>b.id===block).status,"block");
  hidden(result,old,future,cancelled,client.email,client.id,owner.name,"Nota interna","Segreto di cassa",
    '"audit"','"payments"','"members"','"users"','"rates"','"shares"','"operators"');
  const next=await ok(run({...day,date:tomorrow}));
  assert.deepEqual(next.bookings.map(b=>b.id),[future]);
  assert.ok((await ok(run({...day,date:"2027-01-06"}))).closure);
  assert.equal((await ok(run({...day,date:"2028-01-03"}))).date,"2028-01-03");
  for(const date of [past,"2027-02-29","2028-01-04","01/03/2027"])await deny(run({...day,date}));
  assert.deepEqual(read(),before);
});

test("La tariffa arriva dal server e revisioni, conflitti, chiusure e date invalide impediscono il salvataggio",async()=>{
  const {enable,read,run}=fixture();
  await enable();
  const before=read();
  const price=await ok(run({type:"quote",...slot},op,{revision:undefined}));
  assert.equal(price.total,6000);
  assert.equal(price.revision,before.revision);
  for(const change of [{expectedTotal:1},{date:past},{date:"2027-01-06"},{date:"2028-01-04"},
    {start:"15:00",end:"16:00"},{start:"16:00",end:"17:00"},{sport:"Tennis"},{resourceId:"inesistente"}])
    await deny(run({...booking,...change}));
  await deny(run(booking,op,{revision:before.revision-1}));
  await deny(run(booking,op,{revision:undefined}));
  await deny(run(booking,client));
  assert.deepEqual(read(),before);
  const forged=await run({...booking,total:1,paid:6000,userId:client.id,role:"owner",customerEmail:client.email});
  if(!forged.ok){
    assert.ok(forged.status>=400&&forged.status<500);
    assert.deepEqual(read(),before);
    await ok(run(booking));
  }
  const after=read();
  const saved=after.data.bookings.find(b=>b.name===booking.name);
  assert.equal(saved.total,6000);
  assert.equal(saved.paid,0);
  assert.ok(!saved.userId);
  assert.ok(!saved.customerEmail);
  assert.equal(saved.status,"confirmed");
  assert.ok(after.data.audit.length>before.data.audit.length);
  assert.equal(after.data.audit[0].actorId,op.id);
  await deny(run(booking));
  await deny(run({...booking,start:"19:00",end:"20:00"},op,{revision:price.revision}));
  assert.deepEqual(read(),after);
});

for(const method of ["cash","card"])test("Registrazione del saldo integrale "+(method==="cash"?"in contanti":"con POS")+" e blocco dei duplicati",async()=>{
  const {run,read,enable,booked,block,old,future,cancelled}=fixture();
  await enable();
  const before=read();
  const payment=pay(booked,method);
  for(const change of [{expectedDue:1},{expectedDue:6001},{method:"online"},{date:tomorrow},
    {id:future},{id:cancelled},{id:old,date:past},{id:block}])await deny(run({...payment,...change}));
  await deny(run(payment,op,{revision:before.revision-1}));
  await deny(run(payment,op,{revision:undefined}));
  await deny(run(payment,client));
  assert.deepEqual(read(),before);
  const forged=await run({...payment,amount:1,part:1,actor:admin.name});
  if(!forged.ok){
    assert.ok(forged.status>=400&&forged.status<500);
    assert.deepEqual(read(),before);
    await ok(run(payment));
  }
  const after=read();
  const entry=after.data.payments.at(-1);
  assert.equal(after.data.payments.length,before.data.payments.length+1);
  assert.equal(entry.bookingId,booked);
  assert.equal(entry.amount,6000);
  assert.equal(entry.method,method);
  assert.notEqual(entry.actor,admin.name);
  assert.equal(after.data.bookings.find(b=>b.id===booked).paid,6000);
  assert.ok(after.data.audit.length>before.data.audit.length);
  assert.equal(after.data.audit[0].actorId,op.id);
  await deny(run(payment));
  await deny(run({...payment,expectedDue:0}));
  assert.deepEqual(read(),after);
});

test("Per un campo con acconto l’operatore può incassare esclusivamente il residuo",async()=>{
  const {run,read,enable,booked,store,clock}=fixture();
  await enable();
  const base=read();
  bookAction(base.data,owner,{type:"pay",id:booked,method:"card",amount:1500},clock);
  assert.ok(await store.save(base.data,base.revision));
  const before=read();
  await deny(run(pay(booked)));
  assert.deepEqual(read(),before);
  await ok(run({...pay(booked),expectedDue:4500}));
  const current=read().data;
  assert.equal(current.payments.at(-1).amount,4500);
  assert.equal(current.bookings.find(b=>b.id===booked).paid,6000);
});
