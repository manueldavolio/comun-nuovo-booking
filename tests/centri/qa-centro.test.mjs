import test from "node:test";
import assert from "node:assert/strict";
import {platform} from "../../lib/centri/api.mjs";
import {context} from "../../lib/centri/hub.mjs";
import {readCatalog} from "../../lib/portale/catalog.mjs";
import {onboard} from "../../public/centri/onboard.mjs";

const owner={id:"prova-titolare",name:"Direzione test",email:"titolare@example.test"};
const player={id:"prova-giocatore",name:"Cliente test",email:"cliente@example.test"};
const profile={name:"Centro delle Querce QA",city:"Bergamo",address:"Via di prova 1",color:"#3377ee"};
const field={name:"Tendone",prompt:"Al coperto, calcetto 55 €/ora e tennis 20 €/ora"};
const create={type:"newCenter",...profile,portal:{fields:[field]}};
const query={type:"search",sport:"Tennis",city:"bergamo",date:"2027-01-03",start:"18:00",minutes:60};
const publish={type:"branding",...profile,listed:true};

// Archivio effimero. Istanze distinte e scritture condizionali come sull'adattatore reale.
function fixture(firstId="prova-1"){
  const rows=new Map();
  let serial=0;
  const clock={...context(new Date("2026-12-25T10:00:00Z")),id:()=>++serial===1?firstId:"prova-"+serial};
  const store={
    async load(id){return structuredClone(rows.get(id))},
    async all(){return Array.from(rows.values(),row=>structuredClone(row.data))},
    async init(items){
      for(const row of items){
        assert.ok(!rows.has(row.id));
        rows.set(row.id,{data:structuredClone(row),revision:1});
      }
    },
    async save(data,rev){
      if(rows.get(data.id)?.revision!==rev)return false;
      rows.set(data.id,{data:structuredClone(data),revision:rev+1});
      return true;
    }
  };
  async function send(user,centerId,action={type:"get"},status=200,revision=rows.get(centerId)?.revision){
    const request=new Request("https://centri.test/api/centri",{method:"POST",
      headers:{"content-type":"application/json"},body:JSON.stringify({action,centerId,revision})});
    const response=await platform(request,store,user,{clock});
    const body=await response.json();
    assert.equal(response.status,status,action.type+" · "+(body.error||response.status));
    return body;
  }
  const catalog=()=>readCatalog(store,query.date,query.minutes,clock);
  const register=async(input=create)=>(await send(owner,null,input)).result.id;
  return {send,register,catalog,store};
}

test("I tre passaggi del gestore, dalla scheda vuota ai campi con tariffe confermate",async t=>{
  const {send,store,register}=fixture();
  let screen,payload;
  const h={esc:String,icon:()=>"",modal(title,html,submit){
    screen={title,html,submit};
    return {closest:()=>({}),querySelector:()=>null,querySelectorAll:()=>[]};
  }};
  // Gli input sostituiscono il DOM, la raccolta dei valori è quella del gestore.
  const form=t.mock.method(globalThis,"FormData",function(entries){return Object.entries(entries)});
  onboard(h,async data=>{payload=data});
  assert.equal(screen.title,"Il tuo centro");
  await screen.submit({}, {...profile,count:"2"});
  assert.equal(screen.title,"Campi e tariffe");
  await screen.submit({}, {field0:field.name,prompt0:field.prompt,field1:"Terra rossa",
    prompt1:"All’aperto tennis 18,50 €",servicesPrompt:"Riscaldamento 5 € e video 25 €"});
  assert.equal(screen.title,"Verifica il portale");
  assert.match(screen.html,/name="price1_0"[^>]+value="18.5"/);
  assert.match(screen.html,/name="video"[^>]+value="25"/);
  assert.equal((await store.all()).length,0);
  await screen.submit({}, {indoor0:"yes",sport0_0:"Calcetto",price0_0:"55",sport0_1:"Tennis",price0_1:"20",
    indoor1:"no",sport1_0:"Tennis",price1_0:"19.50",heating:"5",video:"25",referee:"0",pizza:"0",drink:"0",reward:"0"});
  form.mock.restore();
  const id=await register({type:"newCenter",...payload});
  const {center:c,u}=await send(owner,id);
  assert.equal(u.role,"owner");
  assert.equal(c.listed,false);
  assert.deepEqual(c.resources.map(r=>[r.name,r.indoor,r.rates]),
    [["Tendone",true,{Calcetto:5500,Tennis:2000}],["Terra rossa",false,{Tennis:1950}]]);
  assert.equal(c.settings.video,2500);
  assert.deepEqual((await send(null,null,query)).items,[]);
  await send(null,id,{type:"get"},404);
  await send(owner,id,publish);
  const found=(await send(null,null,query)).items;
  assert.deepEqual(found.map(r=>[r.field,r.total]),[["Terra rossa",1950],["Tendone",2000]]);
  assert.doesNotMatch(JSON.stringify(found),/titolare|email|members|example\.test/);
});

test("La visibilità è esplicita, anche dopo un aggiornamento del profilo o una revisione scaduta",async()=>{
  const {send,register,store,catalog}=fixture();
  await send(null,null,create,401);
  await send(owner,null,{...create,portal:{fields:[field,{...field,name:" TENDONE "}]}},400);
  assert.equal((await store.all()).length,0);
  const id=await register();
  const original=await store.load(id);
  for(const listed of ["false","true",0,1,null,{}])await send(owner,id,{...publish,listed},400);
  assert.deepEqual(await store.load(id),original);
  const live=await send(owner,id,publish);
  await send(owner,id,{...publish,listed:false},409,original.revision);
  await send(player,id,{...publish,listed:false},400);
  const edited=await send(owner,id,{...publish,listed:undefined,address:"Via di prova 2"});
  assert.equal(live.center.listed,true);
  assert.equal(edited.center.listed,true);
  assert.deepEqual((await send(null,null,{type:"list"})).centers.map(r=>r.id),[id]);
  // Una sede pubblica nel gestionale non è autorizzata automaticamente sul portale.
  assert.deepEqual((await catalog()).venues,[]);
  await send(owner,id,{...publish,listed:false});
  assert.deepEqual((await send(null,null,{type:"list"})).centers,[]);
});

test("Modifica impianti, disattivazione e riattivazione senza doppioni, con due Basket storici",async()=>{
  const {send,register,store}=fixture();
  const id=await register();
  const {data:c,revision}=await store.load(id);
  const old={name:"Basket",active:false,indoor:true,sports:["Basket"],rates:{Basket:3000}};
  c.resources.push({...old,id:"basket-a"},{...old,id:"basket-b"});
  assert.equal(await store.save(c,revision),true);
  const {center:{resources,settings}}=await send(owner,id);
  const save=(resources,status)=>send(owner,id,{type:"settings",resources,settings},status);
  const extra={id:"sintetico",name:"Sintetico",active:true,indoor:false,sports:["Calcetto"],rates:{Calcetto:4700}};
  const full=[...resources,extra];
  await save(full);
  const before=await store.load(id);
  await save([...full,{...extra,id:"doppione",name:"  sINTETICO  "}],400);
  await save([...resources,{...extra,sports:["Calcetto","CALCETTO"],rates:{Calcetto:4700,CALCETTO:4200}}],400);
  await save([...resources,{...extra,sports:["Calcetto","Calcetto"]}],400);
  await save(resources,400);
  assert.deepEqual(await store.load(id),before);
  const first=full.map(r=>r.id==="basket-a"?{...r,active:true}:r);
  await save(first);
  await save(first.map(r=>({...r,active:true})),400);
  await save(first.map(r=>r.id==="basket-b"?{...r,name:"Basket 2",active:true}:r));
  await send(owner,id,publish);
  const find=async()=> (await send(null,null,{...query,sport:"Basket"})).items.map(r=>r.field);
  assert.deepEqual(await find(),["Basket","Basket 2"]);
  const current=(await send(owner,id)).center.resources;
  await save(current.map(r=>r.id==="basket-a"?{...r,active:false}:r));
  assert.deepEqual(await find(),["Basket 2"]);
  await save(current);
  assert.deepEqual(await find(),["Basket","Basket 2"]);
});

test("Sede ammessa al portale in locale, promozione, prenotazione, disdetta e ritiro",async()=>{
  const {send,register,catalog,store}=fixture("comun-nuovo");
  const id=await register();
  assert.deepEqual((await catalog()).venues,[]);
  const {center:c}=await send(owner,id,publish);
  const slot={date:query.date,start:query.start,end:"19:00",resourceId:c.resources[0].id,sport:"Tennis"};
  const prices=async()=> (await catalog()).venues[0].fields[0].options
    .filter(r=>r.start===slot.start).map(r=>[r.sport,r.total]);
  assert.deepEqual(await prices(),[["Calcetto",5500],["Tennis",2000]]);
  const promo=await send(owner,id,{...slot,type:"studio.save",category:"offer",status:"live",
    title:"Prova tennis",description:"Un’ora al coperto",price:1250});
  assert.deepEqual(await prices(),[["Calcetto",5500],["Tennis",1250]]);
  const reservation=await send(player,id,{type:"book",...slot,phone:"3000000000"});
  assert.equal(reservation.result.total,1250);
  assert.deepEqual(await prices(),[]);
  assert.deepEqual((await send(null,null,query)).items,[]);
  await send(owner,id,{type:"settings",resources:[{...c.resources[0],active:false}],settings:c.settings});
  assert.deepEqual((await catalog()).venues[0].fields,[]);
  await send(owner,id,{type:"settings",resources:c.resources,settings:c.settings});
  assert.deepEqual(await prices(),[]);
  await send(player,id,{type:"cancel",id:reservation.result.id});
  assert.deepEqual(await prices(),[["Calcetto",5500],["Tennis",1250]]);
  await send(owner,id,{type:"studio.close",id:promo.result.id});
  assert.deepEqual(await prices(),[["Calcetto",5500],["Tennis",2000]]);
  await send(owner,id,{...publish,listed:false});
  assert.deepEqual((await catalog()).venues,[]);
  assert.deepEqual((await store.load(id)).data.bookings.map(b=>[b.status,b.total]),[["cancelled",1250]]);
});
