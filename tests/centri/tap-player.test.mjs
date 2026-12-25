import test from "node:test";
import assert from "node:assert/strict";
import {comunNuovo, guestIdentity} from "../../lib/centri/comun-nuovo.mjs";
import {center, context} from "../../lib/centri/hub.mjs";

const alice = {id:"tp-61dc680d-2ac5-47be-9422-9c33c4a31f04",name:"Alice Prova",email:"alice@example.invalid"};
const luca = {id:"tp-aa7179c5-fba7-4af7-a06b-cb33538c0f84",name:"Luca Prova",email:"luca@example.invalid"};
const owner = {id:"cn-gestore",name:"Centro di prova",email:""};
const manager = {staff:true,admin:"sessione-di-prova"};
const slot = {resourceId:"pal",sport:"Calcetto",date:"2027-01-09",start:"18:00",end:"19:00"};
const book = {type:"book",...slot,name:alice.name,phone:"+39 000 1111111",customerEmail:alice.email};

// L'identità proviene dalla sessione già verificata. Calendario e conferme restano in memoria.
function fixture(){
  const clock=context(new Date("2027-01-03T08:30:00Z"));
  const c=center(owner,{name:"Centro fittizio",city:"Comun Nuovo"},clock);
  Object.assign(c,{id:"comun-nuovo",listed:true,publicMinutes:[60,90],
    resources:[{id:"pal",name:"Campo di prova",active:true,sports:["Calcetto"],rates:{Calcetto:6000}}]});
  let record={data:c,revision:1};
  const confirmations=[];
  const store={
    all:async()=>[structuredClone(record.data)],
    load:async id=>id===c.id?structuredClone(record):null,
    save:async (data,revision)=>{
      if(data.id!==c.id||revision!==record.revision)return false;
      record={data:structuredClone(data),revision:revision+1};
      return true;
    }
  };
  async function send({account,guest,staff=false,admin},action,expected=200,extra={}){
    const origin="https://portale.example.invalid";
    const request=new Request(origin+"/api/centri",{method:"POST",headers:{origin,"content-type":"application/json"},
      body:JSON.stringify({centerId:c.id,revision:record.revision,action,...extra})});
    const cookies={admin_auth:admin,"__Host-cn_player":guest};
    request.cookies={get:key=>cookies[key]?{value:cookies[key]}:undefined};
    const response=await comunNuovo(request,{account,staff,clock,store,production:true,
      authorize:async token=>token===manager.admin,
      afterBooking:async entry=>confirmations.push(structuredClone(entry))});
    const body=await response.json();
    assert.equal(response.status,expected,action.type+" "+(body.error||""));
    return {...body,guest:response.headers.get("set-cookie")?.match(/__Host-cn_player=([^;]+)/)?.[1]};
  }
  return {send,confirmations};
}

test("Tap&Play usa l'identità verificata e la sua email per prenotazione, conferma e calendario del gestore",async()=>{
  const {send,confirmations}=fixture();
  const session={account:alice};
  const list=await send(session,{type:"list"});
  assert.equal(list.auth.id,alice.id);
  assert.equal(list.guest,undefined);
  const saved=await send(session,{...book,customerEmail:luca.email,userId:luca.id,total:1});
  assert.equal(saved.u.role,"player");
  assert.equal(saved.result.total,6000);
  assert.equal(saved.online,false);
  const {id}=saved.result;
  assert.ok(id);
  assert.deepEqual(confirmations.map(b=>[b.id,b.userId,b.customerEmail]),[[id,alice.id,alice.email]]);
  const calendar=await send(manager,{type:"get"});
  assert.equal(calendar.u.role,"owner");
  const [entry]=calendar.center.bookings;
  assert.equal(entry.id,id);
  assert.equal(entry.customerEmail,alice.email);
  assert.equal(entry.userId,alice.id);
  assert.equal(entry.status,"confirmed");
  assert.equal(entry.paid,0);
  await send({account:luca},book,400);
  assert.equal(confirmations.length,1);
});

test("Solo il titolare ritrova la prenotazione da un altro dispositivo e può disdirla come giocatore",async()=>{
  const {send}=fixture();
  const guest=(await send({},{type:"list"})).guest;
  const {result:{id}}=await send({account:alice,guest},book);
  for(const other of [{account:luca},{guest}]){
    const view=await send(other,{type:"get"});
    assert.deepEqual(view.center.bookings,[{resourceId:slot.resourceId,date:slot.date,start:slot.start,end:slot.end,status:"block"}]);
    const exposed=JSON.stringify(view);
    for(const value of [id,alice.id,alice.name,alice.email,"1111111"])assert.equal(exposed.includes(value),false);
    await send(other,{type:"cancel",id,userId:alice.id},400);
  }
  const fresh={account:{...alice}};
  const mine=await send(fresh,{type:"get"});
  assert.equal(mine.center.bookings[0].id,id);
  await send(fresh,{type:"cancel",id});
  const calendar=await send(manager,{type:"get"});
  assert.equal(calendar.center.bookings[0].status,"cancelled");
  assert.deepEqual((await send({account:luca},{type:"get"})).center.bookings,[]);
  const next=await send({account:luca},{...book,name:luca.name,customerEmail:luca.email});
  assert.notEqual(next.result.id,id);
});

test("La sessione ospite resta indipendente dall'account anche con lo stesso indirizzo email e browser",async()=>{
  const {send}=fixture();
  const {guest}=await send({},{type:"list"});
  assert.ok(guestIdentity(guest));
  const {result:{id}}=await send({guest},book);
  const login={account:alice,guest};
  const view=await send(login,{type:"get"});
  assert.equal(view.auth.id,alice.id);
  assert.equal(view.center.bookings[0].id,undefined);
  await send(login,{type:"cancel",id},400);
  const previous=await send({guest},{type:"get"});
  assert.equal(previous.auth.id,guestIdentity(guest).id);
  assert.equal(previous.center.bookings[0].id,id);
  await send({guest},{type:"cancel",id});
});

test("Il modulo non può concedere ruoli, sostituire l'account né autorizzare il calendario gestore",async()=>{
  const {send}=fixture();
  const forged={role:"owner",staff:true,account:owner,auth:owner,userId:owner.id};
  const {guest}=await send({},{type:"list"});
  for(const session of [{account:alice,admin:manager.admin},{guest}]){
    const data=await send(session,{type:"get",...forged},200,forged);
    assert.equal(data.u.id,session.account?.id||guestIdentity(guest).id);
    assert.equal(data.u.role,"player");
    assert.deepEqual(data.center.members,[]);
    await send(session,{type:"block",...slot,note:"Blocco fittizio",...forged},400,forged);
  }
  await send({account:alice,staff:true},{type:"get"},401,forged);
  await send({},{type:"get"},401,forged);
  assert.deepEqual((await send(manager,{type:"get"})).center.bookings,[]);
});
