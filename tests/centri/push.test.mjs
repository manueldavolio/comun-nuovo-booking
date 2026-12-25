import test from "node:test";
import assert from "node:assert/strict";
import {validSubscription,batch,dispatch} from "../../lib/portale/push.mjs";
const now="2027-01-05T14:00:00.000Z";
const sub={endpoint:"https://fcm.googleapis.com/fcm/send/example",keys:{auth:"b".repeat(22),p256dh:"c".repeat(87)}};
const device={account:"test",id:"browser",created_at:"2027-01-05T12:00:00Z",seen:[],failures:0,endpoint:JSON.stringify(sub)};
const notice={category:"games",at:"2027-01-05T13:00:00Z",id:"item",tab:"games",text:"Dati riservati",centerId:"test"};
test("Dispositivo Web Push compatibile e campi essenziali",()=>{
  assert.equal(validSubscription(sub),true);
  assert.equal(validSubscription({...sub,endpoint:"https://web.push.apple.com/a-valid-id"}),true);
  assert.equal(validSubscription({...sub,endpoint:"https://sito.invalid/other"}),false);
  assert.equal(validSubscription({...sub,keys:{}}),false);
  assert.equal(validSubscription({}),false);
});
test("Nessuna notifica vecchia o duplicata e anteprima priva di dati personali",()=>{
  const result=batch(device,[notice],now);
  assert.ok(result.payload.body.includes("partite aperte"));
  assert.ok(!JSON.stringify(result).includes(notice.text));
  assert.equal(batch({...device,seen:result.seen},[notice],now),null);
  assert.equal(batch(device,[{...notice,read:true}],now),null);
  assert.equal(batch(device,[{...notice,at:device.created_at}],now),null);
  assert.equal(batch(device,[notice],"2027-01-08T14:00:00Z"),null);
});
const store={
  async all(){return [{id:"test",name:"Centro",listed:true,members:[],bookings:[],resources:[],notifications:[
    {kind:"confirmation",userId:"test",id:"item",at:notice.at,text:notice.text}
  ]}]},
  async load(id){assert.equal(id,"ca-alerts-test");return {data:{market:true,alertOwner:"test",prefs:{bookings:true,since:{bookings:device.created_at}}}}}
};
function mock(){
  const rows=[{...device,origin:"https://preview.invalid",lease_until:device.created_at}];
  const client={from(table){
    assert.equal(table,"tp_preview_devices");
    let filter=[],patch,erase=false;
    const q={eq:(k,v)=>{filter.push(r=>r[k]===v);return q},lte:(k,v)=>{filter.push(r=>r[k]<=v);return q},select:()=>q,limit:()=>q,order:()=>q,
      update(d){patch=d;return q},delete(){erase=true;return q},then(resolve){
        const found=rows.filter(r=>filter.every(f=>f(r)));
        for(const row of found)if(erase)rows.splice(rows.indexOf(row),1);else if(patch)Object.assign(row,patch);
        resolve({data:structuredClone(found)});
      }};
    return q;
  }};
  return {rows,run:sendNotification=>dispatch({client,origin:"https://preview.invalid",credentials:{},store,ctx:{now,today:"2027-01-05",time:"15:00"},transport:{sendNotification}})};
}
test("Consegna simulata singola dopo due richieste concorrenti",async()=>{
  const m=mock();
  const events=[];
  const send=async(_,payload)=>{events.push(payload)};
  await Promise.all([m.run(send),m.run(send)]);
  await m.run(send);
  assert.equal(events.length,1);
  assert.ok(!events[0].includes(notice.text));
  assert.equal(m.rows[0].seen.length,1);
});
test("Ritenta più tardi su errore temporaneo, elimina dispositivi scaduti",async()=>{
  for(const statusCode of [410,503]){
    const m=mock();
    await m.run(async()=>{throw {statusCode}});
    if(statusCode===410)assert.equal(m.rows.length,0);
    else {assert.ok(m.rows[0].lease_until>now);assert.equal(m.rows[0].seen.length,0)}
  }
});
