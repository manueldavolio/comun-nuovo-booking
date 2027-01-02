import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {accessRequest,areaRequest} from "../../lib/portale/access.mjs";
import {factorService} from "../../lib/portale/second-factor.mjs";

const origin="https://tapandplay.it";
function fixture({admin=true,manager=false,enrolled=false,forced=false}={}){
  const user={id:randomUUID(),email:"staff@example.invalid",email_confirmed_at:"2026-12-25T10:00:00Z",factors:[]};
  const verified={id:randomUUID(),factor_type:"totp",status:"verified"};
  const env={TAP_MFA_SECRET:randomUUID(),TAP_MFA_REQUIRE_TOTP:forced?"1":"0"};
  let pin=null,mail,destination,sessionId=randomUUID(),current,calls=0,passwordChanges=0;
  if(enrolled){user.factors=[verified];pin=verified.id}
  const token=(aal)=>"test."+Buffer.from(JSON.stringify({sub:user.id,session_id:sessionId,aal})).toString("base64url")+".stub";
  const issue=aal=>current={access_token:token(aal),refresh_token:randomUUID(),expires_in:3600,user};
  const signed=async()=>({data:{session:issue("aal1"),user}});
  const cookies={};
  const events=[];
  const auth={
    signInWithPassword:signed,verifyOtp:signed,
    updateUser:async()=>{passwordChanges++;return {data:{user}}},
    getSession:async()=>({data:{session:current}}),
    setSession:async pair=>{
      assert.equal(pair.access_token,current.access_token);
      assert.equal(pair.refresh_token,current.refresh_token);
      return {data:{session:current,user}};
    },
    mfa:{
      listFactors:async()=>({data:{all:user.factors}}),
      enroll:async()=>({data:{id:verified.id,totp:{qr_code:"data:image/svg+xml;utf-8,<svg></svg>",secret:"CODE-FOR-TESTS"}}}),
      challengeAndVerify:async({factorId,code})=>{
        if(factorId!==verified.id||code!=="023456")return {error:{}};
        user.factors=[verified];
        return {data:issue("aal2")};
      }
    }
  };
  const services={
    live:true,auth:()=>auth,
    describe:async account=>({...account,role:admin?"admin":"player",managed:admin||manager}),
    getUser:async value=>value===current?.access_token?{data:{user}}:{error:{status:401}},
    mfa:factorService({env,trusted:async()=>pin,remember:async(id,factor)=>{assert.equal(id,user.id);pin=factor},
      send:async(email,code)=>{destination=email;mail=code;return true}}),
    checkSession:async()=>null,audit:async(_,account,event,ok,details)=>events.push({event,ok,details}),
    endpoint:async()=>{calls++;return Response.json({ok:true})}
  };
  async function send(input,section){
    const req=new Request(origin+"/api/portale/"+(section||"accesso"),{method:"POST",
      headers:{origin,"content-type":"application/json","x-tap-profile":"tp-"+user.id},body:JSON.stringify(input)});
    req.cookies={get:k=>cookies[k]?{value:cookies[k]}:undefined};
    const res=section?await areaRequest(req,services,section):await accessRequest(req,services);
    const names=res.headers.getSetCookie().map(row=>row.split("=")[0]);
    assert.equal(new Set(names).size,names.length);
    for(const entry of res.headers.getSetCookie()){
      assert.match(entry,/Secure; HttpOnly; SameSite=(Strict|Lax); Path=\//);
      const [k,v]=entry.split(";")[0].split("=");
      cookies[k]=decodeURIComponent(v);
    }
    return {status:res.status,...await res.json()};
  }
  return {send,services,user,events,cookies,env,mail:()=>mail,destination:()=>destination,calls:()=>calls,pin:()=>pin,changes:()=>passwordChanges,
    login:()=>send({action:"login",email:user.email,password:"test-only"}),
    area:(section="area")=>send({type:"list",centerId:"comun-nuovo",action:{type:"book"}},section),
    newSession:()=>{sessionId=randomUUID();cookies["__Host-tp_access"]=issue("aal2").access_token}
  };
}
test("MFA · nessun accesso privilegiato prima dell'abbinamento, verifica effettiva e sessione aggiornata",async()=>{
  const t=fixture();
  assert.equal((await t.login()).mfa.step,"mail");
  for(const section of ["area","directory","support","push","security"])assert.equal((await t.area(section)).status,401);
  assert.equal(t.calls(),0);
  assert.equal((await t.send({action:"mfa.send"})).mfa.step,"code");
  assert.match(t.mail(),/^\d{8}$/);
  assert.ok(!JSON.stringify(t.cookies).includes(t.mail()));
  assert.equal((await t.send({action:"mfa.enroll",code:"00000000"})).status,400);
  const enrolled=await t.send({action:"mfa.enroll",code:t.mail()});
  assert.equal(enrolled.mfa.step,"pair");
  assert.match(enrolled.mfa.qr,/^data:image\/svg\+xml;base64/);
  assert.equal(t.pin(),null);
  assert.equal((await t.area()).status,401);
  assert.equal((await t.send({action:"mfa.verify",code:"000000"})).status,400);
  assert.equal(t.pin(),null);
  const before=t.cookies["__Host-tp_refresh"];
  const confirmed=await t.send({action:"mfa.verify",code:"023456"});
  assert.equal(confirmed.account.role,"admin");
  assert.equal(t.pin(),t.user.factors[0].id);
  assert.notEqual(before,t.cookies["__Host-tp_refresh"]);
  assert.equal((await t.area("security")).status,200);
  assert.equal((await t.area("area")).status,200);
  assert.ok(t.events.some(e=>e.event==="mfa.verify"&&e.ok===false));
  assert.ok(t.events.some(e=>e.event==="area.book"&&e.details.centerId==="comun-nuovo"));
  assert.ok(!JSON.stringify(t.events).includes(t.mail()));
  t.newSession();
  assert.equal((await t.area("security")).status,401);
});

test("Operatore · password e sessione valida aprono l’agenda senza inviare codici. La promozione richiede la verifica",async()=>{
  const t=fixture({admin:false,forced:true});
  t.services.describe=async p=>({...p,managed:true,operatorOnly:true,operatorCenter:"comun-nuovo"});
  assert.equal((await t.login()).account.operatorCenter,"comun-nuovo");
  assert.equal((await t.send({action:"session"})).account.operatorOnly,true);
  assert.equal((await t.area()).status,200);
  assert.equal(t.mail(),undefined);
  assert.equal((await t.area("security")).status,401);
  t.services.describe=async p=>({...p,managed:true});
  assert.equal((await t.send({action:"session",operatorOnly:true})).mfa.step,"mail");
  assert.equal((await t.area()).status,401);
  assert.equal(t.calls(),1);
});

test("Operatore · la scelta della pagina non disattiva l’app di autenticazione già abbinata",async()=>{
  const t=fixture({admin:false,enrolled:true});
  t.services.describe=async p=>({...p,managed:true,operatorOnly:true,operatorCenter:"comun-nuovo"});
  assert.equal((await t.login()).mfa.step,"verify");
  assert.equal((await t.area()).status,401);
  assert.equal((await t.send({action:"mfa.verify",code:"023456"})).account.operatorOnly,true);
  assert.equal((await t.send({action:"session"})).account.operatorCenter,"comun-nuovo");
  assert.equal((await t.area()).status,200);
  assert.equal(t.mail(),undefined);
});
test("MFA · accesso con OTP email temporaneo, mai disponibile dopo l’abbinamento e mai per la sezione Sicurezza",async()=>{
  const t=fixture();
  await t.login();
  await t.send({action:"mfa.send"});
  const result=await t.send({action:"mfa.later",code:t.mail()});
  assert.equal(result.account.mfaPending,true);
  assert.equal((await t.area()).status,200);
  assert.equal((await t.area("security")).status,401);
  assert.equal((await t.send({action:"session",setup:true})).mfa.step,"mail");
  t.env.TAP_MFA_REQUIRE_TOTP="1";
  assert.equal((await t.area()).status,401);
  await t.send({action:"mfa.send"});
  assert.equal((await t.send({action:"mfa.later",code:t.mail()})).status,403);
  const verified=fixture({enrolled:true});
  assert.equal((await verified.login()).mfa.step,"verify");
  assert.equal((await verified.send({action:"mfa.send"})).status,403);
  assert.equal((await verified.send({action:"mfa.later",code:t.mail()})).status,400);
  assert.equal((await verified.area()).status,401);
  await verified.send({action:"mfa.verify",code:"023456"});
  assert.equal((await verified.area("security")).status,200);
  verified.user.factors=[];
  assert.equal((await verified.send({action:"session"})).mfa.step,"recover");
  assert.equal((await verified.area()).status,401);
});
test("MFA · giocatori senza fattore invariati, gestori vincolati e controlli di revoca prioritari",async()=>{
  const a=fixture({admin:false});
  assert.equal((await a.login()).account.role,"player");
  assert.equal((await a.area()).status,200);
  assert.equal((await a.area("security")).status,401);
  const b=fixture({admin:false,manager:true,enrolled:true});
  assert.equal((await b.login()).mfa.step,"verify");
  assert.equal((await b.area("directory")).status,401);
  await b.send({action:"mfa.verify",code:"023456"});
  assert.equal((await b.area("directory")).status,200);
  assert.equal((await b.area("security")).status,401);
  b.services.checkSession=async()=>Response.json({error:"revocata"},{status:401});
  assert.equal((await b.area("directory")).status,401);
  assert.equal((await b.send({action:"session"})).status,401);
  b.services.beforeAccess=async()=>Response.json({error:"attendi"},{status:429});
  assert.equal((await b.send({action:"login"})).status,429);
});
test("MFA · recupero password con fattore abbinato richiede anche il codice dell’app",async()=>{
  const t=fixture({enrolled:true});
  const body={action:"confirm",code:"012345",password:"test-only",email:t.user.email};
  assert.equal((await t.send(body)).status,400);
  assert.equal(t.changes(),0);
  assert.equal((await t.send({...body,totp:"023456"})).account.role,"admin");
  assert.equal(t.changes(),1);
  assert.equal((await t.area("security")).status,200);
});

test("MFA · consegna riservata solo all'amministratore configurato e nessun dato esposto",async()=>{
  const t=fixture(),to="director@example.invalid";
  const config={uid:t.user.id,login:t.user.email,to};
  t.env.VERCEL_ENV="production";
  t.env.TAP_ADMIN_OTP_ROUTE=JSON.stringify(config);
  await t.login();
  const result=await t.send({action:"mfa.send",to:"other@example.invalid"});
  assert.equal(result.mfa.securityMailbox,true);
  assert.equal(t.destination(),to);
  assert.ok(!JSON.stringify([t.cookies,t.events,result]).includes(to));
  t.env.TAP_ADMIN_OTP_ROUTE=JSON.stringify({...config,to:"new@example.invalid"});
  assert.equal((await t.send({action:"mfa.enroll",code:t.mail()})).status,400);
  await t.send({action:"mfa.send"});
  assert.equal((await t.send({action:"mfa.enroll",code:t.mail()})).mfa.step,"pair");
  assert.equal((await t.send({action:"mfa.verify",code:"023456"})).account.email,t.user.email);
  assert.equal((await t.area("security")).status,200);
});
test("MFA · isolamento per ruolo, identità, indirizzo di accesso e ambiente",async()=>{
  for(const scope of ["manager","other","preview","login","malformed","default"]){
    const t=fixture({admin:scope!=="manager",manager:true});
    t.env.VERCEL_ENV=scope==="preview"?"preview":"production";
    if(scope!=="default")t.env.TAP_ADMIN_OTP_ROUTE=JSON.stringify({
      uid:scope==="other"?randomUUID():t.user.id,login:scope==="login"?"changed@example.invalid":t.user.email,
      to:scope==="malformed"?"a@example.invalid,b@example.invalid":"security@example.invalid"
    });
    await t.login();
    const res=await t.send({action:"mfa.send"});
    if(["malformed","login"].includes(scope)){
      assert.equal(res.status,503);assert.equal(t.destination(),undefined);
    }else{
      assert.equal(res.mfa.step,"code");assert.equal(t.destination(),t.user.email);
    }
  }
});
