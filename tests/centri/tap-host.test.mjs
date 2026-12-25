import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {transformSync} from "esbuild";

const require=createRequire(import.meta.url);
const {NextRequest}=require("next/server");
const kit=require("next/experimental/testing/server");
const matches=kit.unstable_doesMiddlewareMatch||kit.unstable_doesProxyMatch;
const src=readFileSync(new URL("../../middleware.ts",import.meta.url),"utf8");
const mod={exports:{}};
new Function("require","module","exports",transformSync(src,{loader:"ts",format:"cjs"}).code)(
  id=>id==="./lib/admin-session"?{validAdminSession:async token=>token==="ok"}:require(id),mod,mod.exports);
const {middleware,config}=mod.exports;
const req=(host,path,method="GET")=>new NextRequest("https://"+host+path,{headers:{host,cookie:"cn_admin_device=1; admin_auth=ok"},method});
const tap="tapandplay.it";
test("La home Tap&Play visualizza il portale anche sui dispositivi del gestore",async()=>{
  const r=await middleware(req(tap,"/?sport=calcetto"));
  assert.equal(kit.getRewrittenUrl(r),"https://tapandplay.it/gioca?sport=calcetto");
  assert.equal(r.headers.has("set-cookie"),false);
  assert.equal(kit.getRedirectUrl(await middleware(req("www."+tap,"/?sport=calcetto"))),"https://tapandplay.it/?sport=calcetto");
});
test("Servizi del centro, accesso gestore, scritture e prova non accessibili su Tap&Play",async()=>{
  for(const path of ["/admin/login","/api/admin/campi","/centri/apri","/gioca/prova","/api/centri","/api/portale/rete","/gioca/area"]){
    assert.ok(matches({config,url:"https://"+tap+path,headers:{host:tap}}),path);
    assert.equal((await middleware(req(tap,path))).status,404);
  }
  assert.equal((await middleware(req(tap,"/api/portale","POST"))).status,405);
  for(const path of ["/api/portale","/gioca","/centri/hall.webp","/portale/simbolo.svg","/gioca/manifest.webmanifest","/tap-sw.js"]){
    assert.equal((await middleware(req(tap,path))).headers.get("x-middleware-next"),"1");
  }
});
test("Comun Nuovo conserva l'accesso diretto del gestore e il passaggio al turno scelto",async()=>{
  const cn="prenotazionicomunnuovo.vercel.app";
  assert.equal(kit.getRedirectUrl(await middleware(req(cn,"/"))),"https://"+cn+"/admin/campi");
  assert.equal((await middleware(req(cn,"/centri/apri?vista=book&da=portale"))).headers.get("x-middleware-next"),"1");
  assert.equal(matches({config,url:"https://"+cn+"/api/centri",headers:{host:cn}}),false);
});
test("Tap&Play consente accesso e area soltanto tramite i POST interni",async()=>{
  for(const path of ["/area","/accedi","/informazioni"]){
    const res=await middleware(req(tap,path));
    assert.equal(res.headers.get("x-middleware-next"),"1");
    assert.match(res.headers.get("cache-control"),/no-store/);
    assert.equal(res.headers.get("x-frame-options"),"DENY");
  }
  for(const path of ["/api/portale/accesso","/api/portale/area","/api/portale/centri","/api/portale/push","/api/portale/sicurezza","/api/portale/assistenza","/api/portale/club"]){
    assert.equal((await middleware(req(tap,path,"POST"))).status,403);
    const post=req(tap,path,"POST");
    post.headers.set("origin","https://tapandplay.it");
    assert.equal((await middleware(post)).headers.get("x-middleware-next"),"1");
    post.headers.set("sec-fetch-site","cross-site");
    assert.equal((await middleware(post)).status,403);
    assert.equal((await middleware(req(tap,path))).status,404);
  }
  assert.equal((await middleware(req(tap,"/api/admin/login","POST"))).status,405);
  assert.equal((await middleware(req(tap,"/centri/index.mjs"))).headers.get("x-middleware-next"),"1");
});
