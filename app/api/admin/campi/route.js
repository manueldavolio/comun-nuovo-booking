import {endpoint} from "@/lib/cn-endpoint";
export const runtime="nodejs";
export const dynamic="force-dynamic";
import {audit} from "@/lib/portale/security.mjs";
const events=new Set(["list","get","overview","pay","cancel","delete","restore","move","book","noShow","settings","importApply","bookingApply","cancellationPolicy","profile","bookingPreview","importPreview","applyPlan"]);
export async function POST(request){
  const copy=request.clone();
  const response=await endpoint(request,true);
  try{
    if(response.ok){
      const action=(await copy.json())?.action?.type;
      if(!["tick","alerts.get","quote","slots","games.list"].includes(action)){
        await audit(request,{id:"legacy",role:"legacy"},"area."+(events.has(action)?action:"request"),true,{centerId:"comun-nuovo"});
      }
    }
  }catch{console.warn("Registro gestione da verificare")}
  return response;
}
