import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {demand,playerDemand} from "../../lib/portale/ops-demand.mjs";

const player={id:"SECRET_PLAYER",name:"SECRET_NAME",role:"player",email:"SECRET_EMAIL"};
const date="2027-01-08",start="21:00",sport="Calcetto";
const req={date,id:"comun-nuovo",when:"21:00",minutes:60,start,sport,consent:true,type:"demand.signal"};
const phone={date,start,sport,when:date,calls:3,op:"calls",confirmed:true};
const clock=context(new Date("2027-01-02T09:00:00Z"));
const block={date,resourceId:"A",start,end:"23:00",status:"confirmed",userId:"other",name:"SECRET",id:"X",sport};
function sample(){
  let c=center({id:"staff"},{name:"Centro",city:"Bergamo"},clock);c.id="comun-nuovo";c.listed=true;
  c.resources=[{name:"A",id:"A",sports:[sport],active:true},{name:"B",id:"B",sports:[sport],public:false,active:true}];
  c.bookings=[{...block}];
  let revision=1;
  const store={load:async id=>id===c.id?{data:c,revision}:null,save:async (x,expected)=>{
    if(revision!==expected)return false;
    c=x;revision++;return true;
  }};
  const send=(input={},user=player)=>playerDemand(store,user,{...req,...input},clock);
  const run=(input={})=>demand({rows:[{data:c,revision}],c,input:{date,op:"load",...input},clock,save:async n=>store.save(n,revision)});
  return {run,send,store,get c(){return c},get revision(){return revision}};
}

test("Domanda · preferenza esplicita solo per vere indisponibilità e una sola fascia senza identificativi",async()=>{
  const s=sample();
  const copy=structuredClone(s.c);
  const ask=await s.send({type:"demand.choices",consent:false});
  assert.deepEqual((await ask.json()).starts,["21:00","21:30","22:00"]);
  assert.deepEqual(s.c,copy);
  assert.equal((await s.send({consent:false})).status,400);
  assert.equal((await s.send({when:"19:00"})).status,400);
  assert.equal((await s.send({minutes:30})).status,400);
  assert.equal((await s.send({start:"22:30"})).status,400);
  assert.equal((await s.send({phone:"SECRET",email:"SECRET",ticketId:"SECRET"})).status,200);
  assert.equal((await s.send({minutes:90},{...player,id:"another"})).status,200);
  assert.equal(s.revision,2);
  assert.deepEqual(s.c.lostDemand,[{date,start,sport,calls:0,web:true}]);
  assert.deepEqual(s.c.bookings,copy.bookings);
  assert.equal(s.c.notifications.length,0);
  assert.doesNotMatch(JSON.stringify(await s.run()),/SECRET/);
});
test("Domanda · rifiuta prove, centri privati, operatori, sedi chiuse, duplicati in lista e fasce riaperte",async()=>{
  for(const grant of [{id:""},{desk:true},{role:"admin"},{managed:true},{operatorOnly:true},{id:"staff"}]){
    assert.equal((await sample().send({},{...player,...grant})).status,403);
  }
  for(const change of [{listed:false},{demo:true},{application:{status:"practice"}},{readOnly:true}]){
    const s=sample();Object.assign(s.c,change);
    assert.equal((await s.send()).status,403);assert.equal(s.revision,1);
  }
  const s=sample();
  assert.equal((await s.send({practice:true})).status,403);
  s.c.closures=[{from:date,until:date}];assert.equal((await s.send()).status,400);
  s.c.closures=[];s.c.waitlist=[{...block,status:"waiting",userId:player.id}];assert.equal((await s.send()).status,400);
  s.c.waitlist=[];s.c.resources[1].public=true;assert.equal((await s.send()).status,400);
  s.c.resources[1].public=false;s.c.bookings[0].status="cancelled";assert.equal((await s.send()).status,400);
  assert.equal(s.revision,1);
});
test("Domanda · fasce modulari, riesame sul server e rilevamento concorrenza",async()=>{
  const s=sample();
  s.c.bookings[0].resourceId="B";s.c.fieldGroups=[{whole:"A",parts:["B"]}];
  assert.equal((await s.send({type:"demand.choices"})).status,200);
  s.store.save=async()=>false;
  assert.equal((await s.send()).status,409);
  assert.equal(s.revision,1);
});
test("Domanda · lista deduplicata, nessun nominativo, conteggio telefonate modificabile e segnale web separato",async()=>{
  const s=sample();await s.send();
  const w={...block,userId:"SECRET_USER",phone:"SECRET_PHONE",status:"waiting"};
  s.c.waitlist=[w,{...w,status:"expired"},{...w,userId:"other"},{...w,userId:"Y",status:"booked"},{...w,userId:"Z",resourceId:"B"},
    {...w,userId:"K",status:"offered"},{...w,date:"2027-01-15"}];
  await s.run(phone);await s.run(phone);
  const data=await s.run();
  assert.doesNotMatch(JSON.stringify(data),/SECRET/);
  assert.deepEqual(data.sites[0].cells,[{date,start,sport,waiting:2,calls:3,web:true}]);
  await s.run({...phone,calls:0});
  assert.deepEqual((await s.run()).sites[0].cells,[{date,start,sport,waiting:2,calls:0,web:true}]);
  for(const invalid of [{confirmed:false},{when:"2027-01-15"},{calls:-1},{calls:"2"},{start:"24:00"},{sport:"unknown"}]){
    await assert.rejects(s.run({...phone,...invalid}));
  }
});
