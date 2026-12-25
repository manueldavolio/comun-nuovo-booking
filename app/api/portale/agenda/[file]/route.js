import {supabase} from "@/lib/supabase";
import {previewStore} from "@/lib/portale/rete.mjs";
import {readCalendar} from "@/lib/portale/agenda.mjs";
export const dynamic="force-dynamic";
export async function GET(_req,{params}){
  const headers={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
  if(process.env.VERCEL_ENV!=="preview")return new Response(null,{status:404,headers});
  try{
    const text=await readCalendar(previewStore(supabase),(await params).file);
    if(!text)return new Response(null,{status:404,headers});
    return new Response(text,{headers:{...headers,"Content-Type":"text/calendar; charset=utf-8","Content-Disposition":"inline; filename=TapAndPlay.ics"}});
  }catch{return new Response(null,{status:503,headers})}
}
