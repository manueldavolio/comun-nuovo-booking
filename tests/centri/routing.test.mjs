import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import test from "node:test";
import {transformSync} from "esbuild";

const require = createRequire(import.meta.url);
const {NextRequest} = require("next/server");
const origin = "https://centro.example.test";
const trusted = "admin_auth=valid-for-test";
const remembered = "cn_admin_device=1";

// Use the real Next request/response types, with a stub for session validation.
function compile(path, stubs={}) {
  const contents = readFileSync(new URL("../../"+path,import.meta.url),"utf8");
  const {code} = transformSync(contents,{loader:"tsx",jsx:"automatic",format:"cjs"});
  const mod = {exports:{}};
  new Function("require","module","exports",code)(id=>stubs[id]??require(id),mod,mod.exports);
  return mod.exports;
}
const {middleware,config} = compile("middleware.ts",{
  "./lib/admin-session":{validAdminSession:async value=>value==="valid-for-test"}
});
const revocations=[];
const {POST:logout} = compile("app/api/admin/logout/route.js",{
  "@/lib/admin-session":{signedAdminId:async value=>value==="valid-for-test"?"test-session":null},
  "@/lib/portale/security.mjs":{
    revokeLegacy:async id=>{revocations.push(id);return true},
    audit:async()=>{}
  }
});
function request(path,cookie="",method="GET",site=origin) {
  return new NextRequest(new URL(path,origin),{method,headers:{cookie,origin:site}});
}
async function follow(path,cookie) {
  const visited = new Set();
  for (;;) {
    const req=request(path,cookie);
    assert.ok(!visited.has(req.url)&&visited.size<5,"Redirect circolare per "+req.url);
    visited.add(req.url);
    const response=await middleware(req);
    assert.match(response.headers.get("cache-control"),/private, no-store/);
    const redirect=response.headers.get("location");
    if (!redirect) {
      const rewrite=response.headers.get("x-middleware-rewrite");
      return {url:req.nextUrl,resource:rewrite?new URL(rewrite).pathname:req.nextUrl.pathname,response};
    }
    assert.equal(new URL(redirect).origin,origin);
    path=redirect;
  }
}

test("Apertura dal sito e dall’icona installata con e senza sessione",async()=>{
  for (const path of ["/","/centri","/centri/apri"]) {
    assert.ok(config.matcher.includes(path));
    const guest=await follow(path,"");
    assert.equal(guest.resource,"/centri/apri");
    assert.equal(guest.response.cookies.getAll().length,0);
    const manager=await follow(path,trusted);
    assert.equal(manager.resource,"/admin/campi");
    assert.equal(manager.response.cookies.get("cn_admin_device")?.httpOnly,true);
    assert.equal(manager.response.cookies.has("admin_auth"),false);
    const expired=await follow(path,remembered+"; admin_auth=invalid");
    assert.equal(expired.resource,"/admin/login");
    assert.equal(expired.response.cookies.getAll().length,0);
    if (path==="/centri/apri") {
      assert.equal(manager.url.pathname,"/centri/gestore");
      assert.equal(expired.url.pathname,"/centri/gestore/login");
    }
  }
  for (const path of ["/admin","/admin/calendario","/admin/campi","/centri/gestore"]) {
    assert.equal((await follow(path,trusted)).resource,"/admin/campi");
    assert.equal((await follow(path,"")).resource,"/admin/login");
  }
});

test("Il portale ospiti, i link condivisi e i rientri dal pagamento rimangono pubblici",async()=>{
  for (const cookie of [trusted,remembered,""]) {
    for (const path of ["/prenota","/prenota?success=1","/centri?paid=0","/?quota=prova",
        "/centri/apri?vista=book","/centri/apri?vista=games","/centri/apri?vista=board&iniziativa=prova"]) {
      const {resource,url,response}=await follow(path,cookie);
      assert.equal(resource,"/centri/apri");
      assert.equal(response.cookies.getAll().length,0);
      for (const [k,v] of new URL(path,origin).searchParams) assert.equal(url.searchParams.get(k),v);
      if(path==="/prenota")assert.equal(url.searchParams.get("vista"),"book");
    }
  }
});

test("L’API gestore mantiene autenticazione e origine. Nessuna riscrittura di asset o richieste POST",async()=>{
  const rejected=await middleware(request("/api/admin/campi",remembered,"POST"));
  assert.equal(rejected.status,401);
  assert.equal(rejected.headers.get("location"),null);
  for(const path of ["/api/admin/campi","/api/admin/logout","/api/admin/login"]){
    const foreign=await middleware(request(path,trusted,"POST","https://altro.example.test"));
    assert.equal(foreign.status,403);
  }
  for(const [path,method] of [["/centri/sw.js","GET"],["/centri/app.webmanifest","GET"],
      ["/api/centri","POST"],["/api/admin/campi","POST"],["/centri/gestore","POST"]]) {
    const response=await middleware(request(path,trusted,method));
    assert.equal(response.headers.get("x-middleware-rewrite"),null);
    assert.equal(response.headers.get("location"),null);
  }
});

test("Esci dimentica il dispositivo anche dopo la scadenza, senza toccare la sessione pubblica",async()=>{
  for(const cookie of [remembered,trusted+"; "+remembered]){
    const req=request("/api/admin/logout",cookie,"POST");
    assert.equal((await middleware(req)).status,200);
    const response=await logout(req);
    assert.equal(response.status,200);
    assert.deepEqual(revocations.splice(0),cookie.includes(trusted)?["test-session"]:[]);
    assert.deepEqual(response.cookies.getAll().map(c=>c.name).sort(),["admin_auth","cn_admin_challenge","cn_admin_device"]);
    for(const c of response.cookies.getAll()){
      assert.equal(c.maxAge,0);
      assert.equal(c.path,"/");
    }
  }
});

test("Il login offre un ingresso pubblico esplicito, valido anche su un dispositivo ricordato",async()=>{
  const {default:Login} = compile("app/admin/login/page.tsx",{
    "next/navigation":{useSearchParams:()=>new URLSearchParams()}
  });
  const html=require("react-dom/server").renderToStaticMarkup(require("react").createElement(Login));
  assert.match(html,/Vai al portale come ospite/);
  const path=html.match(/<a href="([^"]+)"/)[1];
  assert.equal((await follow(path,remembered)).resource,"/centri/apri");
});
