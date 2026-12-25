import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {fileURLToPath} from "node:url";
import sharp from "sharp";
import {config,destination,id} from "./settings.mjs";

process.chdir(fileURLToPath(new URL(".",import.meta.url)));
const read=path=>readFileSync(path,"utf8");
const target=destination(process.env.TAP_PREVIEW_URL);
const android="android/app/src/main/";
const ios="ios/App/App/";

test("Destinazione predefinita e anteprime senza credenziali",()=>{
  assert.equal(destination().href,"https://tapandplay.it/gioca");
  assert.equal(destination("https://tap-123.vercel.app/gioca").href,"https://tap-123.vercel.app/gioca");
  for(const value of ["https://tapandplay.it.evil.example/gioca","https://tap.vercel.app/?token=privato",
    "https://user:pass@tap.vercel.app","https://tap.vercel.app:8443","http://tap.vercel.app","https://tap.vercel.app/altro"]){
    assert.throws(()=>destination(value));
  }
  assert.deepEqual(config().server,{errorPath:"offline.html",cleartext:false});
});

test("Riprova riapre il portale solo su richiesta, senza ripetere una prenotazione",()=>{
  for(const path of ["index.html","offline.html"]){
    let retry;
    const nav=[];
    runInNewContext(read("www/start.js"),{
      location:{pathname:"/"+path,replace:url=>nav.push(url)},
      document:{querySelector:()=>({addEventListener:(type,fn)=>{retry=fn}})}
    });
    if(path==="offline.html"){
      assert.equal(nav.length,0);
      retry({preventDefault(){}});
    }
    assert.deepEqual(nav,[target.href]);
    assert.match(read("www/"+path),/lang="it"/);
    assert.ok(read("www/"+path).includes(target.href));
  }
});

test("Entrambi i progetti contengono la stessa destinazione e la pagina locale completa",()=>{
  for(const dir of [android+"assets/",ios]){
    const cfg=JSON.parse(read(dir+"capacitor.config.json"));
    assert.deepEqual(cfg.server,config().server);
    assert.equal(cfg.appId,id);
    for(const file of ["start.js","index.html","offline.html","simbolo.svg"]){
      assert.equal(read(dir+"public/"+file),read("www/"+file));
    }
  }
  const main=read(android+"java/"+id.replaceAll(".","/")+"/MainActivity.java");
  const scene=read(ios+"SceneDelegate.swift");
  for(const source of [main,scene]){
    assert.ok(source.includes('"'+target.hostname+'"'));
    assert.doesNotMatch(source,/__TAP_HOST__/);
    assert.match(source,/shouldOverrideLoad/);
  }
  assert.match(main,/getOnBackPressedDispatcher/);
  assert.match(main,/dialog\[open\]/);
  assert.match(scene,/rootViewController = TapController\(\)/);
  assert.equal(scene.split("final class TapController").length,2);
  assert.match(scene,/allowsBackForwardNavigationGestures = true/);
  assert.match(read(ios+"Base.lproj/Main.storyboard"),/customClass="TapController"/);
  assert.match(read(android+"AndroidManifest.xml"),/android:usesCleartextTraffic="false"/);
});

test("Il simbolo del portale è usato su iOS e in tutte le densità Android",async()=>{
  assert.equal(read("www/simbolo.svg"),read("../public/portale/simbolo.svg"));
  const appIcon=await sharp(ios+"Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png").metadata();
  assert.deepEqual([appIcon.width,appIcon.height,appIcon.hasAlpha],[1024,1024,false]);
  for(const [density,size] of Object.entries({mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192})){
    const resource=android+"res/mipmap-"+density+"/ic_launcher";
    const icon=await sharp(resource+".png").metadata();
    assert.equal(icon.width,size);
    const foreground=await sharp(resource+"_foreground.png").metadata();
    assert.equal(foreground.width,Math.round(size*2.25));
    assert.equal(foreground.hasAlpha,true);
  }
});
