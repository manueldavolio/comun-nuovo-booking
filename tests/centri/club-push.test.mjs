import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import push from "web-push";
import {dispatch} from "../../lib/portale/webpush.mjs";
import {staseraAction} from "../../lib/portale/club-stasera.mjs";
import {studioAction} from "../../lib/portale/club-studio.mjs";

const {publicKey,privateKey}=push.generateVAPIDKeys();
const uid="aaaaaaaa-2222-4444-8888-121212121212";
const since="2026-12-25T13:00:00.000Z",at="2026-12-25T15:59:00.000Z";
const clock={today:"2026-12-25",time:"17:00",now:"2026-12-25T16:00:00.000Z"};
function fixture(){
  const env={TAP_CLUB:"enabled",TAP_VAPID_PUBLIC_KEY:publicKey,TAP_VAPID_PRIVATE_KEY:privateKey};
  const me={id:"player",uid:"tp-"+uid,alias:"Privato"};
  const host={id:"captain",uid:"tp-organizer",alias:"Riservato"};
  const subscription={endpoint:"https://fcm.googleapis.com/fcm/send/testing",keys:{
    p256dh:push.generateVAPIDKeys().publicKey,auth:randomBytes(16).toString("base64url")}};
  const device={id:createHash("sha256").update(subscription.endpoint).digest("hex"),user_id:uid,token_hash:"test",account:{role:"player"},
    subscription,lease_until:since,created_at:since,expires_at:"2027-01-30T00:00:00.000Z",seen:[],failures:0};
  const record={market:true,alertOwner:me.uid,seen:[],prefs:{staff:false,games:true,bookings:true,
    cities:["Comun Nuovo"],sport:"Calcetto",since:{bookings:since,games:since}}};
  const booking={id:"b1",status:"confirmed",userId:host.uid,start:"20:00",end:"21:00",resourceId:"pal",sport:"Calcetto",date:clock.today};
  const center={id:"comun-nuovo",name:"Comun Nuovo",city:"Comun Nuovo",listed:true,members:[],invites:[],
    resources:[{id:"pal",name:"Palazzetto",sports:["Calcetto"],active:true,rates:{Calcetto:6000}}],settings:{discounts:[]},points:{},
    bookings:[booking],waitlist:[],notifications:[],games:[],studio:[]};
  const store={load:async id=>({data:id===center.id?structuredClone(center):null})};
  const db={people:[me,host],stasera:{},studio:{}};
  const reads=[],payloads=[];
  const flags={};
  const client={from(name){
    if(name==="tp_club")reads.push(name);
    const filters=[];
    let patch,one=false;
    const q={eq:(k,v)=>{filters.push(r=>r[k]===v);return q},gt:(k,v)=>{filters.push(r=>r[k]>v);return q},
      lte:(k,v)=>{filters.push(r=>r[k]<=v);return q},in:(k,v)=>{filters.push(r=>v.includes(r[k]));return q},
      order:()=>q,limit:()=>q,select:()=>q,update(v){patch=v;return q},maybeSingle(){one=true;return q},
      then(done){
        if(name==="tp_club"&&flags.fail)return done({data:null,error:{message:"offline"}});
        const rows=name==="tp_club"?[{id:1,data:db}]:name==="ca_venues"?[{id:"ca-alerts-"+me.uid,data:record}]:[device];
        const found=rows.filter(r=>filters.every(f=>f(r)));
        if(patch)for(const row of found)Object.assign(row,patch);
        done({data:structuredClone(one?found[0]||null:found)});
      }};
    return q;
  }};
  const run=()=>dispatch(client,store,[center.id],{clock,env,transport:{
    sendNotification:async(_,raw)=>payloads.push(JSON.parse(raw))
  }});
  let counter=0;
  const ctx=person=>({account:{id:person.uid},me:person,centers:[center],db,
    clock:{...clock,now:at},canManage:()=>false,id:()=>"event-"+(++counter),notify(){}});
  function sos(push=true){
    staseraAction(ctx(me),{type:"stasera.search",centerId:center.id,sport:"Calcetto",level:"Intermedio",role:"Portiere",
      radius:0,minutes:60,size:10,start:"19:00",end:"22:00",group:false,alerts:true,push});
    staseraAction(ctx(host),{type:"stasera.open",centerId:center.id,bookingId:booking.id,role:"Portiere",level:"Intermedio",free:true});
  }
  function sale(push=true){
    studioAction({...ctx(me),clock:{...clock,now:since}},{type:"studio.alert",centerId:center.id,sport:"Calcetto",active:true,push});
    const offer={id:"offer",type:"offer",clubOffer:true,date:clock.today,resourceId:"pal",start:"18:00",end:"19:00",
      status:"live",sport:"Calcetto",price:4500,createdAt:at};
    center.studio.push(offer);
    return offer;
  }
  return {env,me,center,record,device,db,flags,payloads,reads,run,sos,sale};
}

test("Push Club · nessuna lettura se disattivato. Errori Club non bloccano gli avvisi ordinari",async()=>{
  const f=fixture();
  f.sos();
  delete f.env.TAP_CLUB;
  assert.equal((await f.run()).sent,0);
  assert.equal(f.reads.length,0);
  f.env.TAP_CLUB="enabled";
  f.flags.fail=true;
  f.center.notifications.push({id:"n1",kind:"confirmation",at,userId:f.me.uid,text:"privato"});
  assert.equal((await f.run()).sent,1);
  assert.equal(f.reads.length,1);
  assert.equal(f.payloads[0].view,"mine");
  assert.doesNotMatch(JSON.stringify(f.payloads),/privato|player|Riservato|tp-aaaa/i);
});

test("Push Club · abbonamento Partite e consenso separato per ricerca, sport, città, disponibilità e identità",async()=>{
  for(const [key,change] of Object.entries({
    noConsent:f=>f.db.stasera.requests[0].push=false,
    noGames:f=>f.record.prefs.games=false,
    optedOut:f=>f.db.stasera.requests[0].alerts=false,
    old:f=>f.record.prefs.since.games=clock.now,
    revoked:f=>f.me.hidden=true,
    withdrawn:f=>f.db.stasera.calls[0].closed=true,
    otherCity:f=>f.record.prefs.cities=["Roma"],
    otherSport:f=>f.record.prefs.sport="Tennis",
    wrongUser:f=>f.record.alertOwner="other",
    privateField:f=>f.center.resources[0].public=false,
    suspended:f=>f.center.application={status:"suspended"},
    cancelled:f=>f.center.bookings[0].status="cancelled"
  })){
    const f=fixture();
    f.sos();
    change(f);
    assert.equal((await f.run()).sent,0,key);
    assert.equal(f.payloads.length,0,key);
  }
  const f=fixture();
  f.sos();
  assert.equal((await f.run()).sent,1);
  assert.equal(f.payloads[0].view,"club");
  assert.equal(f.payloads[0].kind,"games");
  assert.doesNotMatch(JSON.stringify(f.payloads),/Privato|Riservato|Portiere|Calcetto|tp-aaaa|20:00/);
  assert.equal((await f.run()).sent,0);
});
test("Push Club · last minute solo se attiva, libera e successiva al consenso. Una al giorno per centro",async()=>{
  for(const [key,change] of Object.entries({
    noConsent:f=>f.db.studio.prefs[0].push=false,
    noSince:f=>delete f.db.studio.prefs[0].since,
    noGames:f=>f.record.prefs.games=false,
    old:f=>f.db.studio.prefs[0].since=clock.now,
    otherSport:f=>f.record.prefs.sport="Tennis",
    otherCity:f=>f.record.prefs.cities=["Palermo"],
    expired:(_,offer)=>offer.status="closed",
    occupied:f=>f.center.bookings.push({...f.center.bookings[0],id:"b2",start:"18:00",end:"19:00"})
  })){
    const f=fixture(),offer=f.sale();
    change(f,offer);
    assert.equal((await f.run()).sent,0,key);
  }
  const f=fixture(),offer=f.sale();
  assert.equal((await f.run()).sent,1);
  assert.equal(f.payloads[0].view,"club-studio");
  f.center.studio.push({...offer,id:"other",start:"19:00",end:"20:00",createdAt:clock.now});
  assert.equal((await f.run()).sent,0);
  assert.doesNotMatch(JSON.stringify(f.payloads),/4500|Calcetto|tp-aaaa|18:00/);
});

test("Push Club · gli aggiornamenti accompagnano alle sole schermate previste sul dispositivo giusto",async()=>{
  const listeners={},notes=[],links=[];
  const f=fixture();
  f.sos();f.sale();
  await f.run();await f.run();
  assert.equal(f.payloads.length,2);
  const self={location:{origin:"https://tapandplay.it"},addEventListener:(k,fn)=>listeners[k]=fn,
    registration:{pushManager:{getSubscription:async()=>f.device.subscription},showNotification:async(_,options)=>notes.push(options)},
    clients:{openWindow:async url=>links.push(url)}};
  vm.runInNewContext(readFileSync(new URL("../../public/tap-sw.js",import.meta.url),"utf8"),{self,crypto,URL,TextEncoder});
  let done;
  for(const payload of [{...f.payloads[0],device:"old"},...f.payloads]){
    listeners.push({data:{json:()=>payload},waitUntil:p=>done=p});await done;
  }
  assert.equal(notes.length,2);
  for(const n of notes){listeners.notificationclick({notification:{close(){},data:n.data},waitUntil:p=>done=p});await done}
  assert.deepEqual(links,["https://tapandplay.it/area?vista=club&pannello=stasera","https://tapandplay.it/area?vista=club&pannello=studio"]);
});
