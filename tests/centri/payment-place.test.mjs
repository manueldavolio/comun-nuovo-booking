import test from "node:test";
import assert from "node:assert/strict";
import {center,context,execute,view,actor} from "../../lib/centri/hub.mjs";
import {readCatalog} from "../../lib/portale/catalog.mjs";
import {portalAction} from "../../lib/portale/multi.mjs";
import {paymentLabel,paymentPlace} from "../../public/centri/payment-place.mjs";
import {renderSettings} from "../../public/centri/manage.mjs";

const clock=context(new Date("2027-01-03T08:30:00Z"));
const owner={id:"tp-owner",name:"Titolare",email:"owner@example.invalid"};
const manager={id:"tp-manager",name:"Responsabile",email:"manager@example.invalid"};
const staff={id:"tp-staff",name:"Staff",email:"staff@example.invalid"};
const player={id:"tp-player",name:"Cliente",email:"player@example.invalid"};
const date="2027-01-09";
function venue(id="tp-venue-"+clock.id()){
  const c=center(owner,{name:"Centro di prova",city:"Bergamo",portal:{listed:true,
    fields:[{name:"Campo",indoor:true,rates:[{sport:"Calcetto",price:4500}]}]}},clock);
  c.members.push({...manager,role:"manager"},{...staff,role:"staff"});
  return Object.assign(c,{id,application:{status:"approved"}});
}

test("Le sedi senza impostazione continuano a funzionare e il catalogo espone solo il codice",async()=>{
  const cn=venue("comun-nuovo"),other=venue(),custom=venue();
  custom.settings.paymentPlace="office";
  const list=[cn,other,custom];
  const store={all:async()=>list,load:async id=>({data:list.find(c=>c.id===id)})};
  const {venues}=await readCatalog(store,date,60,clock);
  assert.deepEqual(venues.map(v=>v.paymentPlace),["bar","center","office"]);
  assert.deepEqual(venues.map(paymentLabel),["al bar","al centro","in segreteria"]);
  assert.ok(venues.every(v=>!("settings" in v)));
  assert.equal(paymentLabel(view(cn,actor(cn,player),clock)),"al bar");
  assert.equal(paymentLabel(view(custom,actor(custom,player),clock)),"in segreteria");
  assert.equal(paymentLabel({centerId:cn.id,paymentPlace:"<strong>"}),"al bar");
  assert.equal(paymentLabel({settings:{paymentPlace:"constructor"}}),"al centro");
});

test("Il punto di pagamento si modifica solo in gestione e sopravvive al vecchio modulo delle tariffe",()=>{
  const c=venue("comun-nuovo"),old=structuredClone(c.settings);
  const set=(user,paymentPlace,asPlayer=false)=>execute(c,user,{type:"paymentPlace",paymentPlace,asPlayer},clock);
  for(const user of [staff,player])assert.throws(()=>set(user,"bar"),/autorizzata/);
  assert.throws(()=>set(manager,"office",true),/autorizzata/);
  for(const bad of ["<script>","__proto__",["bar"],null,0])assert.throws(()=>set(manager,bad),/punto di pagamento/);
  set(owner,"center");
  assert.equal(paymentLabel(c),"al centro");
  set(manager,"reception");
  assert.equal(c.audit[0].detail,"alla reception");
  execute(c,manager,{type:"settings",settings:old,resources:c.resources},clock);
  assert.equal(paymentPlace(c),"reception");
  assert.deepEqual(c.settings,{...old,paymentPlace:"reception"});
  const html=user=>renderSettings({tab:"settings",tap:true,isStaff:true,c,u:actor(c,user),
    roles:{},esc:String,icon:()=>""});
  assert.match(html(owner),/value="reception" selected/);
  assert.match(html(manager),/name="paymentPlace"/);
  assert.doesNotMatch(html(staff),/name="paymentPlace"/);
});

test("Prenotazione, email e quote mantengono il luogo mostrato senza incasso online",async()=>{
  let c=venue(),revision=1,confirmation;
  const store={load:async()=>({data:structuredClone(c),revision}),
    save:async (next,v)=>{assert.equal(v,revision++);c=structuredClone(next);return true}};
  async function act(user,workspace,action){
    const res=await portalAction(store,user,{centerId:c.id,revision,workspace,action},
      {clock,afterOther:b=>{confirmation=b}});
    const body=await res.json();
    assert.ok(res.ok,JSON.stringify(body.error));
    assert.equal(body.online,false);
    return body;
  }
  await act(manager,"manage",{type:"paymentPlace",paymentPlace:"office"});
  const booked=await act(player,"play",{type:"book",resourceId:c.resources[0].id,sport:"Calcetto",
    date,start:"18:00",end:"19:00",parts:2,phone:"+39 000 1111111",expectedTotal:4500,paymentPlace:"bar"});
  assert.equal(paymentLabel(confirmation),"in segreteria");
  const b=booked.center.bookings[0];
  assert.equal(b.paid,0);
  assert.equal(paymentLabel(b),"in segreteria");
  await act(owner,"manage",{type:"paymentPlace",paymentPlace:"reception"});
  const share=await act(player,"play",{type:"share",code:b.shares[0].id});
  assert.equal(paymentLabel(share.center),"alla reception");
  assert.equal(paymentLabel(share.result),"in segreteria");
  assert.equal(paymentLabel(share.center.bookings[0]),"in segreteria");
  assert.equal(c.payments.length,0);
});
