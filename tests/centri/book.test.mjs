import { test } from "node:test";
import assert from "node:assert/strict";
import {bookAction, bookView, quote, slots} from "../../lib/centri/book.mjs";

const player = {role:"player", id:"p", name:"Capitano"};
const rival = {role:"player", id:"q", name:"Rivale"};
const staff = {role:"staff", id:"s", name:"Staff"};
const system = {role:"system", id:"system", name:"Sistema"};
const base = {
  resourceId:"t", date:"2027-01-14", start:"19:30", end:"20:30", sport:"Calcetto", name:"Ospite", phone:"+39 300 000 0000"
};
function setup() {
  const c = {name:"Centro",
    resources:[{id:"t",name:"Tendone",sports:["Calcetto","Tennis"],rates:{Calcetto:5500,Tennis:2000}},
      {id:"p",name:"Palazzetto",sports:["Calcetto"],rates:{Calcetto:6000}}],
    settings:{heating:500,video:3000,referee:2500,pizza:800,drink:300,reward:500,discounts:[]},
    bookings:[], series:[], notifications:[], payments:[], closings:[], waitlist:[], points:{}};
  let i = 0;
  const ctx = {now:"2027-01-13T18:30:00.000Z",today:"2027-01-13",time:"19:30",id:()=>String(++i)};
  const run = (u,type,props={}) => bookAction(c,u,{...props,type},ctx);
  return {c,ctx,run};
}

test("Orari di Roma e confini [inizio,fine), supplementi e premio", () => {
  const {c,ctx,run} = setup();
  assert.throws(()=>run(player,"book",{...base,start:"22:30",end:"23:30"}),/23:00/);
  assert.throws(()=>run(player,"book",{...base,start:"08:30",end:"09:30"}),/09:00/);
  assert.throws(()=>run(player,"book",{...base,date:"2027-02-29"}),/Data/);
  assert.throws(()=>run(player,"book",{...base,resourceId:"sconosciuto"}),/Campo/);
  const a = {...base,total:0,userId:"altro",extras:{heating:1,video:1,referee:1,pizza:2,drink:3}};
  assert.equal(quote(c,player,a,ctx).total,14000);
  assert.equal(quote(c,staff,a,ctx).total,0);
  assert.equal(quote(c,player,{...base,sport:"Tennis",end:"21:00"},ctx).total,3000);
  assert.equal(quote(c,player,{...base,sport:"Calcetto",resourceId:"p",date:"2027-01-16"},ctx).total,6000);
  c.points.p=10;
  const result=run(player,"book",{...a,redeem:true});
  assert.equal(result.total,13500);
  assert.equal(c.bookings[0].userId,player.id);
  assert.equal(c.points.p,0);
  assert.throws(()=>run(rival,"book",{...base,start:"19:00",end:"20:00"}),/19:30.*20:30.*Altri/);
  assert.throws(()=>run(staff,"book",base),/Ospite/);
  run(rival,"book",{...base,start:"20:30",end:"21:30"});
  assert.ok(slots(c,rival,{...base,minutes:60},ctx).includes("22:00"));
  assert.ok(!slots(c,rival,base,ctx).includes("19:30"));
  run(player,"cancel",result);
  assert.equal(c.points.p,10);
  run(staff,"restore",result);
  assert.equal(c.points.p,0);
});

test("Cambi d’ora, tariffe a scadenza, promemoria e adesione WhatsApp", () => {
  for (const [date,hour] of [["2027-03-28","17"],["2027-10-31","18"]]) {
    const {c,ctx,run} = setup();
    c.settings.discounts = [{resourceId:"t",hours:2,price:3500,start:"18:00",end:"22:00"}];
    const start = Date.parse(date+"T"+hour+":30:00Z");
    ctx.now = new Date(start - 7200001).toISOString();
    assert.equal(quote(c,player,{...base,date},ctx).total,5500);
    ctx.now = new Date(start - 7200000).toISOString();
    const result = run(player,"book",{...base,date,whatsapp:true});
    assert.equal(result.total,3500);
    assert.equal(c.notifications[0].phone,base.phone);
    assert.equal(run(system,"tick").count,0);
    assert.equal(c.notifications.length,1);
    const early=setup();
    early.ctx.now=new Date(start - 48*3600000).toISOString();
    early.run(player,"book",{...base,date,whatsapp:true});
    early.ctx.now=new Date(start - 24*3600000).toISOString();
    assert.equal(early.run(system,"tick").count,1);
    assert.equal(early.run(system,"tick").count,0);
    assert.equal(early.c.notifications[1].kind,"reminder");
    assert.equal(early.c.notifications[1].phone,base.phone);
  }
  const {c,ctx,run} = setup();
  ctx.now = "2027-01-12T18:30:00.000Z";
  run(player,"book",base);
  ctx.now = "2027-01-13T18:29:59.999Z";
  assert.equal(run(system,"tick").count,0);
  ctx.now = "2027-01-13T18:30:00.000Z";
  assert.equal(run(system,"tick").count,1);
  assert.ok(c.notifications.every(n=>n.phone===""));
});

test("Accessi e dati riservati, recupero, blocchi e spostamento", () => {
  const {c,ctx,run} = setup();
  const booking = run(player,"book",{...base,note:"Nota privata",parts:5});
  const hidden = bookView(c,rival,ctx);
  for (const k of ["userId","phone","name","note","total","shares"]) assert.equal(hidden.bookings[0][k],undefined);
  assert.throws(()=>run(rival,"cancel",booking));
  assert.throws(()=>run(player,"move",{...base,...booking}));
  assert.throws(()=>run(player,"tick"));
  assert.throws(()=>run(rival,"block",base));
  run(staff,"move",{id:booking.id,...base,resourceId:"p"});
  assert.equal(c.bookings[0].total,6000);
  run(staff,"cancel",booking);
  const other = run(staff,"block",{...base,resourceId:"p",end:"20:00",note:"Lavori"});
  assert.throws(()=>run(staff,"restore",booking),/Lavori/);
  run(staff,"cancel",other);
  run(staff,"restore",booking);
  assert.equal(c.bookings[0].status,"confirmed");
  assert.equal(bookView(c,rival,ctx).bookings.length,1);
  assert.equal(bookView(c,staff,ctx).bookings.length,2);
});

test("Attesa in ordine, opzione di 10 minuti, conferma", () => {
  const {c,ctx,run}=setup();
  const reservation=run(staff,"book",base);
  run(player,"wait",base);
  run(rival,"wait",{...base,whatsapp:true});
  run(staff,"cancel",reservation);
  assert.equal(c.waitlist[0].expiresAt,"2027-01-13T18:40:00.000Z");
  assert.equal(c.waitlist[1].status,"waiting");
  assert.equal(bookView(c,player,ctx).bookings.length,0);
  assert.equal(bookView(c,rival,ctx).bookings[0].status,"block");
  assert.throws(()=>run(rival,"book",base),/occupato/);
  ctx.now="2027-01-13T18:40:00.000Z";
  run(system,"tick");
  assert.equal(c.waitlist[0].status,"expired");
  assert.equal(c.waitlist[1].status,"offered");
  assert.throws(()=>run(player,"book",base));
  run(rival,"book",base);
  assert.equal(c.waitlist[1].status,"booked");
  assert.equal(c.notifications.filter(n=>n.kind==="offer").length,2);
});

test("Serie con anteprima, esclusioni, sospensione e rinnovo", () => {
  const {c,run}=setup();
  const request = {...base,until:"2027-02-04",skip:["2027-01-21"]};
  run(staff,"block",{...base,date:"2027-01-28",note:"Evento"});
  const preview=run(player,"seriesPreview",request);
  assert.deepEqual(preview.rows.map(r=>r.status),["available","skipped","conflict","available"]);
  assert.equal(preview.total,11000);
  assert.equal(preview.rows[2].conflict,null);
  assert.equal(run(staff,"seriesPreview",request).rows[2].conflict.name,"Evento");
  assert.throws(()=>run(player,"series",request),/Conflitti/);
  const result=run(player,"series",{...request,allowConflicts:true,total:1});
  assert.equal(result.status,"pending");
  assert.equal(c.bookings.length,1);
  assert.throws(()=>run(player,"approveSeries",result));
  assert.equal(run(staff,"approveSeries",result).count,2);
  assert.equal(c.bookings[1].total,5500);
  assert.equal(c.bookings[1].userId,player.id);
  assert.throws(()=>run(staff,"approveSeries",result));
  assert.equal(run(staff,"pauseSeries",{...result,from:"2027-01-21"}).count,1);
  assert.equal(run(staff,"resumeSeries",{...result,from:"2027-01-21"}).count,1);
  const renewal=run(staff,"renewSeries",{id:result.id,until:"2027-02-18"});
  assert.equal(renewal.count,2);
  assert.equal(c.bookings[3].date,"2027-02-11");
});

test("Spostamenti di serie tutto o niente, prezzo speciale e incasso mensile", () => {
  const {c,run} = setup();
  run(staff,"series",{...base,until:"2027-02-04",total:2500});
  run(staff,"block",{...base,date:"2027-01-28",resourceId:"p",note:"Evento"});
  const edit = {id:c.bookings[0].id,...base,resourceId:"p",scope:"future"};
  assert.throws(()=>run(staff,"move",edit),/Evento/);
  assert.ok(c.bookings.slice(0,4).every(b=>b.resourceId==="t"));
  run(staff,"cancel",{id:c.bookings[4].id});
  run(staff,"move",edit);
  assert.ok(c.bookings.slice(0,4).every(b=>b.resourceId==="p" && b.total===2500));
  const ids = c.bookings.slice(0,4).map(b=>b.id);
  assert.throws(()=>run(staff,"payBatch",{ids:[...ids,"other"],method:"cash"}));
  assert.equal(c.payments.length,0);
  assert.equal(run(staff,"payBatch",{ids,method:"cash"}).total,10000);
  assert.equal(c.payments.length,4);
});

test("Quote arrotondate, incassi parziali, online idempotente, cassa e premi", () => {
  const {c,run}=setup();
  const {id}=run(player,"book",{...base,parts:3});
  const [s1,s2,s3]=c.bookings[0].shares;
  assert.deepEqual([s1.amount,s2.amount,s3.amount],[1834,1833,1833]);
  const scope = run(rival,"share",{code:s1.id});
  assert.equal(scope.share.index,1);
  assert.equal(scope.phone,undefined);
  assert.equal(scope.shares,undefined);
  const receipt={id,amount:1834,part:1,method:"online",ref:"checkout-1"};
  assert.throws(()=>run(player,"pay",receipt));
  assert.throws(()=>run(staff,"pay",receipt));
  run(system,"pay",receipt);
  assert.equal(run(system,"pay",receipt).duplicate,true);
  assert.throws(()=>run(staff,"pay",{id,amount:1,part:1,method:"cash"}));
  run(staff,"pay",{id,amount:s2.amount,part:2,method:"card"});
  run(staff,"pay",{id,amount:s3.amount,method:"cash"});
  assert.equal(c.points.p,1);
  assert.throws(()=>run(staff,"cancel",{id}));
  const closing=run(staff,"close",{counted:1830});
  assert.equal(closing.cash,1833);
  assert.equal(closing.card,1833);
  assert.equal(closing.online,1834);
  assert.equal(closing.difference,-3);
  assert.throws(()=>run(staff,"close",{counted:0}));
});

test("L’offerta per un campo condiviso ricorda lo sport richiesto e il suo prezzo", () => {
  const {c,ctx,run}=setup();
  const booking=run(player,"book",base);
  run(rival,"wait",{...base,sport:"Tennis"});
  run(player,"cancel",booking);
  const w=c.waitlist[0];
  assert.equal(w.sport,"Tennis");
  assert.equal(w.status,"offered");
  assert.equal(quote(c,rival,w,ctx).total,2000);
});
