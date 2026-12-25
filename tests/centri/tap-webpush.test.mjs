import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import push from "web-push";
import {context} from "../../lib/centri/hub.mjs";
import {accessRequest,areaRequest} from "../../lib/portale/access.mjs";
import {portalAction} from "../../lib/portale/multi.mjs";
import {validSubscription,batch,sendBatch,deviceAlerts,pushEndpoint,clearPush,withPush,sweep} from "../../lib/portale/webpush.mjs";

const hash=x=>createHash("sha256").update(x).digest("hex");
const uid="aaaaaaaa-2222-4444-8888-121212121212",id="tp-"+uid,account={id,email:"test@example.invalid",role:"player"};
const {publicKey,privateKey}=push.generateVAPIDKeys();
const env={TAP_VAPID_PUBLIC_KEY:publicKey,TAP_VAPID_PRIVATE_KEY:privateKey};
const subscription={endpoint:"https://fcm.googleapis.com/fcm/send/testing",keys:{
  p256dh:push.generateVAPIDKeys().publicKey,auth:randomBytes(16).toString("base64url")}};
const clock=context(new Date("2027-01-05T14:00:00.000Z")),at="2027-01-05T13:59:00.000Z",since="2027-01-05T13:00:00.000Z";
const device={id:hash(subscription.endpoint),user_id:uid,token_hash:"test",account:{role:"player"},subscription,lease_until:since,
  created_at:since,expires_at:"2027-02-01T00:00:00.000Z",seen:[],failures:0};
const record={id:"ca-alerts-"+id,market:true,alertOwner:id,seen:[],prefs:{staff:true,games:true,bookings:true,
  cities:["Comun Nuovo"],sport:"Calcetto",since:{bookings:since,staff:since,games:since}}};
const booking={id:"slot",status:"confirmed",userId:"host",start:"15:00",end:"16:00",resourceId:"pal",sport:"Calcetto",date:"2027-01-06",createdAt:at};
const center={id:"comun-nuovo",name:"Comun Nuovo",city:"Comun Nuovo",listed:true,members:[],invites:[],
  resources:[{id:"pal",name:"Palazzetto",sports:["Calcetto"],active:true}],bookings:[booking],waitlist:[],
  notifications:[{id:"personal",text:"Dati riservati",at,kind:"confirmation",userId:id,bookingId:"slot"}],
  games:[{...booking,bookingId:"slot",id:"match",hostId:"host",capacity:2,players:[]}]};
const notice={category:"games",id:"item",at,tab:"games",text:"Dati riservati",centerId:center.id};
const req=token=>({cookies:{get:()=>({value:token})}});
function fixture(){
  const rows=[],preferences=[{id:record.id,data:structuredClone(record)}];
  let venue=structuredClone(center);
  const store={all:async()=>[structuredClone(venue)],load:async id=>({revision:1,data:structuredClone(id===record.id?preferences[0].data:venue)}),
    save:async c=>{if(c.id===record.id)preferences[0].data=structuredClone(c);else venue=structuredClone(c);return true}};
  const client={from(name){
    assert.ok(["tp_push_devices","ca_venues"].includes(name));
    const filters=[],target=name==="ca_venues"?preferences:rows;
    let del=false,one=false,patch;
    const q={eq:(k,v)=>{filters.push(r=>r[k]===v);return q},neq:(k,v)=>{filters.push(r=>r[k]!==v);return q},
      gt:(k,v)=>{filters.push(r=>r[k]>v);return q},lte:(k,v)=>{filters.push(r=>r[k]<=v);return q},
      in:(k,v)=>{filters.push(r=>v.includes(r[k]));return q},order:()=>q,limit:()=>q,select:()=>q,
      maybeSingle(){one=true;return q},delete(){del=true;return q},update(v){patch=v;return q},
      insert(v){target.push({...structuredClone(device),...v});return {data:null}},
      then(resolve){
        const found=target.filter(r=>filters.every(f=>f(r)));
        for(const row of found)if(del)target.splice(target.indexOf(row),1);else if(patch)Object.assign(row,patch);
        resolve({count:found.length,data:structuredClone(one?found[0]||null:found)});
      }};
    return q;
  }};
  return {client,rows,store,preferences};
}

test("Push · accetta solo endpoint HTTPS dei provider supportati e genera una richiesta cifrata senza inviarla",()=>{
  assert.equal(validSubscription(subscription),true);
  for(const endpoint of ["https://updates.push.services.mozilla.com/wpush/v2/example","https://web.push.apple.com/abc123",
    "https://wns2.notify.windows.com/w/?channel=123456"])assert.equal(validSubscription({...subscription,endpoint}),true);
  for(const endpoint of ["http://fcm.googleapis.com/abcdef","https://fcm.googleapis.com.attacker.invalid/token",
    "https://fcm.googleapis.com:444/abcdef","https://a@fcm.googleapis.com/abcdef","https://example.invalid/abc123",
    "https://localhost/abc123","https://127.0.0.1/abc123"])assert.equal(validSubscription({...subscription,endpoint}),false);
  assert.equal(validSubscription({...subscription,keys:{}}),false);
  const packet=push.generateRequestDetails(subscription,JSON.stringify(batch(device,[notice],clock.now).payload),
    {vapidDetails:{subject:"https://tapandplay.it",publicKey,privateKey}});
  assert.equal(packet.headers["Content-Encoding"],"aes128gcm");
  assert.ok(packet.body.length>0&&!packet.body.includes("games"));
});
test("Push · nessun invio al profilo errato, staff revocato, centro sospeso, campo privato o partita non pertinente",async()=>{
  const visible=(c=center,a=account,r=record)=>deviceAlerts(c,a,r,clock).then(items=>items.map(i=>i.category).sort());
  assert.deepEqual(await visible(),["bookings","games"]);
  assert.deepEqual(await visible(center,{...account,id:"other"}),[]);
  assert.deepEqual(await visible({...center,members:[{id,role:"manager"}]}),["bookings","games","staff"]);
  assert.deepEqual(await visible(center,{...account,role:"admin"}),["bookings","games","staff"]);
  assert.deepEqual(await visible({...center,bookings:[{...booking,csv:{source:"playtomic"}}]},{...account,role:"admin"}),["bookings","games"]);
  assert.deepEqual(await visible(center,account,{...record,prefs:{...record.prefs,since:{...record.prefs.since,games:clock.now}}}),["bookings"]);
  assert.deepEqual(await visible({...center,operators:[{userId:id,email:account.email}]}),["bookings","games"]);
  assert.deepEqual(await visible({...center,application:{status:"suspended"}}),[]);
  assert.deepEqual(await visible({...center,resources:[{...center.resources[0],public:false}]}),[]);
  assert.deepEqual(await visible({...center,city:"Milano"}),["bookings"]);
  assert.deepEqual(await visible({...center,closures:[{from:booking.date,until:booking.date}]}),["bookings"]);
  assert.deepEqual(await visible(center,account,{...record,prefs:{...record.prefs,sport:"Tennis"}}),["bookings"]);
  assert.deepEqual(await visible(center,account,{...record,seen:(await deviceAlerts(center,account,record,clock)).map(n=>n.id)}),[]);
});
test("Push · l'area giocatore preserva la preferenza dello staff e non può concederla",async()=>{
  const {store,preferences}=fixture();
  const action={type:"alerts.save",version:1,prefs:{...record.prefs,staff:false}};
  const result=await portalAction(store,account,{centerId:center.id,action},{clock});
  assert.equal(result.status,200);
  assert.equal(preferences[0].data.prefs.staff,true);
  assert.equal(preferences[0].data.prefs.since.staff,since);
  preferences[0].data.prefs.staff=false;
  action.prefs.staff=true;
  assert.equal((await portalAction(store,account,{centerId:center.id,action},{clock})).status,403);
});
test("Push · salva solo sul profilo autenticato, prova privata, rinnovo, separazione e revoca del dispositivo",async()=>{
  const {client,store,rows}=fixture();
  let tests=0;
  const call=(type,token,a=account)=>pushEndpoint(client,store,a,{type,subscription},req(token),{clock,env,transport:{
    sendNotification:async(s,p)=>{assert.deepEqual(s,subscription);assert.equal(JSON.parse(p).kind,"test");tests++}}});
  assert.equal((await call("on",null,{...account,desk:true})).status,403);
  const result=await call("on");
  assert.equal(result.status,200);
  const cookies=result.headers.get("set-cookie");
  assert.match(cookies,/Secure; HttpOnly/);
  const token=cookies.split(";")[0].split("=")[1];
  assert.equal(rows[0].token_hash,hash(token));
  assert.equal(rows[0].user_id,uid);
  assert.equal((await (await call("key","invalid")).json()).enabled,false);
  assert.equal((await (await call("key",token)).json()).enabled,true);
  assert.equal((await call("test","invalid")).status,403);
  assert.equal((await call("test",token)).status,200);
  assert.equal(tests,1);
  const other={...account,id:id.replace("aaaa","bbbb")};
  await call("off",token,other);
  assert.equal(rows.length,1);
  await call("off",token);
  assert.equal(rows.length,0);
});
test("Push · uscita con sessione scaduta rimuove solo il dispositivo corrente",async()=>{
  const {client,rows}=fixture(),token=randomBytes(32).toString("base64url");
  rows.push({...device,token_hash:hash(token)},{...device,id:"other"});
  const r=new Request("https://tapandplay.it/api/portale/accesso",{method:"POST",
    headers:{"content-type":"application/json",origin:"https://tapandplay.it"},body:JSON.stringify({action:"logout"})});
  r.cookies={get:k=>k==="__Host-tp_push"?{value:token}:undefined};
  const result=await accessRequest(r,{clearPush:(req,res)=>clearPush(client,req,res)});
  assert.equal(result.status,200);
  assert.match(result.headers.get("set-cookie"),/__Host-tp_push=; Max-Age=0/);
  assert.deepEqual(rows.map(x=>x.id),["other"]);
  assert.equal((await areaRequest(r,{live:true},"push")).status,401);
});
test("Push · un solo invio in concorrenza, senza dati personali, senza recuperare eventi vecchi",async()=>{
  const {client,rows}=fixture();
  rows.push(structuredClone(device));
  const pending=batch(device,[notice],clock.now);
  assert.ok(!JSON.stringify(pending.payload).includes(notice.text));
  assert.equal(batch(device,[notice],"2027-01-05T14:30:00Z"),null);
  assert.equal(batch(device,[{...notice,read:true}],clock.now),null);
  assert.equal(batch(device,[{...notice,at:since}],clock.now),null);
  let count=0;
  const run=()=>sendBatch(client,structuredClone(device),pending,{},clock.now,{sendNotification:async()=>count++});
  await Promise.all([run(),run()]);
  assert.equal(count,1);
  assert.equal(batch(rows[0],[notice],clock.now),null);
});
test("Push · errori temporanei rinviati, sottoscrizioni scadute eliminate",async()=>{
  for(const statusCode of [410,503]){
    const {client,rows}=fixture();
    rows.push(structuredClone(device));
    await sendBatch(client,device,batch(device,[notice],clock.now),{},clock.now,{sendNotification:async()=>{throw {statusCode}}});
    if(statusCode===410)assert.equal(rows.length,0);
    else {assert.ok(rows[0].lease_until>clock.now);assert.equal(rows[0].seen.length,0)}
  }
});
test("Push · attivazione solo dopo salvataggio, promemoria e retry a portale chiuso",async()=>{
  const {client,store,rows}=fixture();
  const empty=await sweep(client,{all:async()=>assert.fail("Nessuna lettura del calendario senza dispositivi")},{clock,env});
  assert.equal(empty.sent,0);
  let afterCalls=0,sendCalls=0;
  const hook=withPush(client,{...store,save:async(_,revision)=>revision===7},()=>afterCalls++);
  await hook.save(center,6);await hook.save(record,7);
  assert.equal(afterCalls,0);
  await hook.save(center,7);
  assert.equal(afterCalls,1);
  const c=(await store.load(center.id)).data;
  Object.assign(c.bookings[0],{userId:id,createdAt:"2026-12-29T13:00:00Z"});
  await store.save(c);
  rows.push(structuredClone(device),{...device,id:"too-old",expires_at:since});
  const run=()=>sweep(client,store,{clock,env,transport:{sendNotification:async()=>sendCalls++}});
  const first=await run();
  assert.equal(first.reminders,1);
  assert.equal(first.sent,1);
  assert.equal(rows.length,1);
  assert.equal((await run()).sent,0);
  assert.equal(sendCalls,1);
});
test("Push · service worker ignora messaggi dopo il cambio di dispositivo e apre solo percorsi Tap&Play",async()=>{
  const listeners={},notes=[],links=[];
  const self={location:{origin:"https://tapandplay.it"},addEventListener:(k,fn)=>listeners[k]=fn,
    registration:{pushManager:{getSubscription:async()=>subscription},showNotification:async(title,options)=>notes.push({title,options})},
    clients:{openWindow:async url=>links.push(url)}};
  vm.runInNewContext(readFileSync(new URL("../../public/tap-sw.js",import.meta.url),"utf8"),{self,crypto,URL,TextEncoder});
  let done;
  const emit=async item=>{listeners.push({data:{json:()=>item},waitUntil:p=>done=p});await done};
  const {payload}=batch(device,[notice],clock.now);
  await emit({...payload,device:"old"});
  assert.equal(notes.length,0);
  await emit(payload);
  assert.equal(notes[0].title,"Tap&Play");
  assert.match(notes[0].options.body,/partite aperte/);
  listeners.notificationclick({notification:{close(){},data:{view:"https://example.invalid",center:"untrusted"}},waitUntil:p=>done=p});
  await done;
  assert.equal(links[0],"https://tapandplay.it/area");
});

test("Push · il gestore conserva le città e gli sport scelti da giocatore anche fuori dalle sedi amministrate",async()=>{
  const {store,preferences}=fixture();
  const c=(await store.load(center.id)).data;
  c.members=[{id,role:"owner"}];
  await store.save(c);
  const post=action=>portalAction(store,account,{workspace:"manage",centerId:center.id,action},{clock});
  preferences[0].data.prefs.cities=["Bergamo","Dalmine","Comun Nuovo"];
  preferences[0].data.prefs.sport="Padel";
  const {prefs}=await (await post({type:"alerts.get"})).json();
  assert.deepEqual(prefs.cities,["Bergamo","Dalmine","Comun Nuovo"]);
  const result=await post({type:"alerts.save",prefs:{...prefs,staff:false},version:1});
  assert.equal(result.status,200);
  assert.deepEqual(preferences[0].data.prefs.cities,prefs.cities);
  assert.equal(preferences[0].data.prefs.sport,"Padel");
  assert.equal(preferences[0].data.prefs.staff,false);
});
