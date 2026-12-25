const supported=()=>window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window&&typeof Notification.requestPermission==='function';
const call=async(uid,type,subscription)=>{
  const response=await fetch('/api/portale/push',{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json','X-Tap-Profile':uid},
    body:JSON.stringify({type,subscription})});
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data)throw Error(data?.error||'Non riesco ad aggiornare questo dispositivo. Riprova.');
  return data;
};
const bytes=key=>Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
function matches(sub,key){
  const current=sub?.options?.applicationServerKey;
  if(!current)return true;
  const raw=new Uint8Array(current);
  return raw.length===key.length&&key.every((value,i)=>value===raw[i]);
}
async function remove(uid,registration,sub){
  // Clear a stale subscription on this phone even if the network is unavailable.
  try{await call(uid,'off',sub)}
  finally{
    if(sub)await sub.unsubscribe();
    for(const n of await registration.getNotifications?.()||[])n.close();
  }
}
async function worker(){
  await navigator.serviceWorker.register('/tap-sw.js',{scope:'/',updateViaCache:'none'});
  return Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Riapri il sito e riprova.')),8000))]);
}
export async function inspectPush(uid){
  if(!supported())return {hint:'Usa un browser compatibile. Su iPhone aggiungi Tap&Play alla schermata Home, poi aprilo da lì.'};
  const registration=await worker();
  const sub=await registration.pushManager.getSubscription();
  if(Notification.permission==='denied'){
    await remove(uid,registration,sub);
    return {hint:'Avvisi bloccati. Puoi riattivarli dalle impostazioni del dispositivo.'};
  }
  const status=await call(uid,'key',sub);
  const key=bytes(status.key);
  const enabled=!!sub&&status.enabled&&matches(sub,key)&&Notification.permission==='granted';
  return {enabled,available:true,key,registration,sub,
    hint:'Anche a sito chiuso. Sul blocco schermo compare un avviso senza nomi o prezzi. Se esci da Tap&Play dovrai riattivarli.'};
}
export async function renewPush(uid){
  if(!supported())return;
  const registration=await worker();
  const sub=await registration?.pushManager?.getSubscription();
  if(!sub)return;
  if(Notification.permission!=='granted')return remove(uid,registration,sub);
  // Only an already opted-in browser with a matching session cookie may extend its lifetime.
  const status=await call(uid,'key',sub);
  if(!status.enabled||!matches(sub,bytes(status.key)))await remove(uid,registration,sub);
}
export async function testPush(uid,device){
  return call(uid,'test',device.sub);
}
export async function setPush(uid,device,on){
  if(!device?.available)return;
  const {registration,key}=device;
  let sub=await registration.pushManager.getSubscription();
  if(!on)return remove(uid,registration,sub);
  if(Notification.permission!=='granted')throw Error('Consenti le notifiche nel browser e riprova.');
  if(sub&&!matches(sub,key)){
    await remove(uid,registration,sub);
    sub=null;
  }
  if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  try{await call(uid,'on',sub)}
  catch(e){if(!device.enabled)await sub.unsubscribe().catch(()=>{});throw e}
}
