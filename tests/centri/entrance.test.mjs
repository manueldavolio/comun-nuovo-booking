import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {center,context} from "../../lib/centri/hub.mjs";
import {directory,portalAction} from "../../lib/portale/multi.mjs";
import {readCatalog} from "../../lib/portale/catalog.mjs";
import {entranceAlerts} from "../../lib/portale/entrance.mjs";
import {deskLogin} from "../../lib/portale/venues.mjs";

const previous=process.env.TAP_ENTRANCE_KEY;
test.before(()=>{process.env.TAP_ENTRANCE_KEY=randomBytes(32).toString("base64url")});
test.after(()=>{
  if(previous===undefined)delete process.env.TAP_ENTRANCE_KEY;
  else process.env.TAP_ENTRANCE_KEY=previous;
});
const user=(id,role="player")=>({name:id,id,email:id+"@example.invalid",role});
const player=user("player"), guest=user("guest"), owner=user("owner"), manager=user("manager"),
  staff=user("staff"), admin=user("admin","admin"), desk={...user("desk-test"),email:deskLogin,desk:true};
const pin="0039285428", mode="pin", slot="demo";
const at=(hhmm="20:30",day="2027-01-03",zone="+01:00")=>context(new Date(day+"T"+hhmm+":00"+zone));
const original=at("16:00"), book={id:slot,userId:player.id,status:"confirmed",date:original.today,start:"21:00",end:"22:00",
  resourceId:"pal",sport:"Tennis",paid:0,total:4500,name:"Prova",createdAt:original.now};
const application={type:"apply",name:"Sede demo",city:"Bergamo",address:"Via di prova",portal:{listed:true,
  fields:[{name:"Campo 1",indoor:true,rates:[{sport:"Tennis",price:4500}]}]}};
async function ok(request){
  const res=await request,body=await res.json();
  assert.ok(res.ok,JSON.stringify(body.error));
  assert.match(res.headers.get("Cache-Control"),/no-store/);
  return body;
}
async function deny(request,expected=403){
  const res=await request;
  assert.equal(res.status,expected);
  assert.ok(!(await res.text()).includes(pin));
}
function fixture(){
  const c=center(owner,{name:"Test centro",city:"Bergamo"},original);
  c.members.push({...manager,role:"manager"},{...staff,role:"staff"});
  c.id="comun-nuovo";c.listed=true;
  c.resources=[{id:"pal",name:"Campo",active:true,indoor:true,sports:["Tennis"],rates:{Tennis:4500}}];
  c.bookings=[{...book}];
  const rows=new Map([[c.id,{data:c,revision:1}]]);
  const store={load:async id=>structuredClone(rows.get(id)),all:async()=>structuredClone([...rows.values()].map(x=>x.data)),
    init:async items=>{for(const data of items)rows.set(data.id,{data:structuredClone(data),revision:1})},
    save:async (data,v)=>{
      if(rows.get(data.id).revision!==v)return false;
      rows.set(data.id,{data:structuredClone(data),revision:v+1});return true;
    }};
  const get=(id=c.id)=>rows.get(id).data;
  const dir=(u,p,id=c.id)=>directory(store,u,{id,revision:rows.get(id).revision,...p},{clock:original});
  const set=(e,who=owner,id=c.id)=>dir(who,{type:"entrance",entrance:e},id);
  const api=(u,action,clock=at(),options={})=>portalAction(store,u,
    {centerId:c.id,action,workspace:"services",revision:rows.get(c.id).revision,...options},{clock});
  const reveal=(who=player,clock,options)=>api(who,{type:"entrance.reveal",bookingId:slot},clock,options);
  const view=async (clock,who=player)=>(await ok(api(who,{type:"services.view"},clock))).data.visits;
  return {store,get,dir,api,reveal,view,set};
}

test("Accesso · il nuovo centro salva la scelta senza PIN in attesa, nessuna pubblicazione o attivazione implicita",async()=>{
  const {get,dir,set,store}=fixture();
  for(const entry of [{mode,pin},{mode,enabled:true},{mode:"automation",enabled:true},{mode:"qr",pin}])
    await deny(dir(owner,{...application,entrance:entry}),400);
  const {id}=await ok(dir(owner,{...application,entrance:{mode,noticeMinutes:90,beforeMinutes:15,afterMinutes:0}}));
  assert.equal(get(id).listed,false);
  assert.deepEqual(get(id).entrance,{mode,noticeMinutes:90,beforeMinutes:15,afterMinutes:0,enabled:false});
  await ok(set({mode,pin},owner,id));
  await deny(set({mode,enabled:true},owner,id),400);
  assert.deepEqual((await readCatalog(store,original.today,60,original)).venues.map(x=>x.id),["comun-nuovo"]);
  await ok(dir(admin,{type:"approved"},id));
  assert.equal(get(id).entrance.enabled,false);
  await ok(set({mode,enabled:true},owner,id));
  await ok(dir(admin,{type:"suspended",reason:"Chiuso"},id));
  await ok(dir(admin,{type:"approved"},id));
  assert.equal(get(id).entrance.enabled,false);
});

test("Accesso · libero, QR e domotica in attesa non distribuiscono PIN",async()=>{
  const {dir,get,set,view,reveal}=fixture();
  const originalSettings=(await ok(dir(owner,{type:"list"}))).items[0].entrance;
  assert.deepEqual(originalSettings,{mode:"qr",enabled:false,noticeMinutes:120,beforeMinutes:30,afterMinutes:30,
    hasPin:false,canSecure:true});
  for(const variant of ["free","qr","automation",mode]){
    await ok(set({mode:variant}));
    assert.equal(get().entrance.mode,variant);
    assert.equal(get().entrance.enabled,false);
    assert.equal((await view()).mine[0].entrance,undefined);
    assert.deepEqual(entranceAlerts(get(),player.id,at("19:00")),[]);
    await deny(reveal());
  }
  await deny(set({mode:"automation",enabled:true,pin}),400);
});

test("Accesso · solo la direzione o i responsabili della sede possono configurare il PIN, senza esporlo nelle viste",async()=>{
  const {get,set,dir,api,store}=fixture();
  for(const u of [staff,desk,guest,player])await deny(set({mode,pin,enabled:true},u));
  await ok(set({mode,pin,enabled:true},manager));
  await deny(dir(owner,{type:"entrance",revision:1,entrance:{mode:"free"}}),409);
  const sealed=get().entrance.sealed;
  assert.ok(sealed&&!JSON.stringify(get()).includes(pin));
  assert.equal((await ok(dir(staff,{type:"list"}))).items[0].entrance,undefined);
  for(const x of [await ok(dir(admin,{type:"list"})),await ok(dir(manager,{type:"list"})),
      await ok(api(player,{type:"services.view"})),await ok(api(owner,{type:"services.view"},at(),{office:true})),
      await ok(api(owner,{type:"get"},at(),{workspace:"manage"})),await ok(api(player,{type:"get"},at(),{workspace:"play"})),
      await readCatalog(store,original.today,60,original),get().audit]){
    const raw=JSON.stringify(x);
    assert.ok(!raw.includes(pin)&&!raw.includes(sealed));
  }
  assert.equal(get().entrance.sealed,sealed);
});

test("Accesso · notifica alle 19, PIN dalle 20.30 alle 22.30 solo all’intestatario, senza simulare la presenza",async()=>{
  const {get,set,view,api,reveal}=fixture();
  await ok(set({mode,pin,enabled:true}));
  get().games=[{...book,hostId:player.id,bookingId:slot,players:[{uid:guest.id}]}];
  const before=structuredClone(get());
  assert.equal(entranceAlerts(get(),player.id,at("18:59")).length,0);
  assert.equal(entranceAlerts(get(),player.id,at("19:00")).length,1);
  assert.equal((await view(at("19:00"))).mine[0].entrance.available,false);
  await deny(reveal(player,at("20:29")));
  for(const who of [admin,owner,manager,guest,staff,desk])await deny(reveal(who));
  await deny(reveal(owner,at(),{office:true}));
  await deny(api(player,{type:"entrance.reveal",bookingId:"altro"}));
  assert.equal((await view(at(),guest)).mine[0].entrance,undefined);
  assert.deepEqual((await view()).mine[0].entrance,{from:at().now,until:at("22:30").now,available:true});
  assert.deepEqual(await ok(reveal()),{pin,until:at("22:30").now});
  assert.equal((await view(at("22:29"))).mine[0].ended,true);
  assert.equal((await ok(reveal(player,at("22:29")))).pin,pin);
  await deny(reveal(player,at("22:30")));
  assert.deepEqual((await view(at("22:30"))).mine,[]);
  assert.deepEqual(get(),before);
});

test("Accesso · cambio, rimozione e sospensione immediata del PIN, orari personalizzati",async()=>{
  const {get,set,reveal,view}=fixture();
  await ok(set({mode,pin}));
  await deny(reveal());
  await ok(set({mode,enabled:true,beforeMinutes:15,afterMinutes:0,noticeMinutes:60}));
  await deny(reveal());
  assert.equal((await ok(reveal(player,at("20:45")))).pin,pin);
  await deny(reveal(player,at("22:00")));
  await ok(set({mode,pin:"3210",enabled:true}));
  assert.equal((await ok(reveal())).pin,"3210");
  await ok(set({mode,enabled:false}));
  await deny(reveal());
  await ok(set({mode,removePin:true}));
  assert.equal(get().entrance.sealed,undefined);
  assert.equal((await view()).mine[0].entrance,undefined);
  await deny(set({mode,enabled:true}),400);
});

test("Accesso · chiusure, annullamento, spostamento, campo riservato e cambio intestatario invalidano l’accesso",async()=>{
  const {get,set,reveal}=fixture();
  await ok(set({mode,pin,enabled:true}));
  const c=get(),originalData=structuredClone(c);
  for(const patch of [{status:"cancelled"},{status:"block"},{paused:true},{noShowAt:at().now},{refunded:true},
    {userId:guest.id},{date:"2027-01-04"},{start:"21:30"},{courseId:"lezione"}]){
    c.bookings=[{...book,...patch}];
    await deny(reveal());
  }
  for(const patch of [{listed:false},{application:{status:"suspended"}},{closures:[{from:book.date,until:book.date}]},
     {resources:[{...c.resources[0],active:false}]},{resources:[{...c.resources[0],public:false}]}]){
    Object.assign(c,structuredClone(originalData),patch); if(!patch.application)delete c.application;
    await deny(reveal());
  }
});

test("Accesso · dati mancanti o non validi, chiave assente e PIN legato alla sede",async()=>{
  const {get,set,reveal}=fixture();
  for(const bad of [{mode:"x"},{pin:1234},{pin:"000"},{pin:"1234567890123"},{pin:"abce"},
    {noticeMinutes:-1},{beforeMinutes:1000},{afterMinutes:"60"},{enabled:1},{enabled:true},
    {removePin:true,pin},{mode:"free",pin}]){
    await deny(set({mode,...bad}),400);
  }
  await ok(set({mode,pin,enabled:true}));
  const copy={...get(),id:"tp-venue-"+crypto.randomUUID(),application:{status:"approved"}};
  assert.deepEqual(entranceAlerts(copy,player.id,at("19:00")),[]);
  const old=process.env.TAP_ENTRANCE_KEY;
  try{
    delete process.env.TAP_ENTRANCE_KEY;
    await deny(set({mode,pin}),400);
    await deny(reveal());
    assert.deepEqual(entranceAlerts(get(),player.id,at("19:00")),[]);
    await deny(set({mode:"automation"}),400);
    await ok(set({mode:"automation",removePin:true}));
    assert.equal(get().entrance.sealed,undefined);
  }finally{process.env.TAP_ENTRANCE_KEY=old}
});
