import {execFileSync} from "node:child_process";
import {existsSync,readFileSync,writeFileSync,mkdirSync,readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import sharp from "sharp";
import {config,destination,id,navy} from "./settings.mjs";

process.chdir(fileURLToPath(new URL(".",import.meta.url)));
const read=path=>readFileSync(path,"utf8");
const write=(path,data)=>writeFileSync(path,data);
const patch=(path,from,to)=>{
  const src=read(path);
  if(!src.includes(from)&&!src.includes(to))throw new Error("Modello nativo inatteso in "+path);
  write(path,src.replaceAll(from,to));
};
const target=destination(process.env.TAP_PREVIEW_URL);
const platforms=process.argv.length===2?["android","ios"]:process.argv.slice(2);
if(platforms.some(key=>!["android","ios"].includes(key)))throw new Error("Piattaforma non disponibile");
const cap=(action,key)=>execFileSync(process.execPath,["node_modules/@capacitor/cli/bin/capacitor",action,key],
  {stdio:"inherit",env:{...process.env,CAPACITOR_DISABLE_TELEMETRY:"1"}});

const symbol=read("../public/portale/simbolo.svg");
const template=read("shell.html");
mkdirSync("www",{recursive:true});
write("www/simbolo.svg",symbol);
for(const [file,message,label] of [
  ["index","Apriamo il portale sportivo…","Apri Tap&Play"],
  ["offline","Il portale non è raggiungibile. Controlla la connessione e riprova. Prima di prenotare di nuovo, verifica le tue prenotazioni.","Riprova"]
]){
  write("www/"+file+".html",template.replace("__MESSAGE__",message)
    .replace("__LABEL__",label.replace("&","&amp;")).replace("__DESTINATION__",target.href));
}
write("www/start.js",`const launch=()=>location.replace("${target.href}");
document.querySelector("a").addEventListener("click",event=>{event.preventDefault();launch()});
if(!location.pathname.endsWith("/offline.html"))launch();
`);
write("capacitor.config.json",JSON.stringify(config(),null,2)+"\n");

async function image(w,h,ratio,alpha=false){
  const width=Math.round(Math.min(w,h)*ratio);
  const height=Math.round(width*42/46);
  const logo=Buffer.from(symbol.replace("<svg ",`<svg width="${width}" height="${height}" `));
  let renderer=sharp({create:{width:w,height:h,channels:4,background:alpha?"#00000000":navy}})
    .composite([{input:logo,gravity:"centre"}]);
  const png=await renderer.png().toBuffer();
  return alpha?png:sharp(png).removeAlpha().png().toBuffer();
}
async function android(){
  const base="android/app/src/main",res=base+"/res/";
  patch(base+"/AndroidManifest.xml",'android:allowBackup="true"','android:allowBackup="false" android:usesCleartextTraffic="false"');
  patch(res+"values/strings.xml","Tap and Play","Tap&amp;Play");
  patch(res+"values/ic_launcher_background.xml","#FFFFFF",navy);
  write(base+"/java/"+id.replaceAll(".","/")+"/MainActivity.java",read("MainActivity.java").replaceAll("__TAP_HOST__",target.hostname));
  for(const [density,scale] of Object.entries({mdpi:1,hdpi:1.5,xhdpi:2,xxhdpi:3,xxxhdpi:4})){
    const dir=res+"mipmap-"+density+"/ic_launcher";
    const icon=await image(48*scale,48*scale,.69);
    write(dir+".png",icon);
    write(dir+"_round.png",icon);
    write(dir+"_foreground.png",await image(108*scale,108*scale,.49,true));
  }
  for(const dir of readdirSync(res).filter(d=>d.startsWith("drawable"))){
    const path=res+dir+"/splash.png";
    if(!existsSync(path))continue;
    const {width,height}=await sharp(path).metadata();
    write(path,await image(width,height,.23));
  }
}
async function ios(){
  const base="ios/App/App/";
  patch(base+"Info.plist","Tap and Play","Tap&amp;Play");
  patch(base+"Info.plist","<string>en</string>","<string>it</string>");
  patch(base+"Base.lproj/Main.storyboard",'customClass="CAPBridgeViewController" customModule="Capacitor"',
    'customClass="TapController" customModule="App" customModuleProvider="target"');
  const path=base+"SceneDelegate.swift";
  const marker="// TapAndPlay · controller generato";
  const scene=read(path).split(marker)[0].trimEnd().replace("CAPBridgeViewController()","TapController()");
  if(!scene.includes("TapController()"))throw new Error("Controlla il modello iOS");
  write(path,scene+"\n\n"+marker+"\n"+read("TapController.swift").replaceAll("__TAP_HOST__",target.hostname));
  const images=base+"Assets.xcassets/";
  write(images+"AppIcon.appiconset/AppIcon-512@2x.png",await image(1024,1024,.66));
  const splash=await image(2732,2732,.12);
  for(const {filename} of JSON.parse(read(images+"Splash.imageset/Contents.json")).images)write(images+"Splash.imageset/"+filename,splash);
}

for(const key of platforms){
  const marker=key+"/.tap-generated";
  const exists=existsSync(key);
  if(exists&&!existsSync(marker))throw new Error("Salva il progetto esistente prima di rigenerare "+key);
  cap(exists?"sync":"add",key);
  write(marker,"Progetto generato con npm run generate\n");
  if(key==="android")await android();
  else await ios();
}
console.log("Progetti pronti per",target.href);
