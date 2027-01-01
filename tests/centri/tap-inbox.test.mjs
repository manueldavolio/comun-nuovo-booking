import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {context} from "../../lib/centri/hub.mjs";
import {portalAction} from "../../lib/portale/multi.mjs";
import {batch,deviceAlerts} from "../../lib/portale/webpush.mjs";
import {dayLabel,destination,heading,receivedAt,selectRows} from "../../app/area/inbox.mjs";

const at="2027-01-01T09:30:33.000Z",since="2026-12-25T10:00:00.000Z";
const clock=context(new Date("2027-01-01T09:33:00Z"));
const admin={id:"tp-test",email:"staff@example.invalid",role:"admin"};
const player={id:"tp-member",email:"member@example.invalid",role:"player"};
const hash=value=>createHash("sha256").update(value).digest("hex");
const endpoint="https://example.invalid/no-network";
const device={id:hash(endpoint),created_at:since,seen:[]};
function fixture(){
  const b={id:"slot",date:"2027-01-02",start:"10:30",end:"12:30",sport:"Calcetto",resourceId:"pal",
    name:"Nome privato",note:"Nota privata",phone:"Numero privato",userId:null,status:"confirmed",whatsapp:true,remindedAt:at,
    createdAt:"2026-12-29T15:31:00.000Z"};
  const n={id:"notice",kind:"reminder",userId:"staff",phone:b.phone,at,bookingId:b.id,
    text:"Promemoria della tua prenotazione · Comun Nuovo · Palazzetto · 02/01/2027 · 10:30–12:30"};
  const c={id:"comun-nuovo",name:"Comun Nuovo",listed:true,invites:[],members:[],resources:[{id:"pal",name:"Palazzetto"}],bookings:[b],notifications:[n]};
  const record={market:true,id:"ca-alerts-"+admin.id,alertOwner:admin.id,seen:[],
    prefs:{staff:true,bookings:true,games:false,cities:[],sport:"",since:{staff:since,bookings:since}}};
  let revision=1;
  const store={all:async()=>[{id:c.id,members:c.members,listed:c.listed,invites:[]}],
    load:async id=>id===record.id?{revision,data:structuredClone(record)}:id===c.id?{revision:2,data:structuredClone(c)}:null,
    save:async (data,v)=>{assert.equal(record.id,data.id);if(v!==revision)return false;revision++;Object.assign(record,data);return true}};
  const request=(action={},user=admin,workspace="manage",time=clock)=>portalAction(store,user,
    {workspace,action:{type:"alerts.get",history:true,...action}},{clock:time});
  const get=async(...args)=>{
    const res=await request(...args);
    assert.equal(res.status,200);
    assert.match(res.headers.get("cache-control"),/no-store/);
    return res.json();
  };
  return {c,b,n,record,request,get};
}
test("Inbox · il promemoria dello staff è distinto da una nuova prenotazione e conserva il tag della push",async()=>{
  const {c,record,get}=fixture();
  const data=await get();
  assert.equal(data.items.length,2);
  assert.doesNotMatch(JSON.stringify(data),/privat|della tua prenotazione|phone|note|whatsapp/i);
  const [item,created]=data.items;
  assert.equal(item.read,false);
  assert.equal(heading(item),"Promemoria prenotazione");
  assert.equal(heading(created),"Nuova prenotazione");
  assert.match(receivedAt(item.at),/10:30/);
  assert.match(dayLabel(item.slot.date),/sabato 2 gennaio 2027/);
  assert.deepEqual(item.slot,{id:"slot",date:"2027-01-02",start:"10:30",end:"12:30",court:"Palazzetto",sport:"Calcetto",closed:false,status:"confirmed"});
  const pending=batch(device,await deviceAlerts(c,admin,record,clock),clock.now);
  assert.equal(item.tag,pending.payload.tag);
  assert.equal(pending.payload.reason,"reminder");
  assert.doesNotMatch(JSON.stringify(pending.payload),/privat|slot|Calcetto|Palazzetto|10:30|notice/i);
  assert.equal(destination(item).href,"/area?vista=admin&center=comun-nuovo#slot=slot");
  assert.equal(selectRows(data.items,"all",created.tag)[0].id,created.id);
  assert.equal(selectRows(data.items,"reminder").length,1);
});
test("Inbox · lettura mirata, concorrenza, storico dopo la partita e nessuna nuova consegna",async()=>{
  const {get,request,record,c}=fixture();
  const {items,revision}=await get();
  const action={type:"alerts.read",ids:[items[0].id,"inventato"],version:revision};
  const next=await get(action);
  assert.equal((await request(action)).status,409);
  assert.deepEqual(next.items.map(x=>x.read),[true,false]);
  assert.deepEqual(record.seen,[items[0].id]);
  assert.equal(selectRows(next.items,"unread").length,1);
  assert.equal(batch(device,await deviceAlerts(c,admin,record,clock),clock.now),null);
  const later=context(new Date("2027-01-02T13:00:00Z"));
  const old=await get({},admin,"manage",later);
  assert.equal(old.items[0].archived,true);
  assert.equal((await get({history:false},admin,"manage",later)).items.some(x=>x.kind==="reminder"),false);
  assert.equal((await get({},admin,"manage",context(new Date("2027-01-08T10:00:00Z")))).items.length,0);
});
test("Inbox · giocatori, revoche e campi privati non ereditano dettagli gestionali",async()=>{
  const {c,n,b,get}=fixture();
  assert.deepEqual((await get({},admin,"play")).items,[]);
  assert.deepEqual((await get({},player)).items,[]);
  c.members=[{...player,role:"manager"}];
  assert.equal((await get({},player)).items.length,2);
  c.members=[];
  assert.equal((await get({},player)).items.length,0);
  n.userId=player.id;
  assert.equal((await get({},player,"play")).items[0].slot,undefined);
  b.userId=player.id;
  const own=(await get({},player,"play")).items[0];
  assert.equal(destination(own).href,"/area?vista=mine&center=comun-nuovo#slot=slot");
  assert.ok(own.archived&&own.read);
  c.resources[0].public=false;
  assert.deepEqual((await get({},player,"play")).items,[]);
  c.demo=true;
  assert.deepEqual((await get()).items,[]);
});
test("Inbox · una modifica o una disdetta non trasforma l’avviso passato in una prenotazione attiva",async()=>{
  const {b,n,get}=fixture();
  const original=await get();
  b.updatedAt="2027-01-01T09:31:00.000Z";b.start="11:00";
  const move=await get();
  assert.equal(move.items[0].kind,"update");
  assert.equal(move.items[1].changed,true);
  assert.equal(move.items[1].slot.start,"11:00");
  Object.assign(b,{status:"cancelled",cancelledAt:"2027-01-01T09:32:00.000Z"});
  const {items}=await get();
  assert.equal(selectRows(items,"changes")[0].kind,"cancel");
  assert.ok(items.every(x=>x.slot.status==="cancelled"));
  assert.equal(items.find(x=>x.at===n.at).archived,true);
  assert.equal(items.at(-1).tag,original.items.at(-1).tag);
});
test("Inbox · worker privato, clic diretto e ritorno al tag dopo il login",async()=>{
  const {c,record,get}=fixture();
  const item=(await get()).items[0];
  const {payload}=batch(device,await deviceAlerts(c,admin,record,clock),clock.now);
  const listeners={},notes=[],links=[];
  const self={location:{origin:"https://tapandplay.it"},addEventListener:(k,fn)=>listeners[k]=fn,
    registration:{pushManager:{getSubscription:async()=>({endpoint})},showNotification:async(title,options)=>notes.push(options)},
    clients:{openWindow:async url=>links.push(url)}};
  vm.runInNewContext(readFileSync(new URL("../../public/tap-sw.js",import.meta.url),"utf8"),{self,crypto,URL,TextEncoder});
  let done;
  listeners.push({data:{json:()=>payload},waitUntil:p=>done=p});await done;
  assert.match(notes[0].body,/Promemoria prenotazione/);
  assert.doesNotMatch(JSON.stringify(notes),/Calcetto|10:30|Palazzetto|privat|slot/);
  for(const entry of [notes[0],{data:{view:"admin"},tag:item.tag}]){
    listeners.notificationclick({notification:{close(){},...entry},waitUntil:p=>done=p});await done;
  }
  assert.equal(links[0],"https://tapandplay.it/area?vista=centri&pannello=avvisi#"+item.tag);
  assert.equal(links[1],links[0]);
  const location=new URL(links[0]);location.replace=x=>{location.href=x};
  const ctx=vm.createContext({location,URL,URLSearchParams});
  vm.runInContext(readFileSync(new URL("../../app/gioca/account.js",import.meta.url),"utf8").replace(/export /g,""),ctx);
  ctx.loginPage();
  assert.equal(location.pathname,"/accedi");
  ctx.enter(admin);
  assert.equal(location.href,links[0]);
});
test("Inbox · invii simultanei non segnano consegnati gli avvisi di un'altra area",()=>{
  const base={at,centerId:"comun-nuovo"};
  const events=[{...base,id:"first",category:"staff",tab:"admin",kind:"new"},{...base,id:"second",category:"bookings",tab:"mine",kind:"confirmation"}];
  const first=batch(device,events,clock.now);
  assert.deepEqual(first.seen,[hash("first")]);
  assert.equal(batch({...device,seen:first.seen},events,clock.now).payload.view,"mine");
});
