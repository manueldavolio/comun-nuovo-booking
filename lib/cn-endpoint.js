import {supabase} from "@/lib/supabase";
import {validAdminSession} from "@/lib/admin-session";
import {comunNuovo} from "./centri/comun-nuovo.mjs";
import {buildRomeIso} from "@/lib/datetime-rome";
import {upsertCustomerByPhone,sendWhatsAppBookingConfirmation,formatBookingTimeLabel} from "@/lib/booking-notify";
import {sendBookingConfirmationEmails} from "@/lib/booking-email";

export async function afterBooking(b){
  const start=buildRomeIso(b.date,b.start), end=buildRomeIso(b.date,b.end);
  const timeLabel=formatBookingTimeLabel(start,end);
  const [customer,email,message]=await Promise.allSettled([
    b.phone&&upsertCustomerByPhone(b.name,b.phone,start,supabase),
    b.customerEmail&&sendBookingConfirmationEmails({
      customerEmail:b.customerEmail,customerName:b.name,fieldName:b.fieldName,
      timeLabel,bookingId:b.id,totalCents:b.total,userPhone:b.phone
    }),
    b.phone&&b.whatsapp&&sendWhatsAppBookingConfirmation({to:b.phone,fieldName:b.fieldName,timeLabel})
  ]);
  if(customer.status==="rejected")console.error("Rubrica da verificare");
  if(email.status==="rejected")console.error("Email di conferma da verificare");
  if(!b.whatsapp)return {};
  return {whatsapp:message.status==="fulfilled"&&message.value||"unconfirmed"};
}

export function endpoint(request,staff,account=null){
  return comunNuovo(request,{staff,account,client:supabase,authorize:validAdminSession,
    production:process.env.VERCEL_ENV==="production",
    afterBooking,canMessage:!!(process.env.WHATSAPP_TOKEN&&process.env.WHATSAPP_PHONE_NUMBER_ID)});
}
