import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";

const require = createRequire(import.meta.url);
const {NextRequest}=require("next/server");
const origin="https://centro.example.invalid";
const request=(data,cookie="",path="login")=>new NextRequest(origin+"/api/admin/"+path,{
  method:"POST",headers:{origin,cookie,"Content-Type":"application/json"},body:JSON.stringify(data)
});

function setup(){
  const env = {
    TAP_SECURITY_SECRET:randomBytes(32).toString("hex"),
    ADMIN_PASSWORD:randomBytes(24).toString("hex"), SUPABASE_SERVICE_ROLE_KEY:randomBytes(32).toString("hex"),
    NEXT_PUBLIC_SUPABASE_URL:"https://database.example.invalid",RESEND_FROM_EMAIL:"Centro <noreply@example.invalid>",
    RESEND_API_KEY:"fake",NODE_ENV:"production",VERCEL_ENV:"production"
  };
  const state={records:new Map(),events:[],recipient:{email:"gestore@example.invalid",user_id:randomUUID()},mails:0,checks:0};
  const mocks={
    "@/lib/portale/security.mjs":{
      async beforeAccess(req,{action}){
        state.action=action;
        return state.busy?new Response(null,{status:429}):null;
      },
      async audit(req,account,event,ok,details){state.events.push({account,event,ok,details})},
      async openLegacy(req,sid){
        if(state.records.has(sid))return false;
        state.records.set(sid,true);
        return true;
      },
      async revokeLegacy(sid){state.records.set(sid,false);return true;}
    },
    "@/lib/supabase":{
      supabase:{from:table=>{
        assert.equal(table,"tp_portal_accounts");
        return {select:()=>({eq:(name,role)=>{
          assert.equal(name,"role");assert.equal(role,"admin");
          return {single:async()=>({data:state.recipient})};
        }})};
      }}
    },
    resend:{Resend:class {
      emails={send:async ({to,text})=>{
        assert.deepEqual(to,[state.expectedMailbox||state.recipient.email]);
        state.mails++;
        state.code=text.match(/\b\d{8}\b/)[0];
        return state.failDelivery?{error:{}}:{data:{id:"sent"}};
      }};
    }}
  };
  async function check(url,options){
    state.checks++;
    if(state.offline)throw Error("Non disponibile");
    const {pathname,searchParams:p} = new URL(url);
    assert.equal(pathname,"/rest/v1/tp_live_sessions");
    assert.equal(p.get("kind"),"eq.legacy");
    assert.equal(p.get("revoked_at"),"is.null");
    assert.equal(p.get("expires_at").startsWith("gt."),true);
    assert.ok(!url.includes(env.SUPABASE_SERVICE_ROLE_KEY));
    assert.equal(options.cache,"no-store");
    assert.equal(options.redirect,"error");
    assert.ok(options.headers.apikey===env.SUPABASE_SERVICE_ROLE_KEY);
    const sid=p.get("sid").slice(3);
    return Response.json(state.records.get(sid)?[{sid}]:[]);
  }
  function load(path){
    const src=readFileSync(new URL("../../"+path,import.meta.url),"utf8");
    const mod={exports:{}};
    const fn=new Function("require","module","exports","process","fetch","Date",
      transformSync(src,{loader:"ts",format:"cjs"}).code);
    fn(id=>mocks[id]||require(id),mod,mod.exports,{env},check,class extends Date{
      static now(){return Date.now()+(state.advance||0)}
    });
    return mod.exports;
  }
  mocks["@/lib/portale/management-mailbox.mjs"]=load("lib/portale/management-mailbox.mjs");
  const session=mocks["@/lib/admin-session"]=load("lib/admin-session.ts");
  const login=load("app/api/admin/login/route.ts").POST;
  const logout=load("app/api/admin/logout/route.js").POST;
  const send=()=>login(request({password:env.ADMIN_PASSWORD}));
  const begin=async()=>{
    const r=await send();
    assert.equal(r.status,200);
    assert.deepEqual(await r.json(),{challenge:true});
    assert.equal(r.cookies.get("admin_auth"),undefined);
    const c=r.cookies.get("cn_admin_challenge");
    assert.ok(c.httpOnly&&c.secure&&c.maxAge===300);
    return c.name+"="+c.value;
  };
  const verify=(cookie,code=state.code)=>login(request({code},cookie));
  return {env,state,session,login,logout,send,begin,verify};
}

test("Gestore storico · conferma email solo dopo password, controllo origine e limite condiviso",async()=>{
  const {state,login,send,begin,verify}=setup();
  const foreign=request({password:"x"});
  foreign.headers.set("origin","https://altro.example.invalid");
  assert.equal((await login(foreign)).status,403);
  assert.equal((await login(request({password:"x"}))).status,401);
  assert.equal(state.mails,0);
  state.busy=true;
  assert.equal((await send()).status,429);
  assert.equal(state.action,"legacy.send");
  state.busy=false;
  const cookie=await begin();
  assert.equal(state.mails,1);
  assert.equal((await verify(cookie,state.code==="00000000"?"11111111":"00000000")).status,401);
  assert.equal(state.action,"legacy.verify");
  assert.equal((await verify("")).status,401);
  state.advance=301000;
  assert.equal((await verify(cookie)).status,401);
  assert.equal(state.records.size,0);
});

test("Gestore storico · indirizzo confermato, invio fallito e cambiamento di direzione",async()=>{
  const {state,send,begin,verify}=setup();
  state.failDelivery=true;
  assert.equal((await send()).status,503);
  state.failDelivery=false;
  const cookie=await begin();
  state.recipient={...state.recipient,user_id:randomUUID()};
  assert.equal((await verify(cookie)).status,401);
  state.recipient=null;
  assert.equal((await send()).status,503);
  assert.equal(state.records.size,0);
});

test("Gestore storico · verifica monouso anche simultanea, revoca immediata e nessun riuso dopo uscita",async()=>{
  const {state,begin,verify,session,logout}=setup();
  const cookie=await begin();
  const attempts=await Promise.all([verify(cookie),verify(cookie)]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,401]);
  const success=attempts.find(r=>r.ok);
  const c=success.cookies.get("admin_auth");
  assert.ok(c.httpOnly&&c.secure&&c.maxAge===14400);
  assert.equal(success.cookies.get("cn_admin_challenge").maxAge,0);
  assert.equal(await session.validAdminSession(c.value),true);
  assert.equal(state.checks,1);
  state.offline=true;
  assert.equal(await session.validAdminSession(c.value),false);
  state.offline=false;
  const out=await logout(request({},c.name+"="+c.value,"logout"));
  assert.equal(out.status,200);
  assert.equal(out.cookies.get(c.name).maxAge,0);
  assert.equal(await session.validAdminSession(c.value),false);
  assert.equal((await verify(cookie)).status,401);
  assert.deepEqual(state.events.filter(x=>x.ok).map(x=>x.event),["legacy.login","legacy.logout"]);
  assert.ok(!JSON.stringify(state.events).includes(state.recipient.email));
});

test("Gestore storico · scadenza a quattro ore e controllo locale prima del registro",async()=>{
  const {state,session,begin,verify}=setup();
  const cookie=await begin();
  const token=(await verify(cookie)).cookies.get("admin_auth").value;
  assert.equal(await session.validAdminSession(token),true);
  const altered=token.slice(0,-1)+(token.at(-1)==="0"?"1":"0");
  assert.equal(await session.validAdminSession(altered),false);
  state.advance=14401000;
  assert.equal(await session.validAdminSession(token),false);
  assert.equal(state.checks,1);
});

test("Gestore storico · il codice usa la casella riservata e scade al cambio di destinazione",async()=>{
  const {env,state,begin,verify}=setup();
  const configure=to=>{
    state.expectedMailbox=to;
    env.TAP_ADMIN_OTP_ROUTE=JSON.stringify({uid:state.recipient.user_id,login:state.recipient.email,to});
  };
  configure("security@example.invalid");
  const challenge=await begin();
  configure("updated@example.invalid");
  assert.equal((await verify(challenge)).status,401);
  assert.equal((await verify(await begin())).status,200);
});
