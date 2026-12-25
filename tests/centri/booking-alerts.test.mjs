import test from "node:test";
import assert from "node:assert/strict";
import {alertScope,enableAlerts} from "../../app/area/booking-alerts.mjs";
import {portalAction} from "../../lib/portale/multi.mjs";
import {context,center} from "../../lib/centri/hub.mjs";

const player={id:"tp-test",email:"player@example.invalid",role:"player"};
const admin={...player,role:"admin",managed:true};
const clock=context(new Date("2027-01-03T11:00:00Z"));

function fixture(t,account,prefs){
  const venue=center({id:"staff"},{name:"Test",city:"Comun Nuovo"},clock);
  venue.id="comun-nuovo";
  venue.listed=true;
  const before=structuredClone(venue);
  const id="ca-alerts-"+account.id;
  const writes=[];
  const data={id,market:true,alertOwner:account.id,prefs,seen:[]};
  const store={
    all:async()=>[structuredClone(venue)],
    load:async key=>key===id&&prefs?{revision:3,data:structuredClone(data)}:null,
    save:async (item,rev)=>{assert.equal(rev,3);writes.push(item);return true},
    init:async items=>{writes.push(...items)},
  };
  t.mock.method(globalThis,"fetch",async(path,options)=>{
    assert.equal(path,"/api/portale/area");
    assert.equal(options.headers["X-Tap-Profile"],account.id);
    assert.equal(options.credentials,"same-origin");
    return portalAction(store,account,JSON.parse(options.body),{clock});
  });
  t.after(()=>{
    assert.deepEqual(venue,before);
    assert.ok(writes.every(row=>row.id===id&&row.alertOwner===account.id));
  });
  return writes;
}

test("Avvisi · account condivisi, operatore e verifica incompleta non ricevono l’invito",()=>{
  for(const flag of ["desk","operatorOnly","mfa"])assert.equal(alertScope({...player,[flag]:true}),null);
  assert.equal(alertScope(null),null);
  assert.equal(alertScope(player),"bookings");
  assert.equal(alertScope(admin),"staff");
  assert.equal(alertScope({...admin,mfaPending:true}),"staff");
  assert.equal(alertScope(admin,false),"bookings");
  assert.equal(alertScope({...player,managed:true}),"staff");
});

for(const a of [player,admin])test("Avvisi · prima scelta "+a.role+" senza attivare altre categorie",async t=>{
  const writes=fixture(t,a);
  const result=await enableAlerts(a.id,alertScope(a),{available:false},()=>true);
  assert.deepEqual(result,{bellOnly:true});
  assert.equal(writes.length,1);
  assert.equal(writes[0].prefs.bookings,a===player);
  assert.equal(writes[0].prefs.staff,a===admin);
  assert.equal(writes[0].prefs.games,false);
});

test("Avvisi · chi gestisce mantiene le preferenze personali e sportive",async t=>{
  const prefs={staff:false,bookings:true,games:true,cities:["Bergamo"],sport:"Calcetto",since:{bookings:clock.now,games:clock.now}};
  const writes=fixture(t,admin,prefs);
  await enableAlerts(admin.id,"staff",{available:false},()=>true);
  assert.deepEqual(writes[0].prefs,{...prefs,staff:true,since:{...prefs.since,staff:clock.now}});
});

test("Avvisi · cambio sessione e categoria già presente non riscrivono le preferenze",async t=>{
  const writes=fixture(t,admin,{staff:true,bookings:false,games:false,cities:[],sport:"",since:{staff:clock.now}});
  await enableAlerts(admin.id,"staff",{available:false},()=>true);
  await enableAlerts(admin.id,"staff",{available:true},()=>false);
  assert.equal(writes.length,0);
});

test("Avvisi · un giocatore non può abilitare la gestione del centro",async t=>{
  const writes=fixture(t,player);
  await assert.rejects(enableAlerts(player.id,"staff",{available:false},()=>true),/riservati allo staff/);
  assert.equal(writes.length,0);
});

test("Avvisi · la conferma personale mantiene gli avvisi del centro già attivi",async t=>{
  const prefs={staff:true,bookings:false,games:false,cities:[],sport:"",since:{staff:"2026-12-01T10:00:00Z"}};
  const writes=fixture(t,admin,prefs);
  await enableAlerts(admin.id,alertScope(admin,false),{available:false},()=>true);
  assert.deepEqual(writes[0].prefs,{...prefs,bookings:true,since:{...prefs.since,bookings:clock.now}});
});
