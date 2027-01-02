import test from "node:test";
import assert from "node:assert/strict";
import {season} from "../../lib/portale/ops-season.mjs";
import {context} from "../../lib/centri/hub.mjs";

const clock=context(new Date("2027-01-02T08:00:00Z")),date="2027-01-04";
const account={id:"mgr",role:"manager"};
const source="comun-nuovo",other="tp-venue-00000000-0000-4000-8000-000000000001";
const block={resourceId:"A",date,start:"17:00",end:"18:00",status:"block"};
const booked={...block,id:"one",name:"PRIVATE",phone:"PRIVATE",sport:"Basket",status:"confirmed",userId:"athlete"};
const preference={category:"Scuole",name:"Scuola blu",sport:"Basket",priority:3,duration:60,from:date,until:"2027-01-18",
  choices:[{weekday:0,start:"17:00"},{weekday:1,start:"17:00"}],network:true};
const shift={alias:"Operatore A",shiftDate:date,role:"Presidio",start:"17:00",end:"18:00",travel:30};
function venue(id,name){
  return {id,name,listed:true,application:{status:"approved"},members:[account],
    resources:[{id:"A",name:"Palazzetto",active:true,sports:["Basket"],rates:{Basket:5000}}],
    settings:{},bookings:[],waitlist:[],notifications:[],points:{},payments:[],checkouts:[]};
}
function setup(){
  const s=[venue(source,"Blu"),venue(other,"Gialla")];
  const call=(module,op="load",payload={},index=0,override={})=>{
    const c=s[index];
    return season({c,rows:s.map(data=>({data,revision:1})),input:{date,id:c.id,module,op,...payload},clock,account,practice:false,
      save:async item=>{assert.equal(item.id,c.id);s[index]=item},...override});
  };
  return {s,call};
}
test("Stagione · priorità, scelta in rete, alternative e chiusure, conferma limitata alla sede",async()=>{
  const {s,call}=setup();
  s[0].closures=[{from:"2027-01-11",until:"2027-01-11"}];
  s[1].bookings=[{...block,date:"2027-01-11"}];
  await call("season","add",preference);
  await call("season","add",{...preference,name:"Scuola oro",priority:1});
  const first=(await call("season")).requests;
  assert.equal(first[0].name,"Scuola oro");
  assert.deepEqual(first[0].slots.map(s=>[s.siteId,s.date,s.choice,s.total]),[
    [source,date,1,5000],[source,"2027-01-12",2,5000],[source,"2027-01-18",1,5000]]);
  assert.ok(first[1].slots.every(s=>s.siteId===other));
  const q=first[0],args={key:q.id,slots:q.slots,confirm:true};
  await assert.rejects(call("season","approve",{...args,confirm:false}));
  await assert.rejects(call("season","approve",args,1));
  await assert.rejects(call("season","approve",{...args,slots:[{...q.slots[0],total:0}]}));
  assert.equal(s[0].bookings.length,0);
  await call("season","approve",args);
  assert.equal(s[0].bookings.length,3);
  assert.equal(s[0].notifications.length+s[0].payments.length+s[0].checkouts.length,0);
  assert.ok(s[0].bookings.every(b=>b.userId===null&&!b.whatsapp&&!b.paid&&b.total===5000&&b.seasonCategory==="Scuole"));
  assert.equal((await call("season")).requests[0].slots.length,0);
  await assert.rejects(call("season","approve",args));
  await call("season","approve",{key:first[1].id,slots:first[1].slots,confirm:true},1);
  assert.equal(s[1].bookings.filter(s=>s.status==="confirmed").length,3);
  await call("season","remove",{key:q.id});
  assert.equal(s[0].bookings.length,3);
});
test("Stagione · ricalcolo dopo revoca, tariffa, campi modulari, limite orario e lista d’attesa",async()=>{
  const {s,call}=setup();
  await call("season","add",{...preference,choices:preference.choices.slice(0,1)});
  const q=(await call("season")).requests[0],args={key:q.id,slots:q.slots,confirm:true};
  await assert.rejects(call("season","approve",args,0,{rows:[{data:s[0]}]}));
  s[0].resources[0].rates.Basket+=100;
  await assert.rejects(call("season","approve",args));
  s[0].resources[0].rates.Basket-=100;
  s[0].waitlist=[{...block,status:"offered",expiresAt:"2027-01-04T11:00:00Z"}];
  s[1].fieldGroups=[{whole:"A",parts:["a","b"]}];
  s[1].bookings=[{...block,resourceId:"a"}];
  s[0].bookings=[{...block,date:"2027-01-11"}];
  s[1].resources[0].weekly=[[],null,null,null,null,null,null];
  await assert.rejects(call("season","approve",args));
  const current=(await call("season")).requests[0];
  assert.deepEqual(current.missed,[date,"2027-01-11"]);
  assert.equal(current.slots.length,1);
  await assert.rejects(call("season","approve",{...args,slots:current.slots},0,{save:async()=>{throw Error("Conflitto")}}),/Conflitto/);
  assert.deepEqual(s[0].bookings,[{...block,date:"2027-01-11"}]);
});
test("Stagione · richieste non valide e dati isolati",async()=>{
  const {s,call}=setup();
  for(const p of [{name:"<svg>"},{sport:"XYZ"},{from:"2026-01-01"},{duration:31},{priority:0},{choices:[]},{choices:[{weekday:0,start:"23:30"}]}])
    await assert.rejects(call("season","add",{...preference,...p}));
  await assert.rejects(call("season","load",{id:other}));
  await assert.rejects(call("season","load",{date:"2027-02-29"}));
  assert.equal(s[0].opsSeason,undefined);
});
test("Turni · presidio continuo, finestre scoperte e sovrapposizioni",async()=>{
  const {s,call}=setup();
  s[0].bookings=[booked,{...booked,id:"second",start:"17:30",end:"19:00"},{...booked,id:"third",start:"20:00",end:"21:00",noShow:true}];
  assert.deepEqual((await call("staff")).days[0].gaps,[{start:"17:00",end:"19:00"}]);
  await call("staff","add",{...shift,start:"17:10"});
  await call("staff","add",{...shift,alias:"B2",role:"Bar"});
  await assert.rejects(call("staff","add",{...shift,alias:"OPERATORE A"}),/Sovrapposizione/);
  await assert.rejects(call("staff","add",{...shift,start:"18:15",end:"20:00",travel:10},1),/Trasferimento/);
  await call("staff","add",{...shift,start:"18:30",end:"20:00",travel:10},1);
  const data=await call("staff");
  assert.equal(data.shifts.length,3);
  assert.deepEqual(data.days[0].gaps,[{start:"17:00",end:"17:10"},{start:"18:00",end:"19:00"}]);
  await assert.rejects(call("staff","remove",{key:data.shifts.at(-1).id}));
  await call("staff","remove",{key:data.shifts.at(-1).id},1);
  assert.equal((await call("staff")).shifts.length,2);
});
test("Turni · viaggio tra giorni diversi e orari fuori settimana",async()=>{
  const {call}=setup();
  await call("staff","add",{...shift,start:"22:00",end:"24:00"});
  await assert.rejects(call("staff","add",{...shift,shiftDate:"2027-01-05",start:"00:20",end:"01:00"},1),/Trasferimento/);
  for(const p of [{shiftDate:"2027-01-11"},{travel:-4},{start:"26:00"},{role:"xxx"}])
    await assert.rejects(call("staff","add",{...shift,...p}));
});
test("Comune · quote e prenotazioni con presenze QR o attestazione, mai doppie o future",async()=>{
  const {s,call}=setup(),c=s[0],old={...booked,date:"2027-01-01",seasonCategory:"Scuole"};
  c.bookings=[old,{...old,id:"two",start:"18:00",end:"19:30"},{...booked,id:"future"},
    {...old,id:"three",noShowAt:clock.now},{...old,id:"four",status:"cancelled"},block];
  c.visits=["owner","other"].map(userId=>({...old,bookingId:old.id,ownerId:old.userId,userId,checkedAt:clock.now}));
  const period={from:"2027-01-01",until:"2027-01-31"};
  const targets={Scuole:300,Giovanili:null,Associazioni:null,"Altri utenti":0};
  await call("town","targets",{...period,targets});
  const set=(key,category,attended)=>call("town","classify",{...period,key,category,attended});
  await set("one","Scuole",true);
  await set("two","Giovanili",true);
  await assert.rejects(set("future","Giovanili",true));
  const data=await call("town");
  assert.deepEqual(data.totals[0],{category:"Scuole",count:1,target:300,booked:60,qr:60,manual:0,attended:60});
  assert.equal(data.totals[1].manual,90);
  assert.equal(data.totals.at(-1).attended,0);
  assert.equal(data.slots.length,3);
  assert.doesNotMatch(JSON.stringify(data),/PRIVATE|athlete/);
  s[0].bookings[1].end="19:00";
  assert.equal((await call("town")).totals[1].manual,0);
  assert.equal((await call("town","previewPeriod",{...period,until:period.from})).slots.length,2);
});
test("Stagione · una squadra non viene proposta contemporaneamente in due centri",async()=>{
  const {call}=setup();
  await call("season","add",preference);
  await assert.rejects(call("season","add",preference,1),/già inserita/);
  await call("season","add",{...preference,choices:[{weekday:0,start:"17:30"}],priority:4},1);
  const items=(await call("season")).requests;
  assert.equal(items[1].slots.length,0);
  assert.equal(items[1].missed.length,3);
});
