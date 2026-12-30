import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {practiceRequest,practiceRoute,practiceStore} from "../../lib/portale/practice.mjs";
import {published,practiceId} from "../../lib/portale/venues.mjs";
import {readCatalog} from "../../lib/portale/catalog.mjs";

const clock=context(new Date("2027-01-08T10:00:00Z"));
const id="tp-venue-d3e00000-0000-4000-8000-00000000a001",second=id.slice(0,-1)+"2";
const admin={id:"tp-97b8acab-336b-4ce8-be32-bbb4c3136bef",name:"Direzione test",role:"admin",email:"direzione@example.invalid"};
const claims={aal:"aal2",session_id:"sessione-di-prova"};
const slot={type:"book",name:"Cliente demo",phone:"+39 000 1111111",resourceId:"pal",sport:"Calcetto",
  date:"2027-01-09",start:"18:00",end:"19:00",expectedTotal:6000};
const copy=structuredClone;

function venue(key,name){
  const c=center({id:"staff-fittizio"},{name,city:"Prova",address:"Via di prova 1"},clock);
  return {...c,id:key,listed:false,demo:true,application:{status:"practice"},commissionBps:0,
    members:[],operators:[],publicMinutes:[60,90],
    resources:[{id:"pal",name:"Coperto",active:true,indoor:true,sports:["Calcetto"],rates:{Calcetto:6000}}]};
}

// Use the real store adapter against an isolated in-memory table with optimistic revisions.
function fixture(){
  const rows=new Map([venue(id,"Impianto A"),venue(second,"Impianto B")].map(c=>
    [c.id,{id:c.id,revision:1,data:copy(c),baseline:copy(c)}]));
  let calls=0;
  const store=practiceStore({from(table){
    calls++;
    assert.equal(table,"tp_practice_venues");
    const filters={};
    let changes;
    return {
      eq(key,value){filters[key]=value;return this},
      order(){return {data:[...rows.values()].map(({id,data})=>({id,name:data.name}))}},
      maybeSingle(){return {data:copy(rows.get(filters.id)||null)}},
      update(patch){changes=copy(patch);return this},
      select(){
        if(!changes)return this;
        const row=rows.get(filters.id);
        if(!row||row.revision!==filters.revision)return {data:[]};
        Object.assign(row,changes);
        return {data:[{revision:row.revision}]};
      }
    };
  }});
  const run=(section,input,user=admin,session=claims)=>practiceRequest(store,user,section,input,session,clock);
  const area=(workspace,action={type:"get"},options={})=>run("area",{
    workspace,centerId:id,action,revision:rows.get(options.centerId??id).revision,...options});
  const dir=(type,options={})=>run("directory",{type,id,revision:rows.get(id).revision,...options});
  return {rows,store,area,dir,run,calls:()=>calls};
}
async function ok(request){
  const r=await request,body=await r.json();
  assert.equal(r.status,200,body.error);
  assert.equal(r.headers.get("cache-control"),"private, no-store");
  return body;
}
async function denied(request,status=403){
  const r=await request;
  assert.equal(r.status,status,await r.text());
}

test("Le sedi di prova richiedono un amministratore con sessione AAL2, anche tramite collegamento diretto",async()=>{
  const {run,calls}=fixture();
  const direct={centerId:id,workspace:"manage",action:{type:"get"},practice:false};
  assert.ok(practiceRoute("area",direct));
  assert.ok(practiceRoute("directory",{id:second}));
  assert.ok(practiceRoute("directory",{type:"list",practice:true}));
  assert.ok(!practiceRoute("area",{centerId:"comun-nuovo"}));
  assert.ok(!practiceRoute("area",{centerId:"tp-venue-00000000-0000-4000-8000-000000000001"}));
  for(const [account,session] of [[null,claims],[{...admin,desk:true},claims],
    [{...admin,role:"player"},claims],[{...admin,role:"manager",managed:true},claims],
    [{...admin,role:"player",managed:true},claims],[admin,null],[admin,{aal:"aal2"}],[admin,{...claims,aal:"aal1"}]]){
    await denied(run("area",direct,account,session));
    await denied(run("directory",{type:"list",practice:true},account,session));
    await denied(run("directory",{type:"practice.reset",id,revision:1,confirm:true},account,session));
  }
  await denied(run("area",{...direct,practice:true,centerId:"comun-nuovo"}));
  await denied(run("directory",{type:"practice.reset",id:"comun-nuovo",revision:1,confirm:true}));
  assert.equal(calls(),0);
});

test("Elenco privato, agenda diretta, nessuna pubblicazione o attivazione di servizi esterni",async()=>{
  const {run,area,dir,rows}=fixture();
  const list=await ok(run("directory",{type:"list",practice:true}));
  assert.deepEqual(list.items.map(c=>c.id),[id,second]);
  assert.ok(list.items.every(c=>!c.listed&&c.status==="practice"));
  const view=await ok(area("manage"));
  assert.equal(view.u.role,"owner");
  assert.equal(view.center.listed,false);
  assert.equal(view.center.resources.length,1);
  assert.equal(view.online||view.whatsapp||view.channel,false);
  assert.equal(view.u.email.endsWith("@example.invalid"),true);
  assert.notEqual(view.u.id,admin.id);
  for(const type of ["approved","commission","operator.add","apply","desk.rotate"])await denied(dir(type));
  await denied(dir("entrance",{entrance:{enabled:true,pin:"1234"}}));
  for(const type of ["checkout","alerts.get","net.feed","bgt.hours","invite","newCenter","sendSocial","entrance.reveal"])
    await denied(area("manage",{type}));
  await ok(area("manage",{type:"branding",listed:true,name:"Modifica privata",city:"Prova",address:"Via 1",color:"#123abc"}));
  const saved=rows.get(id).data;
  assert.equal(saved.name,"Modifica privata");
  assert.equal(saved.listed,false);
  assert.equal(saved.application.status,"practice");
  assert.ok(saved.demo&&!published(saved));
  assert.deepEqual(saved.members,[]);
  assert.equal(rows.get(second).revision,1);
  const catalog=await readCatalog({all:async()=>[saved]},slot.date,60,clock);
  assert.deepEqual(catalog.venues,[]);
});

test("Giocatore simulato, conferma al prezzo mostrato e nessuna notifica o identità reale salvata",async()=>{
  const {rows,area}=fixture();
  const player=await ok(area("play"));
  assert.equal(player.u.role,"player");
  assert.deepEqual(player.center.members,[]);
  await denied(area("play",{...slot,expectedTotal:1}),409);
  const confirmation=await ok(area("play",{...slot,whatsapp:true,customerEmail:admin.email,userId:admin.id}));
  const c=rows.get(id).data;
  const [b]=c.bookings;
  assert.equal(b.id,confirmation.result.id);
  assert.equal(b.userId,player.u.id);
  assert.equal(b.customerEmail,player.u.email);
  assert.equal(b.total,6000);
  assert.equal(b.whatsapp,false);
  assert.deepEqual([c.notifications,c.members,c.invites,c.operators],[[],[],[],[]]);
  assert.ok(!JSON.stringify(c).includes(admin.email)&&!JSON.stringify(c).includes(admin.id));
  assert.equal(c.entrance.enabled,false);
  assert.ok(!published(c));
  assert.equal((await ok(area("manage"))).center.bookings[0].id,b.id);
  await denied(area("play",slot,{revision:1}),409);
  await denied(area("play",slot),400);
  assert.equal(rows.get(id).data.bookings.length,1);
  assert.equal(rows.get(second).data.bookings.length,0);
});

test("Banco simulato, preventivo, prenotazione e incasso una sola volta nella sede selezionata",async()=>{
  const {rows,area}=fixture();
  const day={type:"day",date:slot.date};
  assert.equal((await ok(area("operator",day))).bookings.length,0);
  assert.equal((await ok(area("operator",{...slot,type:"quote"}))).total,6000);
  const {result}=await ok(area("operator",slot));
  const [item]=(await ok(area("operator",day))).bookings;
  assert.equal(item.id,result.id);
  assert.ok(!("phone" in item));
  const pay={type:"pay",id:result.id,date:slot.date,method:"cash",expectedDue:6000};
  await ok(area("operator",pay));
  await denied(area("operator",pay),400);
  await denied(area("operator",{type:"settings"}));
  const c=rows.get(id).data;
  assert.equal(c.bookings[0].paid,6000);
  assert.equal(c.payments.length,1);
  assert.ok(!published(c));
  assert.equal(rows.get(second).data.payments.length,0);
});

test("Servizi, costi visibili solo al gestore nella simulazione",async()=>{
  const {area,rows}=fixture();
  const month="2027-01",view={type:"services.view"},office={office:true,month};
  const action={type:"profit.save",month,field:"pal",energy:1000,staff:2000,maintenance:500,other:0,hourly:100};
  assert.equal((await ok(area("services",view))).data.profit,null);
  await denied(area("services",action,{...office,counter:true}));
  const {data}=await ok(area("services",action,office));
  assert.equal(data.profit.rows[0].expenses,3500);
  assert.equal((await ok(area("services",view,{...office,counter:true}))).data.profit,null);
  assert.equal(rows.get(id).data.fieldCosts[0].energy,1000);
  assert.ok(!published(rows.get(id).data));
  assert.equal(rows.get(second).data.fieldCosts,undefined);
});

test("Ripristino con conferma esplicita, revisione corrente e copia iniziale della sola sede scelta",async()=>{
  const {rows,area,dir,store}=fixture();
  await ok(area("manage",slot));
  await ok(area("operator",slot,{centerId:second}));
  const other=copy(rows.get(second));
  await denied(dir("practice.reset"));
  await denied(dir("practice.reset",{confirm:true,revision:1}),409);
  assert.equal(rows.get(id).data.bookings.length,1);
  await ok(dir("practice.reset",{confirm:true}));
  assert.deepEqual(rows.get(id).data,rows.get(id).baseline);
  assert.equal(rows.get(id).revision,3);
  assert.deepEqual(rows.get(second),other);
  rows.get(id).baseline=copy(other.data);
  assert.ok(!await store.reset(id,3));
  assert.ok(!await store.save({...rows.get(id).data,listed:true},3));
  assert.ok(!await store.save({...rows.get(id).data,demo:false},3));
  assert.ok(!practiceId("comun-nuovo"));
  rows.get(id).data.listed=true;
  assert.equal(await store.load(id),null);
  assert.equal(rows.get(id).revision,3);
});

test("Chiusura simulata, verifica delle prenotazioni interessate e conservazione dell’agenda",async()=>{
  const {rows,area,dir}=fixture();
  const booking=await ok(area("play",slot));
  const {center}=await ok(area("manage"));
  const change={schedule:center.schedule,closures:[{from:slot.date,reason:"Evento privato"}]};
  const review=await ok(dir("calendar",change));
  assert.equal(review.review,1);
  assert.equal(rows.get(id).revision,booking.revision);
  await ok(dir("calendar",{...change,reviewedCount:1}));
  const operator=await ok(area("operator",{type:"day",date:slot.date}));
  assert.equal(operator.closure,"Evento privato");
  assert.equal(operator.bookings[0].id,booking.result.id);
  assert.equal(operator.bookings[0].status,"confirmed");
  await denied(area("play",{...slot,start:"20:00",end:"21:00"}),400);
  assert.ok(!published(rows.get(id).data));
  assert.equal(rows.get(second).revision,1);
});
