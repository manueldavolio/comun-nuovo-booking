import {managementMailbox} from "./management-mailbox.mjs";
import {createHmac,randomInt,randomUUID,timingSafeEqual} from "node:crypto";

// The caller must pass the same access token already validated by Auth.getUser,
// or just issued by Auth itself. Neither the UI nor user_metadata supplies claims.
export function sessionClaims(token,user){
  try{
    const claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));
    return claims.sub===user.id&&uuid(claims.session_id)?claims:{};
  }catch{return {}}
}
const uuid=v=>typeof v==="string"&&/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v);
const proofName="__Host-tp_mfa";
const mailName="__Host-tp_code";
const read=(req,name)=>req.cookies.get(name)?.value;
const json=(value,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
const fail=(error,status=400)=>json({error},status);
const unavailable=()=>fail("Verifica temporaneamente indisponibile. Riprova tra poco.",503);
const mailExpired=()=>fail("Codice email errato o scaduto. Verifica l’ultima email ricevuta.");
const key=env=>{
  const secret=env.TAP_MFA_SECRET;
  if(typeof secret!=="string"||secret.length<32)throw Error("Verifica non configurata");
  return secret;
};
function sign(env,value){
  return createHmac("sha256",key(env)).update("tap-session-v1:").update(value).digest("base64url");
}
const cookie=(response,name,value,ttl)=>{
  response.headers.append("Set-Cookie",name+"="+value+"; Max-Age="+ttl+"; Secure; HttpOnly; SameSite=Strict; Path=/");
  return response;
};
export function resetFactor(response){
  cookie(response,mailName,"",0);
  return cookie(response,proofName,"",0);
}
// Both short-lived proofs are bound to an Auth session and never include the
// email, TOTP secret or code. An email challenge cannot change a password.
function seal(response,env,ctx,kind,ttl,factor="",code=""){
  const expires=Date.now()+ttl*1000;
  const body=Buffer.from(JSON.stringify({kind,factor,expires})).toString("base64url");
  const sig=sign(env,JSON.stringify([ctx.user.id,ctx.claims.session_id,body,code]));
  if(kind!=="code")cookie(response,mailName,"",0);
  return cookie(response,kind==="code"?mailName:proofName,body+"."+sig,ttl);
}
function unseal(value,env,ctx,code=""){
  if(typeof value!=="string"||value.length>600)return null;
  const [body,sig,other]=value.split(".");
  if(!body||other!==undefined||!/^[A-Za-z0-9_-]{43}$/.test(sig||""))return null;
  const expected=sign(env,JSON.stringify([ctx.user.id,ctx.claims.session_id,body,code]));
  if(!timingSafeEqual(Buffer.from(expected),Buffer.from(sig)))return null;
  try{
    const proof=JSON.parse(Buffer.from(body,"base64url").toString());
    return proof.expires>Date.now()?proof:null;
  }catch{return null}
}
function validTOTP(user){
  return user?.factors?.filter(f=>f.factor_type==="totp"&&f.status==="verified"&&uuid(f.id))||[];
}
const protectedRole=p=>p.role==="admin"||(p.managed&&!p.operatorOnly);
function image(value){
  if(typeof value!=="string"||value.length>300000)return "";
  const prefix="data:image/svg+xml;";
  if(!value.startsWith(prefix))return "";
  if(value.startsWith(prefix+"base64,"))return value;
  const raw=value.slice(value.indexOf(",")+1);
  try{
    const svg=raw.includes("<svg")?raw:decodeURIComponent(raw);
    if(!svg.includes("<svg"))return "";
    return prefix+"base64,"+Buffer.from(svg).toString("base64");
  }catch{return ""}
}

// Only the server can pin a factor. A verified factor does not become trusted
// merely because another client enrolled it. Recovery needs identity verification
// by the service operator and session revocation, never an email-only reset.
export function factorService({trusted,remember,send,env=process.env}){
  // Set TAP_MFA_REQUIRE_TOTP=1 to end the temporary email bridge after enrollment.
  const optional=()=>env.TAP_MFA_REQUIRE_TOTP!=="1";
  async function inspect(req,ctx,{security=false,forceSetup=false}={}){
    const {user,token,profile}=ctx;
    if(profile.desk)return {allow:!security};
    const factors=validTOTP(user);
    if(!protectedRole(profile)&&!factors.length&&!security)return {allow:true};
    ctx.claims=sessionClaims(token,user);
    if(!ctx.claims.session_id||!["aal1","aal2"].includes(ctx.claims.aal))throw Error("Sessione non verificata");
    const pin=await trusted(user.id);
    const bound=unseal(read(req,proofName),env,ctx);
    if(pin){
      if(!uuid(pin)||!factors.some(f=>f.id===pin))return {step:"recover"};
      if(ctx.claims.aal==="aal2"&&bound?.kind==="totp"&&bound.factor===pin)return {allow:true};
      return {step:"verify",pin};
    }
    const candidate=factors[0]?.id;
    const canDefer=optional()&&!candidate&&!security&&!forceSetup;
    if(canDefer&&bound?.kind==="mail")return {allow:true,temporary:true};
    return {step:"mail",canDefer,candidate};
  }
  function prompt(state){
    return {step:state.step,canDefer:!!state.canDefer,existing:!!state.candidate};
  }
  async function perform(req,ctx,params,services){
    if(ctx.profile.desk)return fail("Usa il tuo profilo personale.",403);
    const state=await inspect(req,ctx,{forceSetup:true});
    const {profile,user,token}=ctx;
    if(!state.step||state.step==="recover")return fail("Riapri l’accesso per verificare il profilo.",403);
    const {action,code}=params;
    const pending=unseal(read(req,proofName),env,ctx);
    const mailbox=()=>managementMailbox(user.id,profile.email,profile.role,env);
    if(action==="mfa.send"){
      if(state.step!=="mail")return fail("Usa l’app di autenticazione.",403);
      key(env);
      const otp=String(randomInt(10000000,100000000));
      const destination=mailbox();
      if(!await send(destination,otp))return fail("Invio non riuscito. Riprova tra poco o contatta la direzione.",503);
      return seal(json({mfa:{...prompt(state),step:"code",securityMailbox:destination!==profile.email,
        canDefer:optional()&&!state.candidate}}),env,ctx,"code",300,"",JSON.stringify([destination,otp]));
    }
    async function scoped(){
      const auth=services.auth();
      const refresh_token=ctx.session?.refresh_token||read(req,"__Host-tp_refresh");
      if(!refresh_token)throw Error("Riapri la sessione");
      const login=await auth.setSession({access_token:token,refresh_token});
      if(login.error||login.data?.user?.id!==user.id||login.data?.session?.access_token!==token)
        throw Error("Sessione non verificata");
      return auth;
    }
    if(action==="mfa.enroll"||action==="mfa.later"){
      if(state.step!=="mail"||typeof code!=="string"||!/^\d{8}$/.test(code)||
         unseal(read(req,mailName),env,ctx,JSON.stringify([mailbox(),code]))?.kind!=="code")return mailExpired();
      if(action==="mfa.later"){
        if(!optional()||state.candidate)return fail("Verifica l’accesso con l’app.",403);
        return seal(json({account:{...profile,mfaPending:true}}),env,ctx,"mail",12*3600);
      }
      if(state.candidate)
        return seal(json({mfa:{step:"verify"}}),env,ctx,"pending",600,state.candidate);
      const auth=await scoped();
      // An interrupted setup may leave an unverified, unused Tap&Play factor.
      // Do not touch verified devices or factors created by other applications.
      const list=await auth.mfa.listFactors();
      if(list.error||!list.data?.all||list.data.all.some(f=>f.status==="verified"))return unavailable();
      for(const f of list.data.all){
        if(f.factor_type==="totp"&&f.status==="unverified"&&f.friendly_name?.startsWith("TapPlay-")){
          const cleanup=await auth.mfa.unenroll({factorId:f.id});
          if(cleanup.error)return unavailable();
        }
      }
      const result=await auth.mfa.enroll({factorType:"totp",issuer:"TapPlay",friendlyName:"TapPlay-"+randomUUID().slice(0,8)});
      const factor=result.data;
      if(result.error||!uuid(factor?.id)||!factor.totp?.secret)return unavailable();
      const response=json({mfa:{step:"pair",qr:image(factor.totp.qr_code),secret:factor.totp.secret}});
      return seal(response,env,ctx,"pending",600,factor.id);
    }
    if(action!=="mfa.verify"||typeof code!=="string"||!/^\d{6}$/.test(code))
      return fail("Inserisci le sei cifre mostrate nell’app.");
    const id=state.pin||(pending?.kind==="pending"?pending.factor:null);
    if(!uuid(id))return fail("Abbinamento scaduto. Torna all’accesso e richiedi un nuovo codice.",403);
    const auth=await scoped();
    const verified=await auth.mfa.challengeAndVerify({factorId:id,code});
    if(verified.error)return fail("Codice dell’app non valido. Attendi il prossimo codice e riprova.");
    const current=await auth.getSession();
    const session=current.data?.session;
    if(current.error||!session?.access_token||!session.refresh_token)return unavailable();
    const check=await services.getUser(session.access_token);
    const fresh=check.data?.user;
    if(check.error||fresh?.id!==user.id||fresh?.email?.toLowerCase()!==profile.email||!validTOTP(fresh).some(f=>f.id===id))
      return unavailable();
    const claims=sessionClaims(session.access_token,fresh);
    if(!claims.session_id||claims.aal!=="aal2")return unavailable();
    const denied=await services.checkSession?.(req,fresh,session.access_token);
    if(denied)return denied;
    if(!state.pin)await remember(user.id,id);
    if(await trusted(user.id)!==id)return unavailable();
    ctx.session=session;
    ctx.claims=claims;
    ctx.user=fresh;
    ctx.token=session.access_token;
    return seal(json({account:profile}),env,ctx,"totp",30*86400,id);
  }
  // A password change for an enrolled account requires both the mailbox
  // proof already validated by Auth and the actual pinned authenticator.
  async function recover(auth,user,code){
    const pin=await trusted(user.id);
    const factors=validTOTP(user);
    if(!pin&&!factors.length)return {};
    const factorId=pin||factors[0].id;
    const rejected=()=>({denied:fail("Se l’app di autenticazione è configurata, inserisci anche il codice dell’app. Ricomincia con una nuova email di verifica.")});
    if(!factors.some(f=>f.id===factorId)||typeof code!=="string"||!/^\d{6}$/.test(code))return rejected();
    const verification=await auth.mfa.challengeAndVerify({factorId,code});
    if(verification.error)return rejected();
    const current=await auth.getSession();
    const session=current.data?.session;
    if(current.error||session?.user?.id!==user.id||sessionClaims(session.access_token,user).aal!=="aal2")return rejected();
    return {factorId};
  }
  async function finishRecovery(response,ctx,factorId){
    if(ctx.claims?.aal!=="aal2"||!validTOTP(ctx.user).some(f=>f.id===factorId))return unavailable();
    const pin=await trusted(ctx.user.id);
    if(!pin)await remember(ctx.user.id,factorId);
    if(await trusted(ctx.user.id)!==factorId)return unavailable();
    return seal(response,env,ctx,"totp",30*86400,factorId);
  }
  return {inspect,perform,prompt,recover,finishRecovery};
}
