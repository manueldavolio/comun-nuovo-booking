import test from "node:test";
import assert from "node:assert/strict";
import {directory} from "../../lib/portale/multi.mjs";
import {practiceRequest} from "../../lib/portale/practice.mjs";

const admin={id:"director",role:"admin",email:"director@example.invalid"};
const auth={aal:"aal2",session_id:"session"};
const date="2027-01-04";
const clock={today:date,now:date+"T07:00:00Z"};
const id="tp-venue-d3e00000-0000-4000-8000-00000000a001";
const slot=(start,end)=>({start,end});
const booking=(start,end,extras={})=>({...slot(start,end),date,status:"confirmed",
  resourceId:"SECRET_INDOOR",sport:"SECRET_SPORT",id:"SECRET_ID",name:"SECRET_PLAYER",
  phone:"SECRET_PHONE",note:"SECRET_NOTE",...extras});
const block=(start,end)=>booking(start,end,{status:"block"});
function fixture(){
  const center={id,name:"Sede",demo:true,listed:false,application:{status:"practice"},
    resources:[{id:"SECRET_INDOOR",name:"Palestra",active:true,indoor:true},
      {id:"SECRET_OUTDOOR",name:"Campo",active:true,indoor:false}],
    schedule:Array.from({length:7},()=>[slot("08:00","12:00"),slot("14:00","24:00")]),
    bookings:[booking("10:00","11:00"),booking("09:00","10:00"),
      booking("15:00","16:00",{resourceId:"SECRET_OUTDOOR"})]};
  const store={load:async key=>key===center.id?{data:center,revision:1}:null};
  const get=(params={},actor=admin,claims=auth)=>practiceRequest(store,actor,"directory",
    {id,type:"facilities",practice:true,date,...params},claims,clock);
  const fields=async params=>{
    const response=await get(params);
    assert.equal(response.status,200);
    const plan=await response.json();
    assert.equal(plan.simulation,true);
    assert.equal(plan.practice,true);
    assert.doesNotMatch(JSON.stringify(plan),/SECRET/);
    return plan.fields;
  };
  return {center,store,get,fields};
}

test("Domotica · tempi individuali anonimi, finestre unite e nessun dato di contatto",async()=>{
  const {center,fields}=fixture();
  center.bookings.push(block("11:04","11:45"),block("08:00","08:41"),
    block("08:30","08:46"),booking("08:47","09:00",{status:"block",paused:true}));
  const before=structuredClone(center);
  const [inside,outside]=await fields();
  assert.deepEqual(center,before);
  assert.deepEqual(inside.openings,[slot("08:46","11:04"),slot("11:45","12:00"),slot("14:00","24:00")]);
  assert.deepEqual(inside.sessions,[
    {start:"09:00",end:"10:00",windows:[
      {service:"access",start:"08:46",end:"10:10",minutes:84},
      {service:"lighting",start:"08:55",end:"10:05",minutes:70},
      {service:"heating",start:"08:46",end:"10:00",minutes:74}]},
    {start:"10:00",end:"11:00",windows:[
      {service:"access",start:"09:45",end:"11:04",minutes:79},
      {service:"lighting",start:"09:55",end:"11:04",minutes:69},
      {service:"heating",start:"09:15",end:"11:00",minutes:105}]}
  ]);
  assert.equal(inside.windows.length,3);
  assert.deepEqual(inside.windows.find(w=>w.service==="heating"),
    {service:"heating",start:"08:46",end:"11:00",minutes:134});
  assert.deepEqual(outside.sessions[0].windows.map(w=>w.service),["access","lighting"]);
  assert.deepEqual(outside.openings,center.schedule[0]);
});

test("Domotica · esclusione di assenze, sospensioni, richieste e fasce non valide",async()=>{
  const {center,fields}=fixture();
  center.resources[0].weekly=[[slot("09:30","11:30"),slot("22:30","24:00")],null,null,null,null,null,null];
  center.bookings.push(...[{status:"cancelled"},{status:"request"},{noShowAt:clock.now},{noShow:true},
    {hold:true},{paused:true},{date:"2027-01-05"}].map(extra=>booking("22:30","23:00",extra)),
    booking("23:00","24:00"),block("10:30","11:00"));
  let [field]=await fields();
  assert.equal(field.review,2);
  assert.deepEqual(field.openings,[slot("09:30","10:30"),slot("11:00","11:30"),slot("22:30","24:00")]);
  assert.equal(field.count,1);
  assert.equal(field.sessions.length,1);
  assert.ok(field.sessions[0].windows.every(w=>w.end==="24:00"&&w.start>="22:30"));
  center.bookings.push(block("12:72","13:00"));
  [field]=await fields();
  assert.deepEqual([field.openings,field.sessions,field.windows],[[],[],[]]);
  center.closures=[{from:date,until:date,reason:"SECRET_REASON"}];
  for(const closed of await fields())assert.deepEqual([closed.openings,closed.sessions,closed.windows],[[],[],[]]);
});

test("Domotica · ora civile di Roma, salto di marzo e ora ripetuta di ottobre",async()=>{
  const {center,fields}=fixture();
  center.schedule[6]=[slot("00:00","04:00")];
  const spring="2027-03-28",autumn="2027-10-31";
  center.bookings=[spring,autumn].flatMap(d=>[
    booking("01:00","02:00",{date:d}),booking("02:00","03:00",{date:d}),booking("03:00","04:00",{date:d})]);
  const [march]=await fields({date:spring});
  assert.deepEqual(march.openings,[slot("00:00","02:00"),slot("03:00","04:00")]);
  assert.equal(march.sessions.length,2);
  assert.equal(march.review,1);
  assert.ok(march.sessions[0].windows.every(w=>w.end==="02:00"));
  assert.ok(march.sessions[1].windows.every(w=>w.start==="03:00"));
  const [october]=await fields({date:autumn});
  assert.deepEqual(october.openings,[slot("00:00","04:00")]);
  assert.equal(october.sessions.length,3);
});

test("Domotica · esclusiva della demo della Direzione con MFA, nessuna attivazione via parametri",async()=>{
  const {center,store,get}=fixture();
  for(const subject of [{...admin,desk:true},{...admin,role:"owner"},{...admin,role:"manager"}])
    assert.equal((await get({},subject)).status,403);
  for(const claims of [{},{aal:"aal2"},{...auth,aal:"aal1"}])assert.equal((await get({},admin,claims)).status,403);
  assert.equal((await directory(store,admin,{id,type:"facilities",practice:true},{clock})).status,403);
  center.listed=true;
  assert.equal((await get()).status,403);
  Object.assign(center,{id:"comun-nuovo",demo:false,application:{status:"approved"}});
  assert.equal((await get({id:center.id})).status,403);
  const response=await directory(store,admin,{id:center.id,type:"facilities",practice:true},{clock});
  assert.equal(response.status,200);
  const plan=await response.json();
  assert.equal(plan.practice,false);
  assert.ok(plan.fields.every(f=>!("sessions" in f)&&!("openings" in f)));
  assert.doesNotMatch(JSON.stringify(plan),/SECRET/);
});
