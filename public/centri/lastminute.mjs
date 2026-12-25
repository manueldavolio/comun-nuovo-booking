const weekdays=["Lun","Mar","Mer","Gio","Ven","Sab","Dom"];
const eligible=c=>c.resources.filter(r=>r.active!==false&&r.public!==false)
  .flatMap(r=>r.sports.filter(s=>r.rates[s]>0).map(sport=>({resourceId:r.id,sport,price:r.rates[sport],name:r.name})));
const action=(key,label,klass="")=>`<button type="button" class="btn ${klass}" data-lm-action="${key}">${label}</button>`;
const date=d=>d.split("-").reverse().join("/");
const hours=n=>n===1?"1 ora":n+" ore";
const value=(h,r,t)=>r.mode==="price"?h.eur(t.value)+"/h":"−"+t.value+"%";
const badge=(h,r)=>r.until&&r.until<h.today?"Scaduta":!r.active?"In pausa":r.from&&r.from>h.today?"Programmata":"Attiva";
function ruleCard(h,rule,i){
  const field=eligible(h.c).find(f=>f.resourceId===rule.resourceId&&f.sport===rule.sport);
  const title=field?.name||"Campo non disponibile";
  return `<article class="card stack lm-rule" data-lm-id="${i}"><div class="spread">
    <strong>${h.esc(title)} · ${h.esc(rule.sport)}</strong><small>${field?badge(h,rule):"Da controllare"}</small></div>
    <div><small>${rule.days.length===7?"Tutti i giorni":rule.days.map(i=>weekdays[i-1]).join(", ")} · ${rule.start}–${rule.end}</small>
    ${rule.from||rule.until?`<small>${rule.from?"Dal "+date(rule.from):""} ${rule.until?"fino al "+date(rule.until):""}</small>`:""}</div>
    <div class="lm-tiers">${rule.tiers.map(t=>`<div><small>Entro ${hours(t.hours)}</small><b>${value(h,rule,t)}</b></div>`).join("")}</div>
    <div class="row">${action("edit","Modifica")}${action("toggle",rule.active?"Pausa":"Riattiva")}${action("remove","Elimina","danger")}</div></article>`;
}
function groupDeals(h,deals){
  const groups=new Map();
  deals.forEach((v,i)=>{
    const key=JSON.stringify([v.date,v.resourceId,v.sport,v.duration]);
    if(!groups.has(key))groups.set(key,{...v,items:[]});
    groups.get(key).items.push({...v,i});
  });
  return [...groups.values()].map(g=>`<article class="card stack lm-deal">
    <div class="spread"><b>${h.esc(g.field)} · ${h.esc(g.sport)}</b><small>${g.duration} min</small></div>
    <div class="spread"><span>${g.date===h.today?"Oggi":"Domani"} · ${date(g.date)}</span><small>Listino <s>${h.eur(g.standard)}</s></small></div>
    <div class="lm-slots">${g.items.map(v=>`<button type="button" data-lm-slot="${v.i}" aria-label="Prenota ${h.esc(v.field)}, ${h.esc(v.sport)} dalle ${v.start} alle ${v.end}, ${h.eur(v.total)}">
      <small>${v.start}–${v.end}</small><strong>${h.eur(v.total)}</strong></button>`).join("")}</div>
  </article>`).join("");
}
export function renderLastminute(h){
  const {manage,rules,deals}=h.c.lastminute;
  const fields=eligible(h.c);
  const best=deals.reduce((n,x)=>Math.max(n,x.standard-x.total),0);
  return `<section class="stack lm-root">
    <div class="spread">
      <div><h1>Last Minute</h1><p class="muted">${manage?"Riduci il prezzo dei posti ancora liberi.":"Scegli un orario per vedere il riepilogo."}</p></div>
      ${manage&&fields.length?action("new",h.icon("plus",18)+" Nuova regola","primary"):""}
    </div>
    ${manage?`<p class="lm-note">${fields.length?"Lo sconto scatta automaticamente sugli orari ancora disponibili. In presenza di più promo vale il prezzo più basso. Le prenotazioni confermate mantengono il loro prezzo.":"Per iniziare attiva un campo pubblico con una tariffa nelle impostazioni."}</p>
      ${rules.length?`<div class="lm-grid">${rules.map((r,i)=>ruleCard(h,r,i)).join("")}</div>`:""}`:""}
    <div class="spread"><h2>${manage?"Offerte visibili ora":"Campi in offerta"}</h2>
      ${h.u?.id&&h.alertSettings?action("alerts",h.icon("bell",17)+" Avvisi"):""}</div>
    ${deals.length?`<div class="lm-note"><b>Risparmi fino a ${h.eur(best)}</b> · L’offerta termina quando inizia il turno o il campo viene prenotato. Gli extra si aggiungono al prezzo indicato.</div>
      <div class="lm-grid">${groupDeals(h,deals)}</div>`:`<div class="card stack lm-empty">${h.icon("clock",32)}
        <strong>Nessun orario in offerta in questo momento</strong><small>Attiva gli avvisi per sapere quando si libera un campo a prezzo ridotto.</small>
        ${action("book","Vedi tutti gli orari")}</div>`}
  </section>`;
}
const choices=selected=>Array.from({length:29},(_,i)=>{
  const t=String(9+Math.floor(i/2)).padStart(2,"0")+":"+(i%2?"30":"00");
  return `<option ${t===selected?"selected":""}>${t}</option>`;
}).join("");
function editor(h,r){
  const fields=eligible(h.c);
  if(!fields.length)return h.toast("Imposta prima una tariffa per un campo pubblico.");
  const found=fields.findIndex(f=>f.resourceId===r?.resourceId&&f.sport===r?.sport);
  const days=r?.days||[1,2,3,4,5,6,7];
  const f=h.modal(r?"Modifica regola":"Nuova regola Last Minute",`
    <label>Campo e sport<select required name="field">
      ${r&&found<0?'<option value="">Scegli un altro campo</option>':""}
      ${fields.map((v,i)=>`<option value="${i}" ${i===found?"selected":""}>${h.esc(v.name)} · ${h.esc(v.sport)} · ${h.eur(v.price)}/h</option>`).join("")}
    </select></label>
    <div class="fields"><label>Inizio fascia<select name="start">${choices(r?.start||"09:00")}</select></label>
    <label>Fine fascia<select name="end">${choices(r?.end||"23:00")}</select></label></div>
    <div class="lm-days">${weekdays.map((day,i)=>`<label class="tick"><input name="week" type="checkbox" value="${i+1}" ${days.includes(i+1)?"checked":""}>${day}</label>`).join("")}</div>
    <details ${r?.from||r?.until?"open":""}><summary>Limita alle date di gioco</summary>
      <div class="fields"><label>Dal<input name="from" type="date" value="${r?.from||""}"></label>
      <label>Al compreso<input name="until" type="date" value="${r?.until||""}"></label></div>
    </details>
    <label>Tipo di riduzione<select name="mode">
      <option value="price">Prezzo orario in euro</option><option value="percent" ${r?.mode==="percent"?"selected":""}>Sconto percentuale</option>
    </select></label>
    <small>Parti dalla soglia più lontana e riduci il prezzo quando si avvicina la partita. Puoi usare da una a sei soglie fino a 24 ore prima.</small>
    <div class="stack" data-lm-list></div><button type="button" class="btn" data-lm-add>Aggiungi soglia</button>
    <div class="lm-note" data-lm-example aria-live="polite"></div>
    <button class="btn primary" type="submit">${r?"Salva modifiche":"Attiva regola"}</button>`,
    async(data,form)=>{
      const {resourceId,sport}=fields[Number(data.field)];
      const tiers=rows().map(v=>({hours:Number(v.querySelector("[data-hours]").value),value:Math.round(Number(v.querySelector("[data-amount]").value)*(data.mode==="price"?100:1))}));
      await h.run({type:"lastminute.save",id:r?.id,resourceId,sport,mode:data.mode,start:data.start,end:data.end,
        from:data.from,until:data.until,days:new FormData(form).getAll("week").map(Number),tiers});
      h.toast(r?"Regola aggiornata":"Regola attivata");
    });
  const list=f.querySelector("[data-lm-list]"),more=f.querySelector("[data-lm-add]");
  const rows=()=>[...list.querySelectorAll(".lm-step")];
  const field=()=>fields[f.elements.field.value];
  const isPrice=()=>f.elements.mode.value==="price";
  const update=()=>{
    more.hidden=rows().length>=6;
    const amounts=rows().map(row=>{
      row.querySelector("button").disabled=rows().length===1;
      const n=Number(row.querySelector("[data-amount]").value);
      return isPrice()?Math.round(n*100):Math.round((field()?.price||0)*(100-n)/100);
    });
    f.querySelector("[data-lm-example]").textContent=field()?"Prezzo per un’ora · "+[field().price,...amounts].map(h.eur).join(" → "):"Scegli un campo";
  };
  const append=(hh="",v="")=>{
    const row=document.createElement("div");
    row.className="lm-step";
    row.innerHTML=`<label>Ore prima<input required type="number" step="1" min="1" max="24" data-hours value="${hh}"></label>
      <label>${isPrice()?"Prezzo €/h":"Sconto %"}<input required type="number" min="${isPrice()?0.01:1}" max="${isPrice()?10000:99}" step="${isPrice()?0.01:1}" data-amount value="${v}"></label>
      <button type="button" class="square" aria-label="Rimuovi soglia">${h.icon("trash",17)}</button>`;
    row.querySelector("button").onclick=()=>{row.remove();update()};
    list.appendChild(row);update();
  };
  const defaults=()=>{
    list.replaceChildren();
    [6,3,1].forEach((hours,i)=>append(hours,isPrice()?(Math.round((field()?.price||0)*(5-i)/6)/100):[15,30,50][i]));
  };
  if(r)r.tiers.forEach(t=>append(t.hours,t.value/(isPrice()?100:1)));
  else defaults();
  f.oninput=update;f.elements.mode.onchange=defaults;f.elements.field.onchange=defaults;
  more.onclick=()=>{if(rows().length<6)append()};
}
export function bindLastminute(h){
  const root=document.querySelector(".lm-root");
  if(!root)return;
  root.onclick=event=>{
    const picked=event.target.closest("[data-lm-slot]");
    if(picked)return h.bookOffer(h.c.lastminute.deals[Number(picked.dataset.lmSlot)]);
    const cmd=event.target.closest("[data-lm-action]");
    if(!cmd)return;
    const key=cmd.dataset.lmAction;
    if(key==="alerts")return h.alertSettings();
    if(key==="book")return h.go("book");
    if(key==="new")return editor(h);
    const rule=h.c.lastminute.rules[Number(cmd.closest("[data-lm-id]")?.dataset.lmId)];
    if(!rule)return;
    if(key==="edit")return editor(h,rule);
    if(key==="toggle"||key==="remove"){
      const title=key==="remove"?"Eliminare la regola?":rule.active?"Sospendere la regola?":"Riattivare la regola?";
      h.modal(title,`<p>Le prenotazioni esistenti mantengono il loro prezzo.</p>
        <button type="submit" class="btn ${key==="remove"?"danger":"primary"}">Conferma</button>`,
        async()=>{await h.run({type:"lastminute."+key,id:rule.id,active:!rule.active});h.toast("Regole aggiornate")});
    }
  };
}
