const teamPanel=(()=>{
  let h,c,e,key,me,sports,tab="board",filter="";
  const roles=["Giocatore","Portiere","Difensore","Centrocampista","Attaccante"];
  const days=["Dom","Lun","Mar","Mer","Gio","Ven","Sab"];
  const levels=[1,2,3,4,5];
  const buttons={board:"Bacheca",mine:"Partite",roster:"Squadre",profile:"Profilo"};
  const team=id=>c.teams.find(t=>t.id===id);
  const own=()=>c.teams.filter(t=>t.captain);
  const isFuture=b=>b.date+b.start>h.today+h.time;
  const place=b=>c.resources.find(r=>r.id===b.resourceId)?.name||"Campo";
  const when=b=>b.date.split("-").reverse().join("/")+" · "+b.start+"–"+b.end;
  const pair=(first,second)=>`<div class="tm-row">${first}${second}</div>`;
  const button=(label,action,id="",alt=false,extra="")=>`<button type="button" class="tm-button${alt?" tm-secondary":""}" data-tm="${action}" data-id="${e(id)}" data-extra="${e(extra)}">${e(label)}</button>`;
  const submit=title=>`<button type="submit" class="tm-button">${e(title)}</button>`;
  const input=(key,title,max=40,value="")=>`<label>${e(title)}<input name="${key}" required maxlength="${max}" value="${e(value)}"></label>`;
  const numeric=(key,title,max,value=0,min=0)=>`<label>${e(title)}<input type="number" required name="${e(key)}" min="${min}" max="${max}" value="${e(value)}"></label>`;
  const select=(key,title,list,value,required=true)=>`<label>${e(title)}<select name="${key}"${required?" required":""}>${list.map(item=>{
    const [v,label]=Array.isArray(item)?item:[item,item];
    return `<option value="${e(v)}"${String(v)===String(value)?" selected":""}>${e(label)}</option>`;
  }).join("")}</select></label>`;
  const check=(key,title,checked=false,value="1")=>`<label><input type="checkbox" name="${key}" value="${e(value)}"${checked?" checked":""}>${e(title)}</label>`;
  const form=(action,body,id="")=>`<form data-do="${action}" data-id="${e(id)}">${body}<p class="tm-error" role="alert"></p></form>`;
  const card=html=>`<section class="tm-card">${html}</section>`;
  const fold=(title,body)=>`<details><summary>${e(title)}</summary>${body}</details>`;
  const badge=(text,css="")=>`<span class="tm-chip ${css}">${e(text)}</span>`;
  const person=(p,actions="",details="")=>`<div class="tm-person"><span class="tm-avatar">${e(p.name.slice(0,1).toUpperCase())}</span><div><strong>${e(p.name)}${p.mine?" · Tu":""}</strong><p>${e(p.role)}${p.guest?" · Ospite":""}</p>${details}</div>${actions}</div>`;
  const level=t=>"Livello "+t.level+" / 5";
  const profileStart=()=>card(`<h2>Entra in campo</h2><p>Scegli il nome e il ruolo con cui giocare qui. Decidi tu se comparire nelle ricerche.</p>${button(h.u.id?"Completa il profilo":"Accedi per giocare","profile")}`);
  const summary=stats=>`<div class="tm-stats">${[["Partite",stats.played],["Vittorie",stats.wins],["Gol",stats.goals],["MVP",stats.mvp]].map(([label,n])=>`<div><b>${e(n)}</b><small>${label}</small></div>`).join("")}</div>`;
  function profile() {
    if(!h.u.id) return profileStart();
    return `<div class="tm-grid">${card(`<h2>Profilo sportivo</h2><p>Usa un soprannome. Le disponibilità valgono solo per questo centro.</p>${form("profile",
      input("name","Nome in campo",30,me?.name||h.u.name?.split(" ")[0]||"")+
      pair(select("sport","Sport",sports,me?.sport),select("role","Ruolo",roles,me?.role))+
      select("level","Livello personale · da principiante ad avanzato",levels,me?.level||3)+
      check("available","Mostra nome, ruolo, livello e giorni agli iscritti",me?.available)+
      check("alerts","Avvisami nell’app se cercano il mio ruolo",me?.alerts)+
      '<p>Seleziona i giorni in cui giochi. Nessuna selezione significa tutti i giorni.</p>'+
      '<div class="tm-row">'+[1,2,3,4,5,6,0].map(day=>check("days",days[day],me?.days.includes(day),day)).join("")+'</div>'+submit("Salva profilo"))}`)}
      ${me?card(`<h2>Le tue statistiche</h2>${summary(me.stats)}<p>Contano le presenze nelle partite con risultato registrato dal capitano.</p>${button("Le mie partite","mine","",true)}`):""}</div>`;
  }
  function roster() {
    if(!me) return profileStart();
    const mine=c.teams.filter(t=>t.member);
    return `<div class="tm-grid">${card(`<h2>Crea squadra</h2>${form("create",input("name","Nome squadra")+pair(select("sport","Sport",sports,me.sport),select("level","Livello",levels,me.level))+submit("Crea squadra"))}
      <h3>Hai ricevuto un invito?</h3>${form("join",input("code","Codice squadra",128)+submit("Entra nella rosa"))}`)}
    ${mine.map(t=>card(`<div class="tm-row tm-between"><h2>${e(t.name)}</h2>${badge(t.captain?"Capitano":"Giocatore")}</div>
      <p>${e(t.sport)} · ${level(t)} · ${t.roster.length} in rosa</p>
      ${t.captain?fold("Invita con un codice",`<div class="tm-stack"><p>Condividi solo con i tuoi giocatori. Chi conosce il codice può entrare e vedere la rosa.</p><input aria-label="Codice da condividere" readonly value="${e(t.code)}">${pair(button("Copia codice","copy",t.id),button("Cambia codice","resetCode",t.id,true))}</div>`)+
      fold("Aggiungi ospite senza account",form("add",input("name","Nome in campo",30)+select("role","Ruolo",roles)+submit("Aggiungi ospite"),t.id)):""}
      <div>${t.roster.map(p=>person(p,t.captain && !p.mine?button("Rimuovi","remove",t.id,true,p.id):"")).join("")}</div>
      ${t.captain?button("Organizza partita","mine"):""}`)).join("")}</div>`;
  }
  function available(m) {
    const day=new Date(m.date+"T12:00Z").getUTCDay();
    return c.profiles.filter(p=>!p.mine && p.sport===team(m.teamId).sport && (!p.days.length || p.days.includes(day)));
  }
  function notice(m) {
    const t=team(m.teamId);
    const rivals=own().filter(o=>o.id!==t.id && o.sport===t.sport && Math.abs(o.level-t.level)<=1);
    return card(`<div class="tm-row tm-between"><h2>${e(t.name)}</h2>${badge(t.sport)}</div>
      <p>${e(place(m))} · ${level(t)}</p><h3>${e(when(m))}</h3>
      ${m.need?pair(badge("Cerca "+m.need.toLowerCase(),"tm-wait"),m.mine?button("Apri partita","mine","",true):
       button("Partecipa","enter",m.id)):""}
      ${m.open?`<p>Amichevole aperta · ${m.capacity} contro ${m.capacity}</p>${t.captain?button("Gestisci sfida","mine","",true):rivals.length&&!m.mine?form("accept",select("teamId","Squadra sfidante",rivals.map(r=>[r.id,r.name]))+submit("Accetta sfida"),m.id):'<p>Può accettare il capitano di una squadra dello stesso sport, entro un livello di differenza.</p>'}`:""}`);
  }
  function board() {
    const notices=c.matches.filter(m=>isFuture(m) && (m.open||m.need)).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
    const people=c.profiles.filter(p=>!p.mine && (!filter || p.role===filter));
    return `<div class="tm-grid"><div class="tm-stack">
      ${!me?profileStart():""}<h2>Partite aperte</h2>
      ${notices.map(notice).join("")||card(`<h3>Nessuna ricerca in corso</h3><p>Con una tua prenotazione puoi invitare la squadra, cercare un portiere o sfidare un avversario.</p>${button("Organizza una partita","mine")}`)}</div>
      <div class="tm-stack">
      ${h.u.id?card(`<div class="tm-row tm-between"><h2>Giocatori disponibili</h2>${badge(people.length)}</div><p>Invita i giocatori dalla scheda della tua partita.</p>
        ${select("tm-filter","Filtra per ruolo",[["","Tutti i ruoli"],...roles],filter,false)}
        <div>${people.map(p=>person(p,badge(p.sport),`<small>${level(p)} · ${p.days.length?p.days.map(d=>days[d]).join(", "):"Tutti i giorni"}</small>`)).join("")||"<p>Nessun giocatore disponibile.</p>"}</div>
        ${button("Le mie disponibilità","profile","",true)}`):""}
      ${card(`<h2>Squadre del centro</h2>${c.teams.map(t=>pair(`<strong>${e(t.name)}</strong>`,badge(t.sport+" · "+level(t)))).join("")||"<p>Crea la prima squadra del centro.</p>"}${button("Crea o unisciti","roster","",true)}`)}
      </div></div>`;
  }
  function arrange(t) {
    const bookings=c.bookings.filter(b=>b.status==="confirmed"&&b.userId===h.u.id&&isFuture(b)&&b.sport===t.sport&&
      c.resources.some(r=>r.id===b.resourceId&&r.public!==false)&&
      !c.closures?.some(x=>x.from<=b.date&&b.date<=x.until)&&!c.matches.some(m=>m.bookingId===b.id)&&
      !c.games?.some(g=>g.bookingId===b.id));
    if(!bookings.length) return card(`<h3>${e(t.name)}</h3><p>Per convocare la squadra prenota un campo a tuo nome per ${e(t.sport)}.</p>${button("Prenota campo","book")}`);
    const size=/tennis|padel|pickle/i.test(t.sport)?2:/7/.test(t.sport)?7:5;
    return card(`<h3>Convoca · ${e(t.name)}</h3>${form("match",
      select("bookingId","Prenotazione",bookings.map(b=>[b.id,place(b)+" · "+when(b)]))+
      numeric("capacity","Giocatori per squadra",30,size,1)+
      '<p>Il capitano è incluso. Gli iscritti selezionati riceveranno una notifica.</p>'+
      t.roster.filter(p=>!p.mine).map(p=>check("playerIds",p.name+(p.guest?" · ospite":""),true,p.id)).join("")+
      submit("Invia convocazioni"),t.id)}`);
  }
  function options(m) {
    const t=team(m.teamId);
    const opponents=c.teams.filter(o=>!o.captain && o.sport===t.sport && Math.abs(o.level-t.level)<=1);
    const candidates=available(m);
    const ids=["referee","video"].filter(key=>!m.services.includes(key));
    const serviceLabel=key=>key==="video"?"Riprese BGT":"Arbitro";
    return (m.booked<m.capacity?`
      ${m.need?button("Stop ricerca "+m.need.toLowerCase(),"recruit",m.id,true,""):
        pair(button("Cerca portiere","recruit",m.id,true,"Portiere"),button("Cerca giocatore","recruit",m.id,true,"Giocatore"))}
      ${candidates.length?fold("Invita un giocatore disponibile",form("invite",select("profileId","Disponibili per il giorno",candidates.map(p=>[p.id,p.name+" · "+p.role+" · "+level(p)]))+submit("Invita"),m.id)):""}`:"")+
      (m.awayId?"":m.open?button("Chiudi sfida","challenge",m.id,true):
      fold("Sfida una squadra",form("challenge",select("targetId","Avvisa anche il capitano",[["","Solo bacheca"],...opponents.map(o=>[o.id,o.name+" · "+level(o)])],"",false)+
      '<p>La prima squadra di livello simile che accetta diventa la tua avversaria.</p>'+submit("Pubblica sfida"),m.id)))+
      (m.services.length?`<p>Servizi richiesti · ${m.services.map(serviceLabel).join(", ")}</p>`:"")+
      (ids.length?fold("Arbitro e riprese BGT",form("services",ids.map(id=>check(id,serviceLabel(id))).join("")+
      "<p>Il centro deve confermare disponibilità e costo. Nessun addebito automatico.</p>"+submit("Richiedi al centro"),m.id)):"");
  }
  function attendance(m,p) {
    const title={yes:"Presente",no:"Assente",pending:"In attesa"};
    let actions=badge(title[p.answer],{yes:"tm-positive",no:"tm-negative",pending:"tm-wait"}[p.answer]);
    if(isFuture(m) && !(m.paused && p.answer==="no") && (p.mine || (p.guest && team(p.side)?.captain))) {
      actions+=form("respond",`<input type="hidden" name="playerId" value="${e(p.id)}"><div class="tm-row">${!m.paused&&p.answer!=="yes"?'<button class="tm-button" value="yes">Presente</button>':""}${p.answer!=="no"?'<button class="tm-button tm-secondary" value="no">Assente</button>':""}</div>`,m.id);
    }
    const goals=m.score?.goals.find(g=>g.id===p.id)?.count||0;
    const assists=m.score?.assists?.find(g=>g.id===p.id)?.count||0;
    return person(p,actions,`<small>${e(team(p.side)?.name)}${goals?" · "+goals+" gol":""}${assists?" · "+assists+" assist":""}${p.id===m.score?.mvp||m.score?.teamMvp?.includes(p.id)?" · MVP":""}</small>`);
  }
  function result(m,side=null) {
    const played=m.players.filter(p=>p.answer==="yes"&&(!side||p.side===side));
    const mvp=side?played.find(p=>m.score?.teamMvp?.includes(p.id))?.id:m.score?.mvp;
    return fold(side?"Gol, assist e MVP della squadra":m.score?"Rettifica risultato":"Registra risultato",form(side?"stats":"score",
      (side?"":pair(numeric("home","Casa",150,m.score?.home),numeric("away","Ospiti",150,m.score?.away)))+
      select("mvp","MVP",[["","Nessun MVP"],...played.map(p=>[p.id,p.name+" · "+team(p.side).name])],mvp,false)+
      played.map(p=>"<strong>"+e(p.name+" · "+team(p.side).name)+"</strong>"+pair(
        numeric("goals_"+p.id,"Gol",150,m.score?.goals.find(g=>g.id===p.id)?.count),
        numeric("assists_"+p.id,"Assist",150,m.score?.assists?.find(g=>g.id===p.id)?.count)
      )).join("")+submit(side?"Salva statistiche":"Salva risultato"),m.id));
  }
  function scoring(m,t){
    if(m.date+m.end>h.today+h.time)return "";
    if(!h.c.sfide?.fixtures?.some(x=>x.matchId===m.id))return t.captain?result(m):"";
    const side=t.captain?m.teamId:team(m.awayId)?.captain?m.awayId:null;
    return !side?"":m.score?result(m,side):'<button data-nav="sfide" class="btn" type="button">Conferma in Sfide</button>';
  }
  function match(m) {
    const t=team(m.teamId);
    const present=m.players.filter(p=>p.answer==="yes").length;
    return card(`<div class="tm-row tm-between">${badge(place(m))}<b>${e(when(m))}</b></div>
      <h2>${e(t.name)}${m.awayId?" – "+e(team(m.awayId).name):""}</h2>
      ${m.score?`<div class="tm-score">${m.score.home} – ${m.score.away}</div>`:""}
      <p>${e(t.sport)} · ${m.booked} su ${m.capacity} in casa${m.need?" · Cerca "+e(m.need.toLowerCase()):""}</p>
      <progress class="tm-progress" max="${m.capacity}" value="${m.booked}"></progress>
      <div>${m.players.filter(p=>p.mine).map(p=>attendance(m,p)).join("")}</div>
      ${m.players.some(p=>!p.mine)?fold("Convocati · "+present+" conferme",m.players.filter(p=>!p.mine).map(p=>attendance(m,p)).join("")):""}
      ${m.paused&&isFuture(m)?"<p>Centro chiuso in questa data. Le convocazioni sono sospese.</p>":t.captain&&isFuture(m)?options(m):""}
      ${scoring(m,t)}`);
  }
  function mine() {
    if(!me) return profileStart();
    const list=c.matches.filter(m=>m.mine);
    const active=list.filter(m=>m.date+m.end>h.today+h.time).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
    const history=list.filter(m=>!active.includes(m)).sort((a,b)=>(b.date+b.start).localeCompare(a.date+a.start));
    return `<div class="tm-grid"><div class="tm-stack">${active.map(match).join("")||card("<h2>Nessuna convocazione</h2><p>Qui potrai dare la tua disponibilità e seguire le partite della squadra.</p>"+button("Vai alla bacheca","board","",true))}
      ${history.length?"<h2>Partite concluse</h2>"+history.map(match).join(""):""}</div><div class="tm-stack">
      ${own().map(arrange).join("")||card("<h2>Organizza un incontro</h2><p>Crea la tua squadra per gestire le convocazioni.</p>"+button("Crea squadra","roster"))}
      ${summary(me.stats)}</div></div>`;
  }
  function render(helper) {
    h=helper;c=h.c;e=h.esc;
    if(key!==c.id+"/"+h.u.id){ key=c.id+"/"+h.u.id; tab="board"; filter=""; }
    me=c.profiles.find(p=>p.mine);
    sports=[...new Set(c.resources.filter(r=>r.active&&r.public!==false).flatMap(r=>r.sports))];
    return `<div class="tm tm-stack" id="tm-app"><div class="tm-row tm-between"><div><p class="tm-overline">${e(c.name)}</p><h1>Squadre e partite</h1></div>
       ${me?button("Organizza una partita","mine"):""}</div>
       <nav class="tm-tabs">${Object.entries(buttons).map(([id,label])=>button(label,id,"",tab!==id)).join("")}</nav>
       ${({board,mine,roster,profile})[tab]()}</div>`;
  }
  function bind() {
    const root=document.querySelector("#tm-app");
    if(!root) return;
    const search=root.querySelector('[name="tm-filter"]');
    if(search) search.onchange=()=>{filter=search.value;h.render()};
    root.onclick=async ev=>{
      const b=ev.target.closest("[data-tm]");
      if(!b || b.disabled) return;
      const {tm:type,id,extra}=b.dataset;
      if(type==="book") return h.go("book");
      if(type!=="board" && !h.u.id) return h.login();
      if(type in buttons) {tab=(type!=="board"&&!me)?"profile":type;h.render();return}
      if(!me) {tab="profile";h.render();return}
      if(type==="copy") {
        try{await navigator.clipboard.writeText(team(id).code);h.toast("Codice copiato")}
        catch{h.toast("Seleziona il codice e copialo manualmente")}
        return;
      }
      if(type==="remove"&&!confirm("Rimuovere il giocatore dalla rosa e dalle partite future? Il codice di invito cambierà.")) return;
      if(type==="resetCode"&&!confirm("Revocare il vecchio codice di invito?")) return;
      if(type==="enter"&&!confirm("Confermi la presenza? Il capitano riceverà il tuo nome in campo.")) return;
      b.disabled=true;
      try{
        const args=["remove","resetCode"].includes(type)?{teamId:id,playerId:extra}:{matchId:id,role:extra};
        await h.run({type:"team."+type,...args});
        if(type==="enter"){tab="mine";h.render()}
      }catch{b.disabled=false}
    };
    root.onsubmit=async ev=>{
      const f=ev.target;
      ev.preventDefault();
      if(!h.u.id) return h.login();
      const data=new FormData(f), a=Object.fromEntries(data), {do:type,id}=f.dataset;
      a.type="team."+type;
      if(type==="profile"){
        a.available=data.has("available");a.alerts=data.has("alerts");a.days=data.getAll("days");
      }
      if(type==="services"){a.referee=data.has("referee");a.video=data.has("video")}
      if(type==="match"){a.playerIds=data.getAll("playerIds")}
      if(type==="score"||type==="stats")for(const key of ["goals","assists"]){
        a[key]=Object.fromEntries([...data].filter(([k])=>k.startsWith(key+"_")).map(([k,v])=>[k.slice(key.length+1),v]));
      }
      if(type==="respond") a.answer=ev.submitter?.value;
      if(type==="match"||type==="add") a.teamId=id;
      else if(id) a.matchId=id;
      if(type==="accept"&&!confirm("Accetti la sfida? La tua squadra verrà convocata."))return;
      if(f.dataset.busy)return;
      f.dataset.busy="1";
      try {
        await h.run(a);
        if(["accept","profile"].includes(type)){tab=type==="accept"?"mine":"board";h.render()}
        h.toast(({profile:"Profilo salvato",accept:"Sfida accettata",match:"Convocazioni inviate",services:"Richiesta da confermare",join:"Sei in squadra",invite:"Invito inviato"})[type]||"Aggiornato");
      }catch(err){
        delete f.dataset.busy;
        f.querySelector(".tm-error").textContent=err.message;
      }
    };
  }
  return {render,bind};
})();
export function renderTeam(h){return teamPanel.render(h)}
export function bindTeam(){teamPanel.bind()}

