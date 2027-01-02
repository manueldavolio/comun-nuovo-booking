import test from "node:test";
import assert from "node:assert/strict";
import {cleanSite,cleanMapping,setupKeys,safeLabel,examplePlan,meetingNote} from "../../app/area/domotica-setup.mjs";

const field={number:1,name:"Coperto",indoor:true,id:"PRIVATE",sessions:[{start:"14:30",end:"15:30",name:"PRIVATE"}],
  windows:[{service:"access",start:"14:15",end:"15:40",pin:"PRIVATE"},{service:"lighting",start:"14:25",end:"15:35",id:"PRIVATE"},
    {service:"heating",start:"13:45",end:"15:30"},{service:"PRIVATE",start:"14:30",end:"15:30"}]};
const report={practice:true,simulation:true,venue:"Centro",id:"PRIVATE",date:"2027-01-08",timezone:"Europe/Rome",
  fields:[field,{...field,number:2,indoor:false,name:"Aperto"}]};
const site={vendor:"Fornitore A",software:"Gestione 2.0",method:"api",token:"PRIVATE",endpoint:"PRIVATE"};
const mapping={lighting:{zone:"Lato A",scheduling:"yes",feedback:"no",token:"PRIVATE"},heating:{zone:"Area B"},PRIVATE:true};
test("Scheda tecnica · nessun export fuori demo, con data non valida o campo estraneo",()=>{
  for(const other of [{practice:false},{simulation:0},{date:"2027-02-29"},{timezone:"UTC"},{fields:[]}]){
    assert.equal(examplePlan({...report,...other},field,site,mapping),null);
  }
  assert.equal(examplePlan(report,{...field,number:5},site,mapping),null);
});
test("Scheda tecnica · contratto inerte, fasce del piano base e soli valori espliciti",()=>{
  const plan=examplePlan(report,{...field,windows:[]},site,mapping);
  assert.equal(plan.version,1);
  assert.equal(plan.source,"demo_daily_plan");
  assert.equal(plan.simulation,true);
  assert.equal(plan.actuationEnabled,false);
  assert.deepEqual(plan.integration,{vendor:"Fornitore A",software:"Gestione 2.0",method:"api"});
  assert.deepEqual(plan.services.lighting,{zone:"Lato A",scheduling:"yes",feedback:"no",intervals:[{start:"14:25",end:"15:35"}]});
  assert.equal(plan.services.heating.feedback,"unknown");
  const txt=meetingNote(plan,report.venue,field.name);
  assert.match(txt,/14:25–15:35/);
  assert.match(txt,/Da chiedere al fornitore/);
  assert.doesNotMatch(JSON.stringify(plan)+txt,/PRIVATE|14:30|token|endpoint|sessions/);
});
test("Scheda tecnica · chiusure, orari locali e impianti scoperti",()=>{
  const closed=examplePlan({...report,closed:true},field);
  assert.ok(Object.values(closed.services).every(s=>!s.intervals.length));
  assert.equal(examplePlan(report,report.fields[1],site,mapping).services.heating,undefined);
  const window=(start,end)=>examplePlan({...report,fields:[{...field,windows:[{service:"access",start,end}]}]},field);
  assert.ok(window("22:30","24:00"));
  assert.equal(window("22:30","24:01"),null);
  assert.equal(window("22:30","21:30"),null);
  assert.equal(window("22:30","23:30Z"),null);
});
test("Scheda tecnica · niente contatti, credenziali, indirizzi di rete o opzioni inattese",()=>{
  for(const s of ["192.168.0.1","https://example.it","example.test","token 1234","PIN 123","Bearer abc","www.example.it","t@example.org","3381234567","A\nB",null,{}])assert.equal(safeLabel(s),"");
  assert.equal(cleanSite({method:"constructor"}).method,"unknown");
  assert.equal(cleanMapping({access:{feedback:"on"}},true).access.feedback,"unknown");
});
test("Scheda tecnica · fornitore per sede e zone per campo separati per profilo",()=>{
  const one=setupKeys("u1","s1",field),two=setupKeys("u1","s1",report.fields[1]);
  assert.equal(one.site,two.site);
  assert.notEqual(one.court,two.court);
  for(const other of [setupKeys("u2","s1",field),setupKeys("u1","s2",field)]){
    assert.notEqual(one.site,other.site);
    assert.notEqual(one.court,other.court);
  }
});
