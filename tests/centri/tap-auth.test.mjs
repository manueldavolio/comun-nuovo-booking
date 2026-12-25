import test from "node:test";
import assert from "node:assert/strict";
import {accessRequest,areaRequest} from "../../lib/portale/access.mjs";

const origin="https://tapandplay.it";
const access="__Host-tp_access",refresh="__Host-tp_refresh";
const user={
  id:"61dc680d-2ac5-47be-9422-9c33c4a31f04",email:"Alice@Example.invalid",email_confirmed_at:"2026-12-25T10:00:00Z",
  user_metadata:{name:" Alice ",email:"altro@example.invalid",id:"cn-gestore",role:"owner",staff:true}
};
const player={id:"tp-"+user.id,name:"Alice",email:"alice@example.invalid",role:"player"};
const owner={id:"cn-gestore",name:"Gestore Comun Nuovo",role:"owner"};
const session={access_token:"accesso-fittizio",refresh_token:"rinnovo-fittizio",expires_in:3600};
const login={action:"login",email:" ALICE@EXAMPLE.INVALID ",password:"solo-per-test",role:"owner",id:owner.id};
const tokens={[access]:session.access_token,[refresh]:session.refresh_token};
const profile={"x-tap-profile":player.id};

// Le richieste restano in memoria e non importano i client di produzione.
function request(body,{host=origin,headers={},cookies={},method="POST",area=false}={}){
  const req=new Request(host+"/api/portale/"+(area?"area":"accesso"),{
    method,headers:{origin,"content-type":"application/json; charset=utf-8",...headers},
    body:method==="GET"?undefined:JSON.stringify(body)
  });
  req.cookies={get:key=>cookies[key]?{value:cookies[key]}:undefined};
  return req;
}
function fixture(){
  const calls=[];
  const ok={data:{user,session}};
  const auth={
    signInWithPassword:async data=>{calls.push(["login",data]);return ok},
    verifyOtp:async data=>{calls.push(["verify",data]);return data.token==="001234"?ok:{error:{status:400}}},
    updateUser:async data=>{calls.push(["update",data]);return {data:{user}}},
    getSession:async()=>{calls.push(["current"]);return {data:{session}}},
    refreshSession:async data=>{calls.push(["refresh",data]);return data.refresh_token===session.refresh_token?ok:{error:{status:401}}},
    signOut:async data=>{calls.push(["logout",data])}
  };
  const services={
    live:true,auth:()=>auth,isAdmin:async value=>value==="sessione-gestore",
    getUser:async value=>value===session.access_token?{data:{user}}:{error:{status:401}},
    loginManager:async req=>{
      const data=await req.json();
      calls.push(["manager",data]);
      return data.password==="gestore-test"
        ? new Response(null,{headers:{"set-cookie":"admin_auth=sessione-gestore; Secure; HttpOnly; SameSite=Lax; Path=/"}})
        : new Response(null,{status:401});
    },
    sendCode:async email=>{calls.push(["send",email]);return true},
    endpoint:async (req,staff,account)=>{calls.push(["area",staff,account]);return Response.json({ok:true})}
  };
  const send=(data,opts)=>accessRequest(request(data,opts),services);
  const area=(cookies,headers)=>areaRequest(request({role:"owner",id:owner.id,staff:true,account:owner},{cookies,headers,area:true}),services);
  return {calls,auth,services,send,area};
}
function checkCookie(response,key,value){
  const parts=response.headers.getSetCookie().find(c=>c.startsWith(key+"="))?.split("; ");
  assert.ok(parts,key);
  assert.equal(parts[0],key+"="+value);
  for(const flag of ["Secure","HttpOnly","SameSite=Lax","Path=/"])assert.ok(parts.includes(flag),flag);
  if(!value)assert.ok(parts.includes("Max-Age=0"));
}

test("Accesso e area richiedono POST JSON dalla stessa origine del portale",async()=>{
  const {services,calls}=fixture();
  for(const opts of [{host:"https://altro.example.invalid"},{headers:{origin:"null"}},{method:"GET"},
    {headers:{"sec-fetch-site":"cross-site"}},{headers:{"content-type":"text/plain"}}]){
    assert.equal((await accessRequest(request(login,opts),services)).status,403);
    assert.equal((await areaRequest(request({}, {...opts,area:true,cookies:tokens}),services)).status,403);
  }
  services.live=false;
  assert.equal((await accessRequest(request(login),services)).status,403);
  assert.deepEqual(calls,[]);
});

test("Solo la sessione gestore verificata abilita il gestionale e sostituisce i cookie giocatore",async()=>{
  const {send,calls}=fixture();
  for(const cookies of [{},{admin_auth:"non-valida"}]){
    assert.deepEqual(await (await send({action:"session",...owner},{cookies})).json(),{account:null});
  }
  const rejected=await send({action:"manager",password:"errata",...owner});
  assert.equal(rejected.status,401);
  assert.equal(rejected.headers.has("set-cookie"),false);
  const response=await send({...login,action:"manager",password:"gestore-test"},{cookies:tokens});
  assert.deepEqual(await response.json(),{account:owner});
  assert.deepEqual(calls.at(-1),["manager",{password:"gestore-test"}]);
  checkCookie(response,"admin_auth","sessione-gestore");
  for(const key of [access,refresh])checkCookie(response,key,"");
  const active=await send({action:"session"},{cookies:{admin_auth:"sessione-gestore"}});
  assert.deepEqual(await active.json(),{account:owner});
});

test("L’account giocatore usa ID ed email confermati dal servizio e ignora i ruoli nel modulo e nei metadati",async()=>{
  const {send,calls,auth}=fixture();
  // Un indirizzo di accesso alternativo non deve sostituire l’email confermata.
  const response=await send({...login,email:" Alias@Example.invalid "});
  assert.deepEqual(calls,[["login",{email:"alias@example.invalid",password:login.password}]]);
  assert.deepEqual(await response.json(),{account:player});
  assert.match(response.headers.get("cache-control"),/no-store/);
  checkCookie(response,"admin_auth","");
  for(const key of [access,refresh])checkCookie(response,key,tokens[key]);
  for(const overrides of [{email_confirmed_at:null},{is_anonymous:true},{id:owner.id},{email:""}]){
    auth.signInWithPassword=async()=>({data:{session,user:{...user,...overrides}}});
    const invalid=await send(login);
    assert.equal(invalid.status,401);
    assert.equal(invalid.headers.has("set-cookie"),false);
  }
});

test("Invio e verifica del codice precedono il cambio password, anche al recupero",async()=>{
  const {send,calls}=fixture();
  const confirmation={...login,action:"confirm",code:"001234"};
  assert.equal((await send({...login,action:"send"})).status,200);
  assert.deepEqual(calls,[["send",player.email]]);
  calls.length=0;
  for(const name of [" Alice ",""]){
    const response=await send({...confirmation,name});
    assert.deepEqual(await response.json(),{account:player});
    assert.deepEqual(calls.splice(0),[
      ["verify",{email:player.email,token:confirmation.code,type:"email"}],
      ["update",{password:login.password,...(name?{data:{name:"Alice"}}:{})}],["current"]
    ]);
  }
});

test("Codice errato, account non confermato o email diversa non consentono modifiche né sessioni",async()=>{
  const {send,calls,auth}=fixture();
  const confirm={...login,action:"confirm",code:"123456"};
  assert.equal((await send(confirm)).status,400);
  assert.deepEqual(calls.splice(0).map(([step])=>step),["verify"]);
  for(const overrides of [{email_confirmed_at:null},{email:"diversa@example.invalid"}]){
    auth.verifyOtp=async()=>({data:{session,user:{...user,...overrides}}});
    const response=await send(confirm);
    assert.equal(response.status,400);
    assert.equal(response.headers.has("set-cookie"),false);
  }
  assert.deepEqual(calls,[]);
});

test("Il rinnovo di un token scaduto richiede un refresh valido",async()=>{
  const {send,calls}=fixture();
  for(const cookies of [{[access]:"scaduto"},{[access]:"scaduto",[refresh]:"revocato"}]){
    assert.deepEqual(await (await send({action:"session"},{cookies})).json(),{account:null});
  }
  const response=await send({action:"session"},{cookies:{...tokens,[access]:"scaduto"}});
  assert.deepEqual(await response.json(),{account:player});
  assert.deepEqual(calls.at(-1),["refresh",{refresh_token:session.refresh_token}]);
  for(const key of [access,refresh])checkCookie(response,key,tokens[key]);
});

test("Logout locale elimina entrambe le sessioni anche se il rinnovo è già revocato",async()=>{
  const {send,calls}=fixture();
  for(const value of [session.refresh_token,"revocato"]){
    const response=await send({action:"logout"},{cookies:{...tokens,[refresh]:value,admin_auth:"sessione-gestore"}});
    assert.deepEqual(await response.json(),{ok:true});
    for(const key of [access,refresh,"admin_auth"])checkCookie(response,key,"");
  }
  assert.deepEqual(calls.filter(([step])=>step==="logout"),[["logout",{scope:"local"}]]);
});

test("Il profilo della scheda deve coincidere con la sessione reale prima di accedere all’area",async()=>{
  const {area,calls}=fixture();
  const manager={admin_auth:"sessione-gestore"},adminProfile={"x-tap-profile":owner.id};
  for(const [cookies,headers] of [[{},profile],[tokens,{}],[tokens,adminProfile],[manager,profile],[{[access]:"scaduto"},profile]]){
    const response=await area(cookies,headers);
    assert.equal(response.status,401);
    assert.equal((await response.json()).login,true);
  }
  assert.deepEqual(calls,[]);
  assert.equal((await area(tokens,profile)).status,200);
  assert.equal((await area(manager,adminProfile)).status,200);
  assert.deepEqual(calls,[["area",false,player],["area",true,null]]);
});
