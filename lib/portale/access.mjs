import {deskLogin} from "./venues.mjs";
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
async function loggedIn(user,session,services,req){
  const account=identity(user);
  if(!account||!session?.access_token||!session.refresh_token)return unauthorized();
  const response=setSession(json({account:await services.describe(account,true)}),session);
  cookie(response,"admin_auth","");
  cookie(response,deskCookie,"");
  await services.clearPush?.(req,response);
  return response;
}
async function resolve(req,services){
  const deskToken=read(req,deskCookie);
  if(deskToken)return {account:services.live?await services.desk.resolve(deskToken):null};
  const token=read(req,access);
  if(token){
    const {data,error}=await services.getUser(token);
    if(!error)return {account:identity(data?.user)};
    if(error.status>=500||!error.status)throw Error("Session service");
  }
  const key=read(req,refresh);
  if(!key)return {};
  const {data,error}=await services.auth().refreshSession({refresh_token:key});
  if(error?.status>=500)throw Error("Session service");
  if(error||!data?.session)return {};
  return {account:identity(data.user),session:data.session};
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
    if(action==="session"){
      const {account,session}=await resolve(req,services);
      const response=json({account:account?await services.describe(account,true):null});
      return session?setSession(response,session):response;
    }
    if(action==="logout"){
      const response=setSession(json({ok:true}),null);
      cookie(response,"admin_auth","");
      cookie(response,deskCookie,"");
      await services.clearPush?.(req,response);
      const current=read(req,deskCookie);
      if(current&&services.live){
        try{await services.desk.logout(current)}catch{/* Always clear this device's session cookies. */}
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
      if(!result)return error("Controlla i dati di accesso o chiedi alla direzione di attivare il profilo.",401);
      const response=setSession(json({account:result.account}),null);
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
      return sent?json({ok:true}):error("Non riesco a inviare il codice. Riprova tra un minuto.",503);
    }
    const auth=services.auth();
    if(action==="login"){
      const {data,error:err}=await auth.signInWithPassword({email,password});
      if(err||!data?.session)return error("Verifica email e password oppure recupera la password.",401);
      return await loggedIn(data.user,data.session,services,req);
    }
    if(password.length<8||password.length>72)return error("Scegli una password da 8 a 72 caratteri.");
    if(typeof code!=="string"||!/^\d{6,10}$/.test(code))return error("Controlla il codice ricevuto per email.");
    if(!limit("confirm:"+email,6,300))return wait();
    const verified=await auth.verifyOtp({email,token:code,type:"email"});
    const verifiedUser=identity(verified.data?.user);
    if(verified.error||!verifiedUser||verifiedUser.email!==email||!verified.data?.session)
      return error("Codice errato o scaduto. Verifica l’ultima email ricevuta.");
    const label=typeof name==="string"?name.trim().slice(0,70):"";
    const updated=await auth.updateUser({password,...(label?{data:{name:label}}:{})});
    if(updated.error||updated.data?.user?.id!==verified.data.user.id)
      return error("Password non aggiornata. Richiedi un nuovo codice e scegli una password diversa.");
    const current=await auth.getSession();
    return await loggedIn(updated.data.user,current.data?.session,services,req);
  }catch{return unavailable()}
}
export async function areaRequest(req,services,section="area"){
  if(!allowed(req))return error("Richiesta non consentita",403);
  try{
    const {account,session}=await resolve(req,services);
    // Bind the visible page to the server identity, including across tabs and sign-outs.
    if(!services.live||!account||req.headers.get("x-tap-profile")!==account.id)return unauthorized();
    const raw=await req.text();
    if(raw.length>160000)return error("Richiesta troppo grande",413);
    let input;
    try{input=JSON.parse(raw)}catch{return error("Richiesta non valida")}
    if(section==="support"&&input?.type==="create"&&!limit("support:"+account.id,6,900))return error("Attendi prima di aprire altre richieste.",429);
    if(section==="push"&&!limit("push:"+account.id+":"+(input?.type==="test"?"test":"other"),input?.type==="test"?3:60,300))
      return error("Attendi qualche minuto prima di riprovare.",429);
    const profile=await services.describe(account,false);
    const response=await services.endpoint(section,profile,input,req);
    return session?setSession(response,session):response;
  }catch{return unavailable()}
}
