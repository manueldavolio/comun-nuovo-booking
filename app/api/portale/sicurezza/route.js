import {areaRequest} from "@/lib/portale/access.mjs";
import {services} from "@/lib/portale/session";
import {securityEndpoint} from "@/lib/portale/security.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function POST(request){
  return areaRequest(request,{...services,endpoint:(_,profile,input,req,ctx)=>securityEndpoint(profile,input,req,ctx)},"security");
}
