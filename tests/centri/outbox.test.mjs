import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {deliver,canMessage} from "../../lib/centri/outbox.mjs";
import {bookAction} from "../../lib/centri/book.mjs";
import {importAction} from "../../lib/centri/import.mjs";
import {readFixtures} from "../../public/centri/import.mjs";

const ctx={today:"2027-01-14",time:"13:00",now:"2027-01-14T12:00:00Z",id:()=>crypto.randomUUID()};
const u={id:"mgr",role:"manager",name:"Direttore"};
const item={name:"Blu - Verdi",resourceId:"pal",start:"19:30",end:"20:30",sport:"Calcetto",date:"2027-01-15"};
const secret="X".repeat(36);
const env={CENTRI_CHANNELS_JSON:JSON.stringify({cn:{wa:{version:"v22.0",phoneId:"12345",token:"test",
    templates:{confirmation:"prenotazione",reminder:"promemoria",offer:"offerta"}},
    bgt:{secret,url:"https://example.invalid/bgt"}}})};
function make(){
  const c={id:"cn",name:"Centro",bookings:[],resources:[{id:"pal",name:"Palazzetto",rates:{Calcetto:6000},sports:["Calcetto"],active:true}],
    settings:{},notifications:[],checkouts:[],series:[],waitlist:[],points:{},audit:[]};
  const book=bookAction(c,u,{...item,type:"book",phone:"3200000000",whatsapp:true,extras:{video:1}},ctx);
  return {c,b:c.bookings[0],book};
}
test("Una chiusura blocca gli invii pendenti per la fascia interessata",async()=>{
  const {c}=make();
  c.closures=[{from:item.date,until:item.date}];
  let calls=0;
  const stats=await deliver(c,ctx,{env,fetcher:async()=>{calls++;return Response.json({})}});
  assert.equal(calls,0);
  assert.equal(stats.accepted,0);
});
test("Le notifiche WhatsApp hanno due parametri e richiedono consenso attuale e il canale del centro",async()=>{
  const {c,b}=make();
  let requests=0;
  const fetcher=async(url,params)=>{
    requests++;
    assert.equal(url,"https://graph.facebook.com/v22.0/12345/messages");
    const payload=JSON.parse(params.body);
    assert.equal(payload.template.components[0].parameters.length,2);
    assert.equal(payload.to,"393200000000");
    assert.equal(payload.template.components[0].parameters[1].text,"15/01/2027 · 19:30–20:30");
    return Response.json({messages:[{id:"wa-1"}]});
  };
  assert.equal(canMessage(c.id,env,c.notifications[0]),true);
  assert.equal(canMessage("second",env,c.notifications[0]),false);
  assert.equal((await deliver({...c,id:"other"},ctx,{env,fetcher})).unconfigured,1);
  assert.equal((await deliver({...c,demo:true},ctx,{env,fetcher})).accepted,0);
  assert.equal(requests,0);
  assert.equal((await deliver(c,ctx,{env,fetcher})).accepted,1);
  await deliver(c,ctx,{env,fetcher});
  assert.equal(c.notifications[0].providerId,"wa-1");
  b.whatsapp=false;
  c.notifications.push({...c.notifications[0],id:"later",delivery:null,kind:"reminder"});
  assert.equal((await deliver(c,ctx,{env,fetcher})).skipped,1);
  assert.equal(requests,1);
});
test("Nessuna replica automatica su timeout WhatsApp, le offerte scadute non partono",async()=>{
  const {c,b}=make();
  c.waitlist.push({...b,id:"opt",status:"offered",expiresAt:ctx.now});
  c.notifications.push({...c.notifications[0],id:"x",kind:"offer",bookingId:"opt"});
  let requests=0;
  const fetcher=async()=>{requests++;throw new Error("timeout")};
  const result=await deliver(c,ctx,{env,fetcher});
  assert.equal(result.unknown,1);
  assert.equal(result.skipped,1);
  await deliver(c,ctx,{env,fetcher});
  assert.equal(requests,1);
});
test("Evento BGT firmato, minimizzato e idempotente",async()=>{
  const {c,b}=make();
  c.notifications=[{id:"event",at:ctx.now,kind:"bgt",bookingId:b.id,userId:"staff"}];
  const fetcher=async(url,params)=>{
    const payload=JSON.parse(params.body);
    assert.equal(url,"https://example.invalid/bgt");
    assert.deepEqual(payload.services,["video"]);
    assert.equal(payload.phone,undefined);
    assert.equal(payload.name,undefined);
    assert.equal(params.headers["Idempotency-Key"],"event");
    const ts=params.headers["X-BGT-Timestamp"];
    const expected=createHmac("sha256",secret).update(ts+"."+params.body).digest("hex");
    assert.equal(params.headers["X-BGT-Signature"],"sha256="+expected);
    return new Response(null,{status:204});
  };
  assert.equal((await deliver(c,ctx,{env,fetcher})).accepted,1);
});
function prepare(c,rows){
  const {rows:results}=importAction(c,u,{type:"importPreview",rows},ctx);
  const revisions=Object.fromEntries(results.filter(r=>r.revision).map(r=>[r.id,r.revision]));
  return {results,apply:()=>importAction(c,u,{type:"importApply",rows,selected:Object.keys(revisions),revisions},ctx)};
}
test("Anteprima CSV/JSON, rilevamento conflitti, conferma selettiva e ripetibilità",()=>{
  const {c}=make();
  const csv='id;name;resourceId;date;start;end;sport;total\n001;"Blu; Arancio";Palazzetto;2027-01-15;20:30;21:30;Calcetto;5000\n002;Verdi;pal;2027-01-15;19:00;20:00;Calcetto;';
  const rows=readFixtures(csv,c);
  assert.equal(rows[0].name,"Blu; Arancio");
  assert.deepEqual(readFixtures(JSON.stringify(rows),c),rows);
  assert.throws(()=>importAction(c,{id:"staff",role:"staff"},{type:"importPreview",rows},ctx));
  const unchanged=structuredClone(c);
  const {results,apply}=prepare(c,rows);
  assert.deepEqual(c,unchanged);
  assert.deepEqual(results.map(r=>r.status),["add","conflict"]);
  assert.equal(apply().count,1);
  assert.equal(c.bookings[1].total,5000);
  assert.equal(prepare(c,rows).results[0].status,"same");
  const next=prepare(c,[{...rows[0],start:"21:00",end:"22:00"}]);
  assert.equal(next.results[0].status,"update");
  next.apply();
  assert.equal(c.bookings[1].start,"21:00");
  assert.deepEqual(c.bookings[0],unchanged.bookings[0]);
  c.bookings[1].name="Correzione manuale";
  assert.equal(prepare(c,rows).results[0].status,"conflict");
});
test("Una modifica simultanea blocca tutto il lotto e non lascia importazioni parziali",()=>{
  const {c}=make();
  const {apply}=prepare(c,[{...item,id:"a",date:"2027-01-16"},{...item,id:"b",date:"2027-01-17"}]);
  bookAction(c,u,{...item,type:"book",date:"2027-01-17"},ctx);
  const current=structuredClone(c);
  assert.throws(()=>apply());
  assert.deepEqual(c,current);
});
