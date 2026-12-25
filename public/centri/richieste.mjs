export function renderRichieste(h){
  return `<div class="stack" id="tp-richieste"><div class="spread"><div><h1>Cerco campo</h1><p class="muted">Chiedi ai centri della zona una proposta per il tuo gruppo.</p></div><button class="btn" data-update>${h.icon("refresh",16)} Aggiorna</button></div><div class="stack" data-response aria-live="polite">Carico le richieste…</div></div>`;
}
export function bindRichieste(h){
  const root=document.querySelector("#tp-richieste"),target=root.querySelector("[data-response]"),e=h.esc;
  let n=0;
  async function load(){
    const version=++n;
    try{
      const data=await h.network({type:"richieste.feed"});
      if(!root.isConnected||n!==version)return;
      const title=r=>`<b>${e(r.sport)} · ${e(r.city)}</b><p>${e(h.date(r.date))} · ${e(r.from)}–${e(r.until)} · ${r.minutes} min · max ${h.eur(r.budget)}${r.indoor?" · Al coperto":""}</p>`;
      target.innerHTML=`
        ${data.published?`<div class="card stack"><b>${e(h.c.city)} e dintorni</b><p>Ai gestori arrivano soltanto sport, zona, orari e budget. Le offerte non bloccano i campi.</p><button class="btn primary" data-new>Nuova richiesta</button></div>`:'<div class="card">Per ricevere richieste pubblica il centro dopo la verifica della direzione.</div>'}
        <h2>Le mie richieste</h2>
        ${data.mine.map((r,i)=>`<section class="card stack">${title(r)}
          <small>Centri raggiunti · ${r.reached}</small>
          ${r.responses.map((s,j)=>`<button class="btn" data-pick="${i}.${j}">${e(s.name)} · ${e(s.field)} · ${s.start} · ${h.eur(s.total)} ›</button>`).join("")||(r.received?"Le proposte ricevute non sono più disponibili.":"In attesa di proposte")}
          <button class="btn" data-close="${i}">Chiudi richiesta</button></section>`).join("")||'<p class="muted">Non hai richieste aperte.</p>'}
        ${data.manager?`<h2>Richieste al centro</h2><p class="muted">Ultimi 30 giorni · ${data.expired} richieste scadute, ${data.unanswered} senza risposte da alcun centro.</p>
         ${data.incoming.map((r,i)=>`<section class="card stack">${title(r)}${r.sent?"<small>Hai già risposto. La nuova proposta sostituirà la precedente.</small>":""}
           ${r.choices.length?`<button data-reply="${i}" class="btn primary">Proponi un campo libero</button>`:"<small>Nessun orario disponibile entro il budget.</small>"}</section>`).join("")||'<p>Non ci sono nuove richieste nella tua zona.</p>'}`:""}`;
      const send=async input=>{await h.network(input);await load()};
      target.querySelector("[data-new]")?.addEventListener("click",()=>{
        const sports=[...new Set(h.centers.flatMap(c=>c.sports||[]))];
        h.modal("Nuova richiesta",`<label>Sport<select name="sport">${sports.map(s=>`<option>${e(s)}</option>`).join("")}</select></label>
          <label>Zona di ricerca da ${e(h.c.city)}<select name="radius"><option value="0">Stesso comune</option>${data.coordinates?[5,10,15,20,30,50].map(k=>`<option value="${k}">Entro ${k} km dal centro</option>`).join(""):""}</select></label>
          <small>${data.coordinates?"La distanza usa le coordinate fornite dai centri. Per le sedi senza coordinate vale lo stesso comune.":"Per usare un raggio in km occorrono le coordinate del centro."}</small>
          <label>Data<input type="date" name="date" min="${h.today}" value="${h.today}" required></label>
          <div class="fields"><label>Dalle<input type="time" name="from" min="09:00" step="1800" value="19:00" required></label><label>Entro le<input name="until" type="time" max="23:00" step="1800" value="22:00" required></label></div>
          <div class="fields"><label>Durata<select name="minutes"><option value="60">60 minuti</option><option value="90">90 minuti</option><option value="120">120 minuti</option></select></label>
          <label>Budget campo (€)<input type="number" step="0.01" min="0.01" required name="budget" value="70"></label></div>
          <label class="tick"><input type="checkbox" name="indoor">Solo al coperto</label><button class="btn primary">Invia ai centri aderenti</button>`,
          d=>send({...d,type:"richieste.create",minutes:+d.minutes,budget:Math.round(Number(d.budget)*100),indoor:!!d.indoor,radius:+d.radius}));
      });
      target.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>h.modal("Chiudi richiesta",'<p>Non riceverai altre offerte. Eventuali prenotazioni restano valide.</p><button class="btn primary">Conferma</button>',()=>send({type:"richieste.close",id:data.mine[b.dataset.close].id})));
      target.querySelectorAll("[data-reply]").forEach(b=>b.onclick=()=>{
        const r=data.incoming[b.dataset.reply];
        h.modal("Proponi un campo",title(r)+`<label>Orari liberi<select name="choice">${r.choices.map((s,k)=>`<option value="${k}">${e(s.field)} · ${s.start} · ${h.eur(s.total)}</option>`).join("")}</select></label><button class="btn primary">Invia disponibilità</button>`,
          d=>send({type:"richieste.reply",id:r.id,...r.choices[+d.choice]}));
      });
      target.querySelectorAll("[data-pick]").forEach(b=>b.onclick=async()=>{
        const [i,j]=b.dataset.pick.split("."),slot=data.mine[i].responses[j];
        try{await h.selectCenter(slot.centerId,"book");h.bookOffer(slot)}catch(err){h.toast(err.message)}
      });
    }catch(error){target.textContent=error.message}
  }
  root.querySelector("[data-update]").onclick=load;load();
}
