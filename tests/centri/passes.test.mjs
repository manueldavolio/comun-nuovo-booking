import {test} from "node:test";
import assert from "node:assert/strict";
import {passAction,passView} from "../../lib/portale/passes.mjs";
import {bookAction} from "../../lib/centri/book.mjs";

const ctx = {now:"2027-01-03T15:00:00.000Z",today:"2027-01-03",time:"16:00",id:()=>crypto.randomUUID()};
const manager = {id:"test-manager",name:"Responsabile",manager:true,staff:true};
const player = {id:"test-player"};
const desk = {id:"test-desk",desk:true,staff:true};
const code = "CD01".repeat(8), otherCode = "AD23".repeat(8);
const sale = {type:"pass.issue",kind:"gift",price:4500,code,method:"cash",confirmed:true};
const claim = {type:"pass.claim",code};
const officeUse = {type:"pass.counter",code,bookingId:"b0",expectedDue:6000,confirmed:true};
const carnet = {...sale,kind:"carnet",price:10000,count:3,limit:4000,method:"card"};
function fixture() {
  return {id:"comun-nuovo",listed:true,audit:[],payments:[],closings:[],points:{},
    resources:[{id:"field",name:"Campo di prova"}],
    bookings:[0,1,2].map(n=>({id:"b"+n,userId:player.id,date:ctx.today,
      start:(17+n)+":00",end:(18+n)+":00",resourceId:"field",status:"confirmed",total:6000,paid:0,
      shares:[{index:1,amount:3000,paid:0},{index:2,amount:3000,paid:0}]}))};
}
function blocked(c,u,a) {
  const snapshot = structuredClone(c);
  assert.throws(()=>passAction(c,u,a,ctx));
  assert.deepEqual(c,snapshot);
}
test("emissione solo con incasso in sede, ruolo, importo e data validi",()=>{
  const c=fixture();
  for (const u of [desk,player,{...manager,desk:true},{staff:true,id:"operator"}]) blocked(c,u,sale);
  for (const change of [{confirmed:false},{method:"online"},{price:0},{price:0.1},{price:NaN},
    {code:"01234"},{until:"2027-02-31"},{until:"2027-01-01"},{kind:"carnet",count:5,limit:100}]) blocked(c,manager,{...sale,...change});
  c.listed=false;
  blocked(c,manager,sale);
  c.listed=true;
  const {id} = passAction(c,manager,sale,ctx);
  assert.equal(c.payments[0].passId,id);
  blocked(c,manager,sale);
  assert.equal(JSON.stringify(c).includes(code),false);
  assert.equal(passView(c,manager,ctx).sales.length,1);
  assert.equal(passView(c,desk,ctx).sales.length,0);
  assert.equal(passView(c,player,ctx).today.length,0);
  for (const user of [player,desk,manager]) assert.ok(!JSON.stringify(passView(c,user,ctx)).includes(c.passes[0].hash));
});
test("gift card parziale, quote, cassa e saldo senza doppio incasso",()=>{
  const c=fixture();
  const {id}=passAction(c,manager,sale,ctx);
  passAction(c,player,{...claim,code:code.toLowerCase().match(/.{4}/g).join("-")},ctx);
  blocked(c,{id:"altro"},claim);
  const a={type:"pass.use",id,bookingId:"b0",confirmed:true,expectedDue:6000};
  blocked(c,{id:"altro"},a);
  blocked(c,player,{...a,expectedDue:7000});
  passAction(c,player,a,ctx);
  const b=c.bookings[0];
  assert.equal(b.paid,4500);
  assert.deepEqual(b.shares.map(x=>x.paid),[3000,1500]);
  assert.equal(passView(c,player,ctx).mine[0].remaining,0);
  assert.equal(passView(c,{id:"altro"},ctx).mine.length,0);
  blocked(c,player,a);
  assert.equal(c.payments.length,1);
  bookAction(c,{...manager,role:"manager"},{type:"pay",method:"card",amount:1500,id:b.id},ctx);
  const closing=bookAction(c,{...manager,role:"manager"},{type:"close",counted:4500},ctx);
  assert.equal(closing.cash,4500);
  assert.equal(closing.card,1500);
  assert.equal(closing.difference,0);
  assert.equal(c.points[player.id],1);
});
test("carnet a scalare, una sola volta per prenotazione, ripartizione esatta dei centesimi",()=>{
  const c=fixture();
  passAction(c,manager,carnet,ctx);
  for(const b of c.bookings) {
    passAction(c,desk,{...officeUse,bookingId:b.id},ctx);
    assert.equal(b.paid,4000);
    blocked(c,desk,{...officeUse,bookingId:b.id,expectedDue:2000});
  }
  assert.equal(c.passes[0].remaining,0);
  assert.deepEqual(c.passes[0].uses.map(s=>s.allocated),[3334,3333,3333]);
  assert.equal(c.payments.length,1);
  assert.equal(c.payments[0].amount,10000);
});
test("sostituzione prima dell’attivazione, controllo intestatario e scadenza",()=>{
  const c=fixture();
  const {id}=passAction(c,manager,{...sale,until:ctx.today},ctx);
  passAction(c,manager,{type:"pass.rotate",id,code:otherCode,confirmed:true},ctx);
  blocked(c,player,claim);
  blocked(c,manager,sale);
  blocked(c,desk,{...claim,code:otherCode});
  passAction(c,player,{...claim,code:otherCode},ctx);
  blocked(c,manager,{type:"pass.rotate",id,code:"1234".repeat(8),confirmed:true});
  c.bookings[0].userId="altro";
  blocked(c,desk,{...officeUse,code:otherCode});
  c.bookings[0].userId=player.id;
  c.bookings[0].date="2027-01-04";
  blocked(c,player,{type:"pass.use",id,confirmed:true,bookingId:"b0",expectedDue:6000});
  blocked(c,desk,{...officeUse,code:otherCode});
});
test("niente riscatto su assenze, annullamenti, blocchi, prenotazioni saldate o checkout in corso",()=>{
  const c=fixture();
  passAction(c,manager,sale,ctx);
  blocked(c,player,officeUse);
  blocked(c,desk,{...officeUse,code:otherCode});
  for(const change of [{status:"block"},{status:"cancelled"},{paused:true},{noShowAt:ctx.now},{refunded:true},{deletedAt:ctx.now},{paid:6000},{date:"2026-01-01"}]){
    const item=structuredClone(c);
    Object.assign(item.bookings[0],change);
    blocked(item,desk,officeUse);
  }
  c.closures=[{from:ctx.today,until:ctx.today}];
  blocked(c,desk,officeUse);
  c.closures=[];
  c.checkouts=[{status:"open",bookingId:"b0"}];
  blocked(c,desk,officeUse);
});
test("saldo residuo e storico separato se una card usata al banco viene poi associata",()=>{
  const c=fixture();
  passAction(c,manager,{...sale,price:8600},ctx);
  passAction(c,desk,officeUse,ctx);
  assert.equal(c.bookings[0].paid,6000);
  assert.equal(c.points[player.id],1);
  const another={id:"test-two"};
  passAction(c,another,claim,ctx);
  const p=passView(c,another,ctx).mine[0];
  assert.equal(p.remaining,2600);
  assert.deepEqual(p.uses,[]);
});

test("una lezione richiede un posto valido e copertura intera, senza un secondo incasso",()=>{
  const c=fixture();
  const slot = {resourceId:"field",date:ctx.today,start:"13:00",end:"14:00"};
  const member = {id:player.id,seatId:"one",name:"Test",paid:0};
  Object.assign(c.resources[0],{active:true,sports:["Tennis"]});
  c.bookings.push({...slot,id:"block",status:"block",courseId:"lesson"});
  c.courses={lessons:[{...slot,id:"lesson",title:"Allenamento",sport:"Tennis",bookingId:"block",price:3500,members:[member]}]};
  const {id}=passAction(c,manager,carnet,ctx);
  passAction(c,player,claim,ctx);
  const seat = passView(c,player,ctx).bookings.find(x=>x.course);
  assert.equal(seat.id,"seat:one");
  const use={type:"pass.use",id,bookingId:seat.id,expectedDue:seat.due,confirmed:true};
  const invalid=structuredClone(c);
  invalid.courses.lessons[0].cancelledAt=ctx.now;
  blocked(invalid,player,use);
  invalid.courses.lessons[0].cancelledAt=null;
  invalid.courses.lessons[0].members=[];
  blocked(invalid,player,use);
  invalid.courses.lessons[0].members=[member];
  invalid.courses.lessons[0].price=4001;
  blocked(invalid,player,{...use,expectedDue:4001});
  passAction(c,player,use,ctx);
  assert.equal(member.paid,3500);
  assert.equal(c.passes[0].uses[0].bookingId,"block");
  assert.equal(c.passes[0].uses[0].seatId,"one");
  assert.equal(c.payments.length,1);
  assert.equal(c.passes[0].remaining,2);
  blocked(c,player,use);
  blocked(c,desk,{...officeUse,bookingId:seat.id,expectedDue:3500});
});
