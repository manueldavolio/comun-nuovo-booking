import test from "node:test";
import assert from "node:assert/strict";
import {directory} from "../../lib/portale/multi.mjs";
import {practiceRequest} from "../../lib/portale/practice.mjs";
import {defaultMargins,facilitiesCsv} from "../../public/centri/facilities.mjs";

const owner={id:"director",role:"owner",email:"owner@example.invalid"};
const manager={...owner,id:"manager",role:"manager"};
const admin={...owner,id:"root",role:"admin"};
const desk={...owner,id:"staff",role:"staff"};
const clock={today:"2027-01-04",now:"2027-01-04T06:00:00Z"};
const request={type:"facilities",id:"comun-nuovo",date:clock.today};
const booking=(start,end,extras={})=>({status:"confirmed",date:clock.today,resourceId:"indoor",start,end,
  id:"SECRET_BOOKING",name:"SECRET_PLAYER",phone:"SECRET_PHONE",userId:"SECRET_USER",...extras});
function setup(){
  const schedule=Array.from({length:7},()=>[{start:"08:00",end:"12:00"},{start:"14:00",end:"23:00"}]);
  const c={id:request.id,name:"=Centro",members:[owner,manager,desk],schedule,listed:false,entrance:{pin:"SECRET_PIN"},
    resources:[{id:"indoor",active:true,name:"Campo 1",indoor:true},{id:"outdoor",active:true,name:"Campo 2"},
      {id:"retired",active:false,name:"SECRET_FIELD",indoor:true}],
    bookings:[booking("09:30","10:30"),booking("08:00","09:00"),booking("10:45","11:00",{status:"block"}),
      booking("14:00","15:00",{resourceId:"outdoor"}),booking("16:00","17:00",{resourceId:"retired"}),
      booking("16:00","17:00",{noShowAt:clock.now}),booking("17:00","18:00",{status:"cancelled"}),
      booking("19:00","20:00",{paused:true}),booking("20:00","21:00",{status:"request"})]};
  const store={load:async id=>id===c.id?{revision:2,data:c}:null};
  const get=(body={},account=manager)=>directory(store,account,{...request,...body},{clock});
  return {c,store,get};
}
test("Impianti · unione per campo e servizio, soli confermati, margini limitati a orari e blocchi",async()=>{
  const {c,get}=setup();
  const margins={...defaultMargins,access:{before:15,after:30}};
  const before=structuredClone(c);
  const plan=await (await get({margins})).json();
  assert.deepEqual(c,before);
  assert.equal(plan.fields.length,2);
  assert.deepEqual(plan.fields.map(f=>f.count),[2,1]);
  const [a,b]=plan.fields;
  assert.deepEqual(a.windows.filter(w=>w.service==="access"),[{service:"access",start:"08:00",end:"10:45",minutes:165}]);
  assert.equal(a.windows.filter(w=>w.service==="heating").length,1);
  assert.equal(a.windows.filter(w=>w.service==="lighting").length,2);
  assert.equal(b.windows.length,2);
  assert.ok(b.windows.every(w=>w.start==="14:00"&&w.service!=="heating"));
  const csv=facilitiesCsv(plan);
  assert.ok(csv.includes('"\'=Centro"'));
  assert.ok(csv.includes('"Accesso presidiato";"08:00";"10:45"'));
  assert.doesNotMatch(JSON.stringify(plan)+csv,/SECRET/);
});
test("Impianti · rispetto della settimana del campo e delle chiusure datate",async()=>{
  const {c,get}=setup();
  c.resources[0].weekly=[[{start:"09:30",end:"10:30"}],null,null,null,null,null,null];
  let plan=await (await get()).json();
  assert.equal(plan.fields[0].review,1);
  assert.ok(plan.fields[0].windows.every(w=>w.start==="09:30"&&w.end==="10:30"));
  c.closures=[{from:clock.today,until:clock.today,reason:"SECRET_REASON"}];
  plan=await (await get()).json();
  assert.equal(plan.closed,true);
  assert.equal(plan.fields[0].review,2);
  assert.ok(plan.fields.every(f=>!f.windows.length));
  assert.doesNotMatch(JSON.stringify(plan),/SECRET/);
});
test("Impianti · permessi riletti a ogni richiesta, dati non validi, ruoli e sedi",async()=>{
  const {c,get}=setup();
  for(const a of [manager,owner,admin])assert.equal((await get({},a)).status,200);
  for(const a of [desk,{...admin,desk:true},{...manager,id:"unknown"},{...manager,id:"player",role:"player"}])
    assert.equal((await get({},a)).status,403);
  c.members=[owner];
  assert.equal((await get()).status,403);
  for(const body of [{date:"2027-02-30"},{date:"2029-01-01"},{margins:null},{margins:{}}])
    assert.equal((await get(body,owner)).status,400);
  for(const after of ["1",-1,3.5,181])assert.equal((await get({margins:{...defaultMargins,lighting:{before:0,after}}},owner)).status,400);
});
test("Impianti · le prove restano private, riservate alla direzione con secondo fattore",async()=>{
  const {c,get,store}=setup();
  const id="tp-venue-d3e00000-0000-4000-8000-00000000a001";
  Object.assign(c,{id,demo:true,listed:false,application:{status:"practice"}});
  const claims={aal:"aal2",session_id:"session"};
  const read=(user,auth=claims)=>practiceRequest(store,user,"directory",{...request,id,practice:true},auth,clock);
  const copy=structuredClone(c);
  assert.equal((await get({id},admin)).status,403);
  assert.equal((await read(admin,{})).status,403);
  assert.equal((await read(owner)).status,403);
  const plan=await (await read(admin)).json();
  assert.equal(plan.practice,true);
  assert.ok(facilitiesCsv(plan).includes("Demo privata"));
  assert.deepEqual(c,copy);
});
