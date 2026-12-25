import {createClient} from "@supabase/supabase-js";
import {Resend} from "resend";
import {supabase} from "@/lib/supabase";
import {validAdminSession} from "@/lib/admin-session";
import {POST as loginManager} from "@/app/api/admin/login/route";
import {endpoint} from "@/lib/cn-endpoint";

async function sendCode(email){
  const from=process.env.RESEND_FROM_EMAIL||process.env.RECEIPT_FROM_EMAIL||process.env.BOOKING_EMAIL_FROM;
  const key=process.env.RESEND_API_KEY;
  if(!from||!key)return false;
  const result=await supabase.auth.admin.generateLink({type:"magiclink",email});
  const code=result.data?.properties?.email_otp;
  if(result.error||!code||!/^\d{6,10}$/.test(code))return false;
  const subject="Il tuo codice per Tap&Play";
  const text="Inserisci questo codice su tapandplay.it per verificare la tua email e impostare la password.\n\n"+code+"\n\nIl codice è monouso. Non condividerlo con nessuno. Se non hai fatto questa richiesta, ignora l’email.";
  const response=await new Resend(key).emails.send({from,to:[email],subject,text});
  return !response.error;
}

// Isolate password/OTP/refresh operations from the privileged, stateless database client.
export const services={
  live:process.env.VERCEL_ENV==="production",
  auth:()=>createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}).auth,
  getUser:token=>supabase.auth.getUser(token),
  isAdmin:validAdminSession,loginManager,sendCode,endpoint
};
