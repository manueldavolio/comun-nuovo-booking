import {availableRefund} from "../../public/centri/payment-place.mjs";
import {practiceId} from "../portale/venues.mjs";

function check(ok,message){if(!ok)throw Error(message)}

// An immutable negative entry reverses a particular payment. Closed shifts stay untouched.
// The caller writes both the shares and ledger under the calendar revision check.
// verified is supplied by the isolated provider adapter, never by client data.
export function refundBooking(c,user,b,a,ctx,verified){
  check(["owner","manager"].includes(user.role)&&a.confirmed===true,"Solo la direzione può confermare un rimborso.");
  const payment=c.payments.find(p=>p.id===a.paymentId&&p.bookingId===b.id);
  const left=availableRefund(c.payments,b,payment,practiceId(c.id),verified?.ref);
  check(left>0&&a.expectedRemaining===left,"Pagamento non rimborsabile o già aggiornato. Riapri la prenotazione.");
  check(Number.isSafeInteger(a.amount)&&a.amount>0&&a.amount<=Math.min(b.paid,left),"Importo del rimborso non valido.");
  check(typeof a.reason==="string"&&a.reason.trim().length>=3&&a.reason.length<=200,"Indica il motivo del rimborso.");
  const previous=c.payments.filter(p=>p.refundOf===payment.id);
  const parts=payment.allocations||[{index:payment.part??b.shares[0].index,amount:payment.amount}];
  const shares=structuredClone(b.shares);
  const allocations=[];
  let remainder=a.amount;
  for(const part of [...parts].reverse()){
    const used=previous.reduce((sum,p)=>sum+(p.allocations?.find(v=>v.index===part.index)?.amount||0),0);
    const amount=Math.min(part.amount-used,remainder);
    if(!amount)continue;
    const share=shares.find(s=>s.index===part.index);
    check(amount>0&&share&&share.paid>=amount,"Quota non riconciliata. Verifica gli incassi.");
    share.paid-=amount;
    allocations.push({index:part.index,amount});
    remainder-=amount;
    if(!remainder)break;
  }
  check(remainder===0&&shares.reduce((sum,s)=>sum+s.paid,0)===b.paid-a.amount,"Il saldo non coincide con le quote.");
  const id=ctx.id();
  const reversal={id,bookingId:b.id,refundOf:payment.id,amount:-a.amount,method:payment.method,
    part:payment.part??null,allocations,reason:a.reason.trim(),date:ctx.today,at:ctx.now,
    actor:user.name||user.id,actorId:user.id,...(verified?{providerRefund:verified.id}:{}),...(payment.simulated?{simulated:true}:{})};
  if(b.userId&&b.total===b.paid){
    if(c.points[b.userId]>0)c.points[b.userId]--;
    else b.rewardAlreadyUsed=true;
  }
  b.paid-=a.amount;
  b.shares=shares;
  c.payments.push(reversal);
  return {id:b.id,refundId:id,paid:b.paid};
}
