import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {bookAction,quote} from "../../lib/centri/book.mjs";
import {readCatalog} from "../../lib/portale/catalog.mjs";
import {studioAction,studioView,studioSeed} from "../../lib/portale/club-studio.mjs";

const day="2026-12-25";
const slot={date:day,resourceId:"pal",sport:"Calcetto",start:"19:00",end:"20:00"};
const centerId="comun-nuovo";
const rule={type:"studio.automatic",centerId,resourceId:"pal",start:"19:00",end:"22:00",hours:3,price:4200,confirm:true};
function fixtures(){
  const clock=context(new Date("2026-12-25T15:15:00Z"));
  const owner={id:"tp-owner",name:"Direzione"},user={id:"tp-private",name:"Mario",role:"player"};
  const me={id:"abc",alias:"Ermes",uid:user.id};
  const c=center(owner,{name:"Sport",city:"Comun Nuovo",address:"Test"},clock);
  Object.assign(c,{id:centerId,listed:true,createdAt:"2026-07-01T10:00:00Z",resources:[
    {id:"pal",name:"Palazzetto",active:true,rates:{Calcetto:6000,Tennis:3000},sports:["Calcetto","Tennis"]},
    {id:"private",name:"Segreto",active:true,public:false,rates:{Tennis:2000},sports:["Tennis"]}
  ]});
  const db={people:[me,{uid:"tp-other",id:"other",alias:"Segreto"}],studio:{}};
  const staff={clock,db,centers:[c],me:null,account:owner,id:clock.id,canManage:id=>id===centerId};
  const player={...staff,me,account:user,canManage:()=>false};
  const action=()=>{
    const row=studioView(staff).reports[0].options.find(o=>o.start===slot.start&&o.sport===slot.sport&&o.duration===60);
    return {type:"studio.publish",key:row.key,centerId,before:row.price,price:4200,confirm:true};
  };
  return {staff,player,c,user,db,action};
}

test("Studio · tariffa puntuale applicata a portale, preventivo e prenotazione, senza modifiche retroattive",async()=>{
  const {c,staff,player,action,user,db}=fixtures();
  const prior={...slot,start:"17:30",end:"18:30",status:"confirmed",total:5400,paid:5400};
  c.bookings.push({...prior});
  const before=structuredClone(db);
  assert.equal(studioAction(staff,action()).saveCenterId,c.id);
  assert.deepEqual(before,db);
  const promoted=studioView(player).offers;
  assert.equal(promoted.length,1);
  assert.equal(promoted[0].price,4200);
  assert.equal(promoted[0].standard,6000);
  assert.match(promoted[0].link,/vista=book.+ora=19%3A00.+center=comun-nuovo/);
  const catalog=await readCatalog({load:async()=>({data:c})},day,60,staff.clock);
  assert.equal(catalog.venues[0].fields[0].options.find(o=>o.start===slot.start&&o.sport===slot.sport).total,4200);
  assert.equal(quote(c,user,slot,staff.clock).total,4200);
  assert.equal(quote(c,user,{...slot,sport:"Tennis"},staff.clock).total,3000);
  assert.equal(quote(c,user,{...slot,end:"20:30"},staff.clock).total,9000);
  const saved=bookAction(c,user,{...slot,type:"book",phone:"+391234567"},staff.clock);
  assert.equal(saved.total,4200);
  assert.equal(studioView(player).offers.length,0);
  studioAction(staff,{type:"studio.withdraw",centerId,offerId:c.studio[0].id,confirm:true});
  assert.equal(c.bookings[1].total,4200);
  assert.deepEqual(prior,c.bookings[0]);
  assert.equal(quote(c,user,slot,staff.clock).total,6000);
});
test("Studio · sconto automatico limitato alla fascia e alle ultime ore, non aumenta prezzi minori",()=>{
  const {c,staff,user,player}=fixtures();
  const original={resourceId:"pal",start:"20:00",end:"23:00",price:4600,hours:2};
  c.settings.discounts=[{...original}];
  studioAction(staff,rule);
  assert.equal(quote(c,user,slot,staff.clock).total,4200);
  assert.equal(quote(c,user,{...slot,end:"20:30"},staff.clock).total,6300);
  assert.equal(quote(c,user,{...slot,sport:"Tennis"},staff.clock).total,3000);
  assert.equal(quote(c,user,{...slot,start:"20:00",end:"21:00"},staff.clock).total,6000);
  assert.equal(quote(c,user,{...slot,start:"18:30",end:"19:30"},staff.clock).total,6000);
  assert.throws(()=>studioAction(staff,rule));
  const [created]=studioView(staff).reports[0].rules;
  assert.throws(()=>studioAction(staff,{type:"studio.disable",centerId,key:JSON.stringify(["pal","20:00","23:00",2,4600]),confirm:true}));
  studioAction(staff,{type:"studio.disable",centerId,key:created.key,confirm:true});
  assert.deepEqual(c.settings.discounts,[original]);
  assert.deepEqual(studioView(player).offers,[]);
});
test("Studio · approvazione esplicita, controllo ruolo e verifica di disponibilità e tariffe in tempo reale",()=>{
  const {c,staff,player,action}=fixtures();
  const request=action(),before=structuredClone(c);
  assert.throws(()=>studioAction(player,{...rule,role:"admin"}));
  assert.throws(()=>studioAction(player,{...request,role:"admin"}));
  assert.throws(()=>studioAction(staff,{...rule,resourceId:"private"}));
  assert.throws(()=>studioAction(staff,{...rule,hours:25}));
  assert.throws(()=>studioAction(staff,{...rule,confirm:false}));
  assert.throws(()=>studioAction(staff,{...request,price:6000}));
  assert.throws(()=>studioAction(staff,{...request,before:9999}));
  assert.deepEqual(c,before);
  c.bookings.push({...slot,status:"block"});
  assert.throws(()=>studioAction(staff,request));
  c.bookings=[];
  c.waitlist.push({...slot,status:"offered",expiresAt:"2026-12-25T16:00:00Z"});
  assert.throws(()=>studioAction(staff,request));
  c.waitlist=[];
  c.closures=[{from:day,until:day,reason:"Chiuso"}];
  assert.throws(()=>studioAction(staff,request));
  assert.equal(studioView(staff).reports[0].minutes,0);
});
test("Studio · avvisi opt-in per sport e centro, alias inattivi con permesso separato, revoca immediata",()=>{
  const {staff,c,player,user,db}=fixtures();
  studioSeed(player);
  const current=studioView(player).offers[0];
  const alert={type:"studio.alert",centerId,active:true,sport:current.sport};
  c.bookings.push(...[user.id,"tp-other"].map(userId=>({...slot,status:"confirmed",date:"2026-10-10",userId,name:"Segreto",phone:"Segreto"})));
  assert.equal(studioView(player).alerts.length,0);
  assert.throws(()=>studioAction(staff,alert));
  studioAction(player,{...alert,sport:"Tennis"});
  assert.equal(studioView(player).alerts.length,0);
  studioAction(player,alert);
  assert.deepEqual(studioView(player).alerts,[current]);
  assert.deepEqual(studioView(staff).reports[0].inactive,[]);
  studioAction(player,{...alert,followUp:true});
  assert.deepEqual(studioView(staff).reports[0].inactive,[{alias:"Ermes",last:"2026-10-10"}]);
  for(const ctx of [staff,player])assert.doesNotMatch(JSON.stringify(studioView(ctx)),/Segreto|tp-private|tp-other/);
  assert.deepEqual(studioView(player).reports,[]);
  assert.equal(studioView({...player,me:null}).offers.length,0);
  const other={...player,me:db.people[1],account:{id:"tp-other"}};
  assert.deepEqual(studioView(other).alerts,[]);
  studioAction(player,{...alert,active:false});
  assert.equal(studioView(player).alerts.length,0);
  assert.deepEqual(studioView(staff).reports[0].inactive,[]);
});
test("Studio · le disponibilità sovrapposte non si sommano e la previsione rispetta prenotazioni e chiusure",()=>{
  const {staff,c}=fixtures();
  c.schedule=Array.from({length:7},()=>[{start:"19:00",end:"21:00"}]);
  const a=studioView(staff).reports[0];
  assert.equal(a.minutes,120);
  assert.equal(a.forecast,null);
  for(const d of ["04","11","18"])c.bookings.push({...slot,status:"confirmed",date:"2026-12-"+d,total:10000,paid:10000});
  c.bookings.push({...slot,status:"confirmed",total:5500,paid:500},
    {...slot,status:"cancelled",total:1000,paid:1000},
    {...slot,status:"confirmed",noShowAt:staff.clock.now,total:1600,paid:1000});
  const unchanged=structuredClone(c);
  const r=studioView(staff).reports[0];
  assert.equal(r.forecast,7500);
  assert.equal(r.received,500);
  assert.equal(r.value,5500);
  assert.equal(r.minutes,60);
  assert.equal(r.count,1);
  assert.equal(r.bands[2].total,30000);
  assert.equal(r.options[0].start,"20:00");
  assert.deepEqual(unchanged,c);
});
test("Studio · consenso push separato, data di pubblicazione stabile, decorrenza delle promozioni automatiche",()=>{
  const {c,staff,player,action}=fixtures();
  const subscribe={type:"studio.alert",centerId,active:true,sport:"Calcetto"};
  studioAction(player,subscribe);
  assert.equal(studioView(player).prefs[0].push,false);
  studioAction(player,{...subscribe,push:true});
  assert.equal(studioView(player).prefs[0].push,true);
  assert.equal(studioView(player).prefs[0].since,player.clock.now);
  const task=action();
  studioAction(staff,task);
  assert.equal(studioView(player).alerts[0].at,staff.clock.now);
  const later={...player,clock:context(new Date("2026-12-25T16:40:00Z"))};
  assert.equal(studioView(later).alerts[0].at,staff.clock.now);
  studioAction(staff,{type:"studio.withdraw",centerId,offerId:c.studio[0].id,confirm:true});
  studioAction(staff,rule);
  const fresh=studioView(later).alerts;
  assert.equal(fresh.find(o=>o.start==="19:00").at,staff.clock.now);
  assert.equal(fresh.find(o=>o.start==="20:30").at,"2026-12-25T16:30:00.000Z");
  assert.ok(fresh.every(o=>o.at<=later.clock.now&&o.at>=staff.clock.now));
  studioAction(later,{...subscribe,push:false});
  assert.equal(studioView(later).prefs[0].push,false);
  assert.ok(studioView(later).alerts.length>0);
});
