// Server-only integration harness. No public route, key lookup or production store.
// Use a synthetic, isolated fixture. Persist each transition with a revision check:
// (1) reserve, (2) reload and dispatch, (3) persist before exposing a URL or
// acknowledging a webhook. Re-run a conflicted step against the new revision.
import {bookAction} from "./book.mjs";
import {refundBooking} from "./booking-refunds.mjs";
import {depositDue} from "../../public/centri/payment-place.mjs";

function check(ok,message="Risposta Stripe di prova non corrispondente."){
  if(!ok)throw Error(message);
}
function isolated(c){
  check(c?.id==="tp-stripe-sandbox"&&c.demo===true&&c.listed===false,"Serve un archivio Stripe di test isolato.");
}
const opaque=value=>typeof value==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(value);
function pending(c,id){
  isolated(c);
  const x=c.checkouts.find(x=>x.id===id&&x.sandbox===true);
  check(x&&opaque(x.id)&&opaque(x.bookingId),"Operazione di prova inesistente.");
  return x;
}
function reserve(c,b,ctx,data){
  const id=ctx.id();
  check(opaque(id)&&opaque(b.id)&&!c.checkouts.some(x=>x.id===id||x.bookingId===b.id&&x.status==="open"),
    "Operazione online già in corso o riferimento non valido.");
  c.checkouts.push({id,sandbox:true,bookingId:b.id,part:null,status:"open",createdAt:ctx.now,...data});
  return id;
}
export function reserveTestCheckout(c,user,a,ctx){
  isolated(c);
  const b=c.bookings.find(b=>b.id===a.id&&b.status==="confirmed"&&!b.courseId&&b.userId===user?.id);
  check(b&&user?.id&&user.role==="player","Prenotazione di prova non disponibile.");
  const amount=a.deposit===true?depositDue(b):b.total-b.paid;
  check(Number.isSafeInteger(amount)&&amount>=50&&a.expectedAmount===amount,"Saldo non valido o inferiore a 0,50 €.");
  return reserve(c,b,ctx,{kind:a.deposit===true?"deposit":"balance",userId:user.id,amount});
}
export function reserveTestRefund(c,user,a,ctx){
  isolated(c);
  const paid=pending(c,a.checkoutId);
  const b=c.bookings.find(b=>b.id===paid.bookingId);
  const payment=c.payments.find(p=>p.id===paid.paymentId&&p.ref===paid.id&&p.method==="online");
  check(paid.status==="paid"&&payment&&paid.intent&&b&&user?.id&&["manager","owner"].includes(user.role),
    "Rimborso di prova non consentito.");
  const request={paymentId:payment.id,amount:a.amount,expectedRemaining:a.expectedRemaining,
    reason:a.reason,confirmed:a.confirmed};
  // Validate permissions, remaining amount and reversible allocations before dispatch.
  const copy=structuredClone(c);
  refundBooking(copy,user,copy.bookings.find(v=>v.id===b.id),request,ctx,{ref:paid.id});
  return reserve(c,b,ctx,{kind:"refund",source:paid.id,intent:paid.intent,amount:a.amount,request,
    operator:{id:user.id,name:user.name,role:user.role}});
}
function metadata(c,x){
  return {center:c.id,booking:x.bookingId,operation:x.id,kind:x.kind};
}
function verify(c,x,data){
  check(data?.currency==="eur"&&Object.entries(metadata(c,x)).every(([k,v])=>data.metadata?.[k]===v));
}
async function request(fn){
  try{return await fn()}
  catch{throw Error("Stripe di prova non disponibile. Riprova la stessa operazione.")}
}
function retryWindow(x,ctx){
  const age=Date.parse(ctx.now)-Date.parse(x.createdAt);
  check(age>=0&&age<85_200_000,"Operazione sospesa. Verifica prima il registro Stripe di test.");
}
function options(x){return {idempotencyKey:"tp-sandbox-"+x.id}}

export async function stripeSandbox(config,StripeClass){
  check(/^sk_test_[A-Za-z0-9]+$/.test(config?.secret)&&/^whsec_[A-Za-z0-9]+$/.test(config?.webhook),
    "Servono credenziali esplicite di test.");
  let url;
  try{url=new URL(config.origin)}catch{/* checked below */}
  check(url?.protocol==="https:"&&url.origin===config.origin,"Origine di test non valida.");
  const Stripe=StripeClass||(await import("stripe")).default;
  const stripe=new Stripe(config.secret,{maxNetworkRetries:1,timeout:8000});
  const webhook=config.webhook;
  const landing=new URL("/stripe-test",url).href;
  const sessions=stripe.checkout.sessions;
  async function checkout(c,x,ctx){
    if(!x.remote)retryWindow(x,ctx);
    const session=await request(()=>x.remote?sessions.retrieve(x.remote,{expand:["line_items"]}):sessions.create({
      mode:"payment",payment_method_types:["card"],locale:"it",adaptive_pricing:{enabled:false},
      metadata:metadata(c,x),success_url:landing+"?return=1",cancel_url:landing+"?cancel=1",
      line_items:[{quantity:1,price_data:{currency:"eur",unit_amount:x.amount,
        product_data:{name:x.kind==="deposit"?"Caparra di prova":"Saldo di prova"}}}]
    },options(x)));
    verify(c,x,session);
    check(session.livemode===false&&session.id?.startsWith("cs_test_")&&(!x.remote||x.remote===session.id)&&
      session.mode==="payment"&&session.amount_total===x.amount);
    if(session.status==="open"&&session.payment_status==="unpaid"){
      check(/^https:\/\/checkout\.stripe\.com\//.test(session.url));
      x.remote=session.id;
      return {id:x.id,url:session.url};
    }
    if(session.status==="expired"&&session.payment_status==="unpaid"){
      x.remote=session.id;
      x.status="expired";
      return {id:x.id,status:x.status};
    }
    const items=session.line_items;
    check(session.status==="complete"&&session.payment_status==="paid"&&session.payment_intent?.startsWith("pi_")&&
      items?.has_more===false&&items.data?.length===1&&items.data[0].quantity===1&&items.data[0].amount_total===x.amount&&
      !c.checkouts.some(v=>v.kind!=="refund"&&v.id!==x.id&&v.intent===session.payment_intent));
    const payment=bookAction(c,{id:"stripe-sandbox",name:"Stripe test",role:"system"},
      {type:"pay",id:x.bookingId,method:"online",amount:x.amount,ref:x.id},ctx);
    Object.assign(x,{remote:session.id,status:"paid",paidAt:ctx.now,intent:session.payment_intent,paymentId:payment.id});
    (c.receipts??=[]).push({sessionId:x.remote,paymentId:payment.id,at:ctx.now,sandbox:true});
    return {id:x.id,status:x.status};
  }
  async function refund(c,x,ctx){
    if(!x.remote)retryWindow(x,ctx);
    const created=x.remote?null:await request(()=>stripe.refunds.create({
      payment_intent:x.intent,amount:x.amount,metadata:metadata(c,x)
    },options(x)));
    const ref=x.remote||created?.id;
    check(ref?.startsWith("re_"));
    const data=await request(()=>stripe.refunds.retrieve(ref));
    verify(c,x,data);
    check(data.id===ref&&data.livemode!==true&&data.payment_intent===x.intent&&data.amount===x.amount);
    // Refund objects can omit livemode. Verify the associated test intent too.
    const intent=await request(()=>stripe.paymentIntents.retrieve(x.intent));
    const paid=pending(c,x.source);
    check(intent?.id===x.intent&&intent.livemode===false&&intent.currency==="eur"&&intent.amount_received===paid.amount&&
      paid.status==="paid"&&paid.intent===intent.id);
    if(data.status==="succeeded"){
      const b=c.bookings.find(b=>b.id===x.bookingId);
      const result=refundBooking(c,x.operator,b,x.request,ctx,{ref:x.source,id:data.id});
      Object.assign(x,{status:"refunded",refundId:result.refundId,refundedAt:ctx.now});
    }else if(["failed","canceled"].includes(data.status))x.status=data.status;
    else check(["pending","requires_action"].includes(data.status));
    x.remote=data.id;
    return {id:x.id,status:x.status};
  }
  async function reconcile(c,id,ctx){
    const x=pending(c,id);
    if(x.status!=="open")return {id,status:x.status,duplicate:true};
    return x.kind==="refund"?refund(c,x,ctx):checkout(c,x,ctx);
  }
  async function receive(c,raw,signature,ctx){
    isolated(c);
    let event;
    try{event=stripe.webhooks.constructEvent(raw,signature,webhook)}
    catch{throw Error("Firma del webhook di prova non valida.")}
    check(event?.livemode===false);
    if(!["checkout.session.completed","checkout.session.expired","refund.created","refund.updated","refund.failed"].includes(event.type))return {ignored:true};
    const obj=event.data.object;
    const x=c.checkouts.find(v=>v.remote&&v.remote===obj.id&&v.sandbox===true);
    if(!x)return {ignored:true};
    check(event.type.startsWith("refund.")===(x.kind==="refund"));
    verify(c,x,obj);
    // Ignore any claimed status or amount. Only the server retrieval can settle.
    const result=await reconcile(c,x.id,ctx);
    return {id:x.id,status:x.status,duplicate:!!result.duplicate};
  }
  return {reconcile,receive};
}
