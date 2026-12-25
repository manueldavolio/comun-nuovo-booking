import {activeOfferIds,publicField} from "./book.mjs";

/**
 * Canali lato server. Chiamare dal worker con esclusione reciproca sul centro.
 * L'evento è accettato dal provider, non necessariamente consegnato al telefono.
 * I timeout ambigui di WhatsApp vanno verificati prima di ogni nuovo tentativo.
 */
const encoder=new TextEncoder();
async function bgtCall(c,n,b,cfg,ctx) {
  if(typeof cfg?.url!=="string" || typeof cfg.secret!=="string" || cfg.secret.length<32) return null;
  let url;
  try {url=new URL(cfg.url)}catch{return null}
  if(url.protocol!=="https:" || url.username || url.password) return null;
  const services=(n.services || ["video","referee"].filter(s=>b.extras?.[s])).filter(s=>s==="video"||s==="referee");
  if(!services.length) return null;
  const data={event:"booking.services.requested",id:n.id,centerId:c.id,bookingId:b.id,
    resourceId:b.resourceId,date:b.date,start:b.start,end:b.end,zone:"Europe/Rome",sport:b.sport,services};
  const body=JSON.stringify(data);
  const ts=String(Math.floor(Date.parse(ctx.now)/1000));
  const key=await crypto.subtle.importKey("raw",encoder.encode(cfg.secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("HMAC",key,encoder.encode(ts+"."+body));
  const hex=[...new Uint8Array(sig)].map(i=>i.toString(16).padStart(2,"0")).join("");
  return {url:url.href,body,headers:{"X-BGT-Timestamp":ts,"X-BGT-Signature":"sha256="+hex,"Idempotency-Key":n.id}};
}
function waPhone(input) {
  if(!input || !/^\+?[0-9 ()-]+$/.test(input)) return "";
  const digits=input.replace(/\D/g,"");
  const number=input.startsWith("+")?digits:digits.startsWith("00")?digits.slice(2):
    digits.startsWith("39") && digits.length>=12?digits:"39"+digits;
  return /^[1-9]\d{7,14}$/.test(number)?number:"";
}
function waCall(c,n,b,cfg) {
  const name=cfg?.templates?.[n.kind];
  if(!cfg?.token || !/^v\d{1,3}\.\d$/.test(cfg.version||"") || !/^\d+$/.test(cfg.phoneId||"") ||
      !/^[a-z0-9_]{1,128}$/.test(name||"")) return null;
  const place=c.resources.find(r=>r.id===b.resourceId);
  const field=[place?.name||"Campo",b.sport].filter(Boolean).join(" · ");
  const when=b.date.split("-").reverse().join("/")+" · "+b.start+"–"+b.end;
  const parameters=[field,when].map(text=>({type:"text",text}));
  const body=JSON.stringify({messaging_product:"whatsapp",to:waPhone(b.phone),type:"template",
    template:{name,language:{code:"it"},components:[{type:"body",parameters}]}});
  return {url:"https://graph.facebook.com/"+cfg.version+"/"+cfg.phoneId+"/messages",
    headers:{Authorization:"Bearer "+cfg.token},body};
}
function activeSource(c,n,ctx,activeOffers) {
  const offer=n.kind==="offer",series=n.kind==="series";
  const record=(offer?c.waitlist:series?c.series:c.bookings).find(b=>b.id===n.bookingId);
  if(!record || (record.date+record.start<=ctx.today+ctx.time && !series)) return null;
  if(!series && n.kind!=="cancel" && c.closures?.some(x=>x.from<=record.date && record.date<=x.until))return null;
  if(offer && !activeOffers.has(n.id)) return null;
  if(series && !(record.status==="active" && record.until>=ctx.today)) return null;
  if(!offer && !series && record.status!==(n.kind==="cancel"?"cancelled":"confirmed")) return null;
  if(n.kind==="bgt") return record;
  if(!publicField(c,record.resourceId)) return null;
  if(record.whatsapp!==true || !waPhone(record.phone) || waPhone(record.phone)!==waPhone(n.phone)) return null;
  if((record.userId||"staff")!==n.userId) return null;
  return record;
}
export async function deliver(c,ctx,{ids,env=process.env,fetcher=fetch,limit=20}={}) {
  const stats={accepted:0,failed:0,skipped:0,unconfigured:0,unknown:0,retry:0};
  if(c.demo) return stats;
  let config;
  try {
    const channels=JSON.parse(env.CENTRI_CHANNELS_JSON||"{}");
    config=Object.hasOwn(channels,c.id)?channels[c.id]:null;
  }catch{throw new Error("Configurazione dei canali non valida")}
  const supported=["confirmation","reminder","offer","cancel","restore","move","series"];
  const events=c.notifications.filter(n=> (n.kind==="bgt" || n.phone && supported.includes(n.kind)) && n.at<=ctx.now);
  const activeOffers=activeOfferIds(c,ctx);
  let count=0;
  for(const n of events) {
    if(ids && !ids.includes(n.id)) continue;
    if(n.delivery && n.delivery!=="retry" || n.retryAt && n.retryAt>ctx.now) continue;
    if(count>=limit) break;
    const b=activeSource(c,n,ctx,activeOffers);
    const stale=n.kind!=="bgt" && events.some(x=>x.bookingId===n.bookingId && x.at>n.at && x.kind!=="bgt" &&
      (x.kind===n.kind || ["move","cancel","restore"].includes(x.kind)));
    if(!b || stale){n.delivery="skipped";stats.skipped++;continue}
    const request=n.kind==="bgt"?await bgtCall(c,n,b,config?.bgt,ctx):waCall(c,n,b,config?.wa);
    if(!request){stats.unconfigured++;continue}
    count++;
    n.attempts=(n.attempts||0)+1;
    n.attemptedAt=ctx.now;
    let state;
    try {
      const response=await fetcher(request.url,{method:"POST",headers:{...request.headers,"Content-Type":"application/json"},
        body:request.body,redirect:"error",signal:AbortSignal.timeout(6000)});
      n.providerStatus=response.status;
      if(response.ok) {
        if(n.kind==="bgt") state="accepted";
        else {
          const message=(await response.json()).messages?.[0]?.id;
          if(typeof message==="string"&&message.length){n.providerId=message;state="accepted"}
          else state="unknown";
        }
      } else if (response.status===429 || (response.status>=500 && n.kind==="bgt")) state="retry";
      else state=response.status>=500?"unknown":"failed";
    } catch { state=n.kind==="bgt"?"retry":"unknown" }
    if(state==="retry" && n.attempts>=4) state="failed";
    if(state==="retry") n.retryAt=new Date(Date.parse(ctx.now)+60000*2**(n.attempts-1)).toISOString();
    else delete n.retryAt;
    n.delivery=state;
    stats[state]++;
  }
  return stats;
}
export function canMessage(centerId,env=process.env,notification=null) {
  try {
    const channels=JSON.parse(env.CENTRI_CHANNELS_JSON||"{}");
    if(!Object.hasOwn(channels,centerId)) return false;
    const {wa,bgt}=channels[centerId];
    const validBgt=typeof bgt?.url==="string" && /^https:\/\//.test(bgt.url) &&
      typeof bgt.secret==="string" && bgt.secret.length>=32;
    if(notification?.kind==="bgt") return validBgt;
    if(!notification && validBgt) return true;
    if(!wa?.token || !/^v\d{1,3}\.\d$/.test(wa.version||"") || !/^\d+$/.test(wa.phoneId||"")) return false;
    const kinds=["confirmation","reminder","offer","cancel","restore","move","series"];
    if(!notification) return kinds.some(key=>/^[a-z0-9_]{1,128}$/.test(wa.templates?.[key]||""));
    return !!notification.phone && kinds.includes(notification.kind) && /^[a-z0-9_]{1,128}$/.test(wa.templates?.[notification.kind]||"");
  } catch {return false}
}
