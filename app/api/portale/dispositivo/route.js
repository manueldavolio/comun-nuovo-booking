import {supabase} from "@/lib/supabase";
import {identity,local} from "@/lib/portale/rete.mjs";
import {reply} from "@/lib/centri/api.mjs";
import {register} from "@/lib/portale/push.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function POST(request){
  if(process.env.VERCEL_ENV!=="preview"||!local(request))return reply({error:"Accesso non consentito."},403);
  try{
    const auth=await identity(request.headers.get("authorization"),supabase);
    if(!auth)return reply({error:"Accedi per continuare."},401);
    const raw=await request.text();
    if(raw.length>5000)return reply({error:"Dati non validi."},400);
    return await register(supabase,auth.id,new URL(request.url).origin,JSON.parse(raw));
  }catch{return reply({error:"Impossibile aggiornare il dispositivo. Riprova."},503)}
}
