import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {center,context} from "../../lib/centri/hub.mjs";
import {portalAction} from "../../lib/portale/multi.mjs";

// Exercise the production sender and the post-save integration, with no external I/O.
const mocks="data:text/javascript,"+encodeURIComponent(`
  export const emails=[];
  export async function sendBookingConfirmationEmails(p){emails.push(p)}
  export const supabase={from(){throw Error("Rubrica non disponibile")}};
  export const buildRomeIso=(date,time)=>date+"T"+time+":00Z";
  export const validAdminSession=()=>false;
  export const comunNuovo=()=>{throw Error("Unexpected request")};
`);
const hook=registerHooks({
  resolve(name,ctx,next){
    if(name==="@/lib/booking-notify")
      return {url:new URL("../../lib/booking-notify.ts",import.meta.url).href,shortCircuit:true};
    if(["@/lib/booking-email","@/lib/admin-session","@/lib/supabase","@/lib/datetime-rome","./centri/comun-nuovo.mjs"].includes(name))
      return {url:mocks,shortCircuit:true};
    return next(name,ctx);
  }
});
const {afterBooking}=await import("../../lib/cn-endpoint.js");
const {emails}=await import(mocks);
hook.deregister();

function setup(t,respond){
  const logs=[];
  for(const key of ["WHATSAPP_TOKEN","WHATSAPP_PHONE_NUMBER_ID"]){
    const old=process.env[key];
    t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old});
    process.env[key]="private-test-value";
  }
  for(const level of ["error","warn","log"])t.mock.method(console,level,(...args)=>logs.push(args));
  const send=t.mock.method(globalThis,"fetch",respond);
  emails.length=0;
  return {logs,send};
}

async function book(workspace="play",whatsapp=true,save=true){
  const clock=context(new Date("2027-01-03T08:30:00Z"));
  const user={id:"tp-d5da430b-6e9a-4336-8a8d-4c178c8ad738",role:workspace==="manage"?"admin":"player",
    email:"prova@example.invalid",name:"Prova"};
  const c=center({id:"cn-gestore",name:"Gestore",email:""},{name:"Test",city:"Comun Nuovo",address:"Via prova"},clock);
  Object.assign(c,{id:"comun-nuovo",listed:true,publicMinutes:[60],
    resources:[{id:"pal",name:"Palazzetto",active:true,indoor:true,sports:["Calcetto"],rates:{Calcetto:6000}}]});
  const saved=[];
  const store={load:async()=>({data:structuredClone(c),revision:1}),
    save:async data=>{if(save)saved.push(structuredClone(data));return save}};
  const res=await portalAction(store,user,{centerId:c.id,workspace,revision:1,action:{
    type:"book",resourceId:"pal",date:"2027-01-09",sport:"Calcetto",start:"18:00",end:"19:00",
    name:user.name,phone:"+39 000 1111111",whatsapp,expectedTotal:6000}},{clock,canMessage:true,afterBooking});
  const body=await res.json();
  if(!save){assert.equal(res.status,409);assert.equal(saved.length,0);return}
  assert.equal(res.status,200,body.error);
  assert.equal(saved.length,1);
  assert.equal(saved[0].bookings.length,1);
  assert.equal(saved[0].bookings[0].id,body.result.id);
  assert.equal(saved[0].bookings[0].status,"confirmed");
  assert.ok(!("whatsappIssue" in saved[0].bookings[0]));
  assert.equal(res.headers.get("cache-control"),"private, no-store");
  return body.result.whatsappIssue;
}

test("Meta 190 non annulla la prenotazione né l’email. Diagnosi riservata alla gestione",async t=>{
  const {logs,send}=setup(t,()=>Response.json({error:{code:190,message:"private-provider-details"}},{status:401}));
  assert.equal(await book(),"notSent");
  assert.equal(emails.length,1);
  assert.equal(await book("manage"),"meta190");
  assert.equal(send.mock.callCount(),2);
  assert.match(JSON.stringify(logs),/190/);
  assert.doesNotMatch(JSON.stringify(logs),/private-|1111111|example\.invalid/);
});

test("Timeout o risposta ambigua non causa un secondo invio",async t=>{
  const {send}=setup(t,()=>{throw new DOMException("Test","TimeoutError")});
  assert.equal(await book(),"unconfirmed");
  assert.equal(send.mock.callCount(),1);
  assert.ok(send.mock.calls[0].arguments[1].signal instanceof AbortSignal);
  send.mock.mockImplementation(()=>new Response("invalid"));
  assert.equal(await book(),"unconfirmed");
  assert.equal(send.mock.callCount(),2);
  assert.equal(emails.length,2);
});

test("Nessun invio senza consenso, configurazione o salvataggio. Meta accetta solo su richiesta",async t=>{
  const {send}=setup(t,()=>Response.json({messages:[{id:"private-id"}]}));
  assert.equal(await book("play",false),undefined);
  await book("play",true,false);
  assert.equal(send.mock.callCount(),0);
  assert.equal(emails.length,1);
  assert.equal(await book(),undefined);
  delete process.env.WHATSAPP_TOKEN;
  assert.equal(await book(),"notSent");
  assert.equal(send.mock.callCount(),1);
  assert.equal(emails.length,3);
});
