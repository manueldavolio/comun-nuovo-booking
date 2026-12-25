const addDay=d=>new Date(Date.parse(d)+86400000).toISOString().slice(0,10);
const unique=arr=>[...new Set(arr.filter(Boolean))].sort((a,b)=>a.localeCompare(b,"it"));
const same=(a,b)=>a.toLocaleLowerCase("it")===b.toLocaleLowerCase("it");
const roleOptions=(h,sport)=>h.c.stasera.sports.find(s=>s.sport===sport)?.roles||[];
const options=(h,arr,current,prompt="")=>(prompt?`<option value="">${h.esc(prompt)}</option>`:"")+arr.map(v=>`<option ${v===current?"selected":""}>${h.esc(v)}</option>`).join("");
const submit=label=>`<button type="submit" class="btn primary">${label}</button>`;
const btn=(action,label,id="",tone="")=>`<button type="button" class="btn ${tone}" data-st="${action}" data-id="${id}">${label}</button>`;
const nameInput=value=>`<label>Nome in campo<input name="name" autocomplete="off" placeholder="Nome o soprannome" maxlength="30" required value="${value}"></label>`;
const timeFields=(from,to,a="start",b="end")=>`<div class="fields">
  <label>Dalle<input type="time" min="09:00" max="22:30" name="${a}" required value="${from}"></label>
  <label>Alle<input type="time" min="09:30" max="23:00" name="${b}" required value="${to}"></label></div>`;
const describe=(h,g)=>`<b>${h.esc(g.sport)} · ${h.esc(h.date(g.date))}</b><small>${h.esc(g.start)}–${h.esc(g.end)} · ${h.esc(g.level)}</small>`;
const current=(h,cmd,id)=>h.c.stasera[cmd].find(v=>v.id===id);
const ownGames=h=>h.c.games.filter(g=>g.mine&&!g.closed&&!g.paused&&g.remaining>0);
function state(h){
  const key=h.u?.id+"|"+h.c.id;
  if(h.stUI?.key!==key)h.stUI={key,tab:"find",point:null,others:[],filters:{date:h.today,sport:"",role:"",city:"",start:"09:00",end:"23:00",level:"",km:""}};
  return h.stUI;
}
const localRows=h=>h.c.games.map(g=>{
  const q=current(h,"requests",g.id);
  return {...g,centerId:h.c.id,point:h.c.stasera.point,name:h.c.name,city:h.c.city,wanted:q?.wanted||[],matched:q?.matched};
});
function distance(a,b){
  if(![a?.lat,a?.lng,b?.lat,b?.lng].every(Number.isFinite))return null;
  const r=Math.PI/180;
  const half=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lng-a.lng)*r/2)**2;
  return 12742*Math.asin(Math.min(1,Math.sqrt(half)));
}
export function staseraResults(rows,f,point){
  return rows.filter(g=>!g.joined&&!g.mine&&!g.closed&&!g.paused&&g.remaining>0&&(!f.date||g.date===f.date)&&
    (!f.sport||same(g.sport,f.sport))&&(!f.role||g.wanted?.includes(f.role))&&(!f.city||same(g.city,f.city))&&
    (!f.level||g.level==="Tutti i livelli"||f.level===g.level)&&g.start>=f.start&&g.end<=f.end)
    .map(g=>({...g,distance:distance(point,g.point)})).filter(g=>!f.km||g.distance!==null&&g.distance<=Number(f.km))
    .sort((a,b)=>a.date.localeCompare(b.date)||Number(!!b.matched)-Number(!!a.matched)||
      (a.distance??Infinity)-(b.distance??Infinity)||a.start.localeCompare(b.start));
}
function games(h){
  const s=state(h),f=s.filters,e=h.esc;
  const rows=[...localRows(h),...s.others];
  const found=staseraResults(rows,f,s.point);
  const upcoming=found.length?null:staseraResults(rows,{...f,date:""},s.point).find(g=>g.date>f.date);
  const missing=f.km&&rows.some(g=>g.date===f.date&&!g.point);
  const filterRoles=unique([...h.c.stasera.sports.flatMap(v=>v.roles),...rows.flatMap(g=>g.wanted||[])]);
  const sports=unique([...h.c.stasera.sports.map(v=>v.sport),...(h.centers||[]).flatMap(c=>c.sports||[]),...rows.map(g=>g.sport)]);
  return `<form id="st-filters" class="card stack">
    <div class="spread"><div class="row">${btn("today","Oggi","",f.date===h.today?"primary":"")}${btn("tomorrow","Domani","",f.date===addDay(h.today)?"primary":"")}</div>${btn("reset","Azzera filtri")}</div>
    <div class="st-filters"><label>Giorno<input type="date" name="date" value="${e(f.date)}" min="${e(h.today)}" required></label>
      <label>Sport<select name="sport">${options(h,sports,f.sport,"Tutti gli sport")}</select></label>
      ${timeFields(f.start,f.end)}
      <label>Livello<select name="level">${options(h,h.c.stasera.levels.slice(0,3),f.level,"Tutti i livelli")}</select></label>
      <label>Ruolo cercato<select name="role">${options(h,filterRoles,f.role,"Tutti i ruoli")}</select></label>
      <label>Comune<select name="city">${options(h,unique([h.c.city,...(h.centers||[]).map(v=>v.city),...rows.map(g=>g.city)]),f.city,"Tutti i comuni")}</select></label>
      <label>Distanza<select name="km"><option value="">Qualsiasi</option>${[5,10,15,25,50].map(n=>`<option value="${n}" ${String(n)===f.km?"selected":""}>Entro ${n} km</option>`).join("")}</select></label></div>
    <div class="spread"><small>${s.point?"Distanze in linea d’aria dalla tua posizione.":"Scegli un raggio per usare la posizione solo su questo dispositivo."}</small>${submit("Cerca partite")}</div>
    ${missing?"<small>I centri senza coordinate restano esclusi quando imposti una distanza.</small>":""}
    ${s.problem?"<small role='status'>Impossibile aggiornare le altre sedi. Riprova tra poco.</small>":""}
  </form>
  <div class="spread"><h2 aria-live="polite">${found.length===1?"1 partita aperta":found.length+" partite aperte"}</h2>${h.openAlerts?btn("alerts",h.icon("bell",16)+" Avvisi in zona"):""}</div>
  ${found.length?`<div class="st-grid">${found.map(g=>`<article class="card stack">
    <div class="spread"><strong>${e(g.sport)}</strong><span class="badge">${g.remaining===1?"Ultimo posto":g.remaining+" posti"}</span></div>
    <div><small>${e(h.date(g.date))}</small><h2>${e(g.start)} – ${e(g.end)}</h2></div>
    <div><b>${e(g.name)}</b><small>${e(g.city)}${g.distance!==null?" · "+g.distance.toLocaleString("it-IT",{maximumFractionDigits:1})+" km":""} · ${e(g.level)}</small></div>
    ${g.wanted?.length?`<b class="st-roles">Cercano ${e(g.wanted.join(" o ").toLowerCase())}</b>`:""}
    ${g.matched?"<small>Combacia con la tua disponibilità</small>":""}
    ${btn("join",g.centerId===h.c.id?"Iscriviti":"Apri nel centro",e(g.id),"primary")}
    </article>`).join("")}</div>`:`<div class="card stack"><p>Nessuna partita con questi filtri.</p><div class="row">
      ${upcoming?btn("next","Vedi le partite di "+e(h.date(upcoming.date)),e(upcoming.date),"primary"):""}
      ${btn("offer","Lascia una disponibilità")}${btn("games","Apri una partita")}</div></div>`}`;
}
function requests(h){
  const a=ownGames(h),e=h.esc;
  if(!a.length)return `<div class="card stack"><h2>Ti manca un portiere?</h2>
    <p>Apri una partita da una tua prenotazione. Potrai indicare i ruoli che cerchi e invitare chi si è reso disponibile qui.</p>
    ${btn("games","Partite aperte","","primary")}</div>`;
  return `<p>Invita chi è libero per tutto l’orario della partita a ${e(h.c.name)}. I posti si occupano alla conferma.</p><div class="st-grid">
    ${a.map(g=>{
      const q=current(h,"requests",g.id);
      if(!q?.candidates)return "";
      return `<article class="card stack">
        <div>${describe(h,g)}</div><div class="spread"><span class="badge">${g.remaining} ${g.remaining===1?"posto libero":"posti liberi"}</span>
        ${btn("roles",q.wanted.length?"Cambia ruoli":"Scegli ruoli",e(g.id))}</div>
        <h3>${q.wanted.length?e(q.wanted.join(" · ")):"Tutti i ruoli"}</h3>
        ${q.candidates.map(p=>`<div class="spread st-entry"><div><strong>${e(p.name)} · ${e(p.role)}</strong><small>${e(p.level)}</small></div>
          ${p.invited?"<span class='badge'>Invito inviato</span>":btn("invite","Invita",e(p.id),"primary")}</div>`).join("")||"<small>Nessuna disponibilità compatibile per ora.</small>"}
        </article>`;
    }).join("")}</div>`;
}
function offers(h){
  const {offers}=h.c.stasera;
  return `<div class="spread"><h2>Le mie disponibilità</h2>${btn("offer","Mi propongo","","primary")}</div>
    <p>Puoi ricevere inviti a ${h.esc(h.c.name)} anche solo per una sera. Per proporti altrove cambia centro.</p>
    ${offers.length?`<div class="st-grid">${offers.map(o=>`<article class="card stack"><div>${describe(h,o)}</div>
       <b>${h.esc(o.name)} · ${h.esc(o.role)}</b>${btn("withdraw","Ritira disponibilità",h.esc(o.id))}</article>`).join("")}</div>`:"<small>Non hai disponibilità attive in questo centro.</small>"}`;
}
export function renderStasera(h){
  const s=state(h),v=h.c.stasera;
  const menu=[["find","Partite"],["available","Mi propongo"],["host","Cerco giocatori"]];
  return `<section class="stack" id="st-root">
    <div class="spread"><div><small>${h.esc(h.c.name)}</small><h1>Stasera gioco</h1></div>
      ${v.manage?btn("point",h.icon("pin",18)+" Posizione del centro"):""}</div>
    ${v.invites.map(i=>{
      const g=h.c.games.find(x=>x.id===i.gameId),o=current(h,"offers",i.offerId);
      return g&&o?`<div class="card stack st-invite"><h2>Ti cercano come ${h.esc(o.role.toLowerCase())}</h2>
        <div>${describe(h,g)}</div><div class="row">${btn("accept","Accetta e iscriviti",h.esc(i.id),"primary")}${btn("decline","Rifiuta",h.esc(i.id))}</div></div>`:"";
    }).join("")}
    <nav aria-label="Stasera gioco" class="st-mode">${menu.map(([key,label])=>`<button type="button" data-st="${key}" aria-pressed="${key===s.tab}">${label}</button>`).join("")}</nav>
    <div class="stack" id="st-content">${s.tab==="find"?games(h):!v.member?"<p>Serve un account Tap&amp;Play per pubblicare disponibilità e invitare giocatori.</p>":s.tab==="available"?offers(h):requests(h)}</div>
  </section>`;
}
function offer(h){
  const {sports,levels,until,member}=h.c.stasera;
  if(!member)return h.toast("Accedi a Tap&Play per proporti.");
  if(!sports.length)return h.toast("Non ci sono sport disponibili in questo centro.");
  const f=state(h).filters;
  const selected=sports.find(r=>r.sport===f.sport)||sports[0];
  const day=f.date<h.today||f.date>until?h.today:f.date;
  const form=h.modal("Mi propongo",`<b>${h.esc(h.c.name)}</b>
    <label>Sport<select name="sport">${options(h,sports.map(m=>m.sport),selected.sport)}</select></label>
    <div class="fields"><label>Ruolo<select name="role">${options(h,selected.roles,f.role)}</select></label>
    <label>Livello<select name="level">${options(h,levels,f.level||"Tutti i livelli")}</select></label></div>
    <label>Giorno<input type="date" name="date" min="${h.today}" max="${until}" value="${day}" required></label>
    ${timeFields(f.start==="09:00"&&f.end>="19:00"?"18:00":f.start,f.end)}
    ${nameInput("")}
    <label class="tick"><input type="checkbox" required name="consent"> Autorizzo gli organizzatori di partite compatibili in questo centro a vedere il mio nome in campo, ruolo e livello e a invitarmi fino a fine fascia.</label>
    <small>Puoi ritirare la disponibilità in qualsiasi momento. La scelta non ti iscrive a una partita.</small>
    ${submit("Conferma disponibilità")}`,async data=>{
      state(h).tab="available";
      await h.run({type:"stasera.offer",...data,consent:!!data.consent});
      h.toast("Disponibilità salvata.");
    });
  form.elements.sport.onchange=()=>form.elements.role.innerHTML=options(h,roleOptions(h,form.elements.sport.value));
}
function position(h){
  const p=h.c.stasera.point;
  const f=h.modal("Posizione del centro",`<p>Indica le coordinate pubbliche dell’impianto per le ricerche per distanza. Puoi copiarle dalla mappa.</p>
    <label>Latitudine<input type="number" step="any" name="lat" min="-90" max="90" value="${h.esc(p?.lat??"")}" required></label>
    <label>Longitudine<input type="number" step="any" name="lng" min="-180" max="180" value="${h.esc(p?.lng??"")}" required></label>
    ${submit("Salva coordinate")}${p?btn("clear","Rimuovi posizione"):""}`,
    async d=>{await h.run({type:"stasera.point",lat:Number(d.lat),lng:Number(d.lng)})});
  const clear=f.querySelector("[data-st=clear]");
  if(clear)clear.onclick=async()=>{try{await h.run({type:"stasera.point",clear:true});h.close()}catch{}};
}
function hostDialog(h,cmd,b,id){
  const e=h.esc,gs=ownGames(h),index=[...b.closest(".st-grid").children].indexOf(b.closest("article"));
  const g=gs[index];
  if(!g)return;
  const q=current(h,"requests",g.id);
  if(cmd==="roles"){
    return h.modal("Ruoli cercati",`<div>${describe(h,g)}</div><small>Lascia tutte le caselle vuote per mostrare ogni ruolo. Gli inviti già inviati restano validi.</small>
      ${roleOptions(h,g.sport).map(r=>`<label class="tick"><input type="checkbox" name="roles" value="${e(r)}" ${q.wanted.includes(r)?"checked":""}>${e(r)}</label>`).join("")}
      ${submit("Aggiorna ricerca")}`,async(_,form)=>{await h.run({type:"stasera.roles",id:g.id,roles:new FormData(form).getAll("roles")})});
  }
  const o=q.candidates.find(c=>c.id===id);
  if(!o)return;
  return h.modal("Invita "+o.name,`<div>${describe(h,g)}</div><p>Ruolo · ${e(o.role)}. L’invito lascia libero il posto fino alla conferma.</p>${submit("Invia invito")}`,
    async()=>{await h.run({type:"stasera.invite",id:g.id,offerId:id})});
}
async function join(h,g){
  if(!g)return;
  if(g.centerId!==h.c.id){
    await h.selectCenter(g.centerId,"games");
    const target=[...document.querySelectorAll("article[data-game-id]")].find(el=>el.dataset.gameId===g.id);
    if(!target)return h.toast("La partita non è più disponibile.");
    target.scrollIntoView({block:"center"});
    return;
  }
  if(!h.u?.id)return h.login();
  const o=h.c.stasera.offers.find(x=>x.sport===g.sport&&x.date===g.date&&x.start<=g.start&&x.end>=g.end);
  h.modal("Iscriviti alla partita",`<div>${describe(h,g)}</div>
    ${nameInput(h.esc(o?.name||""))}<small>Il nome in campo sarà visibile a chi organizza. Verifica la quota con il centro.</small>
    ${submit("Conferma iscrizione")}`,async data=>{
      await h.run({type:"game.join",id:g.id,name:data.name});
      h.go("games");h.toast("Iscrizione confermata.");
    });
}
function formFilters(h,root){
  const s=state(h),form=root.querySelector("#st-filters");
  if(!form)return;
  const read=()=>Object.fromEntries(new FormData(form));
  form.oninput=()=>{s.filters=read()};
  form.onsubmit=event=>{
    event.preventDefault();
    const f=read();
    if(f.start>=f.end)return h.toast("Controlla la fascia oraria.");
    s.filters=f;
    if(!f.km){s.point=null;h.render();return}
    if(s.point)return h.render();
    if(!navigator.geolocation){s.filters.km="";h.toast("Posizione non disponibile. Cerca per comune.");return}
    const button=form.querySelector("[type=submit]");
    button.disabled=true;
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(!form.isConnected)return;
      s.point={lat:coords.latitude,lng:coords.longitude};h.render();
    },()=>{
      if(!form.isConnected)return;
      s.filters.km="";h.render();h.toast("Posizione non disponibile. Puoi cercare per comune.");
    },{timeout:8000,maximumAge:60000});
  };
}
export function bindStasera(h){
  const root=document.querySelector("#st-root");
  if(!root)return;
  const s=state(h);
  formFilters(h,root);
  if(s.tab==="find"&&h.centers?.length>1&&h.network){
    const changed=()=>{
      if(!root.isConnected)return;
      const content=root.querySelector("#st-content");
      if(content.contains(document.activeElement))return;
      content.innerHTML=games(h);formFilters(h,root);
    };
    h.network({type:"games.nearby"}).then(({items})=>{s.others=items;s.problem=false;changed()}).catch(()=>{s.problem=true;changed()});
  }
  root.onclick=async e=>{
    const b=e.target.closest("[data-st]");
    if(!b)return;
    const cmd=b.dataset.st,id=b.dataset.id;
    try{
      if(["find","available","host"].includes(cmd)){s.tab=cmd;h.render();return}
      if(cmd==="reset"){h.stUI=null;h.render();return}
      if(cmd==="today"||cmd==="tomorrow"||cmd==="next"){
        s.filters.date=cmd==="today"?h.today:cmd==="tomorrow"?addDay(h.today):id;
        h.render();return;
      }
      if(cmd==="join")return await join(h,[...localRows(h),...s.others].find(g=>g.id===id));
      if(cmd==="alerts")return h.openAlerts();
      if(cmd==="games")return h.go("games");
      if(cmd==="offer")return offer(h);
      if(cmd==="point")return position(h);
      if(cmd==="roles"||cmd==="invite")return hostDialog(h,cmd,b,id);
      if(cmd==="withdraw"){
        h.modal("Ritira disponibilità","<p>Gli inviti in attesa per questa fascia scadranno. Le iscrizioni già confermate resteranno valide.</p>"+submit("Ritira disponibilità"),async()=>{await h.run({type:"stasera.withdraw",id})});return;
      }
      const inv=current(h,"invites",id),g=inv&&h.c.games.find(x=>x.id===inv.gameId);
      if(g&&(cmd==="accept"||cmd==="decline")){
        const yes=cmd==="accept";
        h.modal(yes?"Accetta e iscriviti":"Rifiuta l’invito",`<div>${describe(h,g)}</div>${yes?"<p>Confermi un posto. Verifica la quota con l’organizzatore.</p>":""}${submit(yes?"Conferma iscrizione":"Rifiuta")}`,
          async()=>{await h.run({type:"stasera."+cmd,id});if(yes)h.go("games")});
      }
    }catch(error){h.toast(error.message)}
  };
}
