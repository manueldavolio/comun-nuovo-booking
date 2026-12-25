import {supabase} from "@/lib/supabase";
import {identity,local,previewStore} from "@/lib/portale/rete.mjs";
import {reply} from "@/lib/centri/api.mjs";
import {subscription} from "@/lib/portale/agenda.mjs";
export const dynamic="force-dynamic";
export async function POST(request){
  if(process.env.VERCEL_ENV!=="preview"||!local(request))return reply({error:"Operazione non ammessa."},403);
  try{
    const user=await identity(request.headers.get("authorization"),supabase);
    return await subscription(previewStore(supabase),user,await request.json());
  }catch{return reply({error:"Riprova tra poco."},503)}
}
