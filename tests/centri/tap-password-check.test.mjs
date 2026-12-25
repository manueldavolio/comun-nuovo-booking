import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {accessRequest} from "../../lib/portale/access.mjs";
import {newPasswordStatus} from "../../lib/portale/password-check.mjs";

test("Password · invio del solo prefisso con padding, senza credenziali, soglia e zeri ignorati",async()=>{
  const value="simulata-"+randomUUID();
  const hex=createHash("sha1").update(value,"utf8").digest("hex").toUpperCase();
  const fillers=Array.from({length:799},(_,i)=>i.toString(16).padStart(35,"0")+":1");
  let sent;
  function simulate(count){
    return newPasswordStatus(value,{env:{},fetcher:async(url,params)=>{
      sent={url,params};
      return new Response([...fillers,hex.slice(5)+":"+count].join("\r\n")+"\r\n");
    }});
  }
  assert.equal(await simulate(1),"listed");
  assert.equal(sent.url,"https://api.pwnedpasswords.com/range/"+hex.slice(0,5));
  assert.equal(sent.params.headers["Add-Padding"],"true");
  assert.equal(sent.params.credentials,"omit");
  assert.equal(sent.params.cache,"no-store");
  assert.equal(sent.params.redirect,"error");
  assert.ok(sent.params.signal instanceof AbortSignal);
  assert.ok(!JSON.stringify(sent).includes(value));
  assert.ok(!JSON.stringify(sent).includes(hex.slice(5)));
  assert.equal(await simulate(0),"safe");
});
test("Password · risposta troncata, timeout o stato inatteso bloccano solo il cambio, delega esplicita a Supabase",async()=>{
  const mock="simulata-"+randomUUID();
  for(const fetcher of [async()=>new Response(""),async()=>new Response("error",{status:503}),
    async()=>new Response("A".repeat(35)+":1"),async()=>{throw Error("timeout")}]){
    assert.equal(await newPasswordStatus(mock,{env:{},fetcher}),"unavailable");
  }
  let attempted=false;
  assert.equal(await newPasswordStatus(mock,{env:{TAP_SUPABASE_PWNED_ENABLED:"1"},fetcher:async()=>{attempted=true}}),"provider");
  assert.equal(attempted,false);
});
test("Password · controllo solo alla conferma, il login resta disponibile e non si consuma il codice al rifiuto",async()=>{
  const origin="https://tapandplay.it";
  const user={id:randomUUID(),email:"nuova@example.invalid",email_confirmed_at:"yes"};
  const session={access_token:"simulato",refresh_token:"fittizio",expires_in:3600,user};
  let calls=0,used=0,changed=0,status="unavailable";
  const ok=async()=>({data:{session,user}});
  const services={live:true,describe:async p=>p,newPasswordStatus:async()=>{calls++;return status},
    auth:()=>({signInWithPassword:ok,verifyOtp:async()=>{used++;return ok()},getSession:ok,updateUser:async()=>{changed++;return ok()}})};
  const request=async action=>{
    const req=new Request(origin+"/api/portale/accesso",{method:"POST",headers:{origin,"content-type":"application/json"},
      body:JSON.stringify({action,email:user.email,password:"simulata-"+randomUUID(),code:"001234"})});
    req.cookies={get:()=>undefined};
    return accessRequest(req,services);
  };
  assert.equal((await request("login")).status,200);
  assert.equal(calls,0);
  assert.equal((await request("confirm")).status,503);
  status="listed";
  assert.equal((await request("confirm")).status,400);
  assert.equal(used,0);
  assert.equal(changed,0);
  status="safe";
  assert.equal((await request("confirm")).status,200);
  assert.equal(calls,3);
  assert.equal(used,1);
  assert.equal(changed,1);
});
