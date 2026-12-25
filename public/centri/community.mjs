const stateByHost=new WeakMap();
const entry=new URLSearchParams(globalThis.location?.search||"");
let incoming=entry.get("invito")||"";
const dateTime=new Intl.DateTimeFormat("it-IT",{timeZone:"Europe/Rome",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
const dateLabel=at=>dateTime.format(new Date(at));
const plural=(n,one,many)=>n+" "+(n===1?one:many);
function state(h){
  let s=stateByHost.get(h);
  if(!s||s.center!==h.c.id||s.uid!==h.u.id){
    s={center:h.c.id,uid:h.u.id,drafts:new Map()};
    stateByHost.set(h,s);
  }
  return s;
}
function stars(n){
  return `<span class="cm-stars" aria-label="${n} stelle su 5">${"★".repeat(n)}<span>${"★".repeat(5-n)}</span></span>`;
}
function controls(h,item){
  if(!h.c.community.member)return "";
  if(item.mine)return `<button class="link subtle" data-cm="remove" data-id="${h.esc(item.id)}">${h.icon("trash",15)} Elimina</button>`;
  return item.reported?"<small>Segnalato</small>":`<button class="link subtle" data-cm="report" data-id="${h.esc(item.id)}">${h.icon("flag",15)} Segnala</button>`;
}
function chat(h){
  const {esc,icon}=h, s=state(h), {rooms,mutedUntil}=h.c.community;
  const room=rooms.find(g=>g.id===s.room)||rooms[0];
  const title=`<div class="spread"><h2>Le tue chat</h2><button class="link" data-cm="refresh">${icon("refresh",16)} Aggiorna</button></div>`;
  if(!room)return `<section class="stack card">${title}
    <div class="cm-empty">${icon("users",32)}<strong>Organizza la prossima partita</strong>
    <p>Unisciti a una partita o a una squadra per scrivere agli altri giocatori.</p>
    <div class="row"><button class="btn primary" data-nav="games">Partite aperte</button><button class="btn" data-nav="team">Squadre</button></div></div></section>`;
  s.room=room.id;
  const prior=globalThis.document?.querySelector("#cm-chat-input");
  s.cursor=prior&&prior===document.activeElement&&prior.dataset.room===room.id?[prior.selectionStart,prior.selectionEnd]:null;
  const log=globalThis.document?.querySelector("#cm-chat-log");
  s.offset=log?.dataset.room===room.id&&log.scrollHeight-log.scrollTop-log.clientHeight>45?log.scrollTop:null;
  return `<section class="card stack">${title}
    <label class="cm-which">Conversazione<select id="cm-room">${rooms.map(g=>`<option value="${esc(g.id)}" ${g===room?"selected":""}>${g.kind==="team"?"Squadra":"Partita"} · ${esc(g.label)}</option>`).join("")}</select></label>
    <small>${icon("lock",16)} ${plural(room.count,"partecipante","partecipanti")} · ${room.kind==="team"?"Solo per i membri della squadra":"Accesso fino a fine partita"}</small>
    <div id="cm-chat-log" class="cm-log" role="log" aria-label="Messaggi" tabindex="0" data-room="${esc(room.id)}">
      ${room.messages.map(m=>`<article class="cm-bubble${m.mine?" cm-own":""}">
        <div class="spread"><strong>${m.mine?"Tu":esc(m.alias)}</strong><small>${dateLabel(m.at)}</small></div>
        <p dir="auto">${esc(m.text)}</p>${controls(h,m)}</article>`).join("")||
        `<div class="cm-empty">${icon("send",28)}<strong>Scrivi il primo messaggio</strong><p>Accordatevi sull’orario di ritrovo e su cosa portare.</p></div>`}
    </div>
    ${mutedUntil?"":`<form id="cm-compose"><input id="cm-chat-input" data-room="${esc(room.id)}" autocomplete="off" name="text" required maxlength="500" aria-label="Scrivi un messaggio" placeholder="Scrivi un messaggio" value="${esc(s.drafts.get(room.id)||"")}">
      <button class="btn primary" aria-label="Invia messaggio">${icon("send",19)}</button></form>`}
    <small>Gli iscritti vedono i messaggi recenti. Evita di condividere dati personali. I contenuti segnalati possono essere letti dalla direzione.</small>
  </section>`;
}
function reviews(h){
  const {esc,icon}=h,{reviews,count,average,canReview,member,mutedUntil}=h.c.community;
  const own=reviews.find(r=>r.mine);
  return `<section class="stack card"><div class="spread"><h2>Recensioni del centro</h2>
    ${count?`<div class="cm-rating">${icon("star",20)} <strong>${average.toLocaleString("it-IT",{minimumFractionDigits:1,maximumFractionDigits:1})}</strong> / 5</div>`:""}</div>
    <small>${count?plural(count,"recensione","recensioni")+" · ":""}Puoi recensire il centro a fine partita se il gestore ha registrato la tua presenza o la tua squadra ha inserito il risultato.</small>
    ${canReview&&!mutedUntil?`<button class="btn" data-cm="review">${icon("edit",17)} ${own?"Modifica recensione":"Scrivi una recensione"}</button>`:""}
    ${count?`<div class="cm-reviews">${reviews.map(r=>`<article class="cm-review">
      <div class="spread"><strong>${r.mine?"Tu":esc(r.alias)}</strong>${stars(r.stars)}</div>
      <p dir="auto">${esc(r.text)}</p><div class="spread"><small>${dateLabel(r.at)}</small>${controls(h,r)}</div>
    </article>`).join("")}</div>`:`<p class="muted">Ancora nessuna recensione.${member&&canReview?" Racconta la tua esperienza.":""}</p>`}
  </section>`;
}
function invitedCode(h){
  return (!entry.has("center")||entry.get("center")===h.c.id)&&/^[a-f0-9]{12}$/i.test(incoming)?incoming.toUpperCase():"";
}
function invite(h){
  const {esc,icon}=h,{code,accepted,invited,played}=h.c.community;
  const suggested=invitedCode(h);
  return `<section class="card stack cm-invite"><h2>Invita un amico</h2>
    ${h.lab?'<small>In prova, copia il codice e cambia giocatore nella stessa scheda.</small>':""}
    ${code?`<div class="spread"><code>${esc(code)}</code><button class="link" data-cm="share">${icon("share",17)} Condividi</button></div>
    <div class="row"><button class="btn" data-cm="copy">${icon("copy",17)} Copia link</button><button class="btn" data-cm="copyCode">Copia codice</button></div>
    <div class="cm-stats"><div><strong>${invited}</strong><small>Inviti accettati</small></div><div><strong>${played}</strong><small>Hanno giocato</small></div></div>`:
    `<p>Porta i tuoi amici a giocare qui e scopri quanti tornano in campo dopo l’invito.</p><button class="btn primary" data-cm="invite">${icon("share",18)} Crea il tuo link</button>`}
    ${accepted?`<small>${icon("check",16)} Hai già accettato un invito in questo centro.</small>`:
    `<button class="btn ${suggested&&suggested!==code?"primary":""}" data-cm="accept">${suggested&&suggested!==code?"Vedi invito ricevuto":"Ho ricevuto un codice"}</button>`}
  </section>`;
}
function reports(h){
  const {esc}=h,{reports}=h.c.community;
  if(!reports)return "";
  return `<details class="card cm-moderate" ${reports.length?"open":""}><summary>Segnalazioni da gestire · ${reports.length}</summary>
    ${reports.map(r=>`<article class="cm-review">
      <div class="spread"><strong>${r.stars?"Recensione":"Messaggio"} · ${esc(r.alias)}</strong>${r.stars?stars(r.stars):""}<small>${dateLabel(r.at)}</small></div>
      <p dir="auto">${esc(r.text)}</p><small>Motivo della segnalazione</small>
      <ul>${r.reasons.map(reason=>`<li>${esc(reason)}</li>`).join("")}</ul>
      <div class="row"><button class="btn" data-cm="keep" data-id="${esc(r.id)}">Mantieni</button>
      <button class="btn danger" data-cm="hide" data-id="${esc(r.id)}">Rimuovi</button>
      <button class="btn danger" data-cm="mute" data-id="${esc(r.id)}">Rimuovi e sospendi per 24 ore</button></div>
    </article>`).join("")||"<p>Nessun contenuto da verificare.</p>"}</details>`;
}
export function renderCommunity(h){
  const {member,mutedUntil}=h.c.community;
  const hasLogin=!h.single||!!globalThis.window?.courtsAuth?.sign;
  const callout=invitedCode(h)&&!h.c.community.accepted&&invitedCode(h)!==h.c.community.code;
  return `<div class="stack" id="ca-community"><header class="spread"><div><small>${h.esc(h.c.name)}</small><h1>Community</h1></div>
    ${callout&&member?'<button class="btn primary" data-cm="accept">Vedi invito ricevuto</button>':""}</header>
    ${reports(h)}${mutedUntil?`<p class="card">Pubblicazione sospesa dal centro fino al ${dateLabel(mutedUntil)}.</p>`:""}
    <div class="cm-layout">${member?chat(h):`<section class="card stack"><h2>${callout?"Hai ricevuto un invito":"Gioca con gli amici"}</h2>
      ${hasLogin?`<p>Accedi con il tuo account per usare le chat di squadra e di partita, invitare amici e recensire il centro.</p>
      <button class="btn primary" data-nav="login">Accedi o registrati</button>`:
      `<p>In modalità ospite puoi leggere le recensioni e partecipare alle partite aperte. Chat, inviti e pubblicazione di recensioni richiedono un account.</p>
      <button class="btn primary" data-nav="games">Partite aperte</button>`}</section>`}
      <div class="stack">${member?invite(h):""}${reviews(h)}</div>
    </div>
  </div>`;
}
const submit=(label,tone="primary")=>`<button class="btn ${tone}" type="submit">${label}</button>`;
function reviewModal(h){
  const {alias,reviews}=h.c.community;
  const old=reviews.find(r=>r.mine);
  const choices=["Pessima","Mediocre","Discreta","Buona","Ottima"];
  h.modal(old?"Modifica recensione":"Come ti sei trovato?",`
    <label>Valutazione<select name="stars" required><option value="">Scegli da 1 a 5 stelle</option>
      ${choices.map((choice,i)=>`<option value="${i+1}" ${old?.stars===i+1?"selected":""}>${i+1} · ${choice}</option>`).join("")}</select></label>
    <label>La tua esperienza<input required maxlength="500" name="text" value="${h.esc(old?.text||"")}" placeholder="Com’erano il campo e l’accoglienza?"></label>
    <p class="muted">La recensione sarà pubblica con il nome <strong>${h.esc(alias)}</strong>. Evita nomi di altre persone e recapiti privati.</p>
    ${submit(old?"Salva modifiche":"Pubblica recensione")}`,async d=>{await h.run({type:"community.review",stars:Number(d.stars),text:d.text})});
}
async function share(h,action){
  const code=h.c.community.code;
  const link=new URL(h.portalUrl("community"));
  link.searchParams.set("invito",code);
  const text=action==="copyCode"?code:link.href;
  try{
    if(action==="share"&&globalThis.navigator?.share){
      await navigator.share({text:"Giochiamo a "+h.c.name+"? Usa il mio codice "+code,url:link.href});
    }else{
      await navigator.clipboard.writeText(text);
      h.toast(action==="copyCode"?"Codice copiato":"Link copiato");
    }
  }catch(err){
    if(err.name!=="AbortError"){
      const f=h.modal("Copia l’invito",`<label>Seleziona e copia<input value="${h.esc(text)}" readonly></label>`);
      f.querySelector("input").select();
    }
  }
}
function handle(h,action,id){
  const run=async(type,data={})=>{await h.run({type:"community."+type,...data})};
  if(action==="refresh")return h.run({type:"get"});
  if(action==="review")return reviewModal(h);
  if(action==="invite")return run("invite");
  if(["share","copy","copyCode"].includes(action))return share(h,action);
  if(action==="accept"){
    const code=invitedCode(h);
    return h.modal("Accetta l’invito",`<label>Codice di 12 caratteri<input name="code" maxlength="24" autocapitalize="characters" required value="${h.esc(code===h.c.community.code?"":code)}"></label>
      <p>Puoi accettare un solo invito per centro. Chi ti ha invitato vedrà quanti amici hanno accettato e quanti hanno giocato.</p>${submit("Accetta invito")}`,
      async d=>{await run("accept",{code:d.code});incoming=""});
  }
  if(action==="report")return h.modal("Segnala al centro",`<label>Motivo<input required maxlength="180" name="reason" placeholder="Spiega cosa è successo"></label>
    <p>La direzione riceverà il contenuto segnalato e il motivo.</p>${submit("Invia segnalazione")}`,
    d=>run("report",{id,reason:d.reason}));
  if(action==="remove")return h.modal("Eliminare il contenuto?",`<p>Non potrai recuperarlo.</p>${submit("Elimina","danger")}`,()=>run("remove",{id}));
  const labels={hide:"Eliminare il contenuto?",keep:"Mantenere il contenuto?",mute:"Eliminare e sospendere l’autore?"};
  if(Object.hasOwn(labels,action))return h.modal(labels[action],`<p>${action==="mute"?"L’autore non potrà scrivere messaggi o recensioni per 24 ore. ":""}L’intervento chiuderà le segnalazioni per questo contenuto.</p>
    ${submit("Conferma",action==="keep"?"primary":"danger")}`,()=>run("moderate",{id,decision:action}));
}
export function bindCommunity(h){
  const root=document.querySelector("#ca-community"),s=state(h);
  if(!root)return;
  root.querySelectorAll("[data-cm]").forEach(b=>b.onclick=async()=>{
    b.disabled=true;
    try{await handle(h,b.dataset.cm,b.dataset.id)}catch(err){h.toast(err.message)}finally{b.disabled=false}
  });
  const select=root.querySelector("#cm-room");
  if(!select)return;
  select.onchange=()=>{s.room=select.value;h.render()};
  const log=root.querySelector("#cm-chat-log");
  log.scrollTop=s.offset??log.scrollHeight;
  const input=root.querySelector("#cm-chat-input");
  if(!input)return;
  const room=input.dataset.room;
  if(s.cursor){input.focus({preventScroll:true});input.setSelectionRange(...s.cursor)}
  input.oninput=()=>s.drafts.set(room,input.value);
  input.form.onsubmit=async e=>{
    e.preventDefault();
    const text=input.value.trim();
    if(!text||input.readOnly)return;
    const button=input.form.querySelector("button");
    button.disabled=true;input.readOnly=true;
    s.drafts.delete(room);
    log.scrollTop=log.scrollHeight;
    try{await h.run({type:"community.send",room,text})}
    catch(err){
      s.drafts.set(room,text);
      const current=document.querySelector("#cm-chat-input");
      if(current?.dataset.room===room&&state(h)===s&&!current.value)current.value=text;
      h.toast(err.message);
    }finally{button.disabled=false;input.readOnly=false}
  };
}
