import {bindHours,stopHours} from './hours.mjs';
import {renderNetwork,bindNetwork,partners,launchpad,managerTools,bindManagerTools,propose,publish,portal,pitch} from './network.mjs';
import {onboard} from './onboard.mjs';
import {renderFood,bindFood} from './food.mjs';
import {renderStudio,bindStudio} from './studio.mjs';
import {renderFinance,bindFinance} from './finance.mjs';
import {icons} from './icons.mjs';
import {renderAdmin,bindAdmin} from './admin.mjs';
import {renderTeam,bindTeam} from './team.mjs';
import {renderImport,bindImport} from './import.mjs';
import {quote,slots} from './quotes.mjs';
import {renderBook,bindBook,renderMine,bindMine,openShare,resetBooking,bookOffer} from './player.mjs';
import {renderSettings,bindSettings,renderAssistant,bindAssistant} from './manage.mjs';

const $=q=>document.querySelector(q);
const esc=x=>String(x??"").replace(/[&<>"']/g,k=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[k]));
const eur=c=>((c||0)/100).toLocaleString('it-IT',{style:'currency',currency:'EUR',minimumFractionDigits:c%100?2:0});
const date=d=>new Date(d+'T12:00Z').toLocaleDateString('it-IT',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Rome'});
const roles={owner:"Titolare",manager:"Responsabile",staff:"Staff",player:"Giocatore"};
icons.ball='<circle cx="12" cy="12" r="10"/><path d="m12 7 5 4-2 5H9l-2-5z" fill="currentColor"/><path d="M12 7V2M7 11 2.5 9m14.5 2 4.5-2M9 16l-3 4m9-4 3 4"/>';
icons.tennis='<circle cx="12" cy="12" r="10"/><path d="M3 8a9 9 0 0 1 13 13M8 3a9 9 0 0 0 13 13"/>';
const icon=(name,size=20)=>`<svg class="ui-icon" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[name]||icons.circle}</svg>`;
let params=new URLSearchParams(location.search);
let root,noticeTimer,tab="book",current=null,state,centers=[],version,selected="",busy=false,interval,controller;
const isolated=!!document.querySelector("#courts[data-isolated]");
const office=isolated&&params.get("gestione")==="1";
const venueKey=office?"ca-office-venue":"ca-venue";
const h={office,isolated,esc,eur,icon,date,run,go,toast,render,modal,close,login,roles,choose,selectCenter,newCenter,logout,
  network:a=>api(a),bookOffer:i=>bookOffer(h,i),propose:i=>propose(h,i),publish:(...args)=>publish(h,...args),partners,launchpad,portalUrl,
  overview:async()=>(await api({type:"overview"})).items,
  search:async data=>(await api({...data,type:"search"})).items,
  quote:a=>quote(h.c,h.u,a,h.ctx),slots:a=>slots(h.c,h.u,a,h.ctx),player:{},url:location.pathname};
function portalUrl(vista){
  const u=new URL(location.pathname,location.origin);
  if(office)u.searchParams.set('gestione','1');
  const preset=h.demo&&['comun-','nord-'].find(k=>selected===k+h.u.id);
  if(preset)u.searchParams.set('prova',preset.slice(0,-1));
  else u.searchParams.set("center",selected);
  if(vista!=="book")u.searchParams.set('vista',vista);
  return u.href;
}
function toast(text){
  let target=$('dialog.ca-modal[open]')||root;
  document.querySelectorAll('.ca-toast').forEach(t=>t.remove());
  const n=document.createElement("div");n.className="ca-toast";n.role="status";n.textContent=text;target.append(n);
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.remove(),4600);
}
function close(){const d=$("dialog.ca-modal");if(d){d.close();d.remove()}}
function modal(title,body,cb){
  close();const d=document.createElement("dialog");d.className="ca-modal";d.setAttribute("aria-label",title);
  d.innerHTML=`<div class="ca-modaltop"><h2>${esc(title)}</h2><button aria-label="Chiudi" type="button" class="square" data-dismiss>${icon("close")}</button></div><form class="stack">${body}<div class="error" role="alert" hidden></div></form>`;
  document.body.appendChild(d);const form=d.querySelector("form");
  d.querySelector("[data-dismiss]").onclick=close;
  d.addEventListener("close",()=>d.remove());
  d.addEventListener("click",e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.x||e.clientX>r.right||e.clientY<r.y||e.clientY>r.bottom)close()}});
  let saving=false;
  form.onsubmit=async e=>{
    e.preventDefault();if(!cb||saving)return;
    saving=true;const error=form.querySelector('[role=alert]');const submit=e.submitter;
    if(submit)submit.disabled=true;
    try{const r=await cb(Object.fromEntries(new FormData(form)),form,e.submitter);
      if(r!==false&&d.open){d.close();d.remove()}}
    catch(err){error.hidden=false;error.textContent=err.message;error.scrollIntoView({block:"nearest"})}
    finally{saving=false;if(submit)submit.disabled=false}
  };
  d.showModal();return form;
}
function login(){
  if(!window.courtsAuth){
    if(!h.u?.id)location.href="/signin-with-chatgpt?return_to="+encodeURIComponent(location.pathname+location.search);
    else go('account');
    return;
  }
  const f=modal("Accedi a Campi Aperti",`<div class="tabs"><button class="active" type="button" data-sign="in">Accedi</button><button type="button" data-sign="up">Registrati</button></div>
    <label hidden>Nome e cognome<input name="name" autocomplete="name" maxlength="60"></label>
    <label>Email<input name="email" type="email" autocomplete="email" required></label>
    <label>Password<input type="password" name="password" required minlength="8" autocomplete="current-password"></label>
    <button class="btn primary" type="submit">Accedi</button>`,
    async d=>{const wait=await window.courtsAuth.sign(f.dataset.mode==="up",d);
      if(wait){modal("Controlla la posta","<p>Apri il link ricevuto via email per confermare il tuo account.</p>");return false}
      close();await init();});
  f.querySelectorAll("[data-sign]").forEach(b=>b.onclick=()=>{
    f.dataset.mode=b.dataset.sign;
    f.querySelectorAll("[data-sign]").forEach(t=>t.classList.toggle("active",t===b));
    f.elements.namedItem("name").parentElement.hidden=b.dataset.sign!=="up";
    f.querySelector("[type=submit]").textContent=b.dataset.sign==="up"?"Crea account":"Accedi";
  });
}
async function logout(){
  if(!window.courtsAuth){location.href="/signout-with-chatgpt?return_to=/";return}
  await window.courtsAuth.logout();location.reload();
}
async function api(action,id=selected){
  const token=await window.courtsAuth?.token();
  const r=await fetch(office?"/api/centri?gestione=1":"/api/centri",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify({action,centerId:id,revision:version})});
  const data=await r.json().catch(()=>({error:"Connessione non disponibile. Riprova."}));
  if(!r.ok||data.error){
    if(data.login&&window.courtsAuth){await window.courtsAuth.logout();location.reload()}
    if(data.login&&!window.courtsAuth){location.href="/signin-with-chatgpt?return_to="+encodeURIComponent(location.pathname+location.search)}
    const e=new Error(data.error||"Errore di rete");e.status=r.status;throw e;
  }
  return data;
}
function hydrate(d){
  state=d;current=d.center;version=d.revision;
  Object.assign(h,{centers,c:d.center,u:d.u,isStaff:d.u.role!=="player",today:d.today,time:d.time,ctx:{today:d.today,time:d.time,now:d.now},demo:d.demo,director:d.director,channel:d.channel,online:d.online,whatsapp:d.whatsapp,player:{...d.u,role:'player'}});
}
async function run(action){
  if(busy)throw new Error("Operazione in corso, attendi.");
  const id=selected;busy=true;
  try{
    const d=await api(action,id);
    if(id!==selected)throw new Error("Centro cambiato. Controlla l’agenda.");
    if(["branding","settings","accept"].includes(action.type))centers=(await api({type:"list"})).centers;
    hydrate(d);
    if(!["seriesPreview","plan","importPreview","share"].includes(action.type))render();
    return d.result;
  }catch(e){if(e.status===409){await reload(true).catch(()=>{})}toast(e.message);throw e}
  finally{busy=false}
}
async function reload(force=false){
  if(!selected||!force&&(busy||document.hidden||$("dialog[open]")||["settings","assistant","import","team","network","kitchen","finance","studio","food","bgt"].includes(tab)))return;
  const id=selected,rev=version,d=await api({type:"get"});
  if(id===selected&&rev===version&&(force||(!busy&&!$("dialog[open]")))){
    const changed=d.revision!==rev||d.time!==h.time||d.u.role!==h.u.role;
    hydrate(d);if(changed||force)render();
  }
}
function go(next){close();tab=next;render();window.scrollTo(0,0)}
async function selectCenter(id,next="book"){
  if(busy)return;
  close();
  const d=await api({type:"get"},id);
  selected=id;h.foodBookingId="";localStorage.setItem(venueKey,id);resetBooking();hydrate(d);
  history.replaceState(null,"",portalUrl(next));
  go(next);
  if(centers.find(x=>x.id===id)?.invited)modal("Invito dello staff",`<p>Vuoi accettare l’invito di ${esc(d.center.name)}?</p><button class="btn primary">Accetta invito</button>`,async()=>{await run({type:'accept'});go('admin')});
}
function newCenter(){
  if(!state?.auth.id)return login();
  onboard(h,async data=>{
    const d=await api({type:'newCenter',...data});
    centers=(await api({type:'list'})).centers;
    await selectCenter(d.result.id,'book');
    portal(h);
  });
}
function monogram(c){return c.logo?`<img class="brand-img" src="${esc(c.logo)}" referrerpolicy="no-referrer" alt="">`:`<span class="mono">${esc(c.name.split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase())}</span>`}
function choose(){
  const f=modal("Scegli un centro",`<label class="ca-search">${icon("search")}<input type="search" placeholder="Centro, comune o sport"></label><section class="stack" id="ca-results"></section>${isolated?office?'<a class="btn" href="/">Torna ai centri di prova</a>':'<a class="btn primary" href="/?gestione=1">Apri gestione privata</a>':''}<button type="button" id="ca-new" class="btn">${icon("plus")}Registra un centro</button>`);
  f.querySelector("#ca-new").onclick=newCenter;
  const update=()=>{
    const q=f.querySelector("input").value.trim().toLowerCase();
    const found=centers.filter(c=>[c.name,c.city,c.address,...c.sports].join(" ").toLowerCase().includes(q));
    const box=f.querySelector("#ca-results");
    box.innerHTML=found.map(c=>`<button class="venue ${selected===c.id?"here":""}" type="button" data-center="${esc(c.id)}">${monogram(c)}<span><b>${esc(c.name)}</b><small>${esc(c.city)} · ${esc(c.sports.join(", ")||"Nessun campo")}</small><small>${c.invited?"Invito da accettare":roles[c.role]}</small></span>${icon(c.id===selected?"check":"chevronRight")}</button>`).join("")||'<p class="muted">Nessun centro corrispondente.</p>';
    box.querySelectorAll("[data-center]").forEach(el=>el.onclick=()=>selectCenter(el.dataset.center,(el.dataset.center===selected||tab==="admin")?tab:"book").catch(e=>toast(e.message)));
  };f.querySelector("input").oninput=update;update();
}
function alerts(){
  modal("Avvisi del centro",current.notifications.slice().reverse().map(n=>`<div class="notice"><b>${esc(n.text)}</b><small>${new Date(n.at).toLocaleString('it-IT',{timeZone:'Europe/Rome',dateStyle:'short',timeStyle:'short'})}</small></div>`).join("")||"Nessun nuovo avviso.");
  localStorage.setItem("ca-notice-"+selected,current.notifications.at(-1)?.id||"");$(".notification")?.classList.remove("new");
}
function render(){
  if(!root||!current)return;
  stopHours();
  const panels=["admin","settings","assistant","import","studio","network","finance","kitchen"];
  if(!h.isStaff&&panels.includes(tab)&&!(tab==="network"&&h.director))tab="book";
  if(tab==="finance"&&!current.finance||tab==="food"&&!current.food?.enabled)tab="book";
  history.replaceState(null,"",portalUrl(tab));
  h.tab=tab;
  const admin=panels.includes(tab);
  const nav=[["book","calendar","Prenota"],["mine","ticket","Prenotazioni"],["team","users","Squadre"],...(h.isStaff?[["admin","brief","Gestione"]]:[]),["account","user","Profilo"]];
  const tabs=nav.map(([key,i,label])=>`<button class="${key===(admin?"admin":tab)?"active":""}" data-nav="${key}">${icon(i)}${label}</button>`).join("");
  const theme=document.documentElement.dataset.theme==="dark";
  document.documentElement.style.setProperty("--brand",current.color);
  const renderers={board:renderStudio,studio:renderStudio,food:renderFood,kitchen:renderFood,finance:renderFinance,network:renderNetwork,bgt:renderNetwork,partner:renderNetwork,book:renderBook,mine:renderMine,admin:renderAdmin,team:renderTeam,account:renderSettings,settings:renderSettings,assistant:renderAssistant,import:renderImport};
  const unread=current.notifications.length&&current.notifications.at(-1).id!==localStorage.getItem('ca-notice-'+selected);
  root.innerHTML=`<div class="topbar"><div class="top-inner">
    <button class="brand" data-nav="choose" aria-label="Cambia centro">${monogram(current)}<span>${esc(current.name)}</span>${icon("chevronDown",17)}</button>
    <nav class="ca-nav">${tabs}</nav>
    <div class="quick">${h.demo?'<span class="demo-label">Prova</span>':office?'<span class="demo-label">Privato</span>':""}
    <button class="square" data-nav="theme" aria-label="Cambia tema">${icon(theme?"sun":"moon")}</button>
    <button class="square notification ${unread?"new":""}" data-nav="alerts" aria-label="Avvisi">${icon("bell")}</button>
    <button class="square profile" data-nav="account" aria-label="Profilo">${icon("user")}</button></div>
    </div></div>
    <main class="ca-main ${tab==="book"?"booking-main":""}">${admin&&h.isStaff?launchpad(h,true):["food","board","bgt","partner"].includes(tab)?launchpad(h):""}
    ${["settings","studio"].includes(tab)?managerTools(h):""}
    ${renderers[tab](h)}</main>
    <footer class="ca-footer"><div class="nt-partner">${isolated?office?'<a href="/">Torna alla prova</a>':'<a href="/?gestione=1">Gestione privata</a>':''}<button data-nav="partner">Partner · BGT &amp; ASI</button>${!h.isStaff&&h.director?'<button data-nav="network">Direzione rete</button>':''}</div>${h.demo?"Versione di prova · archivio separato · nessun addebito":office?"Gestione privata · archivio separato da Comun Nuovo":"Campi Aperti · Orari italiani"}</footer>
    <nav class="ca-nav ca-mobile">${tabs}</nav>`;
  root.querySelectorAll("[data-nav]").forEach(el=>el.onclick=()=>{
    const key=el.dataset.nav;
    if(key==="choose")return choose();
    if(key==="realHours"){go('bgt');root.querySelector('.nt-hours')?.scrollIntoView({block:'start'});return}
    if(key==="theme"){const val=theme?"light":"dark";localStorage.setItem("ca-theme",val);document.documentElement.dataset.theme=val;return render()}
    if(key==="alerts")return alerts();
    if(["mine","account"].includes(key)&&!h.u.id)return login();
    go(key);
  });
  const binds={board:bindStudio,studio:bindStudio,food:bindFood,kitchen:bindFood,finance:bindFinance,network:bindNetwork,bgt:bindNetwork,partner:bindNetwork,book:bindBook,mine:bindMine,admin:bindAdmin,team:bindTeam,settings:bindSettings,account:bindSettings,assistant:bindAssistant,import:bindImport};
  bindManagerTools(h);binds[tab](h);
  if(tab==='bgt'&&isolated)bindHours(h);
  const strip=root.querySelector('.nt-links');
  if(strip&&strip.scrollWidth>strip.clientWidth)strip.querySelector('[aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
async function init(){
  root=$("#courts");if(!root)return;
  params=new URLSearchParams(location.search);
  if("serviceWorker" in navigator){
    const scope=location.pathname==="/"?"/":"/centri/";
    navigator.serviceWorker.register(scope+"sw.js",{scope,updateViaCache:"none"}).catch(()=>{});
  }
  clearInterval(interval);controller?.abort();controller=new AbortController();
  document.documentElement.dataset.theme=localStorage.getItem("ca-theme")||"light";
  try{
    const d=await api({type:"list"});centers=d.centers;state=d;Object.assign(h,{u:d.auth,today:d.today,demo:d.demo,director:d.director});
    if(!centers.length){
      root.innerHTML=`<main class="ca-main stack"><h1>Campi Aperti</h1>${office?'<section class="card stack"><b>Gestione privata</b><p>Crea il tuo primo centro operativo. L’archivio parte vuoto ed è indipendente dalle prenotazioni di Comun Nuovo e dai dati di prova.</p><p>Puoi trasferire i movimenti in Gestiamola e proporre offerte a BGT con conferma separata.</p><a href="/">Torna alla prova</a></section>':'<p>Non ci sono ancora centri pubblicati.</p>'}<button class="btn primary" id="create">${d.auth.id?"Registra il primo centro":"Accedi o registrati"}</button><button class="btn" id="supply">Proponi un’offerta come fornitore</button></main>`;
      $("#create").onclick=newCenter;$("#supply").onclick=()=>pitch(h);return;
    }
    const wanted=params.get("center")||(d.demo&&params.get('prova')?params.get('prova')+'-'+d.auth.id:localStorage.getItem(venueKey));
    const vista=params.get("vista");
    await selectCenter(centers.find(x=>x.id===wanted)?.id||centers[0].id,params.has("paid")?"mine":["board","food","bgt","partner","admin","network","studio","finance","kitchen","settings","team","assistant","import",...(d.auth.id?["mine","account"]:[])].includes(vista)?vista:"book");
    if(vista==="board"&&params.get("iniziativa")&&selected===wanted){
      const id=params.get("iniziativa");
      const item=[...root.querySelectorAll("[data-st-id]")].find(el=>el.dataset.stId===id);
      if(item)item.scrollIntoView({block:"center"});else toast("Questa proposta non è più disponibile.");
    }
    const pending=JSON.parse(sessionStorage.getItem("ca-share")||"null");
    const code=params.get("quota")||(pending?.center===selected?pending.code:null);
    if(code&&wanted===selected){
      if(h.u.id)sessionStorage.removeItem("ca-share");
      params.delete("quota");
      await openShare(h,code);
    }
    interval=setInterval(()=>reload().catch(()=>{}),30000);
    window.addEventListener("focus",()=>reload().catch(()=>{}),{signal:controller.signal});
    
  }catch(e){
    root.innerHTML=`<main class="ca-main card stack"><h1>Campi Aperti</h1><p>${esc(e.message)}</p><button class="btn" id="retry">Ricarica</button></main>`;
    $("#retry").onclick=init;console.error(e);
  }
}
window.addEventListener("start-centri",init);
window.addEventListener("stop-centri",()=>{stopHours();clearInterval(interval);controller?.abort();close();document.documentElement.removeAttribute("data-theme")});
