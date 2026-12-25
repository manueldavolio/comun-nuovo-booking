const manager=h=>h.isStaff&&["owner","manager"].includes(h.u.role);
const button=(key,title,variant="")=>`<button type="button" class="btn ${variant}" data-ac-action="${key}">${title}</button>`;
const submit=(title,danger=false)=>`<button type="submit" class="btn ${danger?"danger":"primary"}">${title}</button>`;
const when=(h,l)=>h.date(l.date)+" "+l.date.slice(0,4)+" · "+l.start+"–"+l.end;
const resources=h=>h.c.resources.filter(r=>r.active!==false&&r.public!==false);
const lessonStatus=l=>l.cancelled?"Annullata":l.paused?"Sospesa":l.future?"In programma":"Iniziata";

function lessonRow(h,l){
  const marks=l.register?.filter(e=>e.present).length||0;
  return `<li data-ac-lesson="${h.esc(l.id)}">
    <div><b>${when(h,l)}</b><small>${lessonStatus(l)}${l.register?.length?" · "+marks+" presenti su "+l.register.length:""}</small></div>
    ${manager(h)&&l.future?`<div class="row">${button("move","Sposta")}${button("cancel","Annulla","danger")}</div>`:""}
    ${l.register?.length?button("attendance","Presenze"):""}</li>`;
}

function course(h,i){
  const {esc,icon}=h,admin=h.isStaff,left=i.capacity-i.count;
  const next=i.lessons.find(l=>l.future);
  const title=i.closed?"Annullato":!next?"Concluso":!i.open?"Iscrizioni sospese":i.mine?"Sei iscritto":!left?"Al completo":left===1?"Ultimo posto":left+" posti liberi";
  const roster=admin?`<details><summary>${icon("users",17)} Iscritti (${i.count})</summary>
    <ul class="ac-list">${i.entries.map(e=>`<li data-ac-entry="${esc(e.id)}"><span>${esc(e.name)}</span>${next?button("remove","Rimuovi","danger"):""}</li>`).join("")}</ul>
    ${i.available?button("manual","Aggiungi iscritto"):""}</details>`:"";
  return `<article class="ac-course" data-ac-course="${esc(i.id)}">
    <div class="ac-intro"><div class="row spread"><strong>${esc(i.sport)}</strong><span class="ac-state">${title}</span></div>
      <h2>${esc(i.title)}</h2><p>${esc(i.coach)} · ${esc(i.field)}</p></div>
    <div class="ac-content">
      ${i.description?`<p>${esc(i.description)}</p>`:""}
      ${next?`<div class="ac-next">${icon("calendar",22)}<div><small>${next.paused?"Lezione sospesa":"Prossima lezione"}</small><b>${when(h,next)}</b></div></div>`:""}
      ${!i.open&&next?`<small>Alcune date sono sospese. ${admin?"Controlla la disponibilità in agenda.":"Chiedi conferma al centro."}</small>`:""}
      <div><div class="row spread"><small>${i.remaining===1?"1 lezione rimasta":i.remaining+" lezioni rimaste"}</small><small>${i.count}/${i.capacity} iscritti</small></div>
        <progress value="${i.count}" max="${i.capacity}" aria-label="Posti occupati"></progress></div>
      <details><summary>${icon("calendar",17)} Calendario (${i.lessons.length})</summary>
        <ul class="ac-list">${i.lessons.map(l=>lessonRow(h,l)).join("")}</ul></details>
      ${roster}
      ${admin?manager(h)&&next?button("close","Annulla le lezioni future","danger"):"":i.mine&&next?button("leave","Ritira iscrizione","danger"):i.available?button("join","Iscriviti al corso","primary"):""}
    </div></article>`;
}

export function renderAcademy(h){
  const {courses=[],coaches=[]}=h.c.academy||{},admin=h.isStaff;
  const current=courses.filter(i=>i.remaining),past=courses.filter(i=>!i.remaining);
  const canCreate=coaches.some(k=>k.active&&resources(h).some(r=>r.sports.includes(k.sport)));
  return `<section class="ac-root stack">
    <div class="row spread"><div><h1>Academy</h1>
      <p>${admin?"Corsi, lezioni e presenze":"Trova il tuo corso e scegli con chi allenarti."}</p></div>
      ${manager(h)?`<div class="row">${button("coach","Aggiungi istruttore",canCreate?"":"primary")}${canCreate?button("create","Nuovo corso","primary"):""}</div>`:""}</div>
    ${admin&&coaches.length?`<details class="ac-panel"><summary>${h.icon("users",18)} Istruttori (${coaches.filter(k=>k.active).length} attivi)</summary>
      <ul class="ac-list">${coaches.map(k=>`<li data-ac-coach="${h.esc(k.id)}"><div><b>${h.esc(k.name)}</b><small>${h.esc(k.sport)} · ${k.active?"Attivo":"In pausa"}</small></div>
        ${manager(h)?button("coachToggle",k.active?"Metti in pausa":"Riattiva"):""}</li>`).join("")}</ul></details>`:""}
    ${current.length?`<div class="ac-grid">${current.map(i=>course(h,i)).join("")}</div>`:
      `<div class="ac-panel ac-empty">${h.icon("calendar",30)}<h2>Nessun corso in programma</h2>
        <p>${manager(h)?!resources(h).length?"Attiva un campo pubblico nelle impostazioni.":canCreate?"Crea una lezione singola o un corso settimanale.":"Aggiungi un istruttore attivo per il primo corso.":"Qui troverai le prossime lezioni del centro."}</p></div>`}
    ${past.length?`<details class="ac-panel"><summary>${admin?"Archivio corsi":"Corsi annullati"} (${past.length})</summary><div class="ac-grid">${past.map(i=>course(h,i)).join("")}</div></details>`:""}
  </section>`;
}

function times(current){
  return Array.from({length:29},(_,i)=>{
    const t=String(9+Math.floor(i/2)).padStart(2,"0")+":"+(i%2?"30":"00");
    return `<option ${t===current?"selected":""}>${t}</option>`;
  }).join("");
}
function dateFields(h,l){
  return `<label>${l?"Data":"Prima lezione"}<input name="date" type="date" min="${h.today}" value="${l?.date||h.today}" required></label>
    <div class="fields"><label>Inizio<select name="start">${times(l?.start||"18:00")}</select></label>
    <label>Fine<select name="end">${times(l?.end||"19:00")}</select></label></div>`;
}
function addCourse(h,send){
  const {esc}=h,fields=resources(h);
  const coaches=h.c.academy.coaches.filter(k=>k.active&&fields.some(r=>r.sports.includes(k.sport)));
  const f=h.modal("Nuovo corso",`<label>Nome del corso<input name="title" placeholder="Es. Tennis principianti" maxlength="65" required></label>
    <label>Descrizione facoltativa<textarea name="description" rows="2" maxlength="300" placeholder="Livello, età e materiale necessario"></textarea></label>
    <label>Istruttore e sport<select name="coachId" required>${coaches.map(k=>`<option value="${esc(k.id)}">${esc(k.name)} · ${esc(k.sport)}</option>`).join("")}</select></label>
    <label>Campo<select name="resourceId" required></select></label>
    ${dateFields(h)}
    <div class="fields"><label>Lezioni<input type="number" min="1" max="52" value="1" name="weeks" required></label>
    <label>Posti<input type="number" min="1" max="100" value="6" name="capacity" required></label></div>
    <small>Per una lezione individuale scegli un posto. Le lezioni successive si ripetono ogni settimana allo stesso orario. Se una data è occupata, il corso non viene pubblicato.</small>
    ${submit("Pubblica e riserva il campo")}`,d=>send("create",{...d,weeks:Number(d.weeks),capacity:Number(d.capacity)},"Corso pubblicato e campo riservato"));
  const refresh=()=>{
    const k=coaches.find(k=>k.id===f.elements.coachId.value);
    f.elements.resourceId.innerHTML=fields.filter(r=>r.sports.includes(k.sport)).map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("");
  };
  f.elements.coachId.onchange=refresh;
  refresh();
}
export function bindAcademy(h){
  const root=document.querySelector(".ac-root");
  if(!root)return;
  const {esc}=h,{coaches,courses}=h.c.academy;
  const send=async(key,data,message)=>{
    await h.run({type:"academy."+key,...data});
    h.toast(message);
  };
  root.onclick=event=>{
    const trigger=event.target.closest("[data-ac-action]");
    if(!trigger)return;
    const action=trigger.dataset.acAction;
    const container=trigger.closest("[data-ac-course]");
    const i=courses.find(i=>i.id===container?.dataset.acCourse);
    const k=coaches.find(k=>k.id===trigger.closest("[data-ac-coach]")?.dataset.acCoach);
    const l=i?.lessons.find(l=>l.id===trigger.closest("[data-ac-lesson]")?.dataset.acLesson);
    const e=i?.entries?.find(e=>e.id===trigger.closest("[data-ac-entry]")?.dataset.acEntry);
    const target={id:i?.id,lessonId:l?.id};
    const heading=i?`<p><b>${esc(i.title)}</b>${l?"<br>"+when(h,l):""}</p>`:"";
    if(action==="coach"){
      const sports=[...new Set(resources(h).flatMap(r=>r.sports))];
      if(!sports.length)return h.toast("Prima attiva un campo pubblico nelle impostazioni");
      return h.modal("Aggiungi istruttore",`<label>Nome pubblico<input name="name" required maxlength="60" autocomplete="off"></label>
        <small>Questo nome comparirà sui corsi pubblicati.</small>
        <label>Sport<select name="sport">${sports.map(s=>`<option>${esc(s)}</option>`).join("")}</select></label>
        ${submit("Aggiungi istruttore")}`,d=>send("coach",d,"Istruttore aggiunto"));
    }
    if(action==="coachToggle")return h.modal(k.active?"Mettere in pausa?":"Riattivare l’istruttore?",
      `<p>${esc(k.name)} · ${esc(k.sport)}</p>${submit("Conferma")}`,()=>send(action,{id:k.id},"Istruttore aggiornato"));
    if(action==="create")return addCourse(h,send);
    if(!i)return;
    if(action==="manual"||action==="join"){
      if(!h.u.id)return h.login();
      const manual=action==="manual";
      return h.modal(manual?"Aggiungi iscritto":"Iscriviti al corso",`${heading}
        <p>L’iscrizione comprende tutte le lezioni rimanenti (${i.remaining}).</p>
        <label>Nome e cognome<input required maxlength="85" name="name" value="${manual||h.guest?"":esc(h.u.name)}"></label>
        <small>Il nome è visibile solo allo staff del centro.${h.guest?" Gestisci l’iscrizione da questo dispositivo.":""}</small>
        ${submit("Conferma iscrizione")}`,d=>send("join",{...target,name:d.name,manual},"Iscrizione confermata"));
    }
    if(action==="attendance"){
      const options=[["","Da verificare",null],["yes","Presente",true],["no","Assente",false]];
      return h.modal("Registro presenze",`${heading}${l.register.map((entry,j)=>`<label class="ac-mark">${esc(entry.name)}
        <select name="m${j}">${options.map(([value,name,v])=>`<option value="${value}" ${entry.present===v?"selected":""}>${name}</option>`).join("")}</select></label>`).join("")}
        ${submit("Salva presenze")}`,d=>send(action,{...target,marks:l.register.map(({id},j)=>({id,present:d["m"+j]?d["m"+j]==="yes":null}))},"Presenze salvate"));
    }
    if(action==="move")return h.modal("Sposta lezione",heading+dateFields(h,l)+submit("Aggiorna e avvisa gli iscritti"),
      d=>send(action,{...target,...d},"Lezione spostata"));
    const leave=action==="leave"||action==="remove";
    const title=leave?"Ritirare l’iscrizione?":action==="close"?"Annullare le lezioni future?":"Annullare la lezione?";
    const message=leave?(e?esc(e.name)+" · ":"")+"Il posto verrà liberato per tutte le lezioni future.":
      "Il campo tornerà disponibile in agenda. Gli iscritti riceveranno un avviso nell’app.";
    return h.modal(title,`${heading}<p>${message}</p>${submit("Conferma",true)}`,
      ()=>send(leave?"leave":action,{...target,entryId:e?.id},leave?"Iscrizione ritirata":"Calendario aggiornato"));
  };
}
