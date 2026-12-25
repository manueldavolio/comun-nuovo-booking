import test from "node:test";
import assert from "node:assert/strict";
import { platform } from "../../lib/centri/api.mjs";
import { context } from "../../lib/centri/hub.mjs";
import { quote } from "../../public/centri/quotes.mjs";
import { renderStudio } from "../../public/centri/studio.mjs";
import { suggestions } from "../../public/centri/suggestions.mjs";

const owner = {id:"owner", name:"Gestore di prova"};
const first = {id:"first", name:"Cliente A"};
const other = {id:"other", name:"Cliente B"};
const day = "2027-01-08";
const at = time => context(new Date(day+"T"+time+"+01:00"));

// Le richieste restano in memoria. Anche la prova di un doppio invio usa una
// copia distinta dei dati per ogni lettura e confronta le revisioni al salvataggio.
async function setup() {
  let record, centerId;
  const store = {
    init([data]) { record = {data:structuredClone(data),revision:1}; },
    all() { return [structuredClone(record.data)]; },
    load(id) { return id===centerId ? structuredClone(record) : null; },
    save(data,rev) {
      if (rev!==record.revision) return false;
      record = {data:structuredClone(data), revision:rev+1};
      return true;
    }
  };
  const ctx=at("16:00");
  async function call(user, action={type:"get"}, expected=200, revision=record?.revision) {
    const req=new Request("https://test.invalid/api/centri", {method:"POST",
      headers:{"content-type":"application/json"}, body:JSON.stringify({action,centerId,revision})});
    const res=await platform(req,store,user,{clock:ctx});
    const data=await res.json();
    assert.equal(res.status,expected,action.type+" "+(data.error||""));
    return data;
  }
  centerId=(await call(owner, {type:"newCenter", name:"Polisportiva di prova", city:"Bergamo",
    portal:{listed:true,services:{heating:500,reward:500,drink:250},fields:[
      {name:"Tenda",indoor:true,rates:[{sport:"Calcetto",price:6000},{sport:"Tennis",price:2000}]},
      {name:"Esterno",indoor:false,rates:[{sport:"Calcetto",price:5500}]}
    ]}})).result.id;
  const {center:{resources,settings}}=await call(owner);
  const resourceId=resources[0].id;
  const slot={resourceId,date:day,sport:"Calcetto",start:"18:00",end:"19:30"};
  const offer={type:"studio.save",category:"offer",title:"Occasione di prova",price:7500,status:"live",...slot};
  const book={type:"book",asPlayer:true,phone:"00000000",...slot};
  const last={resourceId,hours:2,price:3500,start:"18:00",end:"20:00"};
  const configure=(...discounts)=>call(owner,{type:"settings",resources,settings:{...settings,discounts}});
  async function price(d={},user=null,minutes=90) {
    const {items}=await call(user,{type:"search",...slot,minutes,...d});
    return items.find(i=>i.resourceId===(d.resourceId||slot.resourceId))?.total;
  }
  return {call,ctx,slot,book,offer,configure,last,resources,price};
}

test("Bacheca e preventivo applicano il minore tra tariffa, offerta e last minute anche alla soglia esatta",async()=>{
  const {call,ctx,slot,book,offer,configure,last,price}=await setup();
  Object.assign(ctx,at("15:59:59.999"));
  const {id}=(await call(owner,offer)).result;
  await configure(last);
  assert.equal((await call(null)).center.studio[0].price,7500);
  assert.equal(await price(),7500);
  Object.assign(ctx,at("16:00"));
  for (const who of [null,first]) {
    const {center:c,u}=await call(who);
    assert.equal(c.studio[0].price,5250);
    assert.equal(quote(c,u,slot,ctx).total,5250);
    const html=renderStudio({c,u,tab:"board",...ctx,icon:()=>"",esc:String,eur:x=>String(x),date:String});
    assert.match(html,/5250 il campo/);
    assert.doesNotMatch(html,/7500 il campo/);
  }
  assert.equal((await call(owner)).center.studio[0].price,7500);
  assert.equal(await price(),5250);
  assert.equal((await call(first,book)).result.total,5250);
  assert.equal((await call(null)).center.studio[0].available,false);
  await call(owner,{type:"studio.close",id});
  assert.deepEqual((await call(null)).center.studio,[]);
  assert.equal((await call(first)).center.bookings[0].total,5250);
});

test("Le fasce parziali, i campi e gli sport mantengono prezzi indipendenti",async()=>{
  const {call,offer,configure,last,price,resources}=await setup();
  await configure({...last,hours:6,price:4000},{...last,hours:6,price:3501});
  assert.equal(await price({start:"17:30"}),9000);
  assert.equal(await price(),5252);
  assert.equal(await price({start:"18:30"}),5252);
  assert.equal(await price({start:"19:00"}),9000);
  assert.equal(await price({start:"19:00"},null,60),3501);
  assert.equal(await price({resourceId:resources[1].id}),8250);
  assert.equal(await price({sport:"Tennis"}),3000);
  const {id}=(await call(owner,{...offer,status:"draft",price:2999})).result;
  assert.deepEqual((await call(first)).center.studio,[]);
  assert.equal(await price(),5252);
  await call(owner,{...offer,id,price:2999});
  assert.equal(await price(),2999);
  assert.equal(await price({sport:"Tennis"}),3000);
  assert.equal(await price({start:"18:30"}),5252);
  assert.equal(await price({},null,60),3501);
});

test("Dopo una disdetta la promo riappare, dopo il ritiro la tariffa torna ordinaria",async()=>{
  const {call,book,offer,price}=await setup();
  await call(first,offer,400);
  const {id}=(await call(owner,offer)).result;
  const revision=(await call(first)).revision;
  const old=(await call(first,{...book,total:1,parts:7})).result;
  assert.equal(old.total,7500);
  await call(other,book,409,revision);
  await call(other,book,400);
  await call(other,{type:"cancel",id:old.id},400);
  assert.equal(await price(),undefined);
  assert.equal(await price({sport:"Tennis"}),undefined);
  assert.equal(await price({start:"19:30"}),9000);
  await call(first,{type:"cancel",id:old.id});
  assert.equal(await price(),7500);
  assert.equal((await call(other)).center.studio[0].available,true);
  const rebook=(await call(other,book)).result;
  assert.equal(rebook.total,7500);
  await call(owner,{type:"restore",id:old.id},400);
  await call(owner,{type:"cancel",id:rebook.id});
  const stale=(await call(other)).revision;
  await call(owner,{type:"studio.close",id});
  await call(other,book,409,stale);
  assert.equal(await price(),9000);
  assert.equal((await call(other,book)).result.total,9000);
  assert.deepEqual((await call(owner)).center.bookings.map(b=>b.status),["cancelled","cancelled","confirmed"]);
});

test("La lista d'attesa riserva lo slot al cliente successivo senza perdere il prezzo promozionale",async()=>{
  const {call,slot,book,offer,price}=await setup();
  await call(owner,offer);
  const {id}=(await call(first,book)).result;
  await call(other,{...slot,type:"wait"});
  await call(first,{type:"cancel",id});
  assert.equal((await call(other)).center.waitlist[0].status,"offered");
  assert.equal(await price(),undefined);
  assert.equal(await price({},other),7500);
  assert.equal((await call(other,book)).result.total,7500);
  assert.equal((await call(other)).center.waitlist[0].status,"booked");
});

test("Offerta, supplementi, premi, quote, storno dei punti e saldo al banco tornano al centesimo",async()=>{
  const {call,book,offer}=await setup();
  const ids=[];
  for(let n=0;n<10;n++){
    const date="2027-01-"+String(10+n);
    ids.push((await call(first,{...book,date})).result.id);
  }
  await call(owner,{type:"payBatch",ids,method:"cash"});
  assert.equal((await call(first)).center.points[first.id],10);
  await call(owner,{...offer,price:4999});
  const order={...book,extras:{heating:1,drink:2},redeem:true,parts:4};
  const booked=await call(first,order);
  assert.equal(booked.result.total,5499);
  assert.equal(booked.center.points[first.id],0);
  assert.deepEqual(booked.center.bookings.find(b=>b.id===booked.result.id).shares.map(s=>s.amount),[1375,1375,1375,1374]);
  const cancelled=await call(first,{type:"cancel",id:booked.result.id});
  assert.equal(cancelled.center.points[first.id],10);
  const {id,total}=(await call(first,order)).result;
  await call(owner,{type:"pay",id,amount:total,method:"cash"});
  await call(first,{type:"cancel",id},400);
  assert.equal((await call(first)).center.points[first.id],1);
  const closing=(await call(owner,{type:"close",counted:95499})).result;
  assert.deepEqual([closing.cash,closing.difference,closing.online],[95499,0,0]);
});

test("Il suggerimento del gestore colma un intervallo libero e scompare dopo la pubblicazione",async()=>{
  const {call,slot,offer,ctx,price}=await setup();
  for(const [start,end] of [["17:00","18:00"],["19:30","20:30"]]){
    await call(owner,{...slot,type:"block",start,end,note:"Indisponibile"});
  }
  const generate=async()=>suggestions({c:(await call(owner)).center,ctx},day,20,90,"sera");
  const [row]=await generate();
  assert.equal(row.resourceId,slot.resourceId);
  assert.equal(row.sport,"Calcetto");
  assert.deepEqual([row.start,row.end,row.regular,row.price,row.priority],["18:00","19:30",9000,7200,2]);
  await call(owner,{...offer,price:row.price});
  assert.equal(await price(),7200);
  assert.equal((await generate()).some(i=>i.resourceId===row.resourceId&&i.sport===row.sport&&i.start===row.start),false);
});

test("La bacheca sospende una promo durante la chiusura e gestisce i campi disattivati o privati",async()=>{
  const {call,ctx,offer,configure,last,price}=await setup();
  await configure(last);
  await call(owner,offer);
  const paused=await call(owner,{type:"closure.add",from:day,until:day,reviewedCount:1});
  assert.equal(await price(),undefined);
  assert.deepEqual((await call(first)).center.studio,[]);
  assert.equal(paused.center.studio[0].price,7500);
  await call(owner,{type:"closure.remove",id:paused.result.id});
  assert.equal((await call(first)).center.studio[0].price,5250);
  const {center:{settings,resources}}=await call(owner);
  const update=opts=>call(owner,{type:"settings",settings,resources:[{...resources[0],...opts},resources[1]]});
  await update({active:false});
  assert.equal(await price(),undefined);
  const {center:c,u}=await call(first);
  assert.equal(c.studio[0].available,false);
  const html=renderStudio({c,u,tab:"board",...ctx,icon:()=>"",esc:String,eur:String,date:String});
  assert.doesNotMatch(html,/Occasione di prova/);
  await update({active:true,public:false});
  assert.deepEqual((await call(first)).center.studio,[]);
  assert.equal(await price(),undefined);
});
