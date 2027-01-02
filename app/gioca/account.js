"use client";
const demoTool=key=>/^(regia|mappa|assistente|ottimizza|scambi|tv|spogliatoi|terzotempo|economia|replay)$/.test(key);

const sessionEvent="tap-session-changed";
export const operatorAgenda="/area?vista=operatore";
export const operatorLogin="/accedi?modo=operatore";
// Only route after a successful server-side session check. The login tab
// never supplies a role or a venue grant to an API.
export function operatorDestination(account,search){
  if(!account?.id||account.mfa)return "";
  if(account.desk===true)return operatorAgenda;
  if(account.role==="admin"||account.operatorOnly!==true)return "";
  const query=new URLSearchParams(search);
  const view=query.get("vista"),mode=query.get("modo");
  if(query.has("centro")||query.has("sicurezza")||query.has("pannello")||query.has("orari")||
    mode==="giocatore"||mode==="registrati"||mode==="recupero")return "";
  if(view&&view!=="operatore"&&view!=="centri")return "";
  if(view==="operatore"&&query.get("center"))
    return operatorAgenda+"&center="+encodeURIComponent(query.get("center"));
  return operatorAgenda;
}
const managedViews=["admin","settings","finance","kitchen","assistant","studio","import","staff-profile","operatore"];
async function request(action,data={}){
  let response;
  try{
    response=await fetch("/api/portale/accesso",{
      method:"POST",credentials:"same-origin",cache:"no-store",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...data})
    });
  }catch{throw Error("Connessione assente. Controlla la rete e riprova.")}
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw Error(result?.error||"Accesso non disponibile. Riprova tra poco.");
  if(["logout","login","confirm"].includes(action))await releaseNotifications();
  return result.mfa?{mfa:result.mfa}:result.account||null;
}
async function releaseNotifications(){
  // The server already revoked this browser, including when a shared phone changes users.
  try{
    const registration=await navigator.serviceWorker?.getRegistration("/");
    for(const n of await registration?.getNotifications?.()||[])n.close();
    const sub=await registration?.pushManager?.getSubscription();
    if(sub)await Promise.race([sub.unsubscribe(),new Promise(resolve=>setTimeout(resolve,1500))]);
  }catch{/* Il dispositivo potrebbe essere offline o non supportare Web Push. */}
}
export function observeAccount(callback,login=false){
  let active=true,revision=0;
  async function check(){
    const id=++revision;
    const setup=login&&new URLSearchParams(location.search).get("sicurezza")==="1";
    const account=await request("session",setup?{setup}:{}).catch(()=>null);
    if(active&&id===revision)callback(account?.mfa&&!login?null:account);
  }
  const onStorage=e=>{if(e.key===sessionEvent)check()};
  const onShow=e=>{if(e.persisted)check()};
  window.addEventListener("storage",onStorage);
  window.addEventListener("pageshow",onShow);
  check();
  return ()=>{
    active=false;
    window.removeEventListener("storage",onStorage);
    window.removeEventListener("pageshow",onShow);
  };
}
export const signIn=(email,password)=>request("login",{email,password});
export const sendCode=email=>request("send",{email});
export const confirmCode=(email,code,password,name,totp)=>request("confirm",{email,code,password,name,totp});
export const session=()=>request("session");
export const factorStep=(step,code)=>request("mfa."+step,{code});
function notify(){
  try{
    sessionStorage.removeItem("ca-share");
    localStorage.setItem(sessionEvent,String(Date.now()));
  }catch{}
}
export async function logout(returnToOperator=false){
  await request("logout");
  notify();
  location.replace(returnToOperator===true?operatorLogin:"/");
}
function destination(path){
  const from=new URLSearchParams(location.search);
  const target=new URL(path,location.origin);
  for(const key of ["vista","sicurezza","centro","orari","pannello","da","campo","sport","data","ora","durata","center","partita","quota","iniziativa"]){
    if(from.getAll(key).length===1)target.searchParams.set(key,from.get(key));
  }
  const hash=location.hash||"";
  if(["demo","rete"].includes(target.searchParams.get("pannello"))&&target.searchParams.get("vista")==="centri"&&["#bgt","#planning"].includes(hash)||
     target.searchParams.get("pannello")==="demo"&&target.searchParams.get("vista")==="centri"&&(hash==="#energy"||demoTool(hash.slice(1)))||
     target.searchParams.get("pannello")==="avvisi"&&/^#tp-[a-f0-9]{24}$/.test(hash)||
     target.searchParams.has("center")&&["admin","mine"].includes(target.searchParams.get("vista"))&&/^#slot=[a-zA-Z0-9_-]{1,128}$/.test(hash))
    target.hash=hash;
  return target;
}
export function loginPage(){
  const url=destination("/accedi");
  if(url.searchParams.get("vista")==="operatore")url.searchParams.set("modo","operatore");
  else if(url.searchParams.get("vista")==="centri"||managedViews.includes(url.searchParams.get("vista")))
    url.searchParams.set("modo","gestore");
  if(new URLSearchParams(location.search).get("sicurezza")==="1"&&url.searchParams.get("vista")==="centri")url.searchParams.set("sicurezza","1");
  location.replace(url.href);
}
export function enter(account){
  if(!account?.id)throw Error("Sessione non disponibile. Riprova.");
  notify();
  const url=destination("/area");
  const mode=new URLSearchParams(location.search).get("modo");
  const requested=url.searchParams.get("vista");
  if(requested==="assistenza"&&!account.desk)return location.replace("/informazioni#assistenza");
  const agenda=operatorDestination(account,location.search);
  if(agenda)return location.replace(agenda);
  if(url.searchParams.get("centro")==="nuovo")url.search="?vista=centri&centro=nuovo";
  else if(mode==="gestore"&&requested==="centri"&&url.searchParams.has("orari"))url.searchParams.set("vista","centri");
  else if(mode==="operatore"&&!requested)url.search="?vista=centri";
  else if(mode==="gestore"&&!(url.searchParams.has("center")&&managedViews.includes(requested)))
    url.search="?vista=centri";
  else if(!requested)url.searchParams.set("vista",(!account.operatorOnly&&account.managed||account.role==="admin")?"centri":"mine");
  if(new URLSearchParams(location.search).get("sicurezza")==="1"&&url.searchParams.get("vista")==="centri")url.searchParams.set("sicurezza","1");
  if(requested==="centri"&&new URLSearchParams(location.search).get("pannello")==="rete")url.searchParams.set("pannello","rete");
  if(account.role==="admin"&&requested==="centri"&&new URLSearchParams(location.search).get("pannello")==="demo"){
    const day=new URLSearchParams(location.search).get("data");
    url.search="?vista=centri&pannello=demo";
    if(/^\d{4}-\d{2}-\d{2}$/.test(day||""))url.searchParams.set("data",day);
  }
  if(requested==="centri"&&(url.hash==="#planning"||url.searchParams.get("pannello")==="demo"&&demoTool(url.hash.slice(1)))&&["demo","rete"].includes(url.searchParams.get("pannello"))){
    const venue=new URLSearchParams(location.search).get("center");
    if(venue&&/^(?:comun-nuovo|tp-venue-[a-f0-9-]{36})$/i.test(venue))url.searchParams.set("center",venue);
  }
  if(new URLSearchParams(location.search).get("pannello")==="avvisi")url.searchParams.set("pannello","avvisi");
  location.replace(url.href);
}
