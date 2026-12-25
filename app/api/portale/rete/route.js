import {after} from "next/server";
import {supabase} from "@/lib/supabase";
import {identity,local,previewStore,portalRequest} from "@/lib/portale/rete.mjs";
import {reply} from "@/lib/centri/api.mjs";
import {dispatch} from "@/lib/portale/push.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function POST(request){
  if(process.env.VERCEL_ENV!=="preview"||!local(request))return reply({error:"Accesso non disponibile"},403);
  try{
    const auth=await identity(request.headers.get("authorization"),supabase);
    const store=previewStore(supabase),origin=new URL(request.url).origin;
    const result=await portalRequest(request,store,auth);
    if(result.ok&&auth)after(async()=>{
      try{await dispatch({client:supabase,origin,store})}
      catch{console.warn("Riprovo le notifiche alla prossima attività.")} 
    });
    return result;
  }catch{return reply({error:"Rete non disponibile. Riprova tra poco."},503)}
}
