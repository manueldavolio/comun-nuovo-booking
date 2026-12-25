import {createHash} from "node:crypto";

// Only for setting a new password. Never call this for a sign-in or on each
// keystroke. SHA-1 is the HIBP range service's lookup format, not a stored
// credential. Never send the full digest, account details, cookies or client IP.
export async function newPasswordStatus(value,{env=process.env,fetcher=fetch}={}){
  if(env.TAP_SUPABASE_PWNED_ENABLED==="1")return "provider";
  try{
    const digest=createHash("sha1").update(value,"utf8").digest("hex").toUpperCase();
    const res=await fetcher("https://api.pwnedpasswords.com/range/"+digest.slice(0,5),{
      method:"GET",cache:"no-store",redirect:"error",credentials:"omit",referrerPolicy:"no-referrer",
      headers:{"Add-Padding":"true","User-Agent":"TapPlay-Password-Check","Accept":"text/plain"},
      signal:AbortSignal.timeout(3500)
    });
    if(res.status!==200)return "unavailable";
    const text=await res.text();
    if(text.length>200000)return "unavailable";
    const entries=text.trim().split(/\r?\n/);
    const suffix=digest.slice(5);
    // Padding entries carry count 0. A partial response must not be accepted.
    let actual=0;
    for(const entry of entries){
      if(!/^[A-Fa-f0-9]{35}:\d+$/.test(entry))return "unavailable";
      const [id,count]=entry.split(":");
      if(Number(count)>0){
        actual++;
        if(id.toUpperCase()===suffix)return "listed";
      }
    }
    return entries.length>=800&&actual>0?"safe":"unavailable";
  }catch{return "unavailable"}
}
