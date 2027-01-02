// Il punto di incasso è solo un'indicazione per il cliente. Non abilita pagamenti online.
export const paymentPlaces=Object.freeze({
  center:"al centro", office:"in segreteria", reception:"alla reception", bar:"al bar"
});

export const validPaymentPlace=value=>typeof value==="string"&&Object.hasOwn(paymentPlaces,value);

// Il centro completo ha settings, il catalogo e la conferma contengono solo il codice.
export function paymentPlace(source){
  const value=source?.settings?.paymentPlace??source?.paymentPlace;
  if(validPaymentPlace(value))return value;
  return (source?.centerId??source?.id)==="comun-nuovo"?"bar":"center";
}

export const paymentLabel=source=>paymentPlaces[paymentPlace(source)];

// Booking channel preferences only. Lessons and prepaid passes use separate ledgers.
export function validPaymentRules(value){
  return !!value&&typeof value.cash==="boolean"&&typeof value.card==="boolean"&&(value.card||value.cash)&&
    Number.isSafeInteger(value.deposit)&&value.deposit>=0&&value.deposit<=1000000;
}
export function paymentRules(source){
  const value=source?.settings?.paymentRules??source?.paymentRules;
  if(!validPaymentRules(value))return {cash:true,card:true,deposit:0};
  return {cash:value.cash,card:value.card,deposit:value.deposit};
}
export function paymentSummary(source,total){
  const {cash,card,deposit}=paymentRules(source);
  const target=Number.isSafeInteger(total)?Math.min(total,deposit):deposit;
  return (cash&&card?"Contanti o carta":cash?"Contanti":"Carta")+
    (target?" · Caparra in sede "+(target/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"}):"");
}
export function depositDue(b){
  return Math.max(0,Math.min(b.deposit||0,b.total)-b.paid);
}
export function availableRefund(movements,booking,original,practice=false,verifiedRef){
  if(!original||!booking||booking.status!=="confirmed"||booking.courseId||!booking.paid||
     !["cash","card"].includes(original.method)&&!(original.method==="online"&&(practice&&original.simulated||verifiedRef&&verifiedRef===original.ref))||
     original.bookingId!==booking.id||original.amount<=0||original.refundOf||
     (!original.allocations?.length&&booking.shares?.length!==1&&original.part==null))return 0;
  return Math.max(0,movements.filter(x=>x.refundOf===original.id).reduce((left,x)=>left+x.amount,original.amount));
}
