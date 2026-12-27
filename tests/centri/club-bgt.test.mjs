import test from "node:test";
import assert from "node:assert/strict";
import {groupView,groupAction} from "../../lib/portale/club-bgt.mjs";
import {clubContext,emptyClub} from "../../lib/portale/club.mjs";
import {eraseClub,clubExport,pruneClub} from "../../lib/portale/club-privacy.mjs";
function fixture(sport="Calcetto"){
  const db=emptyClub(),clock={today:"2026-12-27",time:"20:00",now:"2026-12-27T19:00:00Z",id:()=>crypto.randomUUID()};
  db.people=["Falco","Leone","Palla","Altro"].map((alias,i)=>({alias,uid:"private-"+i,id:"profile-"+i,code:"secret-"+i}));
  const c={id:"comun-nuovo",name:"Comun Nuovo",listed:true,application:{status:"approved"},bookings:[],resources:[{id:"field",sports:[sport]}]};
  function play(day,players=db.people.slice(0,3)){
    const slot={date:day,start:"17:00",end:"18:00",resourceId:"field",sport};
    const id=clock.id();
    c.bookings.push({...slot,id,status:"confirmed",phone:"privato",total:6000});
    db.attendance.push({...slot,id:clock.id(),centerId:c.id,bookingId:id,recordedAt:day+"T17:10:00Z",players:players.map(p=>p.id)});
  }
  ["2026-10-01","2026-11-18","2026-12-22"].forEach(date=>play(date));
  const player=i=>clubContext(db,{id:"private-"+i,role:"player"},[c],clock);
  const view=i=>groupView(player(i));
  const action=(i,type,opts={})=>groupAction(player(i),{type:"bgt."+type,groupId:db.bgtGroups?.[0]?.id,consent:true,...opts});
  const create=(opts={})=>action(0,"create",{name:"Bergamo 7",mode:"CALCIO_A_5",size:3,...opts});
  return {c,db,play,player,view,create,action};
}
test("Dopo tre date convalidate compare la proposta C5/C7 soltanto per i compagni ricorrenti",()=>{
  const {c,view,play}=fixture();
  assert.deepEqual(view(0).ideas,[{mode:"CALCIO_A_5",times:3,size:3}]);
  assert.equal(view(3).ideas.length,0);
  assert.equal(fixture("Calcio a 7").view(1).ideas[0].mode,"CALCIO_A_7");
  assert.equal(fixture("Tennis").view(0).ideas.length,0);
  play("2026-10-01");play("2026-09-10");play("2026-12-29");
  c.bookings[1].noShow=true;
  assert.equal(view(0).ideas.length,0);
});
test("Solo il capitano trasferisce una rosa confermata, senza dati di account o prenotazione",()=>{
  const {db,c,create,action,view}=fixture();
  const original=structuredClone(c);
  assert.throws(()=>create({consent:false}));assert.throws(()=>create({name:"3381234567"}));
  create();
  assert.equal(db.notifications.length,2);
  assert.equal(view(3).groups.length,0);
  assert.equal(view(1).groups[0].names,undefined);
  assert.deepEqual(view(0).groups[0].names,["Falco"]);
  assert.throws(()=>action(1,"accept",{consent:false}));
  assert.throws(()=>action(3,"accept"));
  assert.throws(()=>action(0,"send",{names:["Falco"]}));
  action(1,"accept");action(2,"accept");action(2,"withdraw");
  const names=["Falco","Leone"];
  assert.throws(()=>action(0,"send",{names:[...names,"Palla"]}));
  assert.throws(()=>action(1,"send",{names}));
  assert.throws(()=>action(0,"send",{names,consent:false}));
  assert.deepEqual(action(0,"send",{names}).handoff,{name:"Bergamo 7",aliases:names,mode:"CALCIO_A_5"});
  assert.throws(()=>action(1,"withdraw"));assert.throws(()=>action(0,"send",{names}));
  assert.equal(view(2).groups.length,0);
  assert.deepEqual(c,original);
  assert.doesNotMatch(JSON.stringify(view(0)),/profile-|private-|privato|secret-|Palla|6000/);
});
test("Ritiro, scadenza, esportazione personale e cancellazione profilo",()=>{
  const {db,action,create,view,player}=fixture();
  create();action(1,"accept");
  const archive=clubExport(player(1)).proposteBGT;
  assert.ok(archive[0].consenso);
  assert.doesNotMatch(JSON.stringify(archive),/Falco|profile-|secret-/);
  eraseClub(player(1),{confirm:true});
  assert.deepEqual(view(0).groups[0].names,["Falco"]);
  assert.doesNotMatch(JSON.stringify(db.bgtGroups),/profile-1/);
  action(0,"withdraw");assert.equal(view(2).groups.length,0);
  pruneClub(db,"2027-01-26");assert.equal(db.bgtGroups.length,0);
});
