import {calendarItems,download} from "./calendario.mjs";
const dates=(h,b)=>h.esc(h.date(b.date))+" · "+b.start+"–"+b.end;
export function renderServizi(h){
  const {esc:e,icon}=h,{items,desk,manage,lights,settings}=h.c.servizi;
  const own=items.filter(i=>i.mine),arrivals=items.filter(i=>i.date===h.today&&i.checked),rain=items.filter(i=>!i.indoor&&i.choices.length);
  const events=calendarItems(h.c);
  const row=b=>`<b>${e(b.field)} · ${e(b.sport)}</b><p>${dates(h,b)}</p>`;
  return `<div id="tp-servizi" class="stack"><div><h1>Al campo</h1><p class="muted">Ingresso, calendario e cambi per maltempo</p></div>
    ${desk?`<section class="card stack"><div class="spread"><h2>Check-in</h2><button class="btn primary" data-scan>${icon("ticket",18)} Leggi pass</button></div>
      <p>Il giocatore può generare il pass da 45 minuti prima dell’inizio.</p>
      <small>Ingressi registrati oggi nelle prenotazioni ancora in corso o in arrivo</small>
      ${arrivals.map(b=>`<b>${e(b.name)} · ${e(b.field)} · ${b.start}</b>`).join("")||"Nessun ingresso attivo."}
    </section>
    ${manage?`<section class="card stack"><h2>Piano maltempo</h2><p>Proponi un campo coperto alla stessa ora e allo stesso prezzo. Il cliente sceglie se accettare.</p>
    ${rain.map(b=>`<div class="tp-rain">${row(b)}<small>${e(b.name)}${b.offer?" · Proposta inviata":""}</small>
      <button class="btn" data-rain="${e(b.id)}">Proponi alternativa</button></div>`).join("")||'<small>Nessuna partita all’aperto con un campo coperto libero alla stessa ora.</small>'}</section>`:""}
    <section class="card stack"><h2>Cancello e illuminazione</h2><b>Simulazione · Nessun dispositivo collegato</b>
      <p>${settings.enabled?`Ingresso con pass da ${settings.before} minuti prima. Luci da ${settings.before} minuti prima a ${settings.after} minuti dopo la partita.`:"Simulazione sospesa"}</p>
      ${settings.enabled?`<small>Campi da illuminare adesso · ${e(lights.join(", ")||"nessuno")}</small>`:""}
      ${manage?'<button class="btn" data-entry-settings>Configura simulazione</button>':""}</section>`:""}
    <section class="card stack"><h2>I miei ingressi</h2>${own.map(b=>`<article class="tp-rain">${row(b)}
      ${b.checked?"<b>Ingresso registrato</b>":b.canCheck?`<button class="btn primary" data-pass="${e(b.id)}">Il mio QR</button>`:"<small>Il pass si attiva 45 minuti prima del turno.</small>"}
      ${b.offer?`<p>Per maltempo puoi spostarti al coperto su ${e(b.offer.name)} senza maggiorazioni.</p><div class="row"><button class="btn primary" data-accept-cover="${e(b.id)}">Accetta</button><button class="btn" data-no-cover="${e(b.id)}">Mantieni il campo</button></div>`:""}</article>`).join("")||'<p class="muted">Nessun campo prenotato in arrivo.</p>'}
      <button class="btn" data-nav="book">Prenota un campo</button></section>
    <section class="card stack"><h2>Il mio calendario</h2><p>Esporta prenotazioni e lezioni di questo centro. Il file si importa in Apple Calendar, Google Calendar e Outlook. Scaricalo di nuovo se cambiano gli orari.</p>
    ${events.length?`<button class="btn primary" data-ics>${icon("download",18)} Esporta ${events.length} eventi · ICS</button>`:"<small>Non ci sono impegni da esportare.</small>"}
    ${h.rete?`<button class="btn" data-sync>Sincronizzazione calendario</button>`:""}</section>
  </div>`;
}
export function bindServizi(h){
  const root=document.querySelector("#tp-servizi"),e=h.esc,service=h.c.servizi;
  const bind=(s,fn)=>root.querySelectorAll(s).forEach(b=>b.onclick=async()=>{try{await fn(b.dataset,b)}catch(error){h.toast(error.message)}});
  bind("[data-ics]",()=>download(calendarItems(h.c),h.ctx.now));
  bind("[data-sync]",()=>window.courtsAuth.calendar(h));
  bind("[data-entry-settings]",()=>{
    const s=service.settings;
    h.modal("Regole di accesso",`<label class="tick"><input name="enabled" type="checkbox" ${s.enabled?"checked":""}>Attiva simulazione</label>
      <label>Ingresso e luci prima del turno (minuti)<input required type="number" name="before" min="0" max="45" value="${s.before}"></label>
      <label>Luci dopo il turno (minuti)<input required type="number" name="after" min="0" max="45" value="${s.after}"></label>
      <small>Non vengono inviati comandi fisici.</small><button class="btn primary">Salva</button>`,d=>h.run({type:"servizi.settings",enabled:!!d.enabled,before:+d.before,after:+d.after}));
  });
  bind("[data-pass]",async d=>{
    const {code}=await h.run({type:"servizi.pass",id:d.pass});
    const src=await window.courtsAuth.makeQR("TP1-"+code);
    h.modal("Pass di ingresso",`<img style="margin:auto;width:min(254px,100%);image-rendering:pixelated" alt="Pass personale" src="${e(src)}"><b style="text-align:center;letter-spacing:1px">${e(code.match(/.{1,4}/g).join(" "))}</b><p>Mostra il codice allo staff. È valido per 5 minuti, fino a fine turno, una sola volta.</p>`);
  });
  bind("[data-scan]",()=>{
    const form=h.modal("Verifica ingresso",`<video hidden muted playsinline style="width:100%;max-height:245px"></video><button class="btn" type="button" data-camera>Apri fotocamera</button>
    <small data-cam-status>La scansione avviene solo su questo dispositivo.</small><label>Codice di 16 caratteri<input name="code" maxlength="24" autocomplete="off" required></label>
    <button class="btn primary">Registra ingresso</button>`,async d=>{
      const r=await h.run({type:"servizi.scan",code:d.code});
      h.modal("Ingresso registrato",`<b>${e(r.field)} · ${e(r.start)}</b><p>${r.gate?"La simulazione autorizzerebbe l’ingresso.":"Nessun comando di apertura."}</p>`);
    });
    const cam=form.querySelector("[data-camera]"),info=form.querySelector("[data-cam-status]");
    cam.onclick=async()=>{
      cam.disabled=true;
      try{await window.courtsAuth.scanQR(form,value=>{form.elements.code.value=value;cam.disabled=false;info.textContent=value?"Codice letto. Conferma l’ingresso.":"Tempo scaduto, riprova."})}
      catch{info.textContent="Fotocamera non disponibile. Digita il codice.";cam.disabled=false}
    };
  });
  bind("[data-rain]",d=>{
    const b=service.items.find(x=>x.id===d.rain);
    h.modal("Offri un campo coperto",`<p>${dates(h,b)}</p><label>Alternativa allo stesso prezzo<select name="target">${b.choices.map(r=>`<option value="${e(r.id)}">${e(r.name)}</option>`).join("")}</select></label><button class="btn primary">Invia proposta al cliente</button>`,f=>h.run({type:"servizi.rain",id:b.id,target:f.target}));
  });
  bind("[data-accept-cover]",d=>{
    const b=service.items.find(x=>x.id===d.acceptCover);
    h.modal("Confermi lo spostamento?",`<p>${e(b.field)} → ${e(b.offer.name)} · ${dates(h,b)}</p><button class="btn primary">Conferma il cambio</button>`,()=>h.run({type:"servizi.yes",id:b.id,target:b.offer.id}));
  });
  bind("[data-no-cover]",d=>h.run({type:"servizi.no",id:d.noCover}));
}
