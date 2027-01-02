import {openTapLink} from "./tap-link.mjs";
import {renderGames,bindGames} from './games.mjs';
import {syncAlerts,stopAlerts,openAlerts,alertSettings} from './alerts.mjs';
import {bindHours,stopHours} from './hours.mjs';
import {renderNetwork,bindNetwork,partners,launchpad,managerTools,bindManagerTools,propose,publish,portal,pitch} from './network.mjs';
import {onboard} from './onboard.mjs';
import {renderFood,bindFood} from './food.mjs';
import {renderStudio,bindStudio} from './studio.mjs';
import {renderFinance,bindFinance} from './finance.mjs';
import {icons} from './icons.mjs';
import {renderAdmin,bindAdmin,focusAdminBooking} from './admin.mjs';
import {renderTeam,bindTeam} from './team.mjs';
import {renderImport,bindImport} from './import.mjs';
import {quote,slots} from './quotes.mjs';
import {extraTimeNotice,bindExtraTime,renderBook,bindBook,renderMine,bindMine,focusMineBooking,openShare,resetBooking,bookOffer} from './player.mjs';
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
const tap=location.pathname==="/area";
const publicEntry=tap?"/area":"/centri/apri",guestEntry=publicEntry+"?vista=book";
const installed=location.pathname==="/centri/gestore" || navigator.standalone===true ||
  window.matchMedia?.("(display-mode: standalone), (display-mode: fullscreen)")?.matches;
const adminEntry=tap?"/area":installed?"/centri/gestore":"/admin/campi";
const adminLogin=tap?"/accedi?modo=gestore":installed?"/centri/gestore/login":"/admin/login?next=/admin/campi";
const publicViews=['book','games','mine','team','board','food','account'];
const staffViews=['admin','studio','finance','kitchen','settings','assistant','import','account'];
const guestMessage="Prenotazioni e notifiche restano visibili su questo dispositivo finché non esci o cancelli i dati del browser.";
const h={tap,office,isolated,esc,eur,icon,date,run,go,toast,render,modal,close,login,roles,choose,selectCenter,newCenter,logout,
  openAlerts:()=>alertSettings(h),alertSettings:()=>alertSettings(h),
  network:a=>api(a),bookOffer:i=>bookOffer(h,i),propose:i=>propose(h,i),publish:(...args)=>publish(h,...args),partners,launchpad:sections,portalUrl,
  overview:async()=>(await api({type:"overview"})).items,
  search:async data=>(await api({...data,type:"search"})).items,
  quote:a=>quote(h.c,h.u,a,h.ctx),slots:a=>slots(h.c,h.u,a,h.ctx),player:{},url:location.pathname};
function portalUrl(vista){
  if(h.single){
    const url=new URL(publicEntry,location.origin);
    if(tap&&selected)url.searchParams.set('center',selected);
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
  if(tap){
    url.searchParams.set('center',selected);
    url.searchParams.set('vista',vista==='account'?'staff-profile':vista);
  }else if(staffViews.includes(vista)&&vista!=='admin')url.searchParams.set('vista',vista);
  return url.href;
}
function sections(host,staff=false){
  if(!host.single)return launchpad(host,staff);
  const links=staff?
    [['assistant','sparkles','Assistente'],...(!host.tap||['owner','manager'].includes(host.u.role)?[['import','download',host.tap?'Importa CSV':'Importa BGT']]:[]),['settings','settings','Centro']]:
    [['games','users','Partite aperte'],['team','shield','Squadre'],['board','trophy','Offerte e tornei'],...(host.c.food?.enabled?[['food','coffee','Menu e tavoli']]:[])];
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
  if(tap&&form.elements.customerEmail&&h.u?.email){
    form.elements.customerEmail.value=h.u.email;
    form.elements.customerEmail.readOnly=true;
  }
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
  if(h.practice){
    const mark=document.createElement("small");
    mark.className="tap-proof";
    mark.textContent="Demo privata · solo dati di prova, nessun invio o addebito";
    form.prepend(mark);
    form.querySelectorAll('[data-copy],[data-st-action="share"]').forEach(el=>el.remove());
    const phone=form.elements.namedItem("phone");
    if(phone?.required&&!phone.value)phone.value="0000000000";
  }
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
  if(tap)return window.courtsAuth.logout();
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
  if(h.practice&&!id)id=params.get("center");
  const signal=h.single?controller?.signal:undefined;
  const token=tap||h.staff?'':await window.courtsAuth?.token();
  const endpoint=tap?"/api/portale/area":h.staff?'/api/admin/campi':office?"/api/centri?gestione=1":"/api/centri";
  const r=await fetch(endpoint,{method:"POST",credentials:"same-origin",cache:"no-store",signal,headers:{"Content-Type":"application/json",...(tap?{"X-Tap-Profile":window.courtsAuth.profile}:{}),...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify({action,centerId:id,revision:version,...(tap?{workspace:h.staff?"manage":"play",...(h.practice?{practice:true}:{})}:{})})});
  const data=await r.json().catch(()=>({error:"Connessione non disponibile. Riprova."}));
  if(signal?.aborted)throw new DOMException('Sessione terminata','AbortError');
  if(tap&&(r.status===401||data.login||r.redirected)){
    stop();window.courtsAuth.loginPage();throw Error("Accedi nuovamente.");
  }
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
  if(!h.practice)syncAlerts(h);
}
async function run(action){
  if(busy)throw new Error("Operazione in corso, attendi.");
  const id=selected;busy=true;
  try{
    const d=await api(action,id);
    if(id!==selected)throw new Error("Centro cambiato. Controlla l’agenda.");
    if(tap&&["bookingPreview","bookingApply"].includes(action.type)){
      version=d.revision;
      if(d.added?.length)h.c.bookings.push(...d.added);
      return d.result;
    }
    if(["branding","settings","accept"].includes(action.type))centers=(await api({type:"list"})).centers;
    hydrate(d);
    if(!["seriesPreview","plan","importPreview","share"].includes(action.type))render();
    return d.result;
  }catch(e){
    if(e.status===409){
      e.refreshed=await reload(true).catch(()=>false);
      if(action.type==="book"&&action.asPlayer)throw e; // checkout replaces the stale summary
    }
    toast(e.message);throw e
  }
  finally{busy=false}
}
async function reload(force=false){
  if(!selected||!force&&(busy||document.hidden||$("dialog[open]")||["settings","assistant","import","team","network","kitchen","finance","studio","food","bgt"].includes(tab)))return;
  const id=selected,rev=version,d=await api({type:"get"});
  if(id===selected&&rev===version&&(force||(!busy&&!$("dialog[open]")))){
    const changed=d.revision!==rev||d.time!==h.time||d.u.role!==h.u.role||d.u.id!==h.u.id;
    hydrate(d);if(changed||force)render();
    return true;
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
  if(tap){
    if(h.staff){location.assign("/area?vista=centri");return}
    const view=publicViews.includes(tab)?tab:"book";
    modal("Scegli un centro",centers.map(c=>`<a class="btn" href="/area?vista=${view}&amp;center=${encodeURIComponent(c.id)}">${esc(c.name)} · ${esc(c.city)}</a>`).join(""));
    return;
  }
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
function openBookingAlert(id,profile,center,view){
  if(!tap||!h.single||!profile||profile!==window.courtsAuth?.profile||
     !center||center!==selected||center!==h.c?.id||view!==h.tab)return;
  // The practice calendar uses a synthetic manager identity after the server's
  // separate director and MFA checks. Never use that identity for live slots.
  const rehearsal=h.practice&&view==="admin"&&h.staff&&h.isStaff&&window.courtsAuth?.director===true&&
    /^tp-venue-d3e00000-0000-4000-8000-[0-9a-f]{12}$/.test(center)&&
    h.u?.id==="tp-d3e00000-0000-4000-8000-000000000000";
  if(profile!==h.u?.id&&!rehearsal)return;
  const staff=view==="admin"&&h.staff&&h.isStaff&&["owner","manager","staff"].includes(h.u.role);
  const player=view==="mine"&&!h.staff&&!h.isStaff&&h.u.role==="player";
  if(!staff&&!player)return;
  // The fragment is a lookup key only. A booking may have moved since the alert.
  const b=h.c.bookings.find(item=>item.id===id);
  const field=b&&h.c.resources.find(r=>r.id===b.resourceId);
  if(!b||!["confirmed","cancelled"].includes(b.status)||b.beforeCancel==="block"||b.paused||
     (player&&(b.userId!==profile||!field||field.public===false)))
    return toast("Prenotazione non disponibile. Controlla gli avvisi più recenti.");
  if(staff)focusAdminBooking(h,b);
  else focusMineBooking(h,b);
  const row=[...root.querySelectorAll('[data-a="info"],[data-detail]')].find(el=>(el.dataset.detail??el.dataset.id)===id);
  row?.scrollIntoView?.({block:"center",inline:"nearest"});
  const cancelled=b.status==="cancelled";
  const status=cancelled?(b.lateCancellation?"Disdetta tardiva":"Prenotazione annullata"):
    b.noShowAt?"Assenza registrata":"Prenotazione confermata";
  const balance=b.total-b.paid;
  const payment=balance>0?(b.originTable==="bookings"?"Saldo da verificare":(staff?"Da incassare ":"Da pagare ")+eur(balance)):"Pagata";
  // Keep the notification preview read-only, including cancelled appointments.
  modal(status,`<strong>${esc(h.c.name)}</strong>
    <div class="summary-top"><b>${esc(field?.name||"Campo archiviato")} · ${esc(b.sport)}</b>
      <span>${esc(date(b.date))} ${esc(b.date.slice(0,4))} · ${esc(b.start)}–${esc(b.end)}</span></div>
    ${staff&&b.name?`<p>${esc(b.name)}</p>`:""}
    ${cancelled?"":`<div class="spread"><b>Totale ${eur(b.total)}</b><span>${payment}</span></div>`}`);
}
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
  if(tap){
    const row=document.createElement('div');
    row.className='tap-context';
    const label=window.courtsAuth.director?'Direzione':window.courtsAuth.managed?'I miei centri':'Area gestore';
    const venue=esc(current.name);
    row.innerHTML=`${!h.staff&&centers.length>1?`<button type="button" class="tap-location">${venue} ${icon('chevronDown',16)}</button>`:`<strong>${venue}</strong>`}
      <a href="/area?vista=servizi&amp;center=${encodeURIComponent(current.id)}${h.staff?'&amp;da=gestore':''}">${h.staff?'Servizi e incassi':'Corsi e buoni'}</a>
      <a href="/area?vista=servizi&amp;pannello=checkin&amp;center=${encodeURIComponent(current.id)}${h.staff?'&amp;da=gestore':''}">Ingresso e QR</a>
      <a href="/area?vista=centri">${icon('brief',16)} ${label}</a>
      ${h.staff?'<a href="/area?vista=mine">Giocatore</a>':''}`;
    if(h.practice){
      row.classList.add("tap-simulation");
      const id=encodeURIComponent(current.id);
      row.innerHTML=`<strong>Demo privata · ${venue}</strong>
        <a href="/area?vista=centri&amp;pannello=demo">Pannello demo</a>
        <a href="/area?vista=${h.staff?'book':'admin'}&amp;center=${id}">${h.staff?'Giocatore':'Gestore'}</a>
        <a href="/area?vista=operatore&amp;center=${id}">Operatore</a>
        <a href="/area?vista=servizi&amp;center=${id}${h.staff?'&amp;da=gestore':''}">Servizi e QR</a>
        <small>Solo dati di prova · nessun addebito o invio</small>`;
    }
    const chooseVenue=row.querySelector('button');
    if(chooseVenue)chooseVenue.onclick=choose;
    root.querySelector('.ca-main').prepend(row);
  }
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
    const brand=root.querySelector('.mg-id .mg-overline');
    if(tap&&brand)brand.textContent="Tap&Play";
    const card=root.querySelector('[data-mg="new"]')?.closest('.mg-box');
    if(tap&&card){
      card.innerHTML=`<h2>Tap&amp;Play Club</h2><div class="mg-actions"><a class="btn primary" href="/area?vista=club">Squadre, SOS e premi</a></div><h2>Area gestore</h2><p class="muted">Usa il tuo account per passare dalla tua attività personale ai centri che gestisci.</p>
        <div class="mg-actions"><a class="btn primary" href="/area?vista=centri">${window.courtsAuth.director?'Direzione Tap&amp;Play':'I miei centri'}</a>
        <a class="btn" href="/area?vista=centri&amp;centro=nuovo">Registra un centro</a>
        <button class="btn" data-nav="alertPrefs">Preferenze notifiche</button></div>`;
    }else if(card)card.innerHTML=`<h2>${h.guest?'Accesso ospite':esc(current.name)}</h2>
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
      if(help)help.textContent=tap?'Ogni gestore accede con il proprio account Tap&Play.':'Usa il login del centro per accedere all’agenda. Puoi uscire dalla sezione Profilo.';
    }
  }
}
function render(){
  if(!root||!current)return;
  stopHours();
  const panels=["admin","settings","assistant","import","studio","network","finance","kitchen"];
  if(!h.isStaff&&panels.includes(tab)&&!(tab==="network"&&h.director))tab="book";
  if(tab==="finance"&&!current.finance||tab==="food"&&!current.food||h.single&&tab==='kitchen'&&!current.food)tab=h.staff?'admin':'book';
  history.replaceState(null,"",sessionUrl(tab));
  h.tab=tab;
  const admin=panels.includes(tab);
  const nav=h.single?singleNav():[["book","calendar","Prenota"],["mine","ticket","Prenotazioni"],["team","users","Squadre"],...(h.isStaff?[["admin","brief","Gestione"]]:[]),["account","user","Profilo"]];
  const activeTab=admin&&(!h.single||!nav.some(([key])=>key===tab))?"admin":tab;
  const tabs=nav.map(([key,i,label])=>`<button class="${key===activeTab?"active":""}" ${key===activeTab?'aria-current="page"':''} data-nav="${key}">${icon(i)}${label}</button>`).join("");
  const theme=document.documentElement.dataset.theme==="dark";
  document.documentElement.style.setProperty("--brand",current.color);
  const renderers={games:renderGames,board:renderStudio,studio:renderStudio,food:renderFood,kitchen:renderFood,finance:renderFinance,network:renderNetwork,bgt:renderNetwork,partner:renderNetwork,book:renderBook,mine:renderMine,admin:renderAdmin,team:renderTeam,account:renderSettings,settings:renderSettings,assistant:renderAssistant,import:renderImport};
  const unread=h.alertUnread;
  const switchPortal=tap?`<button class="ca-access" data-nav="logout">Esci</button>`:h.staff?`<a class="ca-access" href="${guestEntry}">${icon('external',16)}Portale</a>`:
    `<a class="ca-access" href="${adminEntry}">${icon('shield',16)}Gestore</a>`;
  root.innerHTML=`<div class="topbar"><div class="top-inner">
    ${tap?'<a class="tap-home" href="/" aria-label="Tap&Play home"><img src="/portale/simbolo.svg" alt="">Tap&amp;Play</a>':`<button class="brand" data-nav="${h.single?h.staff?'admin':'book':'choose'}" aria-label="${h.single?h.staff?'Agenda del centro':'Prenota un campo':'Cambia centro'}">${monogram(current)}<span>${esc(current.name)}</span>${h.single?'':icon("chevronDown",17)}</button>`}
    <nav class="ca-nav">${tabs}</nav>
    <div class="quick">${h.single?switchPortal:h.demo?'<span class="demo-label">Prova</span>':office?'<span class="demo-label">Privato</span>':""}
    <button class="square" data-nav="theme" aria-label="Cambia tema">${icon(theme?"sun":"moon")}</button>
    <button class="square notification ${unread?"new":""}" data-nav="alerts" aria-label="Avvisi">${icon("bell")}</button>
    <button class="square profile" data-nav="account" aria-label="Profilo">${icon("user")}</button></div>
    </div></div>
    <main class="ca-main ${tab==="book"?"booking-main":""}">${admin&&h.isStaff?sections(h,true):["games","food","board","bgt","partner"].includes(tab)||h.single&&tab==='team'?sections(h):""}
    ${["settings","studio"].includes(tab)?managerTools(h):""}
    ${h.guest&&tab==='mine'?guestNote():''}
    ${extraTimeNotice(h)}
    ${h.staff&&tab==='account'?staffProfile():renderers[tab](h)}</main>
    <footer class="ca-footer">${h.single?'':`<div class="nt-partner">${isolated?office?'<a href="/">Torna alla prova</a>':'<a href="/?gestione=1">Gestione privata</a>':''}<button data-nav="partner">Partner · BGT &amp; ASI</button>${!h.isStaff&&h.director?'<button data-nav="network">Direzione rete</button>':''}</div>`}${h.demo?"Versione di prova · archivio separato · nessun addebito":office?"Gestione privata · archivio separato da Comun Nuovo":tap?`Tap&amp;Play · Orari italiani<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px 16px;margin-top:12px"><a href="/informazioni#privacy">Privacy</a><a href="/informazioni#condizioni">Condizioni</a><a href="/informazioni#assistenza">Assistenza e gestione account</a></div>`:"Campi Aperti · Orari italiani"}</footer>
    <nav class="ca-nav ca-mobile">${tabs}</nav>`;
  if(h.single)singleControls();
  if(h.practice){
    const landing="/area?vista=centri&pannello=demo";
    root.querySelectorAll('[data-nav="alerts"],[data-nav="alertPrefs"],[data-nav="portal"],[data-nav="account"],[data-copy],[data-mg="portal"],[data-mg="share"],.nt-tools').forEach(el=>el.remove());
    root.querySelectorAll('a[href*="orari="]').forEach(el=>{el.href=landing+"&orari="+encodeURIComponent(current.id)});
    const home=root.querySelector(".tap-home");
    if(home)home.href=landing;
  }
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
  const binds={games:bindGames,board:bindStudio,studio:bindStudio,food:bindFood,kitchen:bindFood,finance:bindFinance,network:bindNetwork,bgt:bindNetwork,partner:bindNetwork,book:bindBook,mine:bindMine,admin:bindAdmin,team:bindTeam,settings:bindSettings,account:bindSettings,assistant:bindAssistant,import:bindImport};
  bindManagerTools(h);binds[tab](h);bindExtraTime(h);
  h.hubEntry=null;
  if(tab==='bgt'&&isolated)bindHours(h);
  const strip=root.querySelector('.nt-links');
  if(strip&&strip.scrollWidth>strip.clientWidth)strip.querySelector('[aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
async function init(){
  root=$("#courts");if(!root)return;
  h.practice=tap&&window.courtsAuth?.practice===true;
  h.single=window.courtsAuth?.single===true;
  h.staff=h.single&&window.courtsAuth.staff===true;
  h.url=h.single?guestEntry:location.pathname;
  h.propose=h.single?undefined:i=>propose(h,i);
  params=new URLSearchParams(location.search);
  h.pannello=tap?params.get("pannello"):null;
  const day=params.get("data")||"";
  const validDay=/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
  h.hubEntry=tap?{view:params.get("vista"),panel:h.pannello,date:validDay?day:""}:null;
  // render() replaces the URL on entry. Keep the booking ID out of the query string.
  const profile=tap&&window.courtsAuth?.profile;
  const slot=profile&&/^#slot=[^&#]+$/.test(location.hash)&&
    params.has("center")&&params.getAll("vista").length===1&&["admin","mine"].includes(params.get("vista"))&&
    [...params.keys()].every(k=>["vista","center","data","ora"].includes(k))&&
    new URLSearchParams(location.hash.slice(1)).get("slot");
  h.demoDate=tap&&h.staff?params.get("data"):null;
  if(!tap&&"serviceWorker" in navigator){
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
    const explicit=tap&&params.has("center");
    const direct=explicit&&h.staff;
    if(explicit&&(params.getAll("center").length!==1||!params.get("center")))
      throw Error("Centro non disponibile per questo account. Torna al portale per scegliere una sede.");
    // The manage/get endpoint checks the session and the role on the requested
    // venue itself. Staff only need the full list when choosing alert filters.
    h.alertCenters=direct?async()=>(await api({type:"list"})).centers:null;
    const d=direct?null:await api({type:"list"});
    centers=d?d.centers:[];
    if(d){
      state=d;
      Object.assign(h,{u:d.auth,today:d.today,demo:d.demo,director:d.director});
    }
    if(!direct&&!centers.length){
      if(h.single)throw Error('Il calendario del centro non è disponibile. Riprova tra poco.');
      root.innerHTML=`<main class="ca-main stack"><h1>Campi Aperti</h1>${office?'<section class="card stack"><b>Gestione privata</b><p>Crea il tuo primo centro operativo. L’archivio parte vuoto ed è indipendente dalle prenotazioni di Comun Nuovo e dai dati di prova.</p><p>Puoi trasferire i movimenti in Gestiamola e proporre offerte a BGT con conferma separata.</p><a href="/">Torna alla prova</a></section>':'<p>Non ci sono ancora centri pubblicati.</p>'}<button class="btn primary" id="create">${d.auth.id?"Registra il primo centro":"Accedi o registrati"}</button><button class="btn" id="supply">Proponi un’offerta come fornitore</button></main>`;
      $("#create").onclick=newCenter;$("#supply").onclick=()=>pitch(h);return;
    }
    if(explicit&&!direct&&!centers.some(c=>c.id===params.get("center")))
      throw Error("Centro non disponibile per questo account. Torna al portale per scegliere una sede.");
    const wanted=explicit?params.get("center"):h.single?centers[0].id:params.get("center")||(d.demo&&params.get('prova')?params.get('prova')+'-'+d.auth.id:localStorage.getItem(venueKey));
    const vista=tap&&h.staff&&params.get("vista")==="staff-profile"?"account":params.get("vista");
    const fromPortal=location.pathname===publicEntry&&params.get("da")==="portale"&&(!tap||explicit);
    if(h.single){
      const start=h.staff?(staffViews.includes(vista)?vista:'admin'):params.has('paid')?'mine':publicViews.includes(vista)?vista:tap?'mine':'book';
      await selectCenter(wanted,start);
    }else{
      await selectCenter(centers.find(x=>x.id===wanted)?.id||centers[0].id,params.has("paid")?"mine":["games","board","food","bgt","partner","admin","network","studio","finance","kitchen","settings","team","assistant","import",...(d.auth.id?["mine","account"]:[])].includes(vista)?vista:"book");
    }
    if(!h.staff&&vista==="board"&&params.get("iniziativa")&&selected===wanted){
      const id=params.get("iniziativa");
      const item=[...root.querySelectorAll("[data-st-id]")].find(el=>el.dataset.stId===id);
      if(item)item.scrollIntoView({block:"center"});else toast("Questa proposta non è più disponibile.");
    }
    const pending=h.staff||slot?null:JSON.parse(sessionStorage.getItem("ca-share")||"null");
    const code=params.get("quota")||(pending?.center===selected?pending.code:null);
    if(!h.staff&&code&&wanted===selected){
      if(h.u.id)sessionStorage.removeItem("ca-share");
      params.delete("quota");
      await openShare(h,code);
    }else if(slot&&!signal.aborted)openBookingAlert(slot,profile,wanted,vista);
    else if(fromPortal&&!signal.aborted&&selected===wanted)openTapLink(h,params,root);
    if(signal.aborted)return;
    let refreshing=false;
    const refresh=async()=>{
      if(refreshing)return;
      refreshing=true;
      try{await reload()}catch{}finally{refreshing=false}
    };
    interval=setInterval(refresh,30000);
    window.addEventListener("focus",refresh,{signal});
    if(h.staff)document.addEventListener('visibilitychange',()=>{
      // The OS may resume a suspended app in a form that skips normal agenda refreshes.
      if(document.hidden)return;
      if(direct&&tab==="admin"&&!busy&&!$("dialog[open]"))void refresh();
      else void api({type:"list"}).catch(()=>{});
    },{signal});
    
  }catch(e){
    if(signal.aborted)return;
    root.innerHTML=`<main class="ca-main card stack"><h1>${tap?"Tap&amp;Play":"Campi Aperti"}</h1><p>${esc(e.message)}</p><button class="btn" id="retry">Ricarica</button>${tap?'<a href="/">Torna a Tap&amp;Play</a>':h.single?`<a href="${h.staff?guestEntry:adminEntry}">${h.staff?'Portale giocatori':'Accesso gestore'}</a>`:''}</main>`;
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
// Tap&Play already rechecks the full session on a restored page in Area.
window.addEventListener('pageshow',event=>{if(!tap&&event.persisted&&window.courtsAuth?.single)init()});
