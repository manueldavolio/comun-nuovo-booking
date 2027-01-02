import test from "node:test";
import assert from "node:assert/strict";
import {demoCourts,rehearse,dryRun,readout,time,variants,at} from "../../app/area/domotica.mjs";
import {defaultMargins} from "../../public/centri/facilities.mjs";

const items=[{id:"internal-private-id"}];
const report={venue:"Only inside",simulation:true,practice:true,margins:defaultMargins,date:"2027-01-08",timezone:"Europe/Rome"};
const field={number:1,name:"Not exported",sessions:[],indoor:true,openings:[{start:"09:00",end:"23:00"}]};
const generate=(patch={},extra={})=>demoCourts([{data:{...report,...extra,fields:[{...field,...patch}]}}],items)[0];
const windows=(start,end)=>Object.entries(defaultMargins).map(([service,{before,after}])=>({service,start:time(start-before),end:time(end+after)}));
const session=(start,end)=>({start:time(start),end:time(end),windows:windows(start,end)});
const sample=(court,scene="normal")=>rehearse(court,court.preferred,scene);

test("Simulatore · 21–22, chiusura del turno precedente e sequenza completa con riscontro",()=>{
  const court=generate({sessions:[session(1140,1200)]});
  const model=sample(court);
  assert.deepEqual(model.events.map(e=>time(e.t)),["20:10","20:15","20:45","20:55","21:00","22:00","22:05","22:10","22:15"]);
  assert.equal(model.events[0].list[0].label,"Prima della partita");
  assert.deepEqual(readout(model,1260).state,{heating:true,access:true,lighting:true,booking:true});
  assert.deepEqual(readout(model,1320).state,{heating:false,access:true,lighting:true,booking:false});
  assert.deepEqual(readout(model,1330).state,{heating:false,access:false,lighting:false,booking:false});
  const trace=dryRun(court,model,model.end);
  assert.equal(trace.trace.length,6);
  assert.ok(trace.trace.every(e=>e.observed===e.requested));
  assert.equal(trace.actuationEnabled,false);
  assert.doesNotMatch(JSON.stringify(trace),/internal-private-id|Only inside|Not exported/);
  assert.equal(model.lightMinutes,140);
  assert.deepEqual(court.sessions.length,1);
});
test("Simulatore · due partite consecutive senza falsi spegnimenti, taglio alla chiusura",()=>{
  const court=generate(),model=sample(court,"pair");
  assert.equal(model.slots.lighting.length,1);
  assert.equal(model.slots.lighting[0].end,1380);
  assert.equal(model.lightMinutes,125);
  assert.ok(at(model.slots.access,1320));
  assert.equal(model.heatMinutes,165);
  assert.equal(model.events.find(e=>e.t===1320).list[0].label,"Cambio turno senza interruzione");
  assert.equal(dryRun(court,model,1320).trace.length,3);
  assert.deepEqual(court.sessions,[]);
});
test("Simulatore · la disdetta non cancella il servizio del turno successivo e lo spostamento verifica i conflitti",()=>{
  const court=generate({sessions:[session(1260,1320),session(1320,1350)]});
  assert.equal(variants(court,court.preferred).delayed,null);
  assert.equal(sample(court,"pair").lightMinutes,sample(court).lightMinutes);
  const model=sample(court,"cancel");
  assert.deepEqual(model.slots.lighting,[{start:1315,end:1355}]);
  assert.equal(readout(model,1275).state.heating,true);
  assert.equal(readout(model,1260).state.heating,false);
  assert.deepEqual(court.sessions.length,2);
  assert.deepEqual(sample(generate(),"cancel").slots.lighting,[]);
});
test("Simulatore · slittamento, intervento locale, guasto senza conferma e ripristino",()=>{
  const court=generate(),model=sample(court,"delay");
  assert.deepEqual(model.slots.lighting,[{start:1285,end:1355}]);
  const fault=dryRun(court,model,1285,{},true).trace;
  assert.equal(fault.length,3);
  assert.equal(fault.at(-1).observed,null);
  assert.equal(fault.at(-1).status,"no_feedback");
  assert.equal(readout(model,1285).state.lighting,true);
  const manual=dryRun(court,model,1290,{lighting:false,access:false});
  assert.deepEqual(manual.trace.at(-1),{time:"21:30",service:"lighting",source:"manual",requested:false,observed:false,status:"simulated"});
  assert.equal(readout(model,1290,{access:false}).state.access,true);
  assert.equal(dryRun(court,model,model.end+1),null);
  assert.equal(dryRun({...court,report:{practice:false}},model,1290),null);
});
test("Simulatore · scoperto, chiusure, blocchi, permessi e assenza di spazi",()=>{
  const court=generate({indoor:false,openings:[{start:"20:59",end:"22:00"}]});
  assert.equal(sample(court).lightMinutes,61);
  assert.equal(sample(court).heatMinutes,0);
  assert.equal(variants(court,court.preferred).following,null);
  assert.equal(readout(sample(court),1290,{heating:true}).temperature,null);
  assert.equal(readout(sample(court),1290,{heating:true}).state.heating,undefined);
  assert.ok(!generate({},{closed:true}).preferred);
  assert.equal(generate({openings:[]}).options.length,0);
  assert.equal(generate({},{practice:false}),undefined);
  assert.equal(generate({},{simulation:false}),undefined);
});
test("Domotica · il collegamento alla demo conserva la sezione nel passaggio di accesso",async()=>{
  const {loginPage,enter}=await import("../../app/gioca/account.js");
  let next;
  global.location={origin:"https://test.invalid",search:"?vista=centri&pannello=demo&data=2027-01-08",hash:"#energy",replace:x=>{next=new URL(x)}};
  try{
    loginPage();
    assert.equal(next.hash,"#energy");
    global.location.search=next.search;
    enter({id:"test",role:"admin"});
    assert.equal(next.pathname,"/area");
    assert.equal(next.hash,"#energy");
    assert.equal(next.search,"?vista=centri&pannello=demo&data=2027-01-08");
    global.location.hash="#other";
    loginPage();
    assert.equal(next.hash,"");
  }finally{delete global.location}
});
