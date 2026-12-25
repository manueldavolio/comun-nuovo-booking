import {renderSpazi,bindSpazi} from './spazi.mjs';
import {renderClub,bindClub} from './club.mjs';
import {renderPassaporto,bindPassaporto} from './passaporto.mjs';
import {renderServizi,bindServizi} from './servizi.mjs';
import {renderAnalisi,bindAnalisi} from './analisi.mjs';
import {renderRichieste,bindRichieste} from './richieste.mjs';
import {shortcuts} from "./scopri.mjs";
import {renderScopri,bindScopri} from './scopri.mjs';
import {renderStasera,bindStasera} from './stasera.mjs';
import {renderSfide,bindSfide} from './sfide.mjs';
import {renderLastminute,bindLastminute} from './lastminute.mjs';
import {renderCommunity,bindCommunity} from './community.mjs';
import {renderSport,bindSport} from './sport.mjs';
import {renderAcademy,bindAcademy} from './academy.mjs';
import {renderGames,bindGames} from './games.mjs';
import {syncAlerts,stopAlerts,openAlerts,alertSettings} from './alerts.mjs';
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
import {renderBook,bindBook,renderMine,bindMine,openShare,openPortalLink,resetBooking,bookOffer} from './player.mjs';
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
const lab=location.pathname==="/gioca/prova";
const rete=location.pathname==="/gioca/area";
const venueKey=rete?"tp-venue":lab?"tp-venue-lab":office?"ca-office-venue":"ca-venue";
const publicEntry="/centri/apri",guestEntry=publicEntry+"?vista=book";
const installed=location.pathname==="/centri/gestore" || navigator.standalone===true ||
  window.matchMedia?.("(display-mode: standalone), (display-mode: fullscreen)")?.matches;
const adminEntry=installed?"/centri/gestore":"/admin/campi";
const adminLogin=installed?"/centri/gestore/login":"/admin/login?next=/admin/campi";
const publicViews=['community','sport','academy','book','games','mine','team','board','food','account'];
const staffViews=['community','sport','academy','admin','studio','finance','kitchen','settings','assistant','import','account'];
const guestMessage="Prenotazioni e notifiche restano visibili su questo dispositivo finché non esci o cancelli i dati del browser.";
const h={rete,office,isolated,lab,esc,eur,icon,date,run,go,toast,render,modal,close,login,roles,choose,selectCenter,newCenter,logout,
  openAlerts:()=>alertSettings(h),alertSettings:()=>alertSettings(h),
  network:a=>api(a),bookOffer:i=>bookOffer(h,i),propose:i=>propose(h,i),publish:(...args)=>publish(h,...args),partners,launchpad:sections,portalUrl,
  overview:async()=>(await api({type:"overview"})).items,
  search:async data=>(await api({...data,type:"search"})).items,
  quote:a=>quote(h.c,h.u,a,h.ctx),slots:a=>slots(h.c,h.u,a,h.ctx),player:{},url:location.pathname};
function portalUrl(vista){
  if(h.single){
    const url=new URL(publicEntry,location.origin);
    // Sharing a booking page explicitly requests the public portal, even on a staff device.
    url.searchParams.set('vista',publicViews.includes(vista)?vista:'book');
    return url.href;
  }
  const u=new URL(location.pathname,location.origin);
  if(office)u.searchParams.set('gestione','1');
  const preset=h.demo&&['comun-','nord-'].find(k=>selected===k+h.u.id);
  if(preset)u.searchParams.set('prova',preset.slice(0,-1));
  else u.searchParams.set("center",selected);
  if(vista!=="book")u.searchParams.set('vista',vista);
  return u.href;
}
function sessionUrl(vista){
  if(!h.staff)return portalUrl(vista);
  const url=new URL(adminEntry,location.origin);
  if(staffViews.includes(vista)&&vista!=='admin')url.searchParams.set('vista',vista);
  return url.href;
}
function sections(host,staff=false){
  if(host.rete||host.lab)return shortcuts(host,staff);
  if(!host.single)return launchpad(host,staff);
  const links=staff?
    [['assistant','sparkles','Assistente'],['import','download','Importa BGT'],['settings','settings','Centro']]:
    [['games','users','Partite aperte'],['team','shield','Squadre'],['board','trophy','Offerte e tornei'],...(host.c.food?.enabled?[['food','coffee','Menu e tavoli']]:[])];
  links.push(['community','users','Community'],['sport','trophy','Presenze e ranking'],['academy','calendar','Academy']);
  return `<nav class="nt-links ${staff?'nt-staff':''}" aria-label="${staff?'Gestione':'Servizi'} del centro">
    ${links.map(([key,i,label])=>`<button data-nav="${key}" ${host.tab===key?'aria-current="page"':''}>${icon(i,19)} ${label}</button>`).join("")}
    </nav>${host.guest&&host.tab==='book'?guestNote():''}`;
}
function guestNote(){
  return `<p class="ca-device">${icon('user',17)}<span>${guestMessage}</span></p>`;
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
  if(h.staff){location.replace(adminLogin);return}
  if(h.single&&!window.courtsAuth?.sign){go('account');return}
  if(!window.courtsAuth){
    if(!h.u?.id)location.href="/signin-with-chatgpt?return_to="+encodeURIComponent(location.pathname+location.search);
    else go('account');
    return;
  }
  const f=modal("Accedi a Campi Aperti",`<div class="tabs"><button class="active" type="button" data-sign="in">Accedi</button><button type="button" data-sign="up">Registrati</button></div>
    <label hidden>Nome e cognome<input name="name" autocomplete="name" maxlength="60"></label>
    <label>Email<input name="email" type="email" autocomplete="email" required></label>
    <label>Password<input type="password" name="password" required ${h.single?'':'minlength="8"'} autocomplete="current-password"></label>
    <button class="btn primary" type="submit">Accedi</button>`,
    async d=>{const wait=await window.courtsAuth.sign(f.dataset.mode==="up",d);
      if(wait){modal("Controlla la posta","<p>Apri il link ricevuto via email per confermare il tuo account.</p>");return false}
      close();await init();});
  f.querySelectorAll("[data-sign]").forEach(b=>b.onclick=()=>{
    f.dataset.mode=b.dataset.sign;
    f.querySelectorAll("[data-sign]").forEach(t=>t.classList.toggle("active",t===b));
    f.elements.namedItem("name").parentElement.hidden=b.dataset.sign!=="up";
    if(h.single){
      const password=f.elements.namedItem("password");
      password.minLength=b.dataset.sign==="up"?8:1;
      password.autocomplete=b.dataset.sign==="up"?"new-password":"current-password";
    }
    f.querySelector("[type=submit]").textContent=b.dataset.sign==="up"?"Crea account":"Accedi";
  });
}
async function logout(){
  if(h.single){
    if(busy)return toast("Attendi il completamento dell’operazione.");
    if(h.guest){
      modal('Uscire da questo dispositivo?',`<p>Le prenotazioni e le iscrizioni restano valide. Se esci, non potrai più gestirle o ritrovare gli avvisi di questa sessione.</p>
        <button class="btn danger" type="submit">Esci dal dispositivo</button>`,endSession);
      return;
    }
    return endSession();
  }
  stopAlerts();
  if(!window.courtsAuth){location.href="/signout-with-chatgpt?return_to=/";return}
  await window.courtsAuth.logout();location.reload();
}
async function endSession(){
  await window.courtsAuth.logout();
  try{
    if(!h.staff)sessionStorage.removeItem("ca-share");
    if(h.guest){
      localStorage.removeItem('ca-alerts-v1:app:'+h.u.id+':device');
      localStorage.removeItem('ca-alerts-v1:app:'+h.u.id+':center:'+h.c.id);
    }
    localStorage.setItem(h.staff?'ca-staff-exit':'ca-player-exit',String(Date.now()));
  }catch{}
  stop();
  location.replace(h.staff?adminLogin:guestEntry);
}
async function api(action,id=selected){
  if(h.single&&(action.type.startsWith('net.')||['newCenter','invite','accept'].includes(action.type)))throw new Error('Funzione non disponibile per questo centro.');
  const signal=h.single?controller?.signal:undefined;
  const token=h.staff?'':await window.courtsAuth?.token();
  const endpoint=rete?"/api/portale/rete":h.staff?'/api/admin/campi':office?"/api/centri?gestione=1":"/api/centri";
  const r=lab?await window.courtsAuth.prova({action,centerId:id,revision:version}):await fetch(endpoint,{method:"POST",credentials:"same-origin",cache:"no-store",signal,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify({action,centerId:id,revision:version})});
  const data=await r.json().catch(()=>({error:"Connessione non disponibile. Riprova."}));
  if(signal?.aborted)throw new DOMException('Sessione terminata','AbortError');
  if(h.staff&&(r.status===401||data.login||r.redirected)){
    stop();location.replace(adminLogin);throw new Error("Accedi nuovamente come gestore.");
  }
  if(!r.ok||data.error){
    if(data.login&&token&&h.single&&window.courtsAuth?.signOutAccount){await window.courtsAuth.signOutAccount();location.reload()}
    if(data.login&&window.courtsAuth&&!h.single){await window.courtsAuth.logout();location.reload()}
    if(data.login&&!window.courtsAuth){location.href="/signin-with-chatgpt?return_to="+encodeURIComponent(location.pathname+location.search)}
    const e=new Error(data.error||"Errore di rete");e.status=r.status;throw e;
  }
  return data;
}
function hydrate(d){
  state=d;current=d.center;version=d.revision;
  Object.assign(h,{centers,c:d.center,u:d.u,isStaff:d.u.role!=="player",today:d.today,time:d.time,ctx:{today:d.today,time:d.time,now:d.now},demo:d.demo,director:d.director,channel:d.channel,online:d.online,whatsapp:d.whatsapp,player:{...d.u,role:'player'}});
  h.guest=h.single&&!h.staff&&(d.auth?.guest||d.u.guest||d.u.id?.startsWith('ospite-'));
  syncAlerts(h);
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
  if(!selected||!force&&(busy||document.hidden||$("dialog[open]")||["scopri","spazi","passaporto","club","servizi","analisi","richieste","sfide","academy","sport","settings","assistant","import","team","network","kitchen","finance","studio","food","bgt"].includes(tab)))return;
  const id=selected,rev=version,d=await api({type:"get"});
  if(id===selected&&rev===version&&(force||(!busy&&!$("dialog[open]")))){
    const changed=d.revision!==rev||d.time!==h.time||d.u.role!==h.u.role||d.u.id!==h.u.id;
    hydrate(d);if(changed||force)render();
  }
}
function go(next){
  close();
  if(h.staff&&publicViews.includes(next)&&!staffViews.includes(next)){location.assign(portalUrl(next));return}
  if(h.single&&!(h.staff?staffViews:publicViews).includes(next))next=h.staff?'admin':'book';
  tab=next;render();window.scrollTo(0,0);
}
async function selectCenter(id,next="book"){
  if(busy)return;
  close();
  const d=await api({type:"get"},id);
  selected=id;h.foodBookingId="";if(!h.single)localStorage.setItem(venueKey,id);resetBooking();hydrate(d);
  go(next);
  if(!h.single&&centers.find(x=>x.id===id)?.invited)modal("Invito dello staff",`<p>Vuoi accettare l’invito di ${esc(d.center.name)}?</p><button class="btn primary">Accetta invito</button>`,async()=>{await run({type:'accept'});go('admin')});
}
function newCenter(){
  if(h.single)return;
  if(lab&&state?.auth.id!=="tp-gestore")return toast("Passa a Gestore per creare un centro di prova.");
  if(!state?.auth.id)return login();
  onboard(h,async data=>{
    const d=await api({type:'newCenter',...data});
    centers=(await api({type:'list'})).centers;
    await selectCenter(d.result.id,'book');
    if(lab){
      go('admin');
      toast("Centro di prova creato. Per cambiare la visibilità apri Portale.");
    }else if(rete){go("settings");toast("Centro inviato alla direzione per la verifica.")}else portal(h);
  });
}
function monogram(c){return c.logo?`<img class="brand-img" src="${esc(c.logo)}" referrerpolicy="no-referrer" alt="">`:`<span class="mono">${esc(c.name.split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase())}</span>`}
function choose(){
  if(h.single)return;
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
function alerts(){return openAlerts(h)}
function singleNav(){
  const links=h.staff?
    [['admin','calendar','Agenda'],['studio','sparkles','Offerte'],...(current.food?[['kitchen','coffee','Sala']]:[]),...(current.finance?[['finance','wallet','Finanze']]:[])]:
    [['book','calendar','Prenota'],['games','users','Partite'],['mine','ticket','Prenotazioni']];
  return [...links,['account','user','Profilo']];
}
function staffProfile(){
  return `<section class="mg mg-stack"><header class="spread">
    <div><p class="mg-overline">${esc(h.c.name)}</p><h1>Area gestore</h1></div>
    <button class="btn" data-nav="logout">${icon('back',17)} Esci</button></header>
    <div class="mg-grid">
      <div class="mg-box"><h2>Centro sportivo</h2><div class="mg-actions">
        <button class="btn primary" data-nav="admin">Agenda</button>
        <button class="btn" data-nav="settings">Profilo del centro</button>
        <button class="btn" data-nav="portal">Condividi portale</button>
      </div></div>
      <div class="mg-box"><h2>Preferenze</h2><div class="mg-actions">
        <button class="btn" data-nav="alertPrefs">${icon('bell',17)} Preferenze notifiche</button>
        <button class="btn" data-nav="theme">Cambia tema</button>
      </div></div>
    </div></section>`;
}
function singleControls(){
  // The shared panels also serve the full multi-centre app.
  if(tab==='book'){
    const where=root.querySelector('#where');
    if(where){
      const place=document.createElement('span');
      place.className='location';
      place.innerHTML=icon('pin',17)+' '+esc(current.city);
      where.replaceWith(place);
    }
    const empty=root.querySelector('#empty');
    if(empty){
      empty.parentElement.querySelector('p').textContent='Gli orari del centro non sono ancora disponibili.';
      empty.remove();
    }
    const closed=root.querySelector('.gm-alt p');
    if(closed)closed.textContent='Scopri le partite che cercano giocatori nei giorni di apertura.';
  }
  if(tab==='account'&&!h.staff){
    const card=root.querySelector('[data-mg="new"]')?.closest('.mg-box');
    if(card)card.innerHTML=`<h2>${h.guest?'Accesso ospite':esc(current.name)}</h2>
      <p class="muted">${h.guest?guestMessage:esc(current.address)}</p>
      <div class="mg-actions">
        ${h.guest&&window.courtsAuth?.sign?'<button class="btn" data-nav="login">Accedi o registrati</button>':''}
        <button class="btn" data-nav="alertPrefs">Preferenze notifiche</button>
        <button class="btn" data-nav="games">Partite aperte</button>
      </div>`;
  }
  if(tab==='settings'){
    root.querySelectorAll('[data-mg="invite"],[data-mg="remove"]').forEach(button=>button.remove());
    const listed=root.querySelector('#mg-branding [name="listed"]');
    if(listed){
      const label=listed.closest('label');
      label.hidden=true;
      if(label.nextElementSibling?.matches('p'))label.nextElementSibling.hidden=true;
    }
    const info=root.querySelector('.mg-box .mg-person')?.closest('.mg-box');
    if(info){
      info.querySelector('h2').textContent='Accesso gestore';
      const help=info.querySelector('.mg-info');
      if(help)help.textContent='Usa il login del centro per accedere all’agenda. Puoi uscire dalla sezione Profilo.';
    }
  }
}
function render(){
  if(!root||!current)return;
  stopHours();
  const panels=["admin","settings","assistant","import","studio","network","finance","kitchen"];
  if(tab==="analisi"&&!current.analisi)tab="scopri";
  if(!h.isStaff&&panels.includes(tab)&&!(tab==="network"&&h.director))tab="book";
  if(tab==="finance"&&!current.finance||tab==="food"&&!current.food?.enabled||h.single&&tab==='kitchen'&&!current.food)tab=h.staff?'admin':'book';
  history.replaceState(null,"",sessionUrl(tab));
  h.tab=tab;
  const admin=panels.includes(tab);
  const nav=h.single?singleNav():[["book","calendar","Prenota"],["mine","ticket","Prenotazioni"],(h.lab||h.rete)?["scopri","menu","Servizi"]:["team","users","Squadre"],...(h.isStaff?[["admin","brief","Gestione"]]:[]),["account","user","Profilo"]];
  const activeTab=admin&&(!h.single||!nav.some(([key])=>key===tab))?"admin":tab;
  const tabs=nav.map(([key,i,label])=>`<button class="${key===activeTab?"active":""}" ${key===activeTab?'aria-current="page"':''} data-nav="${key}">${icon(i)}${label}</button>`).join("");
  const theme=document.documentElement.dataset.theme==="dark";
  document.documentElement.style.setProperty("--brand",current.color);
  const renderers={spazi:renderSpazi,club:renderClub,passaporto:renderPassaporto,servizi:renderServizi,analisi:renderAnalisi,richieste:renderRichieste,scopri:renderScopri,stasera:renderStasera,sfide:renderSfide,lastminute:renderLastminute,community:renderCommunity,sport:renderSport,academy:renderAcademy,games:renderGames,board:renderStudio,studio:renderStudio,food:renderFood,kitchen:renderFood,finance:renderFinance,network:renderNetwork,bgt:renderNetwork,partner:renderNetwork,book:renderBook,mine:renderMine,admin:renderAdmin,team:renderTeam,account:renderSettings,settings:renderSettings,assistant:renderAssistant,import:renderImport};
  const unread=h.alertUnread;
  const switchPortal=h.staff?`<a class="ca-access" href="${guestEntry}">${icon('external',16)}Portale</a>`:
    `<a class="ca-access" href="${adminEntry}">${icon('shield',16)}Gestore</a>`;
  root.innerHTML=`<div class="topbar"><div class="top-inner">
    <button class="brand" data-nav="${h.single?h.staff?'admin':'book':'choose'}" aria-label="${h.single?h.staff?'Agenda del centro':'Prenota un campo':'Cambia centro'}">${monogram(current)}<span>${esc(current.name)}</span>${h.single?'':icon("chevronDown",17)}</button>
    <nav class="ca-nav">${tabs}</nav>
    <div class="quick">${h.single?switchPortal:h.demo?'<span class="demo-label">Prova</span>':office?'<span class="demo-label">Privato</span>':""}
    <button class="square" data-nav="theme" aria-label="Cambia tema">${icon(theme?"sun":"moon")}</button>
    <button class="square notification ${unread?"new":""}" data-nav="alerts" aria-label="Avvisi">${icon("bell")}</button>
    <button class="square profile" data-nav="account" aria-label="Profilo">${icon("user")}</button></div>
    </div></div>
    <main class="ca-main ${tab==="book"?"booking-main":""}">${tab==="scopri"?"":(admin||["scopri","stasera","sfide","lastminute","servizi","analisi","club","spazi","richieste","passaporto","community","sport","academy"].includes(tab))&&h.isStaff?sections(h,true):["scopri","stasera","sfide","lastminute","servizi","analisi","club","spazi","richieste","passaporto","community","sport","academy","games","food","board","bgt","partner"].includes(tab)||h.single&&tab==='team'?sections(h):""}
    ${rete&&h.isStaff&&current.application?`<p class="card" role="status"><b>${esc(({pending:"Verifica in corso",approved:"Centro approvato",rejected:"Correzioni richieste",suspended:"Centro sospeso"})[current.application.status])}</b> · ${esc(current.application.reason||(current.listed?"Visibile nel catalogo di prova.":"Centro privato. Controlla la visibilità in Portale."))}</p>`:""}
    ${["settings","studio"].includes(tab)?managerTools(h):""}
    ${h.guest&&tab==='mine'?guestNote():''}
    ${(lab||rete)&&tab==="mine"?`<div class="row"><button class="btn" data-nav="servizi">Pass QR, calendario e maltempo</button>${current.food?.enabled?'<button class="btn" data-nav="club">Terzo tempo e pacchetti</button>':""}</div>`:""}
    ${h.staff&&tab==='account'?staffProfile():renderers[tab](h)}</main>
    <footer class="ca-footer">${h.single?'':`<div class="nt-partner">${isolated?office?'<a href="/">Torna alla prova</a>':'<a href="/?gestione=1">Gestione privata</a>':''}<button data-nav="partner">Partner · BGT &amp; ASI</button>${!h.isStaff&&h.director?'<button data-nav="network">Direzione rete</button>':''}</div>`}${lab?"Prova privata · Nessun addebito":h.demo?"Versione di prova · archivio separato · nessun addebito":office?"Gestione privata · archivio separato da Comun Nuovo":"Campi Aperti · Orari italiani"}</footer>
    <nav class="ca-nav ca-mobile">${tabs}</nav>`;
  if(h.single)singleControls();
  root.querySelectorAll("[data-nav]").forEach(el=>el.onclick=()=>{
    const key=el.dataset.nav;
    if(key==="choose")return choose();
    if(key==="realHours"){go('bgt');root.querySelector('.nt-hours')?.scrollIntoView({block:'start'});return}
    if(key==="theme"){const val=theme?"light":"dark";localStorage.setItem("ca-theme",val);document.documentElement.dataset.theme=val;return render()}
    if(key==="alerts")return alerts();
    if(key==="alertPrefs")return alertSettings(h);
    if(key==="portal")return portal(h);
    if(key==="login")return login();
    if(key==="logout")return logout().catch(e=>toast(e.message));
    if(["mine","account"].includes(key)&&!h.u.id)return login();
    go(key);
  });
  const binds={spazi:bindSpazi,club:bindClub,passaporto:bindPassaporto,servizi:bindServizi,analisi:bindAnalisi,richieste:bindRichieste,scopri:bindScopri,stasera:bindStasera,sfide:bindSfide,lastminute:bindLastminute,community:bindCommunity,sport:bindSport,academy:bindAcademy,games:bindGames,board:bindStudio,studio:bindStudio,food:bindFood,kitchen:bindFood,finance:bindFinance,network:bindNetwork,bgt:bindNetwork,partner:bindNetwork,book:bindBook,mine:bindMine,admin:bindAdmin,team:bindTeam,settings:bindSettings,account:bindSettings,assistant:bindAssistant,import:bindImport};
  bindManagerTools(h);binds[tab](h);
  if(tab==='bgt'&&isolated)bindHours(h);
  const strip=root.querySelector('.nt-links');
  if(strip&&strip.scrollWidth>strip.clientWidth)strip.querySelector('[aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
async function init(){
  root=$("#courts");if(!root)return;
  h.single=window.courtsAuth?.single===true;
  h.staff=h.single&&window.courtsAuth.staff===true;
  h.url=h.single?guestEntry:location.pathname;
  h.propose=h.single?undefined:i=>propose(h,i);
  params=new URLSearchParams(location.search);
  if(!rete&&!lab&&"serviceWorker" in navigator){
    const scope=location.pathname==="/"?"/":"/centri/";
    navigator.serviceWorker.register(scope+"sw.js",{scope,updateViaCache:"none"}).catch(()=>{});
  }
  clearInterval(interval);controller?.abort();controller=new AbortController();
  const {signal}=controller;
  document.documentElement.dataset.theme=localStorage.getItem("ca-theme")||"light";
  try{
    if(h.single){
      window.addEventListener('storage',event=>{
        if(event.key!==(h.staff?'ca-staff-exit':'ca-player-exit'))return;
        stop();location.replace(h.staff?adminLogin:guestEntry);
      },{signal});
    }
    const d=await api({type:"list"});centers=d.centers;state=d;Object.assign(h,{u:d.auth,today:d.today,demo:d.demo,director:d.director});
    if(!centers.length){
      if(h.single)throw Error('Il calendario del centro non è disponibile. Riprova tra poco.');
      root.innerHTML=`<main class="ca-main stack"><h1>Campi Aperti</h1>${office?'<section class="card stack"><b>Gestione privata</b><p>Crea il tuo primo centro operativo. L’archivio parte vuoto ed è indipendente dalle prenotazioni di Comun Nuovo e dai dati di prova.</p><p>Puoi trasferire i movimenti in Gestiamola e proporre offerte a BGT con conferma separata.</p><a href="/">Torna alla prova</a></section>':'<p>Non ci sono ancora centri pubblicati.</p>'}<button class="btn primary" id="create">${d.auth.id?"Registra il primo centro":"Accedi o registrati"}</button><button class="btn" id="supply">Proponi un’offerta come fornitore</button></main>`;
      if(lab){
        root.querySelector("h1").remove();
        root.querySelector("p").textContent=d.auth.id==="tp-gestore"?"":"Nessun centro visibile in questa prova. Passa a Gestore e attiva la visibilità nel profilo del centro.";
        $("#create").textContent="Registra un centro da zero";
      }
      if(rete){
        root.querySelector("h1").textContent="La tua area";
        root.querySelector("p").textContent="Qui troverai le strutture approvate nell’anteprima. Puoi registrare un centro o provare subito con dati di esempio.";
        $("#supply").hidden=true;
        root.querySelector("main").insertAdjacentHTML("beforeend",'<a class="btn" href="/gioca/prova">Apri il centro di prova</a>');
        if(params.has("registra")){history.replaceState(null,"","/gioca/area");newCenter()}
      }
      $("#create").onclick=newCenter;$("#supply").onclick=()=>pitch(h);return;
    }
    const wanted=h.single?centers[0].id:params.get("center")||(d.demo&&params.get('prova')?params.get('prova')+'-'+d.auth.id:localStorage.getItem(venueKey));
    const vista=params.get("vista");
    // Capture the entry path before rendering replaces the URL with the current tab.
    const portalEntry=(rete||h.single&&!h.staff&&location.pathname===publicEntry)&&params.get('da')==='portale'&&
      ['book','games'].includes(vista)&&!params.has('paid')&&!params.has('quota');
    if(h.single){
      const start=h.staff?(staffViews.includes(vista)?vista:'admin'):params.has('paid')?'mine':publicViews.includes(vista)?vista:'book';
      await selectCenter(wanted,start);
      if(portalEntry&&!signal.aborted&&selected===wanted)openPortalLink(h,params,root);
    }else{
      await selectCenter(centers.find(x=>x.id===wanted)?.id||centers[0].id,params.has("paid")?"mine":["scopri","stasera","sfide","lastminute","servizi","analisi","club","spazi","richieste","passaporto","community","sport","academy","games","board","food","bgt","partner","admin","network","studio","finance","kitchen","settings","team","assistant","import",...(d.auth.id?["mine","account"]:[])].includes(vista)?vista:"book");
    }
    if(rete&&portalEntry&&!signal.aborted&&selected===wanted)openPortalLink(h,params,root);
    if(rete&&params.has("registra"))newCenter();
    if(!h.staff&&vista==="board"&&params.get("iniziativa")&&selected===wanted){
      const id=params.get("iniziativa");
      const item=[...root.querySelectorAll("[data-st-id]")].find(el=>el.dataset.stId===id);
      if(item)item.scrollIntoView({block:"center"});else toast("Questa proposta non è più disponibile.");
    }
    const pending=h.staff||lab||portalEntry?null:JSON.parse(sessionStorage.getItem("ca-share")||"null");
    const code=params.get("quota")||(pending?.center===selected?pending.code:null);
    if(!h.staff&&code&&wanted===selected){
      if(h.u.id)sessionStorage.removeItem("ca-share");
      params.delete("quota");
      await openShare(h,code);
    }
    if(signal.aborted)return;
    interval=setInterval(()=>reload().catch(()=>{}),30000);
    window.addEventListener("focus",()=>reload().catch(()=>{}),{signal});
    if(h.staff)document.addEventListener('visibilitychange',()=>{
      // The OS may resume a suspended app in a form that skips normal agenda refreshes.
      if(!document.hidden)void api({type:"list"}).catch(()=>{});
    },{signal});
    
  }catch(e){
    if(signal.aborted)return;
    root.innerHTML=`<main class="ca-main card stack"><h1>Campi Aperti</h1><p>${esc(e.message)}</p><button class="btn" id="retry">Ricarica</button>${h.single?`<a href="${h.staff?guestEntry:adminEntry}">${h.staff?'Portale giocatori':'Accesso gestore'}</a>`:''}</main>`;
    $("#retry").onclick=init;console.error(e);
  }
}
function stop(){
  stopAlerts();stopHours();clearInterval(interval);controller?.abort();close();
  document.documentElement.removeAttribute("data-theme");
  if(h.single){
    clearTimeout(noticeTimer);
    root?.replaceChildren();
    current=null;state=null;selected='';version=undefined;centers=[];busy=false;
    Object.assign(h,{u:null,c:null,player:{},meal:null,centers:[]});
    document.documentElement.style.removeProperty('--brand');
    resetBooking();
  }
}
window.addEventListener("start-centri",init);
window.addEventListener("stop-centri",stop);
window.addEventListener('pagehide',()=>{if(h.single&&root?.isConnected)stop()});
window.addEventListener('pageshow',event=>{if(event.persisted&&window.courtsAuth?.single)init()});
