import test from "node:test";
import assert from "node:assert/strict";
import { laboratorio } from "../../lib/portale/prova.mjs";
import { context } from "../../lib/centri/hub.mjs";
import { readCatalog } from "../../lib/portale/catalog.mjs";
import { sedi, sede } from "../../lib/portale/centri.mjs";

const clock=()=>context(new Date("2026-12-25T10:00:00Z"));
const tab=()=>{
  const values = new Map([["ca-share","x"]]);
  const storage = {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  return {values,open:()=>laboratorio(storage,clock)};
};

test("La prova riparte da una scheda vuota, registra tre campi, pubblica la promo e non tocca altri archivi",async()=>{
  const page=tab(),lab=page.open();
  const {centerId,date}=await lab.esempio();
  const [club]=lab.archivi();
  assert.equal(club.listed,true);
  assert.equal(date,"2026-12-28");
  assert.deepEqual(club.resources.map(r=>r.name),["Campo Blu","Campo Verde","Campo Sole"]);
  assert.equal(club.studio.length,1);
  assert.equal(club.bookings.length,0);
  await assert.rejects(lab.esempio());
  assert.equal(sede(centerId),undefined);
  assert.equal(tab().open().archivi().length,0);
  assert.equal(page.open().archivi().length,1);
  const target=async()=> (await lab.leggi(date)).venues[0].fields[0];
  const pick=async()=> (await target()).options.find(o=>o.start==="20:00");
  assert.equal((await pick()).total,4500);
  assert.equal((await target()).promos[0].standard,6000);
  lab.cambia('alex');
  const copy=page.open();
  assert.equal(copy.ruolo(),"alex");
  let revision;
  const call=async (action={type:"get"},status=200)=>{
    const res=await copy.esegui({centerId,action,revision});
    const body=await res.json();
    assert.equal(res.status,status,body.error);
    revision=body.revision||revision;
    return body;
  };
  const initial=await call();
  const buy={type:"book",resourceId:club.resources[0].id,phone:"00000000",date,start:"20:00",end:"21:00",sport:"Calcetto"};
  assert.equal(initial.center.studio[0].price,4500);
  const booked=await call(buy);
  assert.equal(booked.result.total,4500);
  const cancel={type:"cancel",id:booked.result.id};
  assert.equal(await pick(),undefined);
  lab.cambia("sam");
  await call(buy,400);
  await call(cancel,400);
  lab.cambia("gestore");
  assert.equal((await call()).center.bookings[0].status,"confirmed");
  lab.cambia("alex");
  await call(cancel);
  assert.equal((await pick()).total,4500);
  lab.cambia("sam");
  assert.equal((await call(buy)).result.total,4500);
  assert.equal(await pick(),undefined);
  assert.equal(lab.archivi()[0].bookings.filter(b=>b.status==="confirmed").length,1);
  for(const type of ["checkout","sendSocial","bgt.hours","importApply"]) await call({type},403);
  lab.azzera();
  assert.equal(page.open().archivi().length,0);
  assert.equal(page.values.get("ca-share"),"x");
});

test("Il catalogo usa l’agenda approvata una volta sola. Le chiusure delle varie sedi sono indipendenti",async()=>{
  const lab=tab().open();
  await lab.esempio();
  const [a]=lab.archivi();
  const b={...structuredClone(a),id:"comun-nuovo",name:"C. Nuovo",closures:[{from:"2026-12-25",until:"2027-01-01"}]};
  const ids=[];
  const store={load:async id=>{ids.push(id);return {data:id===a.id?a:b}}};
  assert.equal(sedi.filter(s=>s.id===b.id).length,1);
  assert.match(sede(b.id).prenotazioni,/^https:\/\/prenotazionicomunnuovo\.vercel\.app\/centri\/apri$/);
  const real=await readCatalog(store,undefined,60,clock());
  assert.equal(real.date,"2027-01-02");
  assert.deepEqual(ids,["comun-nuovo"]);
  ids.length=0;
  const both=await readCatalog(store,undefined,60,clock(),[a.id,b.id,b.id]);
  assert.deepEqual(ids,[a.id,b.id]);
  assert.equal(both.date,"2026-12-25");
  assert.equal(both.venues[1].reopens,"2027-01-02");
  assert.equal(both.venues[0].closedUntil,null);
  assert.ok(both.venues[0].fields[0].options.length);
  assert.equal(both.venues[1].fields[0].options.length,0);
  assert.equal(both.closedUntil,null);
  assert.equal(both.venues.length,2);
  assert.equal(both.venues[1].name,b.name);
  a.listed=false;
  assert.equal((await readCatalog(store,undefined,60,clock(),[a.id,b.id])).venues.length,1);
});

test('Percorso di esempio completo con chat, corso e due giocatori',async()=>{
  const m=new Map();
  const lab=laboratorio({getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)});
  const {centerId}=await lab.esempio(true);
  async function view(user){
    lab.cambia(user);
    return (await (await lab.esegui({centerId,action:{type:"get"}})).json()).center;
  }
  const owner=await view("gestore");
  assert.equal(owner.sport.cancelHours,6);
  assert.equal(owner.community.rooms.length,0);
  assert.equal(owner.academy.courses.length,2);
  assert.ok(owner.academy.courses.some(c=>c.individual));
  assert.equal((await view("sam")).community.rooms[0].messages.length,1);
  assert.match((await view("alex")).community.rooms[0].messages[0].text,/pallone/);
});
