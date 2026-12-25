import {supabase} from "@/lib/supabase";
import {protection} from "./security-core.mjs";
import {validSubscription} from "./webpush.mjs";
import {createHash} from "node:crypto";

// Only opt-in staff notifications on active devices of verified portal administrators.
async function notify(row){
  const {data:admins,error}=await supabase.from("tp_portal_accounts").select("user_id").eq("role","admin");
  if(error||!admins?.length)return false;
  const {data:devices,error:failed}=await supabase.from("tp_push_devices").select("id,user_id,subscription")
    .in("user_id",admins.map(a=>a.user_id)).gt("expires_at",new Date().toISOString());
  if(failed||!devices?.length)return false;
  const {data:prefs,error:unavailable}=await supabase.from("ca_venues").select("id,data").in("id",admins.map(a=>"ca-alerts-tp-"+a.user_id));
  if(unavailable)return false;
  const tag="tp-"+createHash("sha256").update(row.id).digest("hex").slice(0,24);
  const sender=(await import("web-push")).default;
  const vapidDetails={subject:"https://tapandplay.it",publicKey:process.env.TAP_VAPID_PUBLIC_KEY,privateKey:process.env.TAP_VAPID_PRIVATE_KEY};
  const results=await Promise.allSettled(devices.filter(d=>validSubscription(d.subscription)&&
    d.id===createHash("sha256").update(d.subscription.endpoint).digest("hex")&&
    prefs?.some(p=>p.id==="ca-alerts-tp-"+d.user_id&&p.data?.alertOwner==="tp-"+d.user_id&&p.data.prefs?.staff===true&&
      (!p.data.prefs?.since?.staff||p.data.prefs.since.staff<=row.created_at))).map(d=>
    sender.sendNotification(d.subscription,JSON.stringify({kind:"security",tag,device:d.id,center:"comun-nuovo"}),
      {TTL:300,timeout:4500,urgency:"high",topic:tag,vapidDetails})));
  return results.some(x=>x.status==="fulfilled");
}
export const {beforeAccess,checkSession,openLegacy,revokeLegacy,audit,securityEndpoint,raise,retry}=protection(supabase,{notify});
