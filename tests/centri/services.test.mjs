import {test} from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {portalAction} from "../../lib/portale/multi.mjs";
import {deskLogin} from "../../lib/portale/venues.mjs";
import {profitView} from "../../lib/portale/profit.mjs";
import {bookAction} from "../../lib/centri/book.mjs";

const user=id=>({id,name:id,email:id+"@example.invalid"});
const manager=user("manager"), player=user("player"), desk={...user("desk-test"),email:deskLogin,desk:true};
const clock=context(new Date("2027-01-03T16:30:00Z"));
const later=context(new Date("2027-01-03T19:00:00Z"));
const costs={type:"profit.save",month:"2027-01",field:"pal",staff:2000,energy:1000,other:0,maintenance:500,hourly:100};
function fixture(){
  let c=center(manager,{name:"Test",city:"Bergamo"},clock),revision=1;
  c.id="comun-nuovo";
  c.listed=true;
  c.resources=[{id:"pal",name:"Pala",active:true,sports:["Tennis"],rates:{Tennis:6000}}];
  c.bookings.push({id:"B",resourceId:"pal",date:clock.today,start:"18:00",end:"19:30",name:"Test",
    userId:player.id,total:9000,paid:0,sport:"Tennis",status:"confirmed"});
  const store={all:async()=>[structuredClone(c)],load:async id=>id===c.id?{revision,data:structuredClone(c)}:null,
    save:async (next,v)=>{if(v!==revision)return false;c=structuredClone(next);revision++;return true}};
  const run=(account,action={type:"services.view"},extra={},when=clock)=>portalAction(store,account,
    {centerId:c.id,workspace:"services",office:account!==player,revision,month:costs.month,action,...extra},{clock:when});
  return {run,c:()=>c};
}
async function ok(r){const res=await r; const obj=await res.json();assert.equal(res.status,200,obj.error);return obj.data}
test("Servizi · isolamento profili e centri, nessun accesso implicito del banco",async()=>{
  const {run,c}=fixture();
  assert.equal((await run(player,undefined,{office:true,manager:true})).status,403);
  assert.equal((await run(desk,undefined,{office:false})).status,403);
  assert.equal((await run(desk,costs)).status,403);
  assert.equal((await run(player,costs)).status,400);
  const bar=await ok(run(desk));
  assert.equal(bar.courses,null);assert.equal(bar.profit,null);
  assert.equal((await ok(run(player))).profit,null);
  c().listed=false;
  assert.equal((await run(player)).status,403);
  assert.deepEqual((await (await run(player,{type:"services.list"})).json()).centers,[]);
  assert.equal((await ok(run(manager,costs))).listed,false);
  assert.equal(c().listed,false);
  assert.equal((await run(manager,{type:"pass.issue"})).status,403);
});
test("Servizi · scritture concorrenti, QR letto da banco già aperto, presenze in agenda e recensione",async()=>{
  const {run,c}=fixture();
  const prior=await ok(run(desk));
  const result=await ok(run(player,{type:"visit.issue",bookingId:"B"}));
  const code=result.visits.mine[0].code;
  assert.ok(code);
  assert.equal((await run(manager,costs,{revision:prior.revision})).status,409);
  const updated=await ok(run(desk,{type:"visit.check",code},{revision:prior.revision}));
  assert.equal(updated.visits.arrivals.length,1);
  assert.ok(!JSON.stringify(updated).includes(code));
  assert.equal((await run(desk,{type:"visit.check",code})).status,400);
  const agenda=await (await run(desk,{type:"day",date:clock.today},{workspace:"operator"})).json();
  assert.equal(agenda.bookings[0].arrivals,1);
  assert.throws(()=>bookAction(c(),{id:"manager",role:"owner"},{type:"cancel",id:"B"},clock),/ingresso/);
  const rated=await ok(run(player,{type:"visit.rate",bookingId:"B",scores:[5,4,4,3]},{},later));
  assert.equal(rated.visits.average,4);
  assert.equal((await run(player,{type:"visit.rate",bookingId:"B",scores:[1,1,1,1]},{},later)).status,400);
});
test("Agenda gestore · solo il numero di presenze valide del centro, senza scritture o dettagli personali",async()=>{
  const {run,c}=fixture();
  const get=async (account,workspace="manage")=>{
    const res=await run(account,{type:"get"},{workspace});
    assert.equal(res.status,200);
    return (await res.json()).center;
  };
  c().bookings[0].extras={pizza:2,drink:1};
  c().food={enabled:true,menu:[],reservations:[{id:"T",bookingId:"B",date:clock.today,
    start:"20:00",end:"21:00",userId:player.id,status:"reserved",guests:2,subtotal:500,rate:0}]};
  const issued=await ok(run(player,{type:"visit.issue",bookingId:"B"}));
  const code=issued.visits.mine[0].code;
  const pending=await get(manager);
  assert.ok(!JSON.stringify(pending).includes(code));
  assert.ok(!("arrivals" in pending.bookings[0]));
  await ok(run(desk,{type:"visit.check",code}));
  const v=c().visits[0];
  c().visits.push({...v,userId:"guest-private"},{...v},{...v,userId:"unverified",checkedAt:null},
    {...v,userId:"old",ownerId:"other-owner"},{...v,userId:"moved",start:"17:30"});
  const before=structuredClone(c());
  const agenda=await get(manager);
  assert.deepEqual(agenda.bookings[0],{...before.bookings[0],arrivals:2});
  assert.equal(agenda.food.reservations[0].bookingId,"B");
  assert.ok(!("visits" in agenda));
  assert.ok(!JSON.stringify(agenda).includes("guest-private"));
  for(const account of [manager,player,user("other")]){
    const shown=await get(account,"play");
    assert.ok(!("visits" in shown));
    assert.ok(shown.bookings.every(b=>!("arrivals" in b)));
  }
  assert.equal((await run(player,{type:"get"},{workspace:"manage",staff:true})).status,404);
  assert.deepEqual(c(),before);
  const second=fixture();
  second.c().id="tp-venue-00000000-0000-4000-8000-000000000001";
  second.c().application={status:"approved"};
  const res=await second.run(manager,{type:"get"},{workspace:"manage"});
  assert.ok(!("arrivals" in (await res.json()).center.bookings[0]));
  c().listed=false;
  assert.ok(!("arrivals" in (await get(manager)).bookings[0]));
  c().listed=true;
  c().bookings[0].status="cancelled";
  assert.ok(!("arrivals" in (await get(manager)).bookings[0]));
});
test("Servizi · i ricavi per campo attribuiscono una sola volta le quote di carnet, anche sulle lezioni",async()=>{
  const {run,c}=fixture();
  const code="AA".repeat(16);
  const sale=await ok(run(manager,{type:"pass.issue",kind:"carnet",code,count:2,limit:9000,price:10001,method:"card",confirmed:true}));
  assert.ok(!JSON.stringify(sale).includes(code));
  const claim=await ok(run(player,{type:"pass.claim",code}));
  const id=claim.passes.mine[0].id;
  await ok(run(player,{type:"pass.use",id,bookingId:"B",expectedDue:9000,confirmed:true}));
  const coach=await ok(run(manager,{type:"course.coach",name:"Test",bio:"Tennis"}));
  const created=await ok(run(manager,{type:"course.create",coachId:coach.courses.coaches[0].id,resourceId:"pal",
    sport:"Tennis",date:clock.today,start:"19:30",end:"20:00",capacity:3,title:"Lezione",price:6000}));
  const joined=await ok(run(player,{type:"course.join",id:created.courses.lessons[0].id,expectedTotal:6000,expectedCount:1}));
  await ok(run(player,{type:"pass.use",id,bookingId:joined.passes.bookings.find(b=>b.course).id,expectedDue:6000,confirmed:true}));
  assert.equal(c().payments.length,1);
  assert.equal((await ok(run(manager))).profit.rows[0].advance,10001);
  const row=(await ok(run(manager,costs,{},later))).profit.rows[0];
  assert.deepEqual([row.minutes,row.rentals,row.lessons,row.received,row.pending,row.expenses,row.margin],[120,5001,5000,10001,0,3700,6301]);
  assert.equal(profitView(c(),{manager:true},later,"2026-12").rows[0].margin,null);
  assert.equal((await run(manager,{...costs,hourly:-1})).status,400);
  assert.equal((await run(manager,{...costs,field:"other"})).status,400);
});
test("Redditività · saldi parziali, assenze, prenotazioni storiche, costi e mesi distinti",async()=>{
  const {run,c}=fixture();
  const b=c().bookings[0];b.paid=3000;
  c().bookings.push({...b,id:2,status:"cancelled"},{...b,id:3,noShowAt:clock.now,paid:0},
    {...b,id:4,date:"2026-12-27"},{...b,id:5,originTable:"bookings",paid:0});
  const data=await ok(run(manager,costs,{},later));
  const r=data.profit.rows[0];
  assert.deepEqual([r.minutes,r.unverified,r.pending,r.received,r.margin],[180,9000,15000,3000,-800]);
  const second=await ok(run(manager,undefined,{month:"2026-12"},later));
  assert.equal(second.profit.rows[0].received,3000);
  assert.equal(second.profit.rows[0].expenses,null);
});
