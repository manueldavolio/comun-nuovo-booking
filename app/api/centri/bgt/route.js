import {centersEndpoint} from "../../../../lib/centri/postgres.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";

// Feed pubblico ridotto. Nessuna autorizzazione né cookie vengono inoltrati.
export async function GET(request){
  const res=await centersEndpoint(new Request(request.url,{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:{type:"net.feed"}})
  }),null);
  const origin=request.headers.get("origin");
  if(["https://www.bergamotornei.org","https://bergamotornei.org"].includes(origin)){
    res.headers.set("Access-Control-Allow-Origin",origin);
    res.headers.set("Vary","Origin");
  }
  return res;
}
