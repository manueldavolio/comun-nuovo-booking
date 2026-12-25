import {timingSafeEqual} from "node:crypto";
import {supabase} from "@/lib/supabase";
import {postgresStore} from "@/lib/centri/postgres.mjs";
import {sweep} from "@/lib/portale/webpush.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request){
  const key=process.env.CRON_SECRET;
  const got=Buffer.from(request.headers.get("authorization")||"");
  const expected=Buffer.from("Bearer "+key);
  if(!key||process.env.VERCEL_ENV!=="production"||got.length!==expected.length||!timingSafeEqual(got,expected))
    return new Response(null,{status:401});
  try{
    const summary=await sweep(supabase,postgresStore(supabase,true));
    if(summary.errors||summary.failed)console.warn("Avvisi da riprovare",summary.errors,summary.failed);
    return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});
  }catch{
    return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
