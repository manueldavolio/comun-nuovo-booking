import {createHash} from "node:crypto";
import {reply} from "../centri/api.mjs";
import {context} from "../centri/hub.mjs";
import {readAlertPrefs,collectAlerts} from "../centri/alerts.mjs";
import {gamesView} from "../centri/games.mjs";

const stamp=s=>createHash("sha256").update(s).digest("hex");
const check=({data,error})=>{if(error)throw Error("Registro avvisi non disponibile");return data};
const service=async()=> (await import("web-push")).default;
export function validSubscription(sub){
  try{
    if(typeof sub?.endpoint!=="string"||sub.endpoint.length>2200||!/^[a-zA-Z0-9_-]{87}$/.test(sub.keys.p256dh)||!/^[a-zA-Z0-9_-]{22}$/.test(sub.keys.auth))return false;
    const url=new URL(sub.endpoint);
    return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&!url.hash&&url.pathname.length>5&&
      (["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(url.hostname)||
        /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname));
  }catch{return false}
}
async function keys(client){
  const read=async()=>check(await client.from("tp_preview_keys").select("public_key,private_key").eq("id","vapid").maybeSingle());
  const current=await read();
  if(current)return current;
  const {publicKey,privateKey}=(await service()).generateVAPIDKeys();
  const result=await client.from("tp_preview_keys").insert({id:"vapid",public_key:publicKey,private_key:privateKey});
  if(result.error&&result.error.code!=="23505")throw Error("Chiavi non disponibili");
  return read();
}
export async function register(client,account,origin,input){
  if(input.type==="key")return reply({key:(await keys(client)).public_key});
  const sub=input.subscription;
  if(!validSubscription(sub))return reply({error:"Dispositivo non supportato."},400);
  const id=stamp(sub.endpoint), devices=()=>client.from("tp_preview_devices");
  if(input.type==="off"){
    check(await devices().delete().eq("id",id).eq("account",account).eq("origin",origin));
    return reply({ok:true});
  }
  if(input.type!=="on")return reply({error:"Richiesta non valida."},400);
  const endpoint=JSON.stringify({endpoint:sub.endpoint,keys:{auth:sub.keys.auth,p256dh:sub.keys.p256dh}});
  const existing=check(await devices().select("id,account,origin").eq("id",id).maybeSingle());
  if(existing&&(existing.account!==account||existing.origin!==origin))return reply({error:"Disattiva prima gli avvisi del profilo precedente."},409);
  if(!existing){
    const {count,error}=await devices().select("id",{count:"exact",head:true}).eq("account",account);
    if(error||count>=10)return reply({error:"Limite dispositivi raggiunto."},409);
    check(await devices().insert({id,account,origin,endpoint}));
  }else check(await devices().update({endpoint,failures:0}).eq("account",account).eq("id",id));
  return reply({ok:true});
}
export function batch(device,items,now){
  const seen=new Set(device.seen);
  const fresh=items.filter(n=>!n.read&&!seen.has(stamp(n.id))&&Date.parse(n.at)>Date.parse(device.created_at)&&
    Date.parse(n.at)<=Date.parse(now)&&Date.parse(now)-Date.parse(n.at)<86400000);
  if(!fresh.length)return null;
  const first=fresh[0];
  return {seen:[...fresh.map(i=>stamp(i.id)),...seen].slice(0,250),payload:{
    tag:"tp-"+stamp(first.id).slice(0,24),body:fresh.every(i=>i.category==="lastminute")?"Nuovi orari Last Minute nella tua zona.":fresh.every(i=>i.category==="games")?"Ci sono partite aperte nella tua zona.":
      fresh.length===1?"Hai un aggiornamento su Tap&Play.":fresh.length+" nuovi avvisi su Tap&Play.",
    url:"/gioca/area?"+new URLSearchParams({center:first.centerId,vista:first.tab})
  }};
}
export async function dispatch({client,origin,store,transport,credentials,ctx=context()}){
  const table=()=>client.from("tp_preview_devices");
  const devices=check(await table().select("*").eq("origin",origin).lte("lease_until",ctx.now).order("lease_until").limit(80));
  if(!devices.length)return;
  const key=credentials||await keys(client);
  const webPush=transport||await service();
  const ttl=seconds=>new Date(Date.parse(ctx.now)+seconds*1000).toISOString();
  // One invocation can serve multiple browsers belonging to the same user.
  const cache=new Map(), people=new Map();
  const last=store.all();
  const snapshot={all:()=>last,load(id){if(!cache.has(id))cache.set(id,store.load(id));return cache.get(id)}};
  async function events(uid){
    const user={id:uid};
    const {prefs}=await readAlertPrefs(snapshot,user);
    return collectAlerts(snapshot,user,prefs,ctx,gamesView);
  }
  async function one(d){
    if(!people.has(d.account))people.set(d.account,events(d.account));
    const pending=batch(d,await people.get(d.account),ctx.now);
    const change=values=>table().update(values).eq("id",d.id).eq("account",d.account);
    if(!pending){
      check(await change({lease_until:ctx.now}).eq("lease_until",d.lease_until));
      return;
    }
    const subscription=JSON.parse(d.endpoint);
    if(!validSubscription(subscription))return;
    const lease=ttl(60);
    if(!check(await change({lease_until:lease}).eq("lease_until",d.lease_until).select("id")).length)return;
    try{
      await webPush.sendNotification(subscription,JSON.stringify(pending.payload),{
        TTL:3600,timeout:6000,urgency:"normal",topic:pending.payload.tag,
        vapidDetails:{subject:"mailto:info@asdcomunnuovo.it",publicKey:key.public_key,privateKey:key.private_key}
      });
      check(await change({seen:pending.seen,failures:0,lease_until:ctx.now}).eq("lease_until",lease));
    }catch(error){
      if([404,410].includes(error.statusCode)){
        check(await table().delete().eq("id",d.id).eq("lease_until",lease));
      }else check(await change({failures:d.failures+1,lease_until:ttl(Math.min(3600,15*2**Math.min(d.failures,8)))}).eq("lease_until",lease));
    }
  }
  for(let i=0;i<devices.length;i+=8)await Promise.all(devices.slice(i,i+8).map(one));
}
