import test from "node:test";
import assert from "node:assert/strict";
import {stripeSandbox,reserveTestCheckout,reserveTestRefund} from "../../lib/centri/stripe-sandbox.mjs";
import {bookAction} from "../../lib/centri/book.mjs";

const player={id:"test-player",role:"player"};
const manager={id:"test-user",role:"manager",name:"Direzione di prova"};
const config={secret:"sk_test_fixture",webhook:"whsec_fixture",origin:"https://sandbox.invalid"};
const checkout={id:"booking",expectedAmount:500,deposit:true};
async function setup(){
  let seq=0,creates=0,refunds=0;
  const ctx={id:()=>"id-"+(++seq),today:"2027-01-03",now:"2027-01-03T08:30:00Z"};
  const b={id:"booking",userId:player.id,total:990,deposit:500,paid:0,status:"confirmed",
    shares:[{index:1,amount:495,paid:0},{index:2,amount:495,paid:0}]};
  const c={id:"tp-stripe-sandbox",demo:true,listed:false,bookings:[b],payments:[],checkouts:[],points:{}};
  const sessions=new Map(),returns=new Map();
  class TestStripe{
    constructor(key){assert.equal(key,config.secret)}
    checkout={sessions:{
      create(data,opts){
        const id="cs_test_"+data.metadata.operation;
        assert.equal(opts.idempotencyKey,"tp-sandbox-"+data.metadata.operation);
        const amount=data.line_items[0].price_data.unit_amount;
        if(!sessions.has(id)){
          creates++;
          sessions.set(id,{id,metadata:data.metadata,mode:data.mode,currency:"eur",amount_total:amount,livemode:false,
            url:"https://checkout.stripe.com/"+id,status:"open",payment_status:"unpaid",payment_intent:"pi_"+id,
            line_items:{has_more:false,data:[{quantity:1,amount_total:amount}]}});
        }
        return sessions.get(id);
      },
      retrieve:id=>sessions.get(id)
    }};
    refunds={
      create(data,opts){
        const id="re_"+data.metadata.operation;
        assert.equal(opts.idempotencyKey,"tp-sandbox-"+data.metadata.operation);
        if(!returns.has(id)){
          refunds++;
          returns.set(id,{...data,id,currency:"eur",status:"pending"});
        }
        return returns.get(id);
      },
      retrieve:id=>returns.get(id)
    };
    paymentIntents={retrieve(id){return {id,livemode:false,currency:"eur",amount_received:sessions.get(id.slice(3)).amount_total}}};
    webhooks={constructEvent(raw,sig,secret){
      if(sig!=="correct"||secret!==config.webhook)throw Error();
      return JSON.parse(raw);
    }};
  }
  const api=await stripeSandbox(config,TestStripe);
  const step=(id,time=ctx)=>api.reconcile(c,id,time);
  const sign=(type,object,sig="correct",live=false)=>api.receive(c,JSON.stringify({type,data:{object},livemode:live}),sig,ctx);
  const start=(a=checkout)=>reserveTestCheckout(c,player,a,ctx);
  const retrieve=id=>sessions.get("cs_test_"+id);
  const complete=async id=>{
    await step(id);
    const s=retrieve(id);
    Object.assign(s,{status:"complete",payment_status:"paid"});
    return sign("checkout.session.completed",s);
  };
  return {c,b,ctx,step,sign,start,retrieve,complete,returns,counters:()=>[creates,refunds]};
}

test("Stripe sandbox · rifiuta credenziali reali, centri in produzione, demo private e importi manipolati",async()=>{
  for(const args of [{secret:"sk_"+"live_rejected"},{secret:""},{origin:"http://example.invalid"},{webhook:""}]){
    await assert.rejects(stripeSandbox({...config,...args},class {constructor(){throw Error("Non raggiungibile")}}),/test/);
  }
  const {c,ctx,counters,step,start}=await setup();
  for(const override of [{id:"comun-nuovo"},{id:"tp-venue-d3e00000-0000-4000-8000-00000000a001"},{listed:true},{demo:false}]){
    assert.throws(()=>reserveTestCheckout({...c,...override},player,checkout,ctx),/isolato/);
  }
  assert.throws(()=>reserveTestCheckout(c,{...player,id:"other"},checkout,ctx));
  assert.throws(()=>start({...checkout,expectedAmount:1}));
  const id=start();
  await assert.rejects(step(id,{...ctx,now:"2027-01-04T08:30:00Z"}),/sospesa/);
  assert.deepEqual(counters(),[0,0]);
});
test("Stripe sandbox · caparra, saldo, verifica remota e accredito unico anche dopo retry",async()=>{
  const {c,b,start,step,sign,retrieve,complete,counters}=await setup();
  const id=start();
  assert.throws(()=>start());
  const first=await step(id);
  delete c.checkouts[0].remote; // write conflict after a successful creation
  assert.deepEqual(await step(id),first);
  assert.deepEqual(counters(),[1,0]);
  const s=retrieve(id),event="checkout.session.completed";
  await assert.rejects(sign(event,s,"bad"),/Firma/);
  await assert.rejects(sign(event,s,"correct",true));
  await assert.rejects(sign(event,{...s,metadata:{...s.metadata,booking:"other"}}));
  assert.equal((await sign(event,{...s,payment_status:"paid",status:"complete"})).status,"open");
  for(const override of [{amount_total:499},{currency:"usd"},{livemode:true},{line_items:{has_more:true}}]){
    const before=structuredClone(s);
    Object.assign(s,{payment_status:"paid",status:"complete"},override);
    await assert.rejects(step(id));
    Object.assign(s,before);
  }
  assert.equal(b.paid,0);
  assert.equal((await complete(id)).status,"paid");
  assert.equal((await sign(event,s)).duplicate,true);
  assert.equal(b.paid,500);
  assert.deepEqual(b.shares.map(v=>v.paid),[495,5]);
  await complete(start({...checkout,expectedAmount:490,deposit:false}));
  assert.equal(b.paid,990);
  assert.equal(c.receipts.length,2);
  assert.equal(c.points[player.id],1);
});
test("Stripe sandbox · rimborso pendente, conferma remota, quote e blocco dei duplicati",async()=>{
  const {c,b,start,step,sign,complete,returns,counters,ctx}=await setup();
  const checkoutId=start();
  await complete(checkoutId);
  const a={checkoutId,reason:"Prova di storno",amount:300,expectedRemaining:500,confirmed:true};
  assert.throws(()=>bookAction(c,manager,{...a,type:"refund",id:b.id,paymentId:c.payments[0].id},ctx));
  assert.throws(()=>reserveTestRefund(c,player,a,ctx));
  assert.throws(()=>reserveTestRefund(c,manager,{...a,amount:501},ctx));
  const id=reserveTestRefund(c,manager,a,ctx);
  assert.throws(()=>reserveTestRefund(c,manager,a,ctx));
  assert.equal((await step(id)).status,"open");
  assert.equal((await step(id)).status,"open");
  assert.deepEqual(counters(),[1,1]);
  const data=returns.get("re_"+id);
  Object.assign(data,{status:"succeeded",amount:350});
  await assert.rejects(step(id));
  assert.equal(b.paid,500);
  data.amount=300;
  assert.equal((await sign("refund.updated",data)).status,"refunded");
  assert.equal((await step(id)).duplicate,true);
  assert.equal(c.payments[1].providerRefund,data.id);
  assert.deepEqual(b.shares.map(v=>v.paid),[200,0]);
  assert.throws(()=>reserveTestRefund(c,manager,a,ctx));
  const last=reserveTestRefund(c,manager,{...a,expectedRemaining:200,amount:200},ctx);
  await step(last);
  returns.get("re_"+last).status="failed";
  assert.equal((await step(last)).status,"failed");
  assert.equal(b.paid,200);
});
