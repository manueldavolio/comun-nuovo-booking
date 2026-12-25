import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {requests,requestAlerts} from "../../lib/centri/richieste.mjs";
import {bookAction} from "../../lib/centri/book.mjs";
const ctx=context(new Date("2027-01-03T10:00:00Z"));
const p={id:"tp-client",name:"Nome privato",role:"player",email:"no@example.invalid"},z={...p,id:"tp-second"};
const boss={id:"tp-boss",name:"Centro",role:"owner"},other={...boss,id:"tp-another"};
const create={type:"richieste.create",sport:"Calcetto",date:"2027-01-04",from:"18:00",until:"21:00",minutes:60,budget:7000,radius:5,indoor:true};
function setup(){
  const m=new Map();
  function club(owner,name,city,lat){
    const c=center(owner,{name,city,portal:{listed:true,fields:[{name:"Campo",indoor:true,rates:[{sport:"Calcetto",price:6000}]}]}},ctx);
    c.staseraPoint={lat,lng:9.6};
    m.set(c.id,c);
    return c;
  }
  const a=club(boss,"Esempio uno","Comun Nuovo",45.6),b=club(other,"Esempio due","Stezzano",45.62);
  const far=club(boss,"Lontano","Altro comune",46.0);
  club(boss,"Privato","Comun Nuovo",45.6).listed=false;
  club(boss,"In sospeso","Comun Nuovo",45.6).application={status:"pending"};
  club(boss,"Esterno","Comun Nuovo",45.6).resources[0].indoor=false;
  const store={load:async id=>m.has(id)?{data:structuredClone(m.get(id)),revision:1}:null,all:async()=>structuredClone([...m.values()]),init:async rows=>rows.forEach(r=>m.set(r.id,r)),save:async r=>!!m.set(r.id,r)};
  const run=(auth,c,action={type:"richieste.feed"})=>requests(store,auth,c.id,action,ctx);
  const receive=async()=>{await run(p,a,create);return (await run(other,b)).incoming[0]};
  return {a,b,far,run,receive,board:()=>m.get("ca-requests-v1")};
}
test("Cerco campo, solo centri approvati compatibili, distanza e dati personali",async()=>{
  const {run,a,b,far,receive,board}=setup();
  const r=await receive();
  assert.ok(r.choices.length);
  assert.doesNotMatch(JSON.stringify(r),/tp-client|Nome privato|@example|phone|email|uid/);
  assert.equal((await run(p,a)).mine[0].reached,2);
  assert.deepEqual((await run(boss,far)).incoming,[]);
  assert.deepEqual((await run(z,b)).incoming,[]);
  await assert.rejects(run(p,a,create));
  await assert.rejects(run(z,b,{type:"richieste.reply",id:r.id,...r.choices[0]}));
  assert.equal(requestAlerts(board(),b,other.id,true,ctx)[0].category,"staff");
});
test("Cerco campo, il prezzo si verifica sul server e un turno occupato sparisce dalle risposte",async()=>{
  const {run,a,b,receive,board}=setup();
  const r=await receive();
  const reply={type:"richieste.reply",id:r.id,...r.choices[0]};
  await assert.rejects(run(other,b,{...reply,total:10}));
  await run(other,b,reply);
  await run(other,b,reply);
  assert.equal((await run(p,a)).mine[0].responses.length,1);
  assert.equal(requestAlerts(board(),b,p.id,false,ctx)[0].category,"bookings");
  assert.deepEqual(requestAlerts(board(),b,other.id,true,ctx),[]);
  assert.equal(b.bookings.length,0);
  bookAction(b,z,{...r.choices[0],type:"book",phone:"00000000"},ctx);
  assert.deepEqual((await run(p,a)).mine[0].responses,[]);
  await assert.rejects(run(other,b,reply));
  const close={type:"richieste.close",id:r.id};
  await assert.rejects(run(other,b,close));
  await run(p,a,close);
  assert.deepEqual((await run(other,b)).incoming,[]);
});
test("Cerco campo, limiti di data e budget, accesso e geolocalizzazione",async()=>{
  const {run,a,b}=setup();
  for(const opts of [{date:"2027-02-29"},{minutes:55},{budget:0},{until:"17:30"},{from:"08:15"},{radius:1000}])await assert.rejects(run(p,a,{...create,...opts}));
  await assert.rejects(run({...p,id:"ospite-1"},a,create));
  delete a.staseraPoint;
  await assert.rejects(run(p,a,create));
  await run(p,a,{...create,radius:0,budget:4900});
  assert.equal((await run(p,a)).mine[0].reached,1);
  assert.deepEqual((await run(boss,a)).incoming[0].choices,[]);
  assert.deepEqual((await run(other,b)).incoming,[]);
});
