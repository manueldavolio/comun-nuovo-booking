import {validAdminSession} from "@/lib/admin-session";
import {supabase} from "@/lib/supabase";
import {local,previewStore,moderation} from "@/lib/portale/rete.mjs";
import {reply} from "@/lib/centri/api.mjs";
export const dynamic="force-dynamic";
export async function POST(request){
  if(process.env.VERCEL_ENV!=="preview"||!local(request)||!await validAdminSession(request.cookies.get("admin_auth")?.value))return reply({error:"Accesso riservato"},403);
  try{return await moderation(previewStore(supabase),await request.json(),true)}
  catch{return reply({error:"Verifica il collegamento e riprova."},503)}
}
