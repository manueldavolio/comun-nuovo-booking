export async function pushDevice(enabled,token){
  if(!navigator.serviceWorker||!window.PushManager){
    if(enabled)throw Error("Installa l’app o usa un browser che supporta le notifiche.");
    return;
  }
  const sw=await navigator.serviceWorker.register("/gioca/sw.js",{scope:"/gioca/"});
  await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error("Riprova tra poco.")),8000))]);
  const post=async(type,subscription)=>{
    const res=await fetch("/api/portale/dispositivo",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+await token()},body:JSON.stringify({type,subscription})});
    const result=await res.json();
    if(!res.ok)throw Error(result.error||"Notifiche non disponibili.");
    return result;
  };
  let sub=await sw.pushManager.getSubscription();
  if(!enabled){
    if(sub)try{await post("off",sub)}finally{await sub.unsubscribe()}
    return;
  }
  if(!sub){
    const {key}=await post("key");
    const b64=key.replaceAll("-","+").replaceAll("_","/");
    const bytes=Uint8Array.from(atob(b64+"=".repeat((4-b64.length%4)%4)),c=>c.charCodeAt(0));
    sub=await sw.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
  }
  try{await post("on",sub)}catch(e){await sub.unsubscribe();throw e}
}
