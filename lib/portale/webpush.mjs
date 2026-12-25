import {createHash,randomBytes} from "node:crypto";
import {reply} from "../centri/api.mjs";
import {collectAlerts,readAlertPrefs} from "../centri/alerts.mjs";
import {gamesView} from "../centri/games.mjs";
import {bookAction} from "../centri/book.mjs";
import {context} from "../centri/hub.mjs";
import {assigned,published,venueId} from "./venues.mjs";

const hash=value=>createHash("sha256").update(value).digest("hex");
const plus=(now,seconds)=>new Date(Date.parse(now)+seconds*1000).toISOString();
const table=client=>client.from("tp_push_devices");
const life=30*86400;
const cookie="__Host-tp_push";
const deviceToken=req=>req?.cookies.get(cookie)?.value;
const browser=(response,value="")=>{
  response.headers.append("Set-Cookie",cookie+"="+value+"; Max-Age="+(value?life:0)+"; Path=/; Secure; HttpOnly; SameSite=Lax");
  return response;
};
function checked({data,error}){
  if(error)throw Error("Registro dispositivi non disponibile");
  return data;
}
function credentials(env){
  const publicKey=env.TAP_VAPID_PUBLIC_KEY?.trim(),privateKey=env.TAP_VAPID_PRIVATE_KEY?.trim();
  if(!/^[a-zA-Z0-9_-]{87}$/.test(publicKey||"")||!/^[a-zA-Z0-9_-]{43}$/.test(privateKey||""))return null;
  return {publicKey,privateKey,subject:env.TAP_VAPID_SUBJECT||"https://tapandplay.it"};
}

// Do not pass user-supplied transport options, origins or URLs through to web-push.
export function validSubscription(sub){
  try{
    const {endpoint,keys}=sub;
    if(typeof endpoint!=="string"||endpoint.length>2200||!/^[a-zA-Z0-9_-]{87}$/.test(keys.p256dh)||
        !/^[a-zA-Z0-9_-]{22}$/.test(keys.auth)||typeof keys.p256dh!=="string"||typeof keys.auth!=="string"||
        Buffer.from(keys.p256dh,"base64url")[0]!==4)return false;
    const url=new URL(endpoint);
    if(url.protocol!=="https:"||url.href!==endpoint||url.username||url.password||url.port||url.hash||url.pathname.length+url.search.length<6)return false;
    return ["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(url.hostname)||
      /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname);
  }catch{return false}
}

export async function clearPush(client,req,response){
  const token=deviceToken(req);
  if(!token)return;
  browser(response);
  // A stale or expired login must still be able to revoke this browser, and no other device.
  if(/^[A-Za-z0-9_-]{43}$/.test(token)){
    try{checked(await table(client).delete().eq("token_hash",hash(token)))}
    catch{console.warn("Disattivazione push da verificare")}
  }
}
export async function pushEndpoint(client,store,account,input,req,{env=process.env,clock=context(),transport}={}){
  if(account?.desk||!/^tp-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(account?.id))return reply({error:"Usa il tuo profilo personale."},403);
  const user_id=account.id.slice(3),token=deviceToken(req),now=clock.now;
  const byToken=()=>table(client).delete().eq("token_hash",hash(token)).eq("user_id",user_id);
  if(input?.type==="off"){
    if(token)checked(await byToken());
    if(validSubscription(input.subscription))
      checked(await table(client).delete().eq("id",hash(input.subscription.endpoint)).eq("user_id",user_id));
    return browser(reply({ok:true}));
  }
  const keys=credentials(env);
  if(!keys)return reply({error:"Avvisi sul dispositivo momentaneamente non disponibili."},503);
  const sub=input?.subscription;
  if(input?.type==="key"){
    let enabled=false;
    if(token&&validSubscription(sub)){
      const result=checked(await table(client).update({expires_at:plus(now,life)}).eq("user_id",user_id)
        .eq("id",hash(sub.endpoint)).eq("token_hash",hash(token)).gt("expires_at",now).select("id"));
      enabled=!!result.length;
    }
    const response=reply({key:keys.publicKey,enabled});
    return enabled?browser(response,token):response;
  }
  if(input?.type==="test"){
    if(!token||!validSubscription(sub))return reply({error:"Attiva gli avvisi su questo dispositivo."},400);
    const device=checked(await table(client).select("id,subscription").eq("user_id",user_id)
      .eq("id",hash(sub.endpoint)).eq("token_hash",hash(token)).gt("expires_at",now).maybeSingle());
    if(!device||!validSubscription(device.subscription))return reply({error:"Riapri le preferenze e riattiva gli avvisi."},403);
    try{
      const sender=transport||(await import("web-push")).default;
      await sender.sendNotification(device.subscription,JSON.stringify({kind:"test",device:device.id,tag:"tp-"+device.id.slice(0,24)}),
        {TTL:60,timeout:5000,urgency:"normal",vapidDetails:keys});
      return reply({ok:true});
    }catch(err){
      if([404,410].includes(err.statusCode))checked(await byToken());
      return reply({error:"Prova non riuscita. Riapri le preferenze e verifica le autorizzazioni."},503);
    }
  }
  if(input?.type!=="on"||!validSubscription(sub))return reply({error:"Dispositivo non supportato."},400);
  const {prefs}=await readAlertPrefs(store,account);
  if(!prefs.staff&&!prefs.bookings&&!prefs.games)return reply({error:"Seleziona almeno un tipo di avviso."},400);
  const id=hash(sub.endpoint),newToken=randomBytes(32).toString("base64url");
  const subscription={endpoint:sub.endpoint,keys:{auth:sub.keys.auth,p256dh:sub.keys.p256dh}};
  const row=checked(await table(client).select("id,user_id").eq("id",id).maybeSingle());
  if(row&&row.user_id!==user_id)return reply({error:"Disattiva prima gli avvisi del profilo precedente."},409);
  const update={subscription,token_hash:hash(newToken),expires_at:plus(now,life),failures:0};
  if(row){
    const changed=checked(await table(client).update(update).eq("id",id).eq("user_id",user_id).select("id"));
    if(!changed.length)return reply({error:"Riapri le preferenze e riprova."},409);
  }else{
    const current=await table(client).select("id",{count:"exact",head:true}).eq("user_id",user_id).gt("expires_at",now);
    if(current.error||current.count>=10)return reply({error:"Hai raggiunto il limite di 10 dispositivi."},409);
    checked(await table(client).insert({id,user_id,...update,created_at:now}));
  }
  if(token)checked(await byToken().neq("id",id));
  return browser(reply({ok:true}),newToken);
}

export function batch(device,items,now){
  const seen=new Set(device.seen);
  // Never send a backlog when credentials are added, or after a restore.
  const oldest=Math.max(Date.parse(device.created_at),Date.parse(now)-30*60000);
  const fresh=items.filter(n=>!n.read&&!seen.has(hash(n.id))&&Date.parse(n.at)>oldest&&Date.parse(n.at)<=Date.parse(now));
  if(!fresh.length)return null;
  const first=fresh[0];
  return {seen:[...fresh.map(i=>hash(i.id)),...seen].slice(0,250),payload:{
    device:device.id,tag:"tp-"+hash(first.id).slice(0,24),center:first.centerId,
    view:first.tab,kind:fresh.every(i=>i.category==="games")?"games":fresh.every(i=>i.category==="staff")?"staff":"personal"
  }};
}

// Use the same eligibility rules as the bell, including the latest role, sport, town,
// booking owner, private courts, waiting-list offer, closure, game status and read receipts.
export async function deviceAlerts(c,account,record,clock){
  if(!published(c)||!record?.market||record.alertOwner!==account.id)return [];
  const role=assigned(c,account);
  const staff=["owner","manager","staff","admin"].includes(role);
  const members=staff?[{id:account.id,role:role==="admin"?"owner":role}]:[];
  const items=await collectAlerts({all:async()=>[{...c,members}]},account,record.prefs,clock,gamesView);
  return items.filter(n=>!record.seen?.includes(n.id)&&n.at>=record.prefs.since?.[n.category]);
}

export async function sendBatch(client,device,pending,key,now,transport){
  if(!pending||!validSubscription(device.subscription)||device.id!==hash(device.subscription.endpoint))return "skipped";
  const filter=q=>q.eq("id",device.id).eq("user_id",device.user_id).eq("token_hash",device.token_hash);
  const lease=plus(now,60);
  // Claim the precise device version before sending, not a calendar revision.
  const changed=checked(await filter(table(client).update({lease_until:lease}))
    .eq("lease_until",device.lease_until).gt("expires_at",now).select("id"));
  if(!changed.length)return "skipped";
  const release=data=>filter(table(client).update(data)).eq("lease_until",lease);
  try{
    const sender=transport||(await import("web-push")).default;
    await sender.sendNotification(device.subscription,JSON.stringify(pending.payload),{
      TTL:600,timeout:5000,urgency:"normal",topic:pending.payload.tag,vapidDetails:key
    });
  }catch(err){
    if([404,410].includes(err.statusCode)){
      checked(await filter(table(client).delete()).eq("lease_until",lease));
      return "expired";
    }
    checked(await release({failures:Math.min(device.failures+1,10),lease_until:plus(now,Math.min(900,30*2**device.failures))}));
    return "failed";
  }
  checked(await release({seen:pending.seen,failures:0,lease_until:now}));
  return "sent";
}

export async function dispatch(client,store,ids,{env=process.env,clock=context(),transport}={}){
  const counts={sent:0,expired:0,failed:0,skipped:0};
  const key=credentials(env);
  if(!key||!ids.length)return counts;
  let cursor="";
  for(;;){
    const devices=checked(await table(client).select("*,account:tp_portal_accounts!inner(role)")
      .gt("expires_at",clock.now).lte("lease_until",clock.now).gt("id",cursor).order("id").limit(100));
    if(!devices.length)break;
    const people=new Map(devices.map(d=>["tp-"+d.user_id,[]]));
    const prefs=checked(await client.from("ca_venues").select("id,data").in("id",[...people.keys()].map(id=>"ca-alerts-"+id)));
    const byId=new Map(prefs.map(p=>[p.id,p.data]));
    for(const id of ids.filter(venueId)){
      const c=(await store.load(id))?.data;
      if(!published(c))continue;
      for(const [uid,events] of people){
        const account={id:uid,role:devices.find(d=>"tp-"+d.user_id===uid).account.role};
        events.push(...await deviceAlerts(c,account,byId.get("ca-alerts-"+uid),clock));
      }
    }
    const send=async d=>{
      const events=people.get("tp-"+d.user_id).sort((a,b)=>b.at.localeCompare(a.at));
      const result=await sendBatch(client,d,batch(d,events,clock.now),key,clock.now,transport);
      counts[result]++;
    };
    for(let i=0;i<devices.length;i+=8)await Promise.all(devices.slice(i,i+8).map(send));
    if(devices.length<100)break;
    cursor=devices.at(-1).id;
  }
  return counts;
}

// Never block or roll back a successful booking for a push delivery failure.
export function withPush(client,store,after){
  return {...store,async save(c,revision){
    const ok=await store.save(c,revision);
    if(ok&&published(c)){
      try{after(async()=>{
        try{await dispatch(client,store,[c.id])}
        catch{console.warn("Notifiche da riprovare al prossimo controllo")}
      })}catch{console.warn("Notifiche differite")}
    }
    return ok;
  }};
}

// Scheduled retry and reminders even when neither the customer nor the centre is online.
export async function sweep(client,store,{clock=context(),env=process.env,transport}={}){
  let reminders=0,errors=0;
  checked(await table(client).delete().lte("expires_at",clock.now));
  const active=checked(await table(client).select("id").gt("expires_at",clock.now).limit(1));
  if(!active.length)return {reminders,errors,sent:0,expired:0,failed:0,skipped:0};
  if(!credentials(env))throw Error("Configurazione push assente");
  const ids=(await store.all()).filter(published).map(c=>c.id);
  for(const id of ids){
    try{
      const row=await store.load(id);
      if(!published(row?.data))continue;
      const before=JSON.stringify(row.data);
      const result=bookAction(row.data,{role:"system"},{type:"tick"},clock);
      if(JSON.stringify(row.data)!==before&&await store.save(row.data,row.revision))reminders+=result.count;
    }catch{errors++}
  }
  return {reminders,errors,...await dispatch(client,store,ids,{clock,env,transport})};
}
