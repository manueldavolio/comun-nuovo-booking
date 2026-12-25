import {test} from "node:test";
import assert from "node:assert/strict";
import {bookAction} from "../../lib/centri/book.mjs";
import {startCheckout, receiveCheckout} from "../../lib/centri/stripe.mjs";

function setup() {
  let seq=0;
  const c={id:"one",name:"Comun Nuovo",resources:[{id:"p",sports:["Calcetto"],rates:{Calcetto:6000}}],
    settings:{},bookings:[],payments:[],notifications:[],waitlist:[],points:{},checkouts:[],receipts:[]};
  const u={role:"player",id:"a",name:"Test"};
  const staff={role:"manager",id:"s",name:"Banco"};
  const ctx={id:()=>String(++seq),today:"2027-01-03",now:"2027-01-03T11:00:00.000Z"};
  const env={CENTRI_STRIPE_KEYS:JSON.stringify({one:{secret:"mock-secret",webhook:"mock-webhook"}}),CENTRI_ORIGIN:"https://example.test/"};
  const slots={date:"2027-01-04",start:"19:30",end:"20:30",resourceId:"p",sport:"Calcetto",phone:"1234567"};
  const {id}=bookAction(c,u,{type:"book",parts:3,...slots},ctx);
  const remote=new Map();
  class MockStripe {
    constructor(key) {assert.equal(key,"mock-secret");}
    checkout={sessions:{
      create(data,options){
        assert.ok(options.idempotencyKey);
        const id="cs_"+ ++seq;
        const amount=data.line_items[0].price_data.unit_amount;
        const s={...data,id,status:"open",payment_status:"unpaid",url:"https://checkout.stripe.test/"+id,
          currency:"eur",amount_total:amount,line_items:{has_more:false,data:[{amount_total:amount,quantity:1}]}};
        remote.set(id,s);
        return s;
      },
      retrieve(id) { return remote.get(id); }
    }};
    webhooks={constructEvent(raw,sig,secret){
      if(secret!=="mock-webhook"||sig!=="mock-signature") throw new Error("invalid");
      return JSON.parse(raw);
    }};
  }
  const start=(a,user=u,center=c)=>startCheckout(center,user,a,ctx,env,MockStripe);
  const hook=(s,sig="mock-signature",type="checkout.session.completed")=>receiveCheckout(c,
    JSON.stringify({id:"evt_"+s.id,type,data:{object:s}}),sig,ctx,env,MockStripe);
  const act=(type,body={})=>bookAction(c,staff,{id,type,...body},ctx);
  return {c,u,id,ctx,env,start,hook,act,remote,slots};
}

test("Stripe controlla proprietario, centro e singola quota, senza usare l'importo del browser",async()=>{
  const {c,id,start,remote} = setup();
  const other={role:"player",id:"b"};
  const code=c.bookings[0].shares[1].id;
  await assert.rejects(start({id},other),/non disponibile/);
  await assert.rejects(start({id,part:1,code},other));
  await assert.rejects(start({code},other,{...c,id:"two"}),/non configurati/);
  const session=await start({code,amount:1},other);
  const generated=remote.get(session.id);
  assert.equal(generated.amount_total,2000);
  assert.equal(generated.metadata.center,c.id);
  assert.equal(generated.metadata.part,"2");
  assert.equal(generated.success_url,"https://example.test/centri?center=one&paid=1");
  assert.deepEqual(await start({code},other),session);
  assert.equal(c.checkouts.length,1);
  assert.equal(c.payments.length,0);
  await assert.rejects(start({id}),/in corso/);
  const first=await start({id,part:1});
  assert.notEqual(first.id,session.id);
});

test("Il webhook firmato riconcilia importo e centro, poi registra l'incasso una sola volta",async()=>{
  const {c,id,start,hook,remote}=setup();
  const checkout=await start({id,amount:10});
  const session=remote.get(checkout.id);
  await assert.rejects(hook(session,"bad"),/Firma/);
  assert.equal((await hook({...session,metadata:{center:"two"}})).ignored,true);
  assert.equal((await hook(session)).paid,false);
  Object.assign(session,{payment_status:"paid",status:"complete",amount_total:1});
  await assert.rejects(hook(session),/non corrispondente/);
  assert.equal(c.payments.length,0);
  session.amount_total=6000;
  assert.equal((await hook(session)).paid,true);
  assert.equal((await hook(session)).duplicate,true);
  assert.equal(c.receipts.length,1);
  assert.equal(c.payments.length,1);
  assert.equal(c.payments[0].method,"online");
  assert.equal(c.bookings[0].paid,6000);
  assert.equal(c.points.a,1);
});

test("Una sessione aperta blocca disdette, spostamenti, doppi pagamenti e incassi cumulativi",async()=>{
  const {c,id,start,hook,remote,act,slots}=setup();
  const session=remote.get((await start({id,part:1})).id);
  assert.throws(()=>act("cancel"),/in corso/);
  assert.throws(()=>act("move",{...slots,start:"20:00",end:"21:00"}),/in corso/);
  assert.throws(()=>act("pay",{amount:100,method:"cash"}),/in corso/);
  assert.throws(()=>act("payBatch",{ids:[id],method:"card"}),/in corso/);
  assert.throws(()=>act("pay",{amount:100,part:1,method:"cash"}),/in corso/);
  assert.equal(c.payments.length,0);
  session.status="expired";
  assert.equal((await hook(session,"mock-signature","checkout.session.expired")).expired,true);
  act("cancel");
  assert.equal(c.bookings[0].status,"cancelled");
});
