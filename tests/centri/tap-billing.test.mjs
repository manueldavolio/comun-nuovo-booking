import test from "node:test";
import assert from "node:assert/strict";
import {center,context,execute,view,actor} from "../../lib/centri/hub.mjs";
import {bookAction} from "../../lib/centri/book.mjs";
import {practiceRequest} from "../../lib/portale/practice.mjs";
import {depositDue,paymentSummary,paymentRules} from "../../public/centri/payment-place.mjs";
import {readCatalog} from "../../lib/portale/catalog.mjs";

const clock=context(new Date("2027-01-03T08:30:00Z"));
const owner={id:"tp-owner",name:"Direzione",email:"test@example.invalid",role:"admin"};
const desk={id:"tp-desk",name:"Staff",role:"staff"};
const player={id:"tp-player",name:"Cliente",role:"player"};
const request={type:"book",name:"Giocatore",phone:"+39 000 1111111",date:"2027-01-09",resourceId:"pal",
  sport:"Calcetto",start:"18:00",end:"19:00",expectedTotal:6000,parts:3};
const rules={card:true,cash:false,deposit:500};
const conditions={type:"paymentPlace",paymentPlace:"reception",paymentRules:rules};
function fixture(){
  const c=center(owner,{name:"Centro di prova",city:"Bergamo",address:"Via esempio"},clock);
  Object.assign(c,{id:"comun-nuovo",listed:true,resources:[{id:"pal",name:"Coperto",active:true,indoor:true,sports:["Calcetto"],rates:{Calcetto:6000}}]});
  c.members.push(desk);
  const run=(a,user=owner)=>execute(c,user,a,clock);
  const book=()=>{run(request,player);return c.bookings[0]};
  return {c,run,book};
}
test("Campi · condizioni per sede, caparra con limite al totale e nessuna modifica retroattiva",async()=>{
  const {c,run,book}=fixture();
  const prior=structuredClone(c.settings);
  assert.throws(()=>run(conditions,desk));
  for(const invalid of [{cash:false,card:false,deposit:0},{...rules,deposit:-1},{...rules,deposit:1.5},{...rules,cash:1}]){
    assert.throws(()=>run({...conditions,paymentRules:invalid}));
    assert.deepEqual(c.settings,prior);
  }
  run(conditions);
  run({type:"settings",resources:c.resources,settings:prior});
  assert.deepEqual(paymentRules(c),rules);
  const {venues}=await readCatalog({all:async()=>[c],load:async()=>({data:c})},request.date,60,clock);
  assert.deepEqual(venues[0].paymentRules,rules);
  assert.match(paymentSummary(venues[0],250),/Carta · Caparra in sede 2,50/);
  assert.throws(()=>run({...request,expectedPayment:"obsoleto"},player),/condizioni/);
  const b=book();
  assert.equal(depositDue(b),500);
  assert.equal(b.paid,0);
  assert.throws(()=>run({type:"pay",id:b.id,method:"cash",amount:500},desk));
  assert.throws(()=>run({type:"payBatch",ids:[b.id],method:"cash"},owner));
  run({type:"pay",id:b.id,method:"card",amount:300},desk);
  assert.equal(depositDue(b),200);
  assert.equal(c.payments[0].deposit,300);
  run({...conditions,paymentRules:{...rules,deposit:2000}});
  assert.equal(depositDue(view(c,actor(c,player),clock).bookings[0]),200);
});
test("Rimborso parziale · quote, cassa chiusa, revisione del saldo, fedeltà e disdetta separata",()=>{
  const {c,run,book}=fixture(),b=book();
  const payment=run({type:"pay",id:b.id,amount:b.total,method:"card"},desk);
  const shift=run({type:"close",counted:0});
  assert.equal(c.points[player.id],1);
  const refund={type:"refund",id:b.id,paymentId:payment.id,expectedRemaining:6000,amount:2500,reason:"Correzione incasso",confirmed:true};
  const before=structuredClone(c);
  for(const forged of [{confirmed:false},{reason:""},{amount:6001},{amount:0},{paymentId:"other"},{expectedRemaining:5000}]){
    assert.throws(()=>run({...refund,...forged}));
  }
  for(const user of [desk,player])assert.throws(()=>run(refund,user));
  assert.deepEqual(c,before);
  run(refund);
  assert.equal(c.points[player.id],0);
  assert.equal(shift.card,6000);
  assert.equal(b.status,"confirmed");
  assert.deepEqual(b.shares.map(x=>x.paid),[2000,1500,0]);
  assert.throws(()=>run(refund));
  assert.throws(()=>run({type:"cancel",id:b.id}));
  run({...refund,expectedRemaining:3500,amount:3500});
  assert.equal(c.payments[2].refundOf,payment.id);
  assert.equal(c.payments[2].actorId,owner.id);
  assert.equal(b.paid,0);
  assert.deepEqual(b.shares.map(x=>x.paid),[0,0,0]);
  assert.equal(run({type:"close",counted:0}).card,-6000);
  run({type:"cancel",id:b.id});
  assert.equal(b.status,"cancelled");
});
test("Rimborsi · pagamento parziale sulla quota giusta, blocco dei checkout aperti e dello storno online reale",()=>{
  const {c,run,book}=fixture(),b=book();
  const p=run({type:"pay",id:b.id,part:2,amount:1800,method:"cash"});
  const refund={type:"refund",id:b.id,paymentId:p.id,expectedRemaining:1800,amount:800,reason:"Resto da consegnare",confirmed:true};
  c.checkouts.push({id:"txn",status:"open",bookingId:b.id});
  assert.throws(()=>run(refund),/in corso/);
  c.checkouts=[];
  run(refund);
  assert.deepEqual(b.shares.map(x=>x.paid),[0,1000,0]);
  const online=bookAction(c,{role:"system",id:"stripe"},{type:"pay",method:"online",ref:"real",id:b.id,amount:1800},clock);
  assert.throws(()=>run({...refund,paymentId:online.id}),/non rimborsabile/);
  assert.throws(()=>run({type:"practicePay",id:b.id,expectedAmount:b.total-b.paid},player),/solo in prova/);
});
test("Prova privata · caparra e saldo online simulati senza carta, nessuna uscita dal registro delle prove",async()=>{
  const {c}=fixture();
  const id="tp-venue-d3e00000-0000-4000-8000-00000000a001";
  Object.assign(c,{id,listed:false,demo:true,application:{status:"practice"},members:[],operators:[],entrance:{enabled:false}});
  let revision=1;
  const store={load:async key=>key===id?{revision,data:structuredClone(c)}:null,save:async(data,v)=>{
    assert.equal(v,revision++);assert.equal(data.id,id);assert.equal(data.demo,true);assert.equal(data.listed,false);
    Object.assign(c,structuredClone(data));return true;
  }};
  async function act(workspace,action,code=200){
    const res=await practiceRequest(store,owner,"area",{workspace,action,centerId:id,revision},{aal:"aal2",session_id:"demo"},clock);
    const body=await res.json();
    assert.equal(res.status,code,body.error);
    return body;
  }
  await act("manage",conditions);
  const b=(await act("play",request)).center.bookings[0];
  const deposit={type:"practicePay",id:b.id,deposit:true,expectedAmount:500};
  await act("play",deposit);
  assert.equal(c.bookings[0].paid,500);
  await act("play",deposit,400);
  await act("play",{...deposit,deposit:false,expectedAmount:5500});
  assert.equal(c.bookings[0].paid,6000);
  assert.ok(c.payments.every(x=>x.simulated&&x.method==="online"));
  await act("manage",{type:"refund",id:b.id,paymentId:c.payments[0].id,expectedRemaining:500,amount:500,reason:"Solo prova",confirmed:true});
  assert.equal(c.bookings[0].paid,5500);
  assert.equal(c.checkouts.length,0);
  assert.deepEqual(c.notifications,[]);
});
