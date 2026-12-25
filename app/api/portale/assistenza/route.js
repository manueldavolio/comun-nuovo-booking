import {areaRequest} from "@/lib/portale/access.mjs";
import {services} from "@/lib/portale/session";
import {supabase} from "@/lib/supabase";
import {support,requests} from "@/lib/portale/support.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request){
  return areaRequest(request,{...services,endpoint:(_,profile,input)=>support(requests(supabase),profile,input)},"support");
}
