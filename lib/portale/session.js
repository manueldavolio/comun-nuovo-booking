import {paymentLabel} from "../../public/centri/payment-place.mjs";
import {practiceRequest,practiceRoute,practiceStore} from "./practice.mjs";
import {beforeAccess,checkSession,audit} from "./security.mjs";
import {newPasswordStatus} from "./password-check.mjs";
import {factorService} from "./second-factor.mjs";
import {after} from "next/server";
import {clubEndpoint} from "./club.mjs";
import {clearPush,pushEndpoint,withPush,dispatch} from "./webpush.mjs";
import {createClient} from "@supabase/supabase-js";
import {Resend} from "resend";
import {supabase} from "@/lib/supabase";
import {afterBooking} from "@/lib/cn-endpoint";
import {postgresStore} from "../centri/postgres.mjs";
import {directory,portalAction} from "./multi.mjs";
import {bindOperator} from "./operator.mjs";
import {deskService} from "./desk.mjs";
import {venueAccess} from "./venues.mjs";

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

const pinned=()=>supabase.from("tp_trusted_factors");
const mfa=factorService({
  async trusted(userId){
    return check(await pinned().select("factor_id").eq("user_id",userId).maybeSingle())?.factor_id;
  },
  async remember(userId,factorId){
    const res=await pinned().insert({user_id:userId,factor_id:factorId});
    if(res.error?.code!=="23505")check(res);
  },
  async send(email,code){
    const from=process.env.RESEND_FROM_EMAIL||process.env.RECEIPT_FROM_EMAIL||process.env.BOOKING_EMAIL_FROM;
    const key=process.env.RESEND_API_KEY;
    if(!from||!key)return false;
    const subject="Conferma l’accesso alla gestione Tap&Play";
    const text="Il tuo codice di verifica per la gestione Tap&Play è "+code+". È valido 5 minuti solo nel browser che lo ha richiesto.\n\nNon comunicarlo a nessuno. Se non hai provato ad accedere, cambia subito la password e contatta la direzione.";
    const response=await new Resend(key).emails.send({from,to:[email],subject,text});
    return !response.error&&!!response.data?.id;
  }
});

// Isolate password/OTP/refresh operations from the privileged, stateless database client.
export const services={
  mfa,newPasswordStatus,beforeAccess,checkSession,audit,
  clearPush:(req,response)=>clearPush(supabase,req,response),
  live:process.env.VERCEL_ENV==="production",
  auth:()=>createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}).auth,
  getUser:token=>supabase.auth.getUser(token),
  desk:deskService(supabase),describe,sendCode,endpoint
};

const store=withPush(supabase,postgresStore(supabase,true),after);
const accounts=()=>supabase.from("tp_portal_accounts");
function check({data,error}){
  if(error)throw Error("Registro utenti non disponibile");
  return data;
}

async function describe(account,includeVenues){
  if(account.desk)return account;
  const user_id=account.id.slice(3);
  const {name,email}=account;
  const row=check(await accounts().select("role,email,name").eq("user_id",user_id).maybeSingle());
  if(includeVenues){
    if(!row){
      const res=await accounts().insert({user_id,name,email});
      if(res.error?.code!=="23505")check(res);
    }else if(name!==row.name||email!==row.email){
      check(await accounts().update({name,email}).eq("user_id",user_id));
    }
  }
  // No role from user_metadata, submitted email, or an old single-venue admin cookie.
  const profile={...account,role:row?.role==="admin"?"admin":"player"};
  {
    // Recompute venue membership for every privileged request, including MFA.
    const entries=profile.role==="admin"?[]:await store.accessEntries();
    if(includeVenues)await bindOperator(store,profile,entries);
    Object.assign(profile,venueAccess(entries,profile,new Date().toISOString()));
  }
  return profile;
}
async function users(){
  const output=[];
  for(let offset=0;;offset+=500){
    const page=check(await accounts().select("user_id,name,email,role").order("user_id").range(offset,offset+499));
    output.push(...page.map(({user_id,...u})=>({...u,id:"tp-"+user_id})));
    if(page.length<500)return output;
  }
}
async function afterOther(b){
  const from=process.env.RESEND_FROM_EMAIL||process.env.RECEIPT_FROM_EMAIL||process.env.BOOKING_EMAIL_FROM;
  const key=process.env.RESEND_API_KEY;
  if(!key||!from||!b.customerEmail)return;
  const text=[b.centerName,b.fieldName,b.date.split("-").reverse().join("/")+" · "+b.start+" – "+b.end,
    "Pagamento "+paymentLabel(b)+" · "+(b.total/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"}),
    "Gestisci la prenotazione su https://tapandplay.it/area?vista=mine&center="+b.centerId].join("\n");
  const res=await new Resend(key).emails.send({from,to:[b.customerEmail],subject:"Tap&Play · Prenotazione confermata",text});
  if(res.error)throw Error("Invio non riuscito");
}
function endpoint(section,account,input,req,ctx){
  if(practiceRoute(section,input))return practiceRequest(practiceStore(supabase),account,section,input,ctx?.claims);
  if(section==="club")return clubEndpoint(supabase,store,account,input,{
    strong:ctx?.claims?.aal==="aal2",
    notify:ids=>after(async()=>{try{await dispatch(supabase,store,ids)}catch{console.warn("Avvisi Club da riprovare")}})
  });
  if(section==="push")return pushEndpoint(supabase,store,account,input,req);
  if(section==="directory")return directory(store,account,input,{users,desk:services.desk});
  return portalAction(store,account,input,{
    afterBooking,afterOther,canMessage:!!(process.env.WHATSAPP_TOKEN&&process.env.WHATSAPP_PHONE_NUMBER_ID)
  });
}
