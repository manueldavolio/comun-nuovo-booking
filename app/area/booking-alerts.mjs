import {inspectPush,setPush} from "../../public/centri/tap-push.mjs";

export function alertScope(account,managementView=true){
  if(!account?.id||account.desk||account.mfa||account.operatorOnly)return null;
  return managementView&&(account.role==="admin"||account.managed)?"staff":"bookings";
}

export async function preferences(uid,scope,action,signal){
  const res=await fetch("/api/portale/area",{
    signal,method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json","X-Tap-Profile":uid},
    body:JSON.stringify({workspace:scope==="staff"?"manage":"play",action})
  });
  const result=await res.json().catch(()=>null);
  if(!res.ok||!result?.prefs){
    const err=Error(result?.error||"Riapri la tua area e riprova.");
    err.status=res.status;
    throw err;
  }
  return result;
}

export async function inspectAlerts(uid,scope){
  const device=await inspectPush(uid);
  if(!device.enabled)return device;
  const {prefs}=await preferences(uid,scope,{type:"alerts.get"});
  return {...device,ready:!!prefs[scope]};
}

// Update only the chosen category. The server validates identity, roles and revision.
export async function enableAlerts(uid,scope,device,stillHere){
  if(!stillHere())return;
  if(device.available&&Notification.permission!=="granted"){
    // The browser permission request must start during the user's click.
    if(await Notification.requestPermission()!=="granted")return {declined:true};
  }
  if(!stillHere())return;
  const {prefs,revision}=await preferences(uid,scope,{type:"alerts.get"});
  if(!stillHere())return;
  if(!prefs[scope]){
    const updated={...prefs,[scope]:true};
    // In player mode the server keeps any hidden management preference intact.
    if(scope==="bookings")updated.staff=false;
    const saved=await preferences(uid,scope,{type:"alerts.save",prefs:updated,version:revision});
    if(!saved.prefs[scope])throw Error("Riapri le preferenze e riprova.");
  }
  if(!stillHere())return;
  if(!device.available)return {bellOnly:true};
  if(!device.enabled)await setPush(uid,device,true);
  if(!stillHere())return;
  const current=await inspectPush(uid);
  if(!current.enabled)throw Error("Non posso confermare l’attivazione su questo dispositivo. Riprova.");
  return {...current,ready:true};
}
