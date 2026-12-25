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

const family=h=>h.c.academy.family||[];
const openProfiles=(h,i)=>family(h).filter(p=>!i.enrolled?.some(e=>e.familyId===p.id));
function enrollment(h,i,next){
  if(!next)return "";
  const me=(i.enrolled||[]).some(e=>!e.familyId);
  const individual=i.individual?"Prenota lezione individuale":"Iscriviti al corso";
  const enroll=i.available&&(!me||openProfiles(h,i).length)?button("join",i.mine?"Aggiungi partecipante":individual,"primary"):"";
  const entries=(i.enrolled||[]).map(e=>{
    const f=family(h).find(p=>p.id===e.familyId);
    return `<li data-ac-entry="${h.esc(e.id)}"><strong>${f?h.esc(f.alias):"Per me"}</strong>${button("leave","Ritira iscrizione","danger")}</li>`;
  }).join("");
  return (entries?`<ul class="ac-list">${entries}</ul>`:"")+enroll;
}
function familyPanel(h){
  if(!h.c.academy.canUseFamily||h.isStaff)return "";
  const profiles=family(h);
  return `<details class="ac-panel"><summary>${h.icon("users",17)} Famiglia · ${profiles.length} ${profiles.length===1?"profilo":"profili"}</summary>
    <p>Gestisci le iscrizioni dei familiari a ${h.esc(h.c.name)} con il tuo account. Ogni partecipante occupa un posto.</p>
    <ul class="ac-list">${profiles.map(p=>`<li data-ac-family="${h.esc(p.id)}"><b>${h.esc(p.alias)}</b>${button("familyRemove","Elimina profilo","danger")}</li>`).join("")}</ul>
    ${button("familyAdd","Aggiungi familiare","primary")}</details>`;
}
const distinct=list=>[...new Set(list.filter(Boolean))].sort((a,b)=>a.localeCompare(b,"it"));
export function findLessons(courses,f){
  return courses.filter(i=>(!f.sport||i.sport===f.sport)&&(!f.coach||i.coach===f.coach)&&
    (f.kind!=="individual"||i.individual)&&(f.kind!=="group"||!i.individual)&&(f.kind!=="mine"||i.mine)&&
    (!f.free||i.available)&&(!f.day||i.lessons.some(l=>l.future&&!l.paused&&!l.cancelled&&l.date===f.day)));
}
function searchPanel(h,courses){
  if(!courses.length)return "";
  const options=values=>distinct(values).map(v=>`<option>${h.esc(v)}</option>`).join("");
  return `<form id="ac-find" class="ac-panel stack">
    <h2>Cerca istruttore o lezione</h2>
    <div class="ac-filters">
      <label>Sport<select name="sport"><option value="">Tutti</option>${options(courses.map(i=>i.sport))}</select></label>
      <label>Istruttore<select name="coach"><option value="">Tutti</option>${options(courses.map(i=>i.coach))}</select></label>
      <label>Giorno<input type="date" name="day" min="${h.esc(h.today)}"></label>
      <label>Attività<select name="kind"><option value="">Tutte</option><option value="individual">Lezione individuale</option><option value="group">Corsi</option>${h.isStaff?"":'<option value="mine">Le mie iscrizioni</option>'}</select></label>
    </div>
    <div class="row spread"><label class="tick"><input name="free" type="checkbox"> Solo posti liberi</label>
      <button type="reset" class="link">Azzera filtri</button></div>
    <small role="status" id="ac-result">${courses.length} attività</small>
  </form>`;
}

function course(h,i){
  const {esc,icon}=h,admin=h.isStaff,left=i.capacity-i.count;
  const next=i.lessons.find(l=>l.future);
  const title=i.closed?"Annullato":!next?"Concluso":!i.open?"Iscrizioni sospese":i.mine?"Iscrizione attiva":!left?"Al completo":left===1?"Ultimo posto":left+" posti liberi";
  const roster=admin?`<details><summary>${icon("users",17)} Iscritti (${i.count})</summary>
    <ul class="ac-list">${i.entries.map(e=>`<li data-ac-entry="${esc(e.id)}"><span>${esc(e.name)}</span>${next?button("remove","Rimuovi","danger"):""}</li>`).join("")}</ul>
    ${i.available?button("manual","Aggiungi iscritto"):""}</details>`:"";
  return `<article class="ac-course" data-ac-course="${esc(i.id)}">
    <div class="ac-intro"><div class="row spread"><strong>${esc(i.sport)}${i.individual?" · Individuale":""}</strong><span class="ac-state">${title}</span></div>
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
      ${admin?manager(h)&&next?button("close","Annulla le lezioni future","danger"):"":enrollment(h,i,next)}
    </div></article>`;
}

export function renderAcademy(h){
  const {courses=[],coaches=[]}=h.c.academy||{},admin=h.isStaff;
  const current=courses.filter(i=>i.remaining),past=courses.filter(i=>!i.remaining);
  const canCreate=coaches.some(k=>k.active&&resources(h).some(r=>r.sports.includes(k.sport)));
  return `<section class="ac-root stack">
    <div class="row spread"><div><h1>Academy</h1>
      <p>${admin?"Corsi, lezioni e presenze":"Trova il tuo corso e scegli con chi allenarti."}</p></div>
      ${manager(h)?`<div class="row">${button("coach","Aggiungi istruttore",canCreate?"":"primary")}${canCreate?button("individual","Lezione individuale")+button("create","Nuovo corso","primary"):""}</div>`:""}</div>
    ${admin&&coaches.length?`<details class="ac-panel"><summary>${h.icon("users",18)} Istruttori (${coaches.filter(k=>k.active).length} attivi)</summary>
      <ul class="ac-list">${coaches.map(k=>`<li data-ac-coach="${h.esc(k.id)}"><div><b>${h.esc(k.name)}</b><small>${h.esc(k.sport)} · ${k.active?"Attivo":"In pausa"}</small></div>
        ${manager(h)?button("coachToggle",k.active?"Metti in pausa":"Riattiva"):""}</li>`).join("")}</ul></details>`:""}
    ${familyPanel(h)}
    ${searchPanel(h,current)}
    ${current.length?`<div class="ac-grid" id="ac-upcoming">${current.map(i=>course(h,i)).join("")}</div>`:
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
function addCourse(h,send,solo=false){
  const {esc}=h,fields=resources(h);
  const coaches=h.c.academy.coaches.filter(k=>k.active&&fields.some(r=>r.sports.includes(k.sport)));
  const f=h.modal(solo?"Lezione individuale":"Nuovo corso",`<label>Nome dell’attività<input name="title" value="${solo?"Lezione individuale":""}" placeholder="Es. Tennis principianti" maxlength="65" required></label>
    <label>Descrizione facoltativa<textarea name="description" rows="2" maxlength="300" placeholder="Livello, età e materiale necessario"></textarea></label>
    <label>Istruttore e sport<select name="coachId" required>${coaches.map(k=>`<option value="${esc(k.id)}">${esc(k.name)} · ${esc(k.sport)}</option>`).join("")}</select></label>
    <label>Campo<select name="resourceId" required></select></label>
    ${dateFields(h)}
    ${solo?'<small>Una lezione con un posto prenotabile. Campo e istruttore restano riservati in questa fascia.</small>':`<div class="fields"><label>Lezioni<input type="number" min="1" max="52" value="1" name="weeks" required></label>
    <label>Posti<input type="number" min="1" max="100" value="6" name="capacity" required></label></div>
    <small>Per una lezione individuale scegli un posto. Le lezioni successive si ripetono ogni settimana allo stesso orario. Se una data è occupata, il corso non viene pubblicato.</small>`}
    ${submit("Pubblica e riserva il campo")}`,d=>send("create",{...d,weeks:solo?1:Number(d.weeks),capacity:solo?1:Number(d.capacity)},"Corso pubblicato e campo riservato"));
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
  const finder=root.querySelector("#ac-find");
  if(finder){
    const cards=[...root.querySelectorAll("#ac-upcoming article")];
    const filter=()=>{
      const visible=new Set(findLessons(courses.filter(i=>i.remaining),Object.fromEntries(new FormData(finder))).map(i=>i.id));
      for(const row of cards)row.hidden=!visible.has(row.dataset.acCourse);
      root.querySelector("#ac-result").textContent=visible.size?visible.size+" attività":"Nessuna attività per questi filtri.";
    };
    finder.oninput=filter;
    finder.onsubmit=e=>{e.preventDefault();filter()};
    finder.onreset=()=>queueMicrotask(filter);
  }
  root.onclick=event=>{
    const trigger=event.target.closest("[data-ac-action]");
    if(!trigger)return;
    const action=trigger.dataset.acAction;
    const container=trigger.closest("[data-ac-course]");
    const i=courses.find(i=>i.id===container?.dataset.acCourse);
    const k=coaches.find(k=>k.id===trigger.closest("[data-ac-coach]")?.dataset.acCoach);
    const l=i?.lessons.find(l=>l.id===trigger.closest("[data-ac-lesson]")?.dataset.acLesson);
    const entryId=trigger.closest("[data-ac-entry]")?.dataset.acEntry;
    const e=i?.entries?.find(e=>e.id===entryId)||i?.enrolled?.find(e=>e.id===entryId);
    const entryName=e?.name||family(h).find(f=>f.id===e?.familyId)?.alias||"Per me";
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
    if(action==="create"||action==="individual")return addCourse(h,send,action==="individual");
    if(action==="familyAdd")return h.modal("Aggiungi familiare",`
      <label>Soprannome<input name="alias" maxlength="24" autocomplete="off" placeholder="Es. Sole" required></label>
      <small>Evita nomi completi e recapiti. Solo tu vedi i profili. Quando iscrivi una persona al corso anche lo staff vede il suo soprannome nel registro.</small>
      <label class="tick"><input type="checkbox" name="consent" required> Sono autorizzato a gestire le iscrizioni di questa persona.</label>
      ${submit("Crea profilo")}`,d=>send(action,{alias:d.alias,consent:!!d.consent},"Profilo aggiunto"));
    if(action==="familyRemove"){
      const id=trigger.closest("[data-ac-family]")?.dataset.acFamily;
      const profile=family(h).find(p=>p.id===id);
      if(!profile)return;
      return h.modal("Elimina profilo",`<p>Eliminare il profilo di ${esc(profile.alias)}? Il soprannome verrà rimosso anche dai registri passati.</p>${submit("Conferma eliminazione",true)}`,
        ()=>send(action,{id},"Profilo eliminato"));
    }
    if(!i)return;
    if(action==="manual"||action==="join"){
      if(!h.u.id)return h.login();
      const manual=action==="manual";
      const profiles=manual?[]:openProfiles(h,i);
      if(profiles.length){
        const self=!i.enrolled?.some(e=>!e.familyId);
        const f=h.modal("Chi vuoi iscrivere?",`${heading}
          <small>Posti liberi · ${i.capacity-i.count}. L’iscrizione comprende tutte le lezioni rimanenti (${i.remaining}).</small>
          ${self?`<label class="tick"><input type="checkbox" name="self"> Per me</label>
            <label hidden>Nome e cognome<input maxlength="85" name="name" disabled required value="${esc(h.u.name)}"></label>`:""}
          ${profiles.map(p=>`<label class="tick"><input type="checkbox" value="${esc(p.id)}" name="family"> ${esc(p.alias)}</label>`).join("")}
          <small>Lo staff vedrà il soprannome nel registro delle lezioni.</small>${submit("Conferma iscrizione")}`,
          (d,form)=>{
            const familyIds=new FormData(form).getAll("family");
            if(!d.self&&!familyIds.length)throw Error("Seleziona almeno una persona");
            return send("join",{...target,name:d.name,familyIds,self:!!d.self},"Iscrizione confermata");
          });
        if(self)f.elements.self.onchange=()=>{
          const field=f.elements.namedItem("name");
          field.disabled=field.parentElement.hidden=!f.elements.self.checked;
        };
        return;
      }
      return h.modal(manual?"Aggiungi iscritto":i.individual?"Prenota lezione individuale":"Iscriviti al corso",`${heading}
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
    const message=leave?(e?esc(entryName)+" · ":"")+"Il posto verrà liberato per tutte le lezioni future.":
      "Il campo tornerà disponibile in agenda. Gli iscritti riceveranno un avviso nell’app.";
    return h.modal(title,`${heading}<p>${message}</p>${submit("Conferma",true)}`,
      ()=>send(leave?"leave":action,{...target,entryId:e?.id},leave?"Iscrizione ritirata":"Calendario aggiornato"));
  };
}
