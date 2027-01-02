import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {directory,portalAction} from "../../lib/portale/multi.mjs";
import {bgtAvailability} from "../../lib/portale/bgt-availability.mjs";
import {campaignFor} from "../../lib/centri/campaigns.mjs";
import {practiceRequest} from "../../lib/portale/practice.mjs";
const clock=context(new Date("2027-01-08T10:00:00Z")),owner={id:"tp-owner",name:"Direzione test",role:"player",email:"owner@example.invalid"};
const user={id:"tp-player",role:"player",email:"player@example.invalid",name:"Cliente"};
const other="tp-venue-70554f76-0ecd-48ba-b614-770e577af069";
const fake="tp-venue-d3e00000-0000-4000-8000-00000000a001";
const field="2dde6968-69ff-4efc-853e-9a58eb25e6ce";
const booking=(date,id="prima")=>({date,id,resourceId:field,userId:user.id,name:"Segreto",status:"confirmed",sport:"Calcetto",start:"15:00",end:"16:00",paid:1000,total:6000});
function fixture(){
  const c=center(owner,{name:"Comun Nuovo",city:"Comun Nuovo",address:"Via Esempio 2"},clock);
  Object.assign(c,{id:"comun-nuovo",listed:true,publicMinutes:[60,90],
    resources:[{id:field,name:"Palazzetto",active:true,indoor:true,sports:["Calcetto"],rates:{Calcetto:6000}}],
    bookings:[booking("2026-12-09")]});
  const rows=new Map([[c.id,{revision:1,data:c,id:c.id}]]);
  const store={load:async id=>structuredClone(rows.get(id)),all:async()=>structuredClone([...rows.values()].map(x=>x.data)),
    init:async items=>{for(const data of items)rows.set(data.id,{data:structuredClone(data),revision:1,id:data.id})},
    has:async id=>rows.has(id),save:async(data,v)=>{if(v!==rows.get(data.id).revision)return false;rows.set(data.id,{revision:v+1,data:structuredClone(data),id:data.id});return true}};
  return {c,store};
}
test("Riepiloghi separati, nuova lettura dei ruoli e dei conti, nessun dato personale",async()=>{
  const {c,store}=fixture();
  const slot=booking(clock.today);
  c.bookings.push(slot);
  await store.init([{...c,id:other,bookings:[slot,{...slot,id:"seconda",date:"2027-01-09"}]}, {...c,id:fake,listed:false,demo:true,application:{status:"practice"}}]);
  const input={type:"portfolio",days:7};
  const data=await (await directory(store,owner,input,{clock})).json();
  assert.equal(data.sites.length,2);
  assert.deepEqual(data.sites.map(s=>s.due).sort((a,b)=>a-b),[5000,10000]);
  assert.ok(data.sites.every(s=>s.first[0]?.start&&s.occupiedMinutes>0));
  assert.doesNotMatch(JSON.stringify(data),/Segreto|@|tp-player/);
  assert.equal((await directory(store,user,input,{clock})).status,403);
  assert.equal((await directory(store,owner,{...input,date:"2027-02-30"},{clock})).status,400);
  const admin={...owner,role:"admin"},p={...input,practice:true};
  assert.equal((await practiceRequest(store,admin,"directory",p,{aal:"aal1"},clock)).status,403);
  const demo=await (await practiceRequest(store,admin,"directory",p,{aal:"aal2",session_id:"test"},clock)).json();
  assert.deepEqual(demo.sites.map(x=>x.id),[fake]);assert.equal(demo.sites[0].published,false);
});
test("BGT non mostra contatti, campi privati, altre sedi, partite occupate o passate",async()=>{
  const {c,store}=fixture();
  c.bookings.push(booking(clock.today,"oggi"));
  c.resources.push({...c.resources[0],id:"altro",name:"Segreto"});
  await store.init([{...c,id:other,name:"Segreto",application:{status:"approved"}}]);
  const data=await bgtAvailability(store,clock);
  assert.ok(data.slots.length>0);
  assert.equal(data.updatedAt,clock.now);
  assert.doesNotMatch(JSON.stringify(data),/Segreto|@|tp-player/);
  assert.ok(data.slots.every(s=>s.date+s.start>clock.today+clock.time&&s.fieldId===field&&s.sport==="Calcetto"&&new URL(s.url).searchParams.get("ora")===s.start));
  assert.ok(!data.slots.some(s=>s.date===clock.today&&s.start==="15:00"));
  c.listed=false;assert.deepEqual((await bgtAvailability(store,clock)).slots,[]);
});
test("Inviti solo con il doppio consenso, lettura, revoca e nessun canale esterno",async()=>{
  const {store,c}=fixture();
  const config={type:"campaigns.save",id:c.id,revision:1,regular:true,inactive:true};
  assert.equal((await directory(store,user,config,{clock})).status,403);
  assert.equal((await directory(store,owner,config,{clock})).status,200);
  assert.equal((await directory(store,owner,config,{clock})).status,409);
  const go=async(action,workspace="play")=>{
    const res=await portalAction(store,user,{workspace,action:{history:true,...action}},{clock});
    const body=await res.json();assert.equal(res.status,200,body.error);return body;
  };
  assert.deepEqual((await go({type:"alerts.get"})).items,[]);
  const yes=await go({type:"alerts.promos",version:0,enabled:true});
  assert.equal(yes.items[0].kind,"campaign");
  assert.deepEqual((await go({type:"alerts.get",history:false})).items,[]);
  const marked=await go({type:"alerts.read",version:1,ids:[yes.items[0].id]});
  assert.equal(marked.items[0].read,true);
  const off=await go({type:"alerts.promos",enabled:false,version:2});
  assert.equal(off.prefs.promoSince,undefined);assert.deepEqual(off.items,[]);
});
test("Tre giorni distinti. Esclusi assenze, prenotazioni future e sedi private",()=>{
  const {c}=fixture(),prefs={promoSince:clock.now};
  c.returnCampaigns={regular:true,since:clock.now};
  const get=()=>campaignFor(c,user.id,prefs,clock);
  c.bookings=["2027-01-03","2027-01-05","2027-01-05"].map(booking);
  assert.equal(get(),undefined);
  c.bookings[2].date="2027-01-07";assert.equal(get().key,"regular/2027-01");
  c.bookings[0].noShowAt=clock.now;assert.equal(get(),undefined);
  delete c.bookings[0].noShowAt;
  c.bookings.push(booking("2027-01-10"));assert.equal(get(),undefined);
  c.bookings.pop();c.id=fake;c.application={status:"approved"};assert.equal(get(),undefined);
});
