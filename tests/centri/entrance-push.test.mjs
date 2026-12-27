import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import push from "web-push";
import {context} from "../../lib/centri/hub.mjs";
import {configureEntrance} from "../../lib/portale/entrance.mjs";
import {batch,deviceAlerts,sweep} from "../../lib/portale/webpush.mjs";

const hash=value=>createHash("sha256").update(value).digest("hex");
const uid="aaaaaaaa-2222-4444-8888-121212121212";
const account={id:"tp-"+uid,role:"player"};
const setup=context(new Date("2027-01-02T09:00:00Z"));
const at=minutes=>context(new Date(Date.parse("2027-01-05T14:00:00Z")+minutes*60000));
const {publicKey,privateKey}=push.generateVAPIDKeys();
const env={TAP_VAPID_PUBLIC_KEY:publicKey,TAP_VAPID_PRIVATE_KEY:privateKey};
const subscription={endpoint:"https://fcm.googleapis.com/fcm/send/entrance-test",
  keys:{p256dh:push.generateVAPIDKeys().publicKey,auth:randomBytes(16).toString("base64url")}};
const device={id:hash(subscription.endpoint),user_id:uid,token_hash:"example",account:{role:"player"},
  subscription,lease_until:setup.now,created_at:setup.now,expires_at:"2027-02-01T00:00:00.000Z",seen:[],failures:0};
const record={id:"ca-alerts-"+account.id,market:true,alertOwner:account.id,seen:[],
  prefs:{staff:false,games:false,bookings:true,cities:[],sport:"",since:{bookings:setup.now}}};

const previous=process.env.TAP_ENTRANCE_KEY;
test.before(()=>{process.env.TAP_ENTRANCE_KEY=randomBytes(32).toString("base64url")});
test.after(()=>{
  if(previous===undefined)delete process.env.TAP_ENTRANCE_KEY;
  else process.env.TAP_ENTRANCE_KEY=previous;
});

function fixture(){
  const venue={id:"comun-nuovo",name:"Centro di prova",listed:true,members:[],invites:[],
    resources:[{id:"pal",name:"Campo di prova",sports:["Calcetto"],active:true,public:true}],
    bookings:[],waitlist:[],notifications:[],audit:[]};
  configureEntrance(venue,{mode:"pin",enabled:true,noticeMinutes:120,beforeMinutes:30,
    afterMinutes:30,pin:"012345"},setup);
  const booking={id:"booking-private",status:"confirmed",userId:account.id,start:"17:00",end:"18:00",
    resourceId:"pal",sport:"Calcetto",date:"2027-01-05",createdAt:setup.now,remindedAt:"2027-01-04T16:00:00.000Z"};
  venue.bookings.push(booking);
  return {venue,booking};
}

test("Ingresso · il preavviso rispetta prenotante, orario, stato del centro e consenso personale",async()=>{
  const {venue,booking}=fixture();
  const events=(c=venue,p=record,clock=at(0))=>deviceAlerts(c,account,p,clock);
  assert.deepEqual(await events(venue,record,at(-1)),[]);
  const [notice]=await events();
  assert.equal(notice.tab,"entrance");
  assert.equal(notice.category,"bookings");
  assert.equal(Date.parse(notice.at),Date.parse(at(0).now));
  assert.equal((await events(venue,record,at(5)))[0].id,notice.id);
  for(const c of [
    {...venue,listed:false},
    {...venue,application:{status:"suspended"}},
    {...venue,entrance:{...venue.entrance,enabled:false}},
    {...venue,entrance:{...venue.entrance,mode:"off"}},
    {...venue,resources:[{...venue.resources[0],public:false}]},
    {...venue,bookings:[{...booking,userId:"altro"}]},
    {...venue,bookings:[{...booking,status:"cancelled"}]},
    {...venue,closures:[{from:booking.date,until:booking.date}]}
  ])assert.deepEqual(await events(c),[]);
  for(const p of [
    {...record,alertOwner:"altro"},
    {...record,prefs:{...record.prefs,bookings:false,staff:true}},
    {...record,prefs:{...record.prefs,since:{}}},
    {...record,prefs:{...record.prefs,since:{bookings:at(1).now}}},
    {...record,seen:[notice.id]}
  ])assert.deepEqual(await events(venue,p,at(5)),[]);
  assert.equal(batch(device,[notice],at(30).now),null);
});

test("Ingresso · batch distinti per centro e nessun dato sensibile nel messaggio o nel link",async()=>{
  const {venue}=fixture();
  const [event]=await deviceAlerts(venue,account,record,at(1));
  const other={...event,id:"altra-sede",centerId:"tp-venue-"+uid};
  const first=batch(device,[event,other],at(1).now);
  assert.deepEqual(first.seen,[hash(event.id)]);
  assert.equal(batch({...device,seen:first.seen},[event,other],at(2).now).payload.center,other.centerId);
  assert.deepEqual(first.payload,{device:device.id,tag:"tp-"+hash(event.id).slice(0,24),center:venue.id,
    view:"entrance",kind:"personal"});
  const listeners={},notes=[],links=[];
  const self={location:{origin:"https://tapandplay.it"},addEventListener:(k,fn)=>listeners[k]=fn,
    registration:{pushManager:{getSubscription:async()=>subscription},showNotification:async(title,options)=>notes.push({title,options})},
    clients:{openWindow:async url=>links.push(url)}};
  vm.runInNewContext(readFileSync(new URL("../../public/tap-sw.js",import.meta.url),"utf8"),{self,crypto,URL,TextEncoder});
  let done;
  listeners.push({data:{json:()=>first.payload},waitUntil:p=>done=p});
  await done;
  assert.equal(notes[0].options.body,"Trovi gli orari di accesso nella tua prenotazione");
  listeners.notificationclick({notification:{close(){},data:notes[0].options.data},waitUntil:p=>done=p});
  await done;
  assert.deepEqual(links,["https://tapandplay.it/area?vista=servizi&center=comun-nuovo&pannello=checkin"]);
});

// Supabase in memoria: emula anche la presa in carico del dispositivo e la sua
// successiva liberazione. Non ci sono invii o registrazioni di account reali.
function simulation(venue) {
  const devices=[structuredClone(device)],sent=[];
  const store={all:async()=>[venue],load:async()=>({data:structuredClone(venue),revision:1}),
    save:async c=>{Object.assign(venue,c);return true}};
  const client={from(name){
    assert.ok(["tp_push_devices","ca_venues"].includes(name));
    const filters=[],rows=name==="ca_venues"?[{id:record.id,data:record}]:devices;
    let remove=false,patch;
    const q={eq:(k,v)=>{filters.push(r=>r[k]===v);return q},gt:(k,v)=>{filters.push(r=>r[k]>v);return q},
      lte:(k,v)=>{filters.push(r=>r[k]<=v);return q},in:(k,v)=>{filters.push(r=>v.includes(r[k]));return q},
      order:()=>q,limit:()=>q,select:()=>q,delete(){remove=true;return q},update(v){patch=v;return q},
      then(resolve){
        const found=rows.filter(r=>filters.every(f=>f(r)));
        for(const row of found)if(remove)rows.splice(rows.indexOf(row),1);else if(patch)Object.assign(row,patch);
        resolve({count:found.length,data:structuredClone(found)});
      }};
    return q;
  }};
  const transport={sendNotification:async(sub,body)=>{assert.deepEqual(sub,subscription);sent.push(JSON.parse(body))}};
  return {sent,run:minutes=>sweep(client,store,{clock:at(minutes),env,transport})};
}

test("Ingresso · il giro periodico individua il preavviso senza modificare l’agenda o ripetere l’invio",async()=>{
  const {venue}=fixture(),before=structuredClone(venue);
  const {run,sent}=simulation(venue);
  assert.equal((await run(-4)).sent,0);
  assert.equal((await run(1)).sent,1);
  assert.equal((await run(6)).sent,0);
  assert.deepEqual(sent.map(x=>x.view),["entrance"]);
  assert.deepEqual(venue,before);
});

test("Ingresso · la conferma last minute non copre gli orari di accesso e non crea duplicati",async()=>{
  const {venue,booking}=fixture();
  booking.createdAt=at(40).now;
  delete booking.remindedAt;
  venue.notifications.push({id:"conferma",userId:account.id,bookingId:booking.id,kind:"confirmation",at:booking.createdAt});
  const {run,sent}=simulation(venue);
  assert.equal((await run(40)).sent,2);
  assert.equal((await run(45)).sent,0);
  assert.deepEqual(sent.map(x=>x.view),["mine","entrance"]);
});
