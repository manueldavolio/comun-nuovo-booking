import {quote,slots} from "./quotes.mjs";
const types={campo:"Campo",sala:"Sala",palestra:"Palestra",festa:"Festa o evento",piscina:"Piscina",altro:"Altro spazio"};
const states={available:"Da regalare",claimed:"Da utilizzare",revoked:"Revocato",expired:"Scaduto",used:"Utilizzato"};
const formats=[60,90,120,150,180,240,300,360,420,480,540,600];
const fold=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const resources=h=>h.c.resources.filter(r=>r.active!==false&&r.public!==false);
const date=d=>d.split("-").reverse().join("/");
const plus=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
const action=(key,text,cl="")=>`<button class="btn ${cl}" type="button" data-space="${key}">${text}</button>`;
const options=chosen=>Object.entries(types).map(([v,k])=>`<option value="${v}" ${chosen===v?"selected":""}>${k}</option>`).join("");
const pretty=code=>code.match(/.{1,4}/g).join("-");
function finish(start,duration){
  const n=Number(start.slice(0,2))*60+Number(start.slice(3))+duration;
  return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
}
function gifts(h){
  const {manage,verify,gifts,mine,registered}=h.c.spazi;
  const list=verify?gifts:mine;
  return `<section class="card stack"><h2>Servizi in regalo</h2>
    <p>Un omaggio vale per un solo servizio gratuito presso questo centro entro la data indicata. Non è credito e non prenota il campo.</p>
    <div class="row">${manage?action("issue","Crea omaggio","primary"):""}
      ${verify?action("verify","Verifica codice"):registered?action("claim","Aggiungi codice","primary"):"<small>Accedi con il profilo di giocatore per conservare il buono.</small>"}
    </div>
    ${list.length?`<details><summary>${verify?"Omaggio e storico":"I miei omaggi"} (${list.length})</summary>
      <ul class="sz-gifts">${list.map(g=>`<li data-gift="${h.esc(g.id)}">
        <div><b>${h.esc(g.title)}</b><small>${states[g.state]} · Scadenza ${date(g.until)}</small></div>
        <div class="row">${g.code?action("code","Mostra codice"):""}${manage&&g.state==="available"?action("revoke","Revoca","danger"):""}</div></li>`).join("")}</ul></details>`:""}
  </section>`;
}
export function renderSpazi(h){
  const formatsAllowed=formats.filter(n=>!Array.isArray(h.c.publicMinutes)||h.c.publicMinutes.includes(n));
  const sports=[...new Set(resources(h).flatMap(r=>r.sports))];
  return `<section class="stack sz-root">
    <div><h1>Spazi e regali</h1><p class="muted">Dalla partita alla festa di squadra. Scegli la risorsa, l’attività e l’orario.</p></div>
    ${gifts(h)}
    <div class="card stack">
      <h2>Cerca uno spazio</h2>
      <form class="sz-grid" id="sz-filters">
        <label>Tipo<select name="category"><option value="">Tutti gli spazi</option>${options()}</select></label>
        <label>Attività<select name="sport"><option value="">Tutte</option>${sports.map(s=>`<option>${h.esc(s)}</option>`).join("")}</select></label>
        <label>Persone<input type="number" min="1" max="100000" placeholder="Quanti siete?" name="capacity"></label>
        <label>Dotazione<input type="search" placeholder="Es. proiettore" name="equipment" maxlength="60"></label>
        <label>Giorno<input required type="date" min="${h.today}" max="${plus(h.today,365)}" value="${h.today}" name="day"></label>
        <label>Durata<select name="duration">${formatsAllowed.map(n=>`<option value="${n}">${n} minuti</option>`).join("")}</select></label>
        <label class="tick"><input name="access" type="checkbox">Accesso senza gradini</label>
        <button class="btn primary" type="submit">Mostra disponibilità</button>
      </form>
    </div>
    <div class="stack" id="sz-items" aria-live="polite"></div>
  </section>`;
}
function edit(h,r,send){
  const v=h.c.spazi.profiles.find(p=>p.resourceId===r.id),e=h.esc;
  h.modal("Scheda dello spazio",`
    <b>${e(r.name)}</b>
    <div class="fields"><label>Tipologia<select name="category">${options(v?.category)}</select></label>
      <label>Capienza<input type="number" name="capacity" min="1" max="100000" required value="${v?.capacity||""}"></label></div>
    <label>Dotazioni separate da virgola<input name="equipment" maxlength="320" placeholder="Spogliatoi, docce, parcheggio" value="${e(v?.equipment.join(", ")||"")}"></label>
    <label>Dettagli<input name="description" maxlength="280" value="${e(v?.description||"")}"></label>
    <label class="tick"><input type="checkbox" name="access" ${v?.accessible?"checked":""}>Accesso senza gradini</label>
    <small>Le attività e le tariffe si impostano nella sezione dedicata ai campi.</small>
    <button class="btn primary">Salva scheda</button>`,async d=>{
      await send("save",{resourceId:r.id,category:d.category,capacity:Number(d.capacity),equipment:d.equipment,
        description:d.description,accessible:!!d.access});h.toast("Scheda aggiornata");
    });
}
function codeCard(h,v){
  const code=pretty(v.code),e=h.esc;
  const f=h.modal("Buono omaggio",`
    <b>${e(h.c.name)}</b><p>${e(v.title)} · Entro il ${date(v.until)}</p>
    <label>Codice monouso<textarea name="voucher" class="sz-code" readonly rows="2">${code}</textarea></label>
    <small>Consegnalo solo al destinatario. Al centro mostra il codice prima di usufruire del servizio.</small>
    <button type="button" class="btn primary">Copia codice</button>`);
  f.querySelector("button").onclick=async()=>{
    try{await navigator.clipboard.writeText(code);h.toast("Codice copiato")}
    catch{f.elements.voucher.select();h.toast("Copia il testo selezionato")}
  };
}
export function bindSpazi(h){
  const root=document.querySelector(".sz-root");if(!root)return;
  const form=root.querySelector("#sz-filters"),output=root.querySelector("#sz-items"),e=h.esc;
  const send=(type,data)=>h.run({type:"spazi."+type,...data});
  const center=h.c.id;
  const player={...h.u,role:"player"};
  const key=h.u.id+"/"+center;
  if(h.sz?.key===key)for(const [name,value] of Object.entries(h.sz.values)){
    const el=form.elements.namedItem(name);
    if(el?.type==="checkbox")el.checked=true;
    else if(el)el.value=value;
  }
  let choices=[];
  function render(){
    choices=[];
    if(!form.checkValidity())return;
    const values=Object.fromEntries(new FormData(form));
    h.sz={key,values};
    const day=values.day,duration=Number(values.duration);
    const entries=[];
    for(const r of resources(h)){
      const p=h.c.spazi.profiles.find(x=>x.resourceId===r.id);
      if(values.category&&values.category!==p?.category||values.sport&&!r.sports.includes(values.sport)||
        values.capacity&&!(p?.capacity>=Number(values.capacity))||values.access&&!p?.accessible||
        values.equipment&&!p?.equipment.some(t=>fold(t).includes(fold(values.equipment.trim()))))continue;
      const starts=duration?slots(h.c,player,{date:day,minutes:duration,resourceId:r.id},h.ctx):[];
      const row=r.sports.filter(s=>!values.sport||values.sport===s).map(sport=>{
        const buttons=starts.map(start=>{
          const slot={date:day,start,end:finish(start,duration),sport,resourceId:r.id,available:true};
          const price=quote(h.c,player,slot,h.ctx);
          return `<button type="button" class="btn" data-sz-pick="${choices.push(slot)-1}" aria-label="${e(r.name)} · ${e(sport)} · ${start} · ${h.eur(price.total)}">
            ${start}<small>${h.eur(price.total)}</small></button>`;
        });
        return `<div class="stack"><b>${e(sport)}</b>
          <div class="sz-times">${buttons.slice(0,6).join("")}</div>
          ${buttons.length>6?`<details><summary>Altri ${buttons.length-6} orari</summary><div class="sz-times">${buttons.slice(6).join("")}</div></details>`:""}</div>`;
      });
      entries.push(`<article class="card stack" data-sz-field="${e(r.id)}">
        <div class="spread"><h2>${e(r.name)}</h2>${h.c.spazi.manage?action("edit",p?"Modifica scheda":"Configura spazio"):""}</div>
        ${p?`<p><b>${types[p.category]} · ${p.capacity} persone</b>${p.description?" · "+e(p.description):""}</p>
          <div class="row">${[...p.equipment,...(p.accessible?["Accesso senza gradini"]:[])].map(v=>`<span class="sz-label">${e(v)}</span>`).join("")}</div>`:""}
        ${starts.length?row.join(""):"<small>Nessun orario disponibile in questa data per la durata scelta.</small>"}</article>`);
    }
    output.innerHTML=entries.join("")||'<p class="card">Nessuno spazio corrisponde ai filtri scelti.</p>';
  }
  form.onsubmit=event=>{event.preventDefault();render();output.scrollIntoView({block:"start"})};
  form.onchange=render;render();
  root.onclick=event=>{
    const pick=event.target.closest("[data-sz-pick]");
    if(pick)return h.bookOffer(choices[Number(pick.dataset.szPick)]);
    const trigger=event.target.closest("[data-space]");if(!trigger)return;
    const key=trigger.dataset.space;
    if(key==="edit")return edit(h,resources(h).find(r=>r.id===trigger.closest("[data-sz-field]").dataset.szField),send);
    if(key==="issue")return h.modal("Crea un omaggio",`
      <label>Servizio gratuito per una persona<input name="title" maxlength="90" required placeholder="Es. una lezione di prova"></label>
      <label>Utilizzabile fino al giorno compreso<input type="date" min="${h.today}" max="${plus(h.today,366)}" value="${plus(h.today,30)}" name="until" required></label>
      <label class="tick"><input type="checkbox" required>Il centro offre questo servizio gratuitamente per una sola volta</label>
      <button class="btn primary">Genera codice</button>`,async d=>codeCard(h,await send("issue",{title:d.title,until:d.until})));
    if(key==="verify"||key==="claim")return h.modal(key==="verify"?"Controlla un omaggio":"Conserva un omaggio",`
      <label>Codice monouso<input name="code" maxlength="60" required autocomplete="off"></label>
      <small>${key==="verify"?"Confermerai l’utilizzo solo dopo aver verificato il servizio.":"Il codice verrà associato al tuo profilo. Mostralo allo staff per utilizzare il servizio."}</small>
      <button class="btn primary">${key==="verify"?"Controlla codice":"Aggiungi codice"}</button>`,async d=>{
        if(key==="claim"){await send("claim",{code:d.code});h.toast("Omaggio aggiunto al profilo");return}
        const g=(await h.network({type:"spazi.check",code:d.code})).result;
        if(!root.isConnected||center!==h.c.id)return;
        h.modal("Confermi l’utilizzo?",`
          <b>${e(g.title)}</b><p>Scadenza ${date(g.until)}</p>
          <label class="tick"><input required type="checkbox" name="confirm">Confermo di aver offerto il servizio. Il codice non sarà più valido.</label>
          <button class="btn primary">Segna come utilizzato</button>`,
          async d2=>{await send("redeem",{id:g.id,code:d.code,confirm:!!d2.confirm});h.toast("Servizio registrato")});
      });
    const id=trigger.closest("[data-gift]")?.dataset.gift;
    const gift=[...h.c.spazi.gifts,...h.c.spazi.mine].find(g=>g.id===id);
    if(key==="code"&&gift?.code)return codeCard(h,gift);
    if(key==="revoke"&&gift)return h.modal("Revocare il codice?",`<p>${e(gift.title)}</p>
      <button class="btn danger">Revoca omaggio</button>`,async()=>{await send("revoke",{id,confirm:true});h.toast("Codice revocato")});
  };
}
