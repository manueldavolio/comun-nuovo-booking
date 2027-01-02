import {syncAll} from "@/lib/portale/ops-bgt.mjs";
import {context} from "@/lib/centri/hub.mjs";
import {maintainClub} from "@/lib/portale/club.mjs";
import {dailyBackup} from "@/lib/portale/backup.mjs";
import {retry,raise} from "@/lib/portale/security.mjs";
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
    const [summary,copy]=await Promise.all([sweep(supabase,postgresStore(supabase,true)),dailyBackup(supabase),
      syncAll(postgresStore(supabase,true),context()).catch(()=>console.warn("Sincronizzazione calendario BGT da riprovare"))]);
    if(["failed","unconfigured"].includes(copy.status))await raise("backup","external");
    await retry();
    if(process.env.TAP_CLUB==="enabled"){
      try{await maintainClub(supabase,postgresStore(supabase,true))}catch{console.warn("Pulizia Club da riprovare")}
    }
    if(summary.errors||summary.failed)console.warn("Avvisi da riprovare",summary.errors,summary.failed);
    return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});
  }catch{
    return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
