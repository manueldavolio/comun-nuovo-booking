import test from "node:test";
import assert from "node:assert/strict";
import {center,context,execute,view} from "../../lib/centri/hub.mjs";
import {networkPass} from "../../lib/portale/ops-pass.mjs";

const clock=context(new Date("2027-01-02T09:00:00Z")),date="2027-01-08";
const account={id:"mgr",name:"Direzione",role:"owner",email:"mgr@example.invalid"};
const user={id:"player",name:"Privato",role:"player"};
const issue={reference:"A-002",society:"Società Prova",minutes:180,price:10000,method:"cash",received:true,until:date};
function fixture(){
  const sites=["one","two","three"].map((id,index)=>{
    const site=center(account,{name:"Centro "+id,city:"Bergamo"},clock);
    site.id=id;
    site.resources=[{id:"f",name:"Pala",active:true,indoor:true,sports:["Basket"],rates:{Basket:4500}}];
    execute(site,user,{type:"book",resourceId:"f",name:"Prova",phone:"0000000000",sport:"Basket",date,start:"17:00",end:"18:00",parts:index+1},clock);
    site.notifications=[];
    return site;
  });
  const calls=[];
  const run=(op,payload={},props={})=>networkPass({
    c:sites[0],rows:sites.map(data=>({data,revision:1})),clock,account,practice:true,
    input:{date,op,confirmed:true,...payload},save:async(...items)=>{
      calls.push(items.map(x=>x.id));
      for(const row of items)sites[sites.findIndex(x=>x.id===row.id)]=row;
    },...props});
  const payload=(idx,opts={})=>{
    const p=sites[0].networkPass[0],s=sites[idx],b=s.bookings[0];
    const left=180-p.uses.filter(u=>!u.voided).length*60;
    const value=10000-p.uses.reduce((n,u)=>n+(u.voided?0:u.allocated),0);
    return {passId:p.id,issuerId:sites[0].id,siteId:s.id,bookingId:b.id,authorized:true,expectedLeft:left,expectedTotal:4500,
      expectedMinutes:60,expectedAllocation:Math.round(value*60/left),...opts};
  };
  return {sites,run,payload,calls};
}

test("Carnet multicentro · incasso unico nella sede di emissione, ripartizione esatta e nessuna notifica",async()=>{
  const {sites,run,payload,calls}=fixture();
  const result=await run("issue",issue);
  assert.ok(result.passId);
  for(const idx of [1,2,0])await run("redeem",payload(idx));
  assert.deepEqual(calls,[["one"],["one","two"],["one","three"],["one"]]);
  const report=await run("load");
  assert.equal(report.passes[0].left,0);
  assert.equal(report.passes[0].value,0);
  assert.equal(report.hosts.reduce((n,h)=>n+h.allocated,0),10000);
  assert.equal(sites.flatMap(s=>s.payments).length,1);
  assert.equal(sites[0].payments[0].amount,10000);
  assert.equal(sites[0].payments[0].simulated,true);
  for(const s of sites){
    assert.equal(s.bookings[0].paid,4500);
    assert.ok(s.bookings[0].shares.every(sh=>sh.amount===sh.paid));
    assert.deepEqual(s.notifications,[]);
    const agenda=view(s,user,clock);
    assert.equal(agenda.bookings[0].networkPaid,true);
    assert.doesNotMatch(JSON.stringify(agenda),/issuerId|reference|A-002|Società Prova/);
    const office=view(s,account,clock);
    assert.equal(office.finance.entries.length,s.id==="one"?1:0);
    assert.throws(()=>execute(s,account,{type:"move",id:s.bookings[0].id,date,start:"18:00",end:"19:00"},clock),/carnet/);
  }
});
test("Carnet multicentro · ripristino saldo e quote prima della partita e rimborso dopo la chiusura cassa",async()=>{
  const {sites,run,payload}=fixture();
  await run("issue",issue);
  execute(sites[0],account,{type:"close",counted:10000},clock);
  const old=structuredClone(sites[0].payments[0]);
  const params=payload(1);
  const refund={...params,expectedPrice:10000,returned:true,reason:"Rinuncia"};
  await run("redeem",params);
  await assert.rejects(run("refund",refund));
  await assert.rejects(run("redeem",params));
  const undo={...params,useId:sites[0].networkPass[0].uses[0].id,reason:"Cambio prenotazione"};
  await assert.rejects(run("reverse",undo,{clock:context(new Date(date+"T16:00:00Z"))}));
  const b=sites[1].bookings[0];
  sites[1].visits=[{bookingId:b.id,date,start:b.start,resourceId:b.resourceId,checkedAt:clock.now}];
  await assert.rejects(run("reverse",undo));
  sites[1].visits=[];
  await run("reverse",undo);
  assert.equal(sites[1].bookings[0].paid,0);
  assert.ok(sites[1].bookings[0].shares.every(sh=>sh.paid===0));
  assert.equal((await run("load")).passes[0].value,10000);
  await assert.rejects(run("reverse",undo));
  await run("refund",refund);
  assert.deepEqual(sites[0].payments[0],old);
  assert.equal(sites[0].payments[1].amount,-10000);
  assert.equal(sites[0].payments[1].refundOf,old.id);
  assert.ok(!sites[0].payments[1].closingId);
  await assert.rejects(run("refund",refund));
  await assert.rejects(run("redeem",params));
});
test("Carnet multicentro · convalida su società, scadenze, credito, autorizzazioni e revisione",async()=>{
  const {sites,run,payload}=fixture();
  for(const invalid of [{confirmed:false},{received:false},{method:"online"},{price:0},{minutes:35},{until:"2027-02-29"}])
    await assert.rejects(run("issue",{...issue,...invalid}));
  await assert.rejects(run("issue",issue,{account:{...account,desk:true}}));
  await run("issue",issue);
  await assert.rejects(run("issue",{...issue,reference:" a-002 "}));
  const params=payload(1);
  for(const invalid of [{authorized:false},{expectedAllocation:2},{expectedLeft:0},{expectedTotal:1},{siteId:"outside"},{date:"2027-01-09"}])
    await assert.rejects(run("redeem",{...params,...invalid}));
  await assert.rejects(run("redeem",params,{rows:[{data:sites[0]}]}));
  const before=structuredClone(sites);
  await assert.rejects(run("redeem",params,{save:async()=>{throw Error("Stale")}}),/Stale/);
  assert.deepEqual(sites,before);
  const original=sites[1].bookings[0];
  for(const invalid of [{paid:200},{courseId:"course"},{originTable:"bookings"},{bgtSync:{}},{extras:{pizza:1}},{noShow:true}]){
    sites[1].bookings[0]={...original,...invalid};await assert.rejects(run("redeem",params));
  }
  sites[1].bookings[0]=original;
  sites[1].closures=[{from:date,until:date}];await assert.rejects(run("redeem",params));
});
test("Carnet multicentro · storno oltre partita solo per la dimostrazione privata",async()=>{
  const {sites,run,payload}=fixture();
  sites[1].id="tp-venue-d3e00000-0000-4000-8000-000000000002";
  sites[1].listed=false;
  await run("issue",issue);
  const params=payload(1);
  await run("redeem",params);
  const undo={...params,useId:sites[0].networkPass[0].uses[0].id,reason:"Prova già conclusa"};
  const later=context(new Date('2027-01-09T08:00:00Z'));
  await assert.rejects(run("reverse",undo,{clock:later,practice:false}));
  await run("reverse",undo,{clock:later});
  assert.equal(sites[1].bookings[0].paid,0);
});
