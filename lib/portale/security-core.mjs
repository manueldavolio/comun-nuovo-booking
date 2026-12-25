import {createHmac} from "node:crypto";
import {sessionClaims} from "./second-factor.mjs";
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const iso=(t=Date.now())=>new Date(t).toISOString();
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const denied=()=>reply({login:true,error:"Accesso scaduto. Entra di nuovo."},401);
const unavailable=()=>reply({error:"Verifica temporaneamente indisponibile."},503);
const checked=({data,error})=>{if(error)throw Error("Registro non disponibile");return data};
const deviceOf=req=>{
  const ua=req.headers.get("user-agent")||"";
  const os=/Android/i.test(ua)?"Android":/iPhone|iPad/i.test(ua)?"iOS":/Macintosh/.test(ua)?"Mac":/Windows/.test(ua)?"Windows":/Linux/.test(ua)?"Linux":"Dispositivo";
  const app=/Edg[\/A]/.test(ua)?"Edge":/Firefox|FxiOS/.test(ua)?"Firefox":/Chrome|CriOS/.test(ua)?"Chrome":/Safari/.test(ua)?"Safari":"Browser";
  return os+" · "+app;
};
const limits=new Map(Object.entries({
 login:[20,8],send:[6,3],confirm:[12,6],"mfa.send":[4,0],"mfa.enroll":[8,0],"mfa.later":[8,0],"mfa.verify":[8,0],
 "legacy.send":[8,24],"legacy.verify":[8,24]
}));
export function protection(db,{env=process.env,notify=async()=>false}={}){
  const sessions=()=>db.from("tp_live_sessions"),alerts=()=>db.from("tp_security_alerts");
  const ip=req=>req.headers.get("x-real-ip")||req.headers.get("x-vercel-forwarded-for")?.split(",")[0]||"unknown";
  const hash=s=>{
    if(!env.TAP_SECURITY_SECRET||env.TAP_SECURITY_SECRET.length<32)throw Error("Configurazione mancante");
    return createHmac("sha256",env.TAP_SECURITY_SECRET).update(s).digest("hex");
  };
  const count=async s=>checked(await db.rpc("tp_security_count",{p_label:hash(s),p_seconds:300}));
  async function deliver(id){
    const row=checked(await alerts().update({lease_until:iso(Date.now()+90000)})
      .eq("id",id).is("delivered_at",null).lte("lease_until",iso()).select("id,category").maybeSingle());
    if(!row)return;
    try{
      if(await notify(row))checked(await alerts().update({delivered_at:iso()}).eq("id",id));
    }catch{console.warn("Avviso sicurezza in attesa")}
  }
  async function raise(category,group="global"){
    const window=category==="backup"?3600000:category==="privileged"?60000:900000;
    const bucket=hash(category+"|"+group+"|"+Math.floor(Date.now()/window));
    const {data,error}=await alerts().insert({category,bucket}).select("id").single();
    if(error?.code==="23505")return;
    if(error)throw Error("Avviso non registrato");
    await deliver(data.id);
  }
  async function retry(){
    const b=checked(await db.from("tp_backup_health").select("*").maybeSingle());
    if(!b?.integrity_ok||Date.parse(b.verified_at)<Date.now()-15*60000||Date.parse(b.captured_at)<Date.now()-26*3600000)
      await raise("backup","internal");
    const rows=checked(await alerts().select("id").is("delivered_at",null).is("read_at",null)
      .gt("created_at",iso(Date.now()-30*60000)).lte("lease_until",iso()).limit(8));
    for(const row of rows)await deliver(row.id);
  }
  async function beforeAccess(req,params){
    const action=params?.action,rule=limits.get(action);
    if(!rule)return null;
    try{
      const group=action==="mfa.later"?"mfa.enroll":action;
      const n=await count(group+":ip:"+ip(req));
      let m=0;
      if(rule[1]&&n<=rule[0]){
        const address=action.startsWith("legacy.")?"legacy":typeof params.email==="string"?params.email.trim().toLowerCase().slice(0,254):"";
        if(address)m=await count(group+":id:"+address);
      }
      if(n>rule[0]||m>rule[1]){
        if(n===rule[0]+1||m===rule[1]+1)await raise("throttle");
        const r=reply({error:"Troppi tentativi. Attendi cinque minuti."},429);
        r.headers.set("Retry-After","300");return r;
      }
      return null;
    }catch{return unavailable()}
  }
  async function checkSession(req,user,token){
    const sid=sessionClaims(token,user)?.session_id;
    if(!uuid(sid)||!uuid(user?.id))return denied();
    try{
      const ok=checked(await db.rpc("tp_session_touch",{p_sid:sid,p_user:user.id,p_device:deviceOf(req)}));
      return ok===true?null:denied();
    }catch{return unavailable()}
  }
  async function openLegacy(req,sid){
    if(!uuid(sid))return false;
    const r=await sessions().insert({sid,kind:"legacy",device:deviceOf(req),expires_at:iso(Date.now()+4*3600000)});
    return !r.error;
  }
  async function revokeLegacy(sid){
    if(!uuid(sid))return false;
    const r=await sessions().update({revoked_at:iso()}).eq("sid",sid).eq("kind","legacy").is("revoked_at",null);
    return !r.error;
  }
  async function audit(req,account,event,success,meta={}){
    const {sessionId,centerId}=meta;
    if(success&&event==="logout"&&uuid(sessionId))
      checked(await sessions().update({revoked_at:iso()}).eq("sid",sessionId).eq("kind","portal").is("revoked_at",null));
    const actor=account?.desk?"desk":account?.id==="legacy"?"legacy":uuid(account?.id?.slice(3))?account.id:"guest";
    if(!/^[a-zA-Z.]{1,48}$/.test(event))return;
    checked(await db.from("tp_security_events").insert({actor,event,success:!!success,device:deviceOf(req),centre:centerId||null}));
    if(!success&&["login","confirm","mfa.verify","mfa.enroll","mfa.later","legacy.login"].includes(event)){
      const failed=await count("failed:"+ip(req));
      if(failed===5)await raise("attempts");
    }
    if(success&&(event==="legacy.login"||(["login","confirm"].includes(event)&&(account?.role==="admin"||account?.managed&&!account?.operatorOnly))))
      await raise("privileged",actor);
    if(success&&["security.revoke","security.revokeOthers","directory.desk.rotate","directory.operator.remove","directory.desk.disable"].includes(event))
      await raise("revocation",actor);
  }
  async function overview(current){
    const now=iso();
    const [active,desks,events,warnings,health,runs,devices]=await Promise.all([
      sessions().select("sid,user_id,device,created_at,last_seen,kind").is("revoked_at",null).gt("expires_at",now).order("last_seen",{ascending:false}).limit(300),
      db.from("tp_operator_sessions").select("public_id,last_active_at,started_at").gt("last_active_at",iso(Date.now()-300000)).gt("expires_at",now),
      db.from("tp_security_events").select("*").order("created_at",{ascending:false}).limit(150),
      alerts().select("id,created_at,category,read_at").order("created_at",{ascending:false}).limit(100),
      db.from("tp_backup_health").select("*").maybeSingle(),
      db.from("tp_backup_runs").select("day,completed_at,status,bookings").order("day",{ascending:false}).limit(15),
      db.from("tp_push_devices").select("id",{head:true,count:"exact"}).gt("expires_at",now)
    ]);
    const live=checked(active),log=checked(events),b=checked(health),backups=checked(runs);
    checked(devices);
    const uids=[...new Set([...live.map(r=>r.user_id),...log.map(r=>r.actor.slice(3))].filter(uuid))];
    const people=new Map();
    for(let i=0;i<uids.length;i+=75){
      const page=checked(await db.from("tp_portal_accounts").select("user_id,name,role").in("user_id",uids.slice(i,i+75)));
      for(const row of page)people.set(row.user_id,row);
    }
    const label=a=>a==="desk"?"Bar Comun Nuovo":a==="legacy"?"Gestore storico":a==="guest"?"Accesso esterno":
      (people.get(a.slice(3))?.name||"Utente")+" · "+a.slice(-6);
    const external=backups.find(r=>r.status==="verified");
    return reply({
      sessions:[...live.map(r=>({id:r.sid,actor:label(r.user_id?"tp-"+r.user_id:"legacy"),role:r.kind==="legacy"?"legacy":people.get(r.user_id)?.role,
        device:r.device,lastSeen:r.last_seen,createdAt:r.created_at,current:r.sid===current})),
        ...checked(desks).map(r=>({id:r.public_id,actor:label("desk"),role:"operator",device:"Postazione bar",lastSeen:r.last_active_at,createdAt:r.started_at,current:false}))],
      alerts:checked(warnings).map(r=>({id:r.id,at:r.created_at,kind:r.category,read:!!r.read_at})),
      events:log.map(r=>({id:r.id,at:r.created_at,event:r.event,actor:label(r.actor),success:r.success,device:r.device,center:r.centre})),
      backup:{internalAt:b?.captured_at||null,internalOk:!!b?.integrity_ok&&Date.parse(b.verified_at)>Date.now()-15*60000&&Date.parse(b.captured_at)>Date.now()-26*3600000,
        bookings:b?.bookings,externalAt:external?.completed_at||null,externalStatus:backups[0]?.day&&backups[0].day<iso(Date.now()-86400000).slice(0,10)?"failed":backups[0]?.status||"waiting",externalBookings:external?.bookings},
      pushCount:devices.count
    });
  }
  async function securityEndpoint(profile,input,req,ctx){
    const current=ctx?.claims?.session_id;
    if(profile?.role!=="admin"||profile.desk||!uuid(current)||ctx.claims.aal!=="aal2"||profile.id!=="tp-"+ctx.user?.id)
      return reply({error:"Accesso riservato."},403);
    const {type,id}=input||{};
    if(type==="overview")return overview(current);
    if(type==="revokeOthers"){
      checked(await sessions().update({revoked_at:iso()}).eq("user_id",ctx.user.id).neq("sid",current).is("revoked_at",null));
      return reply({ok:true});
    }
    if(!uuid(id)||id===current)return reply({error:"Seleziona un’altra sessione."},400);
    if(type==="dismiss"){
      checked(await alerts().update({read_at:iso()}).eq("id",id).is("read_at",null));
      return reply({ok:true});
    }
    if(type==="revoke"){
      const rows=checked(await sessions().update({revoked_at:iso()}).eq("sid",id).is("revoked_at",null).select("sid"));
      if(!rows.length)checked(await db.from("tp_operator_sessions").delete().eq("public_id",id));
      return reply({ok:true});
    }
    return reply({error:"Operazione non consentita."},400);
  }
  return {beforeAccess,checkSession,openLegacy,revokeLegacy,audit,securityEndpoint,raise,retry};
}
