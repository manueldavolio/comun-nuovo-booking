import {resetFactor,sessionClaims} from "./second-factor.mjs";
import {deskLogin,venueId} from "./venues.mjs";
const deskCookie="__Host-tp_desk";
// I cookie appartengono solo a Tap&Play. Ruolo e ID non provengono dal modulo.
const access="__Host-tp_access", refresh="__Host-tp_refresh";
const read=(req,key)=>req.cookies.get(key)?.value;
const json=(value,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
const error=(message,status=400)=>json({error:message},status);
const unavailable=()=>error("Accesso temporaneamente non disponibile. Riprova tra poco.",503);
const unauthorized=()=>json({login:true,error:"Accedi per continuare."},401);
const cookie=(r,key,value,age=0)=>{
  r.headers.append("Set-Cookie",key+"="+encodeURIComponent(value)+"; Max-Age="+age+"; Secure; HttpOnly; SameSite=Lax; Path=/");
};
function setSession(response,session){
  cookie(response,access,session?.access_token||"",session?Math.max(1,session.expires_in-30):0);
  cookie(response,refresh,session?.refresh_token||"",session?30*86400:0);
  return response;
}
function identity(user){
  if(!user?.email_confirmed_at||user.is_anonymous||!user.email||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(user.id))return null;
  if(user.email.trim().toLowerCase()===deskLogin)return null;
  const name=user.user_metadata?.name;
  return {id:"tp-"+user.id,name:(typeof name==="string"?name.trim():"").slice(0,70),email:user.email.toLowerCase(),role:"player"};
}
async function record(services,req,ctx,event,ok,centerId){
  if(!services.live||!services.audit)return;
  const sessionId=ctx?.claims?.session_id||sessionClaims(ctx?.token,ctx?.user)?.session_id;
  try{
    await services.audit(req,ctx?.profile||ctx?.account||null,event,ok,{sessionId,centerId:venueId(centerId)?centerId:undefined});
  }catch{console.warn("Registro accessi da verificare")}
}
async function inspect(req,services,ctx,include,opts={}){
  if(ctx.user&&services.live){
    const denied=await services.checkSession?.(req,ctx.user,ctx.token);
    if(denied)return {denied};
  }
  ctx.profile=await services.describe(ctx.account,include);
  if(!services.mfa)return {allow:!opts.security};
  return services.mfa.inspect(req,ctx,opts);
}
function profileResult(ctx,state,services){
  if(state.denied)return state.denied;
  if(!state.allow)return state.step?json({mfa:services.mfa.prompt(state)}):unauthorized();
  return json({account:state.temporary?{...ctx.profile,mfaPending:true}:ctx.profile});
}
async function loggedIn(user,session,services,req,event="login",recovered){
  const account=identity(user);
  if(!account||!session?.access_token||!session.refresh_token)return unauthorized();
  const ctx={user,session,account,token:session.access_token};
  const state=await inspect(req,services,ctx,true);
  if(state.denied)return state.denied;
  let response=recovered?json({account:ctx.profile}):resetFactor(profileResult(ctx,state,services));
  if(recovered){
    response=await services.mfa.finishRecovery(response,ctx,recovered);
    if(!response.ok)return response;
  }
  setSession(response,session);
  cookie(response,"admin_auth","");
  cookie(response,deskCookie,"");
  await services.clearPush?.(req,response);
  await record(services,req,ctx,(state.allow||recovered)?event:"mfa.required",true);
  return response;
}
async function resolve(req,services){
  const deskToken=read(req,deskCookie);
  if(deskToken)return {account:services.live?await services.desk.resolve(deskToken,req.headers.get("x-tap-active")==="1"&&req.headers.get("x-tap-profile")?.startsWith("desk-")):null};
  const token=read(req,access);
  if(token){
    const {data,error}=await services.getUser(token);
    if(!error)return {account:identity(data?.user),user:data?.user,token};
    if(error.status>=500||!error.status)throw Error("Session service");
  }
  const key=read(req,refresh);
  if(!key)return {};
  const {data,error}=await services.auth().refreshSession({refresh_token:key});
  if(error?.status>=500)throw Error("Session service");
  if(error||!data?.session)return {};
  return {account:identity(data.user),session:data.session,user:data.user,token:data.session.access_token};
}
function allowed(req){
  return req.method==="POST" && new URL(req.url).origin==="https://tapandplay.it" &&
    req.headers.get("origin")==="https://tapandplay.it" && req.headers.get("sec-fetch-site")!=="cross-site" &&
    req.headers.get("content-type")?.split(";")[0].trim()==="application/json";
}
// Local burst protection in addition to the provider's limits. No credentials in keys or logs.
const attempts=new Map();
function limit(key,count,seconds){
  const now=Date.now();
  if(attempts.size>2000)for(const [id,item] of attempts)if(item.until<=now)attempts.delete(id);
  if(attempts.size>6000)return false;
  let item=attempts.get(key);
  if(!item||item.until<=now){
    item={until:now+seconds*1000,hits:0};attempts.set(key,item);
  }
  return ++item.hits<=count;
}
export async function accessRequest(req,services){
  if(!allowed(req))return error("Richiesta non consentita",403);
  try{
    const raw=await req.text();
    if(raw.length>4096)return error("Richiesta troppo grande",413);
    let params;
    try{params=JSON.parse(raw)}catch{return error("Richiesta non valida")}
    const {action,email:input,password,code,name}=params||{};
    if(services.live){
      const guard=await services.beforeAccess?.(req,params);
      if(guard)return guard;
    }
    if(action==="session"){
      const ctx=await resolve(req,services);
      if(!ctx.account)return json({account:null});
      const state=await inspect(req,services,ctx,true,{forceSetup:params.setup===true});
      const response=profileResult(ctx,state,services);
      return !state.denied&&ctx.session?setSession(response,ctx.session):response;
    }
    if(["mfa.send","mfa.later","mfa.enroll","mfa.verify"].includes(action)){
      if(!services.live||!services.mfa)return unauthorized();
      const ctx=await resolve(req,services);
      if(!ctx.account||ctx.account.desk||!ctx.user)return unauthorized();
      const denied=await services.checkSession?.(req,ctx.user,ctx.token);
      if(denied)return denied;
      const bucket=action==="mfa.send"?"send":"verify";
      if(!limit("mfa:"+bucket+":"+ctx.account.id,bucket==="send"?3:8,300))
        return error("Troppi tentativi. Riprova tra cinque minuti.",429);
      ctx.profile=await services.describe(ctx.account,true);
      const response=await services.mfa.perform(req,ctx,params,services);
      await record(services,req,ctx,action,response.ok);
      if(response.ok&&["mfa.verify","mfa.later"].includes(action))await record(services,req,ctx,"login",true);
      return ctx.session?setSession(response,ctx.session):response;
    }
    if(action==="logout"){
      if(services.live&&services.audit){
        try{
          const token=read(req,access);
          const user=token?(await services.getUser(token)).data?.user:null;
          if(identity(user))await record(services,req,{user,account:identity(user),token},"logout",true);
        }catch{/* Clear cookies even when the session was already revoked. */}
      }
      const response=setSession(resetFactor(json({ok:true})),null);
      cookie(response,"admin_auth","");
      cookie(response,deskCookie,"");
      await services.clearPush?.(req,response);
      const current=read(req,deskCookie);
      if(current&&services.live){
        try{const who=await services.desk.resolve(current);await services.desk.logout(current);if(who)await record(services,req,{account:who},"logout",true)}catch{/* Always clear this device's session cookies. */}
      }
      const key=read(req,refresh);
      if(key){
        try{
          const auth=services.auth();
          const result=await auth.refreshSession({refresh_token:key});
          if(result.data?.session)await auth.signOut({scope:"local"});
        }catch{/* Clear local cookies even if the session has already been revoked. */}
      }
      return response;
    }
    if(!["login","send","confirm"].includes(action))return error("Operazione non valida");
    if(!services.live)return error("Accedi dal portale ufficiale Tap&Play.",403);
    const ip=(req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")||"unknown").split(",")[0];
    const wait=()=>error("Troppi tentativi. Attendi qualche minuto prima di riprovare.",429);
    if(!limit(action+":"+ip,action==="send"?6:20,300))return wait();
    if(action!=="send"&&(!password||typeof password!=="string"||password.length>256))return error("Controlla la password.");
    const email=typeof input==="string"?input.toLowerCase().trim():"";
    if(email.length>254||!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email))return error("Controlla l’indirizzo email.");
    if(email===deskLogin){
      if(action!=="login")return error("La password del bar viene gestita da Direzione.");
      const result=await services.desk.login(password);
      await record(services,req,{account:result?.account},"login",!!result);
      if(!result)return error("Controlla i dati di accesso o chiedi alla direzione di attivare il profilo.",401);
      const response=setSession(resetFactor(json({account:result.account})),null);
      cookie(response,"admin_auth","");
      cookie(response,deskCookie,result.token,12*3600);
      await services.clearPush?.(req,response);
      return response;
    }
    if(action==="send"){
      if(!limit("send:"+email,1,60))return wait();
      // Both first sign-up and password recovery require a single-use proof from the mailbox.
      // No password is chosen until the recipient has provided that proof.
      const sent=await services.sendCode(email);
      await record(services,req,null,"send",!!sent);
      return sent?json({ok:true}):error("Non riesco a inviare il codice. Riprova tra un minuto.",503);
    }
    const auth=services.auth();
    if(action==="login"){
      const {data,error:err}=await auth.signInWithPassword({email,password});
      if(err||!data?.session){
        await record(services,req,null,"login",false);
        return error("Verifica email e password oppure recupera la password.",401);
      }
      return await loggedIn(data.user,data.session,services,req);
    }
    if(password.length<8||password.length>72)return error("Scegli una password da 8 a 72 caratteri.");
    if(typeof code!=="string"||!/^\d{6,10}$/.test(code))return error("Controlla il codice ricevuto per email.");
    if(!limit("confirm:"+email,6,300))return wait();
    // Check once at submission before the one-time email code is consumed.
    if(services.newPasswordStatus){
      const status=await services.newPasswordStatus(password);
      if(status==="listed")return error("Questa password è già comparsa in una violazione di dati. Scegline una diversa e unica.");
      if(status!=="safe"&&status!=="provider")return error("Controllo della nuova password non disponibile. Riprova tra poco con lo stesso codice, se ancora valido.",503);
    }
    const verified=await auth.verifyOtp({email,token:code,type:"email"});
    const verifiedUser=identity(verified.data?.user);
    if(verified.error||!verifiedUser||verifiedUser.email!==email||!verified.data?.session){
      await record(services,req,null,"confirm",false);
      return error("Codice errato o scaduto. Verifica l’ultima email ricevuta.");
    }
    const recovery=await services.mfa?.recover(auth,verified.data.user,params.totp);
    if(recovery?.denied){
      await record(services,req,{account:verifiedUser},"mfa.verify",false);
      return recovery.denied;
    }
    const label=typeof name==="string"?name.trim().slice(0,70):"";
    const updated=await auth.updateUser({password,...(label?{data:{name:label}}:{})});
    if(updated.error?.code==="weak_password")
      return error("Password debole o già compromessa. Richiedi un nuovo codice e scegli una password diversa.");
    if(updated.error||updated.data?.user?.id!==verified.data.user.id)
      return error("Password non aggiornata. Richiedi un nuovo codice e scegli una password diversa.");
    const current=await auth.getSession();
    return await loggedIn(updated.data.user,current.data?.session,services,req,"confirm",recovery?.factorId);
  }catch{return unavailable()}
}
// Do not write a row for each 30-second refresh of an already open agenda.
// Short-lived, per-instance suppression applies only to identical successful reads.
const recentReads=new Map();
function duplicateRead(ctx,section,input,ok){
  const type=input?.action?.type;
  if(!ok||section!=="area"||!["get","day"].includes(type))return false;
  const sid=ctx.claims?.session_id||sessionClaims(ctx.token,ctx.user)?.session_id;
  if(!sid||!venueId(input.centerId))return false;
  const date=type==="day"&&/^\d{4}-\d{2}-\d{2}$/.test(input.action.date)?input.action.date:"";
  const key=[sid,input.centerId,type,input.workspace==="manage"?"manage":"other",date].join("/");
  const now=Date.now();
  if(recentReads.get(key)>now)return true;
  if(recentReads.size>2000)recentReads.clear();
  recentReads.set(key,now+5*60*1000);
  return false;
}
const auditActions=new Set([
  "entrance","entrance.reveal",
  "list","apply","approved","rejected","suspended","commission","calendar","resubmit",
  "operator.add","operator.remove","operator.accept","operator.decline","desk.rotate","desk.disable",
  "day","get","view","load","init","book","move","pay","cancel","delete","restore","noShow",
  "cancellationPolicy","profile","settings","branding","schedule","bookingApply","bookingPreview",
  "importApply","importPreview","export","on","off","test","create","review","withdraw","resolved",
  "contact","prepare","refuse","confirmErasure","revoke","revokeAll","signOut","revokeOthers","alert","dismiss","overview","read","download"
]);
export async function areaRequest(req,services,section="area"){
  if(!allowed(req))return error("Richiesta non consentita",403);
  try{
    const ctx=await resolve(req,services);
    const {account,session}=ctx;
    // Bind the visible page to the server identity, including across tabs and sign-outs.
    if(!services.live||!account||req.headers.get("x-tap-profile")!==account.id)return unauthorized();
    const raw=await req.text();
    if(raw.length>160000)return error("Richiesta troppo grande",413);
    let input;
    try{input=JSON.parse(raw)}catch{return error("Richiesta non valida")}
    if(section==="area"&&input?.workspace==="services"){
      if(raw.length>6000)return error("Richiesta troppo grande.",413);
      const readOnly=["services.view","services.list"].includes(input.action?.type);
      if(!limit("services:"+account.id+":"+readOnly,readOnly?100:40,60))
        return error("Attendi un minuto prima di continuare.",429);
    }
    if(section==="club"){
      if(raw.length>6000||typeof input?.type!=="string")return error("Controlla la richiesta.",400);
      if(!limit("club:"+account.id,60,60)||input.type!=="club.view"&&!limit("club-write:"+account.id,20,60))
        return error("Attendi un minuto prima di continuare.",429);
    }
    if(section==="directory"&&["demand.signal","demand.choices"].includes(input?.type)&&
      (raw.length>1500||!limit(input.type+":"+account.id,input.type==="demand.signal"?5:25,600)))
      return error("Attendi qualche minuto prima di segnalare altre fasce.",429);
    if(section==="support"&&input?.type==="create"&&!limit("support:"+account.id,6,900))return error("Attendi prima di aprire altre richieste.",429);
    if(section==="push"&&!limit("push:"+account.id+":"+(input?.type==="test"?"test":"other"),input?.type==="test"?3:60,300))
      return error("Attendi qualche minuto prima di riprovare.",429);
    const state=await inspect(req,services,ctx,false,{security:section==="security"});
    if(state.denied)return state.denied;
    if(!state.allow||section==="security"&&(ctx.profile.role!=="admin"||ctx.claims?.aal!=="aal2")){
      const response=json({login:true,mfa:!!state.step,error:"Verifica l’accesso dalla pagina Accedi."},401);
      return session?setSession(response,session):response;
    }
    const response=await services.endpoint(section,ctx.profile,input,req,ctx);
    const action=section==="area"?input?.action?.type:input?.type;
    // Keep request bodies, arbitrary user text, codes and tokens out of audit logs.
    if(!["alerts.get","alerts.read","tick","quote","key","slots","games.list"].includes(action)&&!duplicateRead(ctx,section,input,response.ok)){
      const op=section==="club"&&/^(club|stasera|league|studio)\.(view|enter|export|erase|event|claim|reward|attend|redeem|stop|open|join|create|ballot|accept|invite|qualify|report|search|offer|withdraw|automatic|disable|prefs|vote|result)$/.test(action)?action:auditActions.has(action)?action:"request";
      await record(services,req,ctx,section+"."+op,response.ok,input?.centerId||input?.id);
    }
    return session?setSession(response,session):response;
  }catch{return unavailable()}
}
