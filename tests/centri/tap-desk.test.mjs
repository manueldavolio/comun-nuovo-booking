import test from "node:test";
import assert from "node:assert/strict";
import {accessRequest,areaRequest} from "../../lib/portale/access.mjs";
import {directory,portalAction} from "../../lib/portale/multi.mjs";

const origin="https://tapandplay.it";
const email="bar.comunnuovo@tapandplay.it";
const desk="__Host-tp_desk",access="__Host-tp_access",refresh="__Host-tp_refresh";
const account={id:"desk-1ec7b2c7-bbe7-48d0-862c-412a6c58e8c2",name:"Bar",email,role:"operator",operatorOnly:true,managed:true,desk:true};
const token="sessione-banco-fittizia";
const login={action:"login",email,password:"solo-nel-test"};
const cookies={[desk]:token};
const day={workspace:"operator",centerId:"comun-nuovo",action:{type:"day"}};

function request(data,{section="accesso",jar={},profile,headers={}}={}){
  const req=new Request(origin+"/api/portale/"+section,{method:"POST",
    headers:{origin,"content-type":"application/json",...(profile?{"x-tap-profile":profile}:{}),...headers},
    body:JSON.stringify(data)});
  req.cookies={get:key=>jar[key]?{value:jar[key]}:undefined};
  return req;
}
function cookie(response,key,value){
  const parts=response.headers.getSetCookie().find(c=>c.startsWith(key+"="))?.split("; ");
  assert.ok(parts,key);
  assert.equal(parts[0],key+"="+value);
  for(const flag of ["HttpOnly","Secure","SameSite=Lax","Path=/"])assert.ok(parts.includes(flag),flag);
  if(!value)assert.ok(parts.includes("Max-Age=0"));
}
async function deny(promise){
  const res=await promise;
  assert.ok(res.status>=400&&res.status<500,"Atteso rifiuto della richiesta, ricevuto "+res.status);
}

// I soli servizi simulati sono quelli attesi dall’adattatore di accesso. Nessuna connessione esterna.
function fixture(){
  const calls=[],endpoints=[],personal=[];
  let revoked=false;
  const services={
    live:true,
    auth(){personal.push("auth");throw Error("Accesso personale non previsto")},
    getUser(){personal.push("getUser");throw Error("Utente personale non previsto")},
    sendCode(){personal.push("sendCode");throw Error("Email non prevista")},
    describe:async profile=>profile,
    desk:{
      async login(password){calls.push("login");return password===login.password?{token,account}:null},
      async resolve(value){calls.push("resolve");return value===token&&!revoked?account:null},
      async logout(value){calls.push("logout");if(value===token)revoked=true}
    },
    async endpoint(section,profile,input){
      // I controlli del ruolo devono precedere qualunque lettura dell’archivio.
      if(section==="directory")return directory(null,profile,input);
      if(input.workspace!=="operator")return portalAction(null,profile,input);
      endpoints.push({section,profile,input});
      return Response.json({ok:true});
    }
  };
  const submit=(data,opts)=>accessRequest(request(data,opts),services);
  const area=(data,section="area",opts={})=>areaRequest(request(data,{section,jar:cookies,profile:account.id,...opts}),services,section);
  return {calls,endpoints,personal,services,submit,area};
}

test("Il banco usa una sessione dedicata e la risposta contiene solo il profilo assegnato dal servizio",async()=>{
  const {submit,personal}=fixture();
  const response=await submit({...login,email:" "+email.toUpperCase()+" ",role:"admin",id:"cn-gestore",desk:false});
  assert.equal(response.status,200);
  assert.match(response.headers.get("cache-control"),/no-store/);
  cookie(response,desk,token);
  for(const key of [access,refresh])cookie(response,key,"");
  assert.deepEqual(await response.json(),{account});
  const session=await submit({action:"session"},{jar:cookies});
  assert.deepEqual(await session.json(),{account});
  assert.deepEqual(personal,[]);
});

test("Indirizzo riservato escluso dalla registrazione e dal recupero password dei giocatori",async()=>{
  const {submit,personal,calls}=fixture();
  for(const action of ["send","confirm"]){
    await deny(submit({...login,action,code:"123456",name:"Nome arbitrario"}));
  }
  await deny(submit({...login,password:"valore-errato"}));
  assert.deepEqual(calls,["login"]);
  assert.deepEqual(personal,[]);
});

test("Il banco non può usare il portale giocatori, gestire centri o inviare candidature",async()=>{
  const {area,endpoints}=fixture();
  for(const workspace of ["play","manage"]){
    await deny(area({workspace,centerId:"comun-nuovo",action:{type:"get"},role:"admin",desk:false}));
  }
  await deny(area({type:"apply",name:"Centro di prova",city:"Bergamo",address:"Via di prova",
    portal:{fields:[{name:"Campo",indoor:true,rates:[{sport:"Calcetto",price:6000}]}]}},"directory"));
  await deny(area(day,"area",{profile:"cn-gestore"}));
  await deny(area(day,"area",{jar:{[desk]:"sessione-non-valida"}}));
  assert.deepEqual(endpoints,[]);
  const res=await area(day);
  assert.equal(res.status,200);
  assert.deepEqual(endpoints,[{section:"area",profile:account,input:day}]);
});

test("Uscita e revoca del banco rendono la sessione inutilizzabile anche da una scheda già aperta",async()=>{
  const {submit,area,calls,endpoints,personal}=fixture();
  const response=await submit({action:"logout"},{jar:cookies});
  assert.equal(response.status,200);
  cookie(response,desk,"");
  assert.ok(calls.includes("logout"));
  const stale=await submit({action:"session"},{jar:cookies});
  assert.deepEqual(await stale.json(),{account:null});
  await deny(area(day));
  assert.deepEqual(endpoints,[]);
  assert.deepEqual(personal,[]);
});

test("Il login del banco mantiene i controlli di origine e disponibilità del portale",async()=>{
  const {submit,area,calls,services,endpoints}=fixture();
  for(const headers of [{origin:"https://estraneo.example.invalid"},{"sec-fetch-site":"cross-site"}]){
    await deny(submit(login,{headers}));
    await deny(area(day,"area",{headers}));
  }
  services.live=false;
  await deny(submit(login));
  assert.deepEqual(calls,[]);
  assert.deepEqual(endpoints,[]);
});

test("Cambio e disattivazione dell’accesso al banco spettano alla sola direzione per la sede corretta",async()=>{
  const admin={id:"tp-e686d814-76a8-4dc9-a798-5fa8e37e8f20",email:"direzione@example.invalid",role:"admin"};
  const calls=[];
  const services={desk:{async change(user,input){
    calls.push([user.id,input.type]);
    return input.version===1?{ok:true}:null;
  }}};
  for(const type of ["desk.rotate","desk.disable"]){
    const input={id:"comun-nuovo",type,version:1};
    await deny(directory(null,account,input,services));
    await deny(directory(null,{...admin,role:"manager"},input,services));
    await deny(directory(null,admin,{...input,id:"altro"},services));
    await deny(directory(null,admin,{...input,version:null},services));
    assert.deepEqual(calls,[]);
    const result=await directory(null,admin,input,services);
    assert.deepEqual(await result.json(),{ok:true});
    assert.equal((await directory(null,admin,{...input,version:0},services)).status,409);
    assert.deepEqual(calls.splice(0),[[admin.id,type],[admin.id,type]]);
  }
});

test("Il banco scade dopo cinque minuti di inattività anche quando l’agenda si aggiorna",async()=>{
  const {deskService}=await import("../../lib/portale/desk.mjs");
  const {deskIdleMs}=await import("../../public/centri/desk-time.mjs");
  const d={id:"test",login:email,version:2,secret_hash:"ok"};
  const time=Date.now();
  const s={desk_id:d.id,version:2,last_active_at:new Date(time-120000).toISOString(),expires_at:new Date(time+3600000).toISOString()};
  const client={from(name){
    return {eq(){return this},gt(){return this},select(){return this},async maybeSingle(){return {data:name==="tp_operator_sessions"?s:d}},
      update(change){return {eq(){return this},gt(){return this},async select(){Object.assign(s,change);return {data:[s]}}}}};
  }};
  const service=deskService(client),token="a".repeat(64),initial=s.last_active_at;
  assert.equal((await service.resolve(token)).desk,true);
  assert.equal(s.last_active_at,initial);
  assert.equal((await service.resolve(token,true)).desk,true);
  assert.notEqual(s.last_active_at,initial);
  s.last_active_at=new Date(time-deskIdleMs-1000).toISOString();
  assert.equal(await service.resolve(token),null);
  assert.equal(await service.resolve(token,true),null);
  s.last_active_at=new Date(time).toISOString();
  s.expires_at=new Date(time-10).toISOString();
  assert.equal(await service.resolve(token,true),null);
});
