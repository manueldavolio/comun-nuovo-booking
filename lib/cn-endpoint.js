import {supabase} from "@/lib/supabase";
import {validAdminSession} from "@/lib/admin-session";
import {comunNuovo} from "./centri/comun-nuovo.mjs";
import {buildRomeIso} from "@/lib/datetime-rome";
import {upsertCustomerByPhone,sendWhatsAppBookingConfirmation,formatBookingTimeLabel} from "@/lib/booking-notify";
import {sendBookingConfirmationEmails} from "@/lib/booking-email";

export async function afterBooking(b){
  const start=buildRomeIso(b.date,b.start), end=buildRomeIso(b.date,b.end);
  const timeLabel=formatBookingTimeLabel(start,end);
  const jobs=[];
  if(b.phone)jobs.push(upsertCustomerByPhone(b.name,b.phone,start,supabase));
  if(b.customerEmail)jobs.push(sendBookingConfirmationEmails({
    customerEmail:b.customerEmail,customerName:b.name,fieldName:b.fieldName,
    timeLabel,bookingId:b.id,totalCents:b.total,userPhone:b.phone
  }));
  if(b.phone&&b.whatsapp)jobs.push(sendWhatsAppBookingConfirmation({to:b.phone,fieldName:b.fieldName,timeLabel}));
  const results=await Promise.allSettled(jobs);
  if(results.some(s=>s.status==="rejected"))console.error("Controllare le conferme",b.id);
}

export function endpoint(request,staff,account=null){
  return comunNuovo(request,{staff,account,client:supabase,authorize:validAdminSession,
    production:process.env.VERCEL_ENV==="production",
    afterBooking,canMessage:!!(process.env.WHATSAPP_TOKEN&&process.env.WHATSAPP_PHONE_NUMBER_ID)});
}
