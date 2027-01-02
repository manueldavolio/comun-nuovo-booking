import test from "node:test";
import assert from "node:assert/strict";
import {rain} from "../../lib/portale/ops-rain.mjs";
import {context} from "../../lib/centri/hub.mjs";
import {practiceSites} from "../../lib/portale/ops-network.mjs";

const date="2027-01-08",clock=context(new Date("2027-01-02T08:00:00Z"));
const account={id:"tp-11111111-2222-4222-8333-123456789abc",role:"owner"};
const field=(id,indoor,sport="Calcio a 7")=>({id,indoor,name:id,active:true,sports:[sport],rates:{[sport]:5000}});
const slot={id:"b1",name:"Squadra Privata",userId:null,date,start:"18:00",end:"19:00",resourceId:"out",
  status:"confirmed",sport:"Calcio a 7",total:7000,paid:0,parts:1,shares:[{id:"quota",amount:7000,paid:0,index:1}],phone:"",
  extras:{},whatsapp:false,note:"",paymentPlace:"office",createdAt:clock.now};
function venue(n,resources){
  return {id:"tp-venue-00000000-0000-4000-8000-00000000000"+n,listed:true,members:[account],
    name:"Centro "+n,resources,application:{status:"approved"},settings:{paymentPlace:"reception"},points:{},
    bookings:[],notifications:[],payments:[],checkouts:[],waitlist:[],networkName:"Rete"};
}
function setup(){
  const c=venue(1,[field("out",false)]),other=venue(2,[field("in",true)]),stranger=venue(3,[field("PRIVATE",true)]);
  c.bookings=[structuredClone(slot)];
  stranger.members=[{id:"tp-99999999-2222-4222-8333-123456789abc",role:"owner"}];
  const saved=[];
  const call=(payload={},overrides={})=>rain({rows:[c,other,stranger].map(data=>({data,revision:1})),c,
    input:{date,id:c.id,op:"load",...payload},account,clock,practice:false,save:async(...changed)=>saved.push(changed),...overrides});
  const first=async()=>{const b=(await call()).bookings[0];return {op:"move",original:b,option:b.options[0],accepted:true,confirmed:true}};
  return {c,other,stranger,call,saved,first};
}

test("Pioggia · limitata alla rete autorizzata, seconda verifica dei permessi e separazione della demo",async()=>{
  const {c,other,call}=setup();
  const data=await call();
  assert.equal(data.covered,1);
  assert.doesNotMatch(JSON.stringify(data),/Privata|PRIVATE|quota/);
  assert.equal((await call({},{account:{role:"admin",id:"admin"}})).covered,1);
  await assert.rejects(call({},{account:{role:"player",id:"player"}}));
  await assert.rejects(call({},{account:{...account,desk:true}}));
  other.listed=false;
  assert.equal((await call()).covered,0);
  c.listed=false;
  c.id=practiceSites[0];other.id=practiceSites[1];
  c.application=other.application={status:"practice"};
  const practice={practice:true,account:{id:"admin",role:"admin"}};
  assert.equal((await call({},practice)).covered,1);
  await assert.rejects(call({},{practice:true}));
  await assert.rejects(call());
  other.networkName="Altra";
  assert.equal((await call({},practice)).covered,0);
});

test("Pioggia · opzioni con priorità locale, vincoli sullo sport, blocchi, lista d’attesa, orari e campi divisibili",async()=>{
  const {c,other,call}=setup();
  c.resources.push(field("local",true),field("local-five",true,"Calcetto"),field("indoor2",true,"Basket"));
  c.bookings.push({...slot,id:"block",resourceId:"local",status:"block"});
  other.resources[0].weekly=[null,null,null,null,[{start:"18:00",end:"21:00",rates:{}}],null,null];
  other.fieldGroups=[{whole:"in",parts:["a","b"]}];
  other.bookings=[{...slot,resourceId:"b"}];
  other.waitlist=[{...slot,resourceId:"a",start:"19:00",end:"20:00",status:"offered",expiresAt:"2027-01-03T08:00:00Z"}];
  const list=(await call()).bookings[0].options;
  assert.equal(list[0].siteId,c.id);assert.equal(list[0].sport,slot.sport);
  assert.ok(list.every(x=>x.resourceId!=="indoor2"&&(x.sport==="Calcetto")===x.changed));
  assert.deepEqual(list.filter(x=>x.siteId===other.id).map(x=>x.start),["20:00"]);
  other.closures=[{from:date,until:date}];
  assert.ok((await call()).bookings[0].options.every(x=>x.siteId===c.id));
});
test("Pioggia · trasferimento atomico a cinque con assenso separato, mantiene identità e saldo senza notifiche",async()=>{
  const {c,other,call,saved,first}=setup();
  other.resources=[field("in",true,"Calcetto")];
  const before=structuredClone([c,other]),input=await first();
  await assert.rejects(call(input),/cinque/);
  await assert.rejects(call({...input,accepted:false,acceptedChange:true}));
  await assert.rejects(call({...input,confirmed:false,acceptedChange:true}));
  assert.equal(saved.length,0);
  await call({...input,acceptedChange:true});
  assert.equal(saved.length,1);assert.equal(saved[0].length,2);
  const [a,b]=saved[0],moved=b.bookings[0];
  assert.equal(a.bookings.length,0);
  assert.equal(moved.id,slot.id);assert.equal(moved.sport,"Calcetto");
  assert.equal(moved.status,"confirmed");assert.equal(moved.total,7000);assert.equal(moved.paid,0);
  assert.equal(moved.paymentPlace,"reception");assert.deepEqual(moved.shares,slot.shares);
  assert.equal(a.notifications.length+b.notifications.length+a.payments.length+b.payments.length,0);
  assert.deepEqual(a.rainHistory,b.rainHistory);
  assert.deepEqual([c,other],before);
});

test("Pioggia · spostamento locale e conflitto su due sedi senza modifica dell’originale",async()=>{
  const {c,other,call,saved,first}=setup();
  const input=await first();
  const before=structuredClone([c,other]);
  await assert.rejects(call(input,{save:async()=>{throw Error("Conflitto")}}),/Conflitto/);
  assert.deepEqual([c,other],before);
  c.resources.push(field("local",true));
  const local=await first();
  await call(local);
  assert.equal(saved[0].length,1);
  assert.equal(saved[0][0].bookings[0].resourceId,"local");
  assert.equal(saved[0][0].bookings[0].paymentPlace,"office");
});

test("Pioggia · prezzi e disponibilità ricontrollati, nessun bypass per prenotazioni vincolate",async()=>{
  const {c,other,call,saved,first}=setup();
  const input=await first();
  for(const delta of [{paid:2000},{networkRedemption:{}},{bgtSync:{}},{bgtFixture:true},{seriesId:"s"},{extras:{pizza:1}},
    {originTable:"bookings"},{deposit:1},{userId:"player"},{phone:"333333333"},{seasonRequest:"s"},{note:"Riservata"}]){
    c.bookings=[{...slot,...delta}];
    await assert.rejects(call(input));
  }
  c.bookings=[slot];c.games=[{bookingId:"b1"}];await assert.rejects(call(input));delete c.games;
  c.checkouts=[{bookingId:"b1",status:"open"}];await assert.rejects(call(input));c.checkouts=[];
  c.visits=[{bookingId:"b1",checkedAt:clock.now}];await assert.rejects(call(input));delete c.visits;
  c.food={reservations:[{bookingId:"b1"}]};await assert.rejects(call(input));delete c.food;
  c.passes=[{uses:[{bookingId:"b1"}]}];await assert.rejects(call(input));delete c.passes;
  other.resources[0].rates[slot.sport]=6000;await assert.rejects(call(input));other.resources[0].rates[slot.sport]=5000;
  other.bookings=[{...slot,id:"occupied",resourceId:"in"}];await assert.rejects(call(input));
  assert.equal(saved.length,0);
});
test("Pioggia · ripristino atomico demo da entrambe le sedi, stato invariato e sblocco reset",async()=>{
  const {linked}=await import("../../lib/portale/ops-network.mjs");
  const {c,other,call}=setup();
  for(const [index,venue] of [c,other].entries()){
    venue.id=practiceSites[index];venue.listed=false;venue.application={status:"practice"};
  }
  const opts={practice:true,account:{id:"admin",role:"admin"}};
  const source=(await call({},opts)).bookings[0],stored=[];
  await call({op:"move",original:source,option:source.options[0],confirmed:true,accepted:true},
    {...opts,save:async(...rows)=>stored.push(...structuredClone(rows))});
  const [a,b]=stored;
  assert.ok(linked(a)&&linked(b));
  const actions=(s,payload)=>rain({...opts,c:s,clock,input:{id:s.id,date,op:"load",...payload},
    rows:[a,b].map(data=>({data})),save:async(...targets)=>stored.splice(0,2,...targets)});
  const id=a.rainHistory[0].id;
  const input={op:"reverse",moveId:id,confirmed:true};
  assert.ok((await actions(b)).history[0].reversible);
  assert.doesNotMatch(JSON.stringify(await actions(b)),/Privata|quota/);
  b.bookings[0].paid=1000;
  assert.equal((await actions(a)).history[0].reversible,false);
  await assert.rejects(actions(a,input));
  b.bookings[0].paid=0;
  a.bookings.push({...slot,id:"other",status:"block"});
  await assert.rejects(actions(a,input));
  a.bookings=[];
  await assert.rejects(actions(a,{...input,confirmed:false}));
  await actions(b,input);
  assert.deepEqual(stored[1].bookings,c.bookings);
  assert.deepEqual(stored[0].bookings,other.bookings);
  assert.ok(!linked(stored[0])&&!linked(stored[1]));
  assert.doesNotMatch(JSON.stringify(stored[0].rainHistory),/Privata|quota/);
});
