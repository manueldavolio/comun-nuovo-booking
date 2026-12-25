import test from 'node:test';
import assert from 'node:assert/strict';
import {projectReview,reviewResponse} from '../../lib/centri/review.mjs';
import {reviewSummary} from '../../public/centri/collaudo.mjs';
import {context} from '../../lib/centri/hub.mjs';
const clock=context(new Date('2026-12-25T10:00:00Z'));
const req=new Request("https://example.test/api/admin/collaudo");
function row(){
  const data={id:"comun-nuovo",name:"Campo",listed:false,demo:false,readOnly:true,customers:[{phone:"segreto"}],
    resources:[{id:"r",active:true,name:"Campo",sports:["Calcetto"]}],series:[],closures:[],
    bookings:[{id:"b",resourceId:"r",name:"Gruppo 339 000 0000",phone:"segreto",legacy:{test:"segreto"},
      date:"2027-01-03",status:"confirmed",total:2000,paid:500,note:"segreto",start:"12:00",end:"13:00"}],
    payments:[{id:"p",bookingId:"b",date:"2026-12-25",amount:500,method:"cash",ref:"segreto"}]};
  return {data,revision:1,id:data.id,summary:{snapshot:clock.now,fields:1,bookings:1,future:1,blocks:0,series:0,
    futureSeries:0,paidCents:500,payments:1,customers:1,legacyHours:0,withoutSport:1}};
}
test('Collaudo disponibile solo in anteprima, con sessione valida, in lettura stessa origine',async()=>{
  let reads=0;
  const opts={clock,preview:true,verify:async()=>true,read:async()=>{reads++;return row()}};
  for(const [request,settings,code] of [
    [req,{preview:false},404],[req,{verify:async()=>false},401],
    [new Request(req.url,{method:"POST"}),{},405],
    [new Request(req.url,{headers:{"sec-fetch-site":"cross-site"}}),{},403]
  ])assert.equal((await reviewResponse(request,{...opts,...settings})).status,code);
  assert.equal(reads,0);
  const result=await reviewResponse(req,opts);
  assert.equal(result.status,200);assert.equal(reads,1);
  assert.match(result.headers.get("cache-control"),/no-store/);
  const view=await result.json();
  assert.doesNotMatch(JSON.stringify(view),/segreto|339 000|legacy":/);
  assert.match(reviewSummary(view.center,view.summary),/Solo lettura/);
  assert.equal(view.center.bookings[0].paid,500);
});
test('Nessuna scrittura sul record originale, rifiuto di dati operativi o disallineati',async()=>{
  const r=row(),before=structuredClone(r);
  projectReview(r,clock);assert.deepEqual(r,before);
  r.data.readOnly=false;assert.throws(()=>projectReview(r,clock));
  r.data.readOnly=true;r.summary.paidCents++;assert.throws(()=>projectReview(r,clock));
  const result=await reviewResponse(req,{clock,preview:true,verify:async()=>true,read:async()=>{throw Error("segreto")}});
  assert.equal(result.status,503);assert.doesNotMatch(await result.text(),/segreto/);
});
