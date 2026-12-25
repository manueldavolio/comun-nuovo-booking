const suggestions=[
  ["Incassi","Quanto ho incassato questo mese?"],
  ["Orari liberi","Quali fasce orarie sono più vuote?"],
  ["Clienti","Chi non prenota da 30 giorni?"],
  ["Promozione","Preparami una promo per sabato pomeriggio con il 20% di sconto."],
  ["Simulatore","Quanto potrei guadagnare aggiungendo un campo da pickleball?"]
];
const date=d=>d.split("-").reverse().join("/");
const number=n=>n.toLocaleString("it-IT",{maximumFractionDigits:2});
const hours=t=>number(t/60)+" h";
const metric=(label,value)=>`<div><small>${label}</small><b>${value}</b></div>`;
const month=m=>new Date(m+"-01T12:00Z").toLocaleString("it-IT",{month:"long",year:"numeric",timeZone:"Europe/Rome"});
function chart(rows,format){
  const max=Math.max(1,...rows.map(v=>v[1]));
  return `<div class="an-chart">${rows.map(([label,n])=>`<div><span>${label}</span>
    <div aria-hidden="true"><i style="width:${Math.max(0,Math.round(n/max*100))}%"></i></div><b>${format(n)}</b></div>`).join("")}</div>`;
}
function simulation(h,data){
  const labels=[["courts","Campi",1,30,1],["rate","Prezzo orario (€)",0,10000,0.01],
    ["hours","Ore disponibili al giorno",1,24,0.5],["days","Giorni al mese",1,31,1],
    ["usage","Occupazione (%)",0,100,1],["cost","Costo per ora venduta (€)",0,10000,0.01],
    ["monthly","Costi fissi al mese (€)",0,10000000,0.01],["investment","Investimento iniziale (€)",0,10000000,0.01]];
  return `<h2>Simula un nuovo campo</h2>
    <small>Parti dai valori di esempio e sostituiscili con le tue stime. Il calcolo non tiene conto di imposte, finanziamenti o stagionalità.</small>
    <form class="stack" id="an-sim"><div class="fields">${labels.map(([key,title,min,max,step])=>`<label>${title}<input type="number" min="${min}" max="${max}" step="${step}" required name="${key}" value="${data.params[key]}"></label>`).join("")}</div>
    <button class="btn primary" type="submit">Ricalcola scenario</button></form>
    <div class="an-figures">${metric("Ore vendute al mese",number(data.booked))}${metric("Margine mensile stimato",h.eur(data.margin))}</div>
    ${chart([["Ricavi",data.gross],["Costi",data.costs]],h.eur)}
    <small>${!data.params.investment?"Nessun investimento iniziale previsto.":data.payback==null?"Il margine stimato non copre l’investimento.":"Recupero dell’investimento in circa "+data.payback+(data.payback===1?" mese.":" mesi.")} L’ipotesi si basa su ${number(data.capacity)} ore disponibili al mese.</small>`;
}
function response(h,data){
  const e=h.esc;
  if(data.kind==="scenario")return simulation(h,data);
  if(data.kind==="receipts")return `<h2>Incassi di ${month(data.month)}</h2>
    <div class="an-figures">${metric("Incassi registrati",h.eur(data.total))}${metric("Movimenti",data.count)}</div>
    <small>Movimenti delle prenotazioni per data d’incasso. Gli importi senza registrazione non sono compresi.</small>
    ${data.count?chart(data.days.map(d=>[date(d.day).slice(0,5),d.amount]),h.eur):"<p>Nessun incasso registrato in questo periodo.</p>"}`;
  if(data.kind==="agenda"){
    const top=[...data.bands].sort((a,b)=>b.minutes-a.minutes).filter(b=>b.minutes).slice(0,3);
    return `<h2>Ore libere nei prossimi 14 giorni</h2>
      <small>${date(data.from)} – ${date(data.until)} · ${e(data.field||data.fields+" campi pubblici")} · Giorni di chiusura ${data.closed}</small>
      <div class="an-figures">${metric("Ore di campo libere",hours(data.minutes))}
        ${metric("Fasce con più disponibilità",top.map(t=>t.hour).join(" · ")||"—")}</div>
      <small>Ore ancora prenotabili per fascia d’inizio, sommate fra i campi. I turni sovrapposti contano una volta sola. Sono esclusi chiusure, blocchi, opzioni e spazi troppo brevi.</small>
      ${chart(data.bands.map(r=>[r.hour,r.minutes]),hours)}`;
  }
  if(data.kind==="customers")return `<h2>Ultima partita da almeno 30 giorni</h2>
    <div class="an-figures">${metric("Clienti senza prossime date",data.count)}${metric("Prenotazioni senza profilo",data.unlinked)}</div>
    <small>Considero le date di gioco delle prenotazioni confermate collegate a un profilo. Le prenotazioni anonime restano separate. Nessun messaggio inviato.</small>
    ${data.count?`<ul class="an-list">${data.items.map(row=>`<li class="spread"><div><b>${e(row.name)}</b><small>${e(row.sport)} · ${date(row.last)}</small></div><span>${row.days} giorni</span></li>`).join("")}</ul>`:"<p>Nessun cliente corrisponde al criterio.</p>"}
    ${data.count>data.items.length?"<small>Mostrati i primi cento clienti.</small>":""}`;
  if(data.kind==="promo"){
    const p=data.draft;
    return `<h2>Bozza per il ${date(data.date)}</h2>
      ${p?`<strong>${e(p.title)}</strong><p>${e(p.description)}</p><div class="an-figures">
        ${metric("Listino",h.eur(p.standard))}${metric("Offerta −"+data.discount+"%",h.eur(p.price))}</div>
        <p>Il campo resta libero fino alla prenotazione. La pubblicazione è limitata alla bacheca del centro.</p>
        <button type="button" class="btn primary" data-an-publish>Controlla e pubblica</button>`:`<p>${e(data.reason)}</p><small>Fascia esaminata ${data.startMin}–${data.endMax}. Prova un altro giorno o una fascia diversa.</small>`}`;
  }
  return "";
}

export function renderAnalisi(h){
  if(!h.c.analisi)return '<p class="card">Area riservata al titolare o al responsabile del centro.</p>';
  const {month:m,count,total}=h.c.analisi;
  return `<section class="stack an-root">
    <div><h1>Analisi del centro</h1><p class="muted">${h.esc(h.c.name)} · ${month(m)}</p></div>
    <div class="an-grid">
      <section class="card stack">
        <h2>Cosa vuoi sapere?</h2>
        <form class="stack" id="an-ask"><label>Domanda<textarea name="text" rows="3" maxlength="300" required placeholder="${suggestions[0][1]}"></textarea></label>
          <button type="submit" class="btn primary">${h.icon("sparkles",18)} Analizza</button></form>
        <small>Scelgo tra cinque analisi in base alle parole della domanda. Puoi provare questi esempi e specificare un mese, una fascia o un campo.</small>
        <div class="an-presets">${suggestions.map(([label,text],i)=>`<button data-an-q="${i}" type="button"><b>${label}</b><small>${text}</small></button>`).join("")}</div>
      </section>
      <section class="card stack"><div class="an-status" role="status" hidden></div>
        <div id="an-answer" class="stack" aria-live="polite">
          <h2>Questo mese</h2><div class="an-figures">${metric("Incassi registrati",h.eur(total))}${metric("Movimenti",count)}</div>
          <p>Guarda quando ci sono più campi vuoti oppure prepara una promo per sabato. Potrai verificare tutto prima di pubblicare.</p>
        </div>
      </section>
    </div>
  </section>`;
}
export function bindAnalisi(h){
  const root=document.querySelector(".an-root");
  if(!root)return;
  const form=root.querySelector("#an-ask"),output=root.querySelector("#an-answer"),notice=root.querySelector(".an-status");
  const center=h.c.id;
  const active=()=>root.isConnected&&center===h.c.id&&!!h.c.analisi;
  let waiting=false;
  async function ask(text,params){
    if(waiting||!active())return;
    waiting=true;notice.hidden=false;notice.textContent="Controllo i dati del centro…";
    try{
      const data=(await h.network({type:"analisi.ask",text,params})).result;
      if(!active())return;
      output.innerHTML=response(h,data);
      notice.hidden=true;
      const sim=output.querySelector("#an-sim");
      if(sim)sim.onsubmit=event=>{
        event.preventDefault();
        ask(text,Object.fromEntries([...new FormData(sim)].map(([k,v])=>[k,Number(v)])));
      };
      const publish=output.querySelector("[data-an-publish]");
      if(publish)publish.onclick=()=>{
        if(!active()||waiting)return;
        const p=data.draft;
        h.modal("Pubblicare nella bacheca del centro?",`<p><b>${h.esc(p.field)} · ${h.esc(p.sport)}</b></p>
          <p>${date(p.date)} · ${p.start}–${p.end} · ${h.eur(p.price)}</p>
          <label class="tick"><input type="checkbox" required name="confirm">Confermo prezzo e orario della promozione</label>
          <button type="submit" class="btn primary">Pubblica in bacheca</button>`,
          async d=>{if(!active())throw Error("Riapri l’analisi per il centro selezionato.");
            await h.run({type:"analisi.publish",text,draft:p,confirm:!!d.confirm});h.go("studio");h.toast("Offerta pubblicata in bacheca")});
      };
      output.scrollIntoView({block:"nearest"});
    }catch(error){if(active()){notice.textContent=error.message||"Riprova tra poco.";notice.scrollIntoView({block:"nearest"})}}
    finally{waiting=false}
  }
  form.onsubmit=event=>{event.preventDefault();ask(form.elements.text.value.trim())};
  root.querySelectorAll("[data-an-q]").forEach(b=>b.onclick=()=>{
    if(waiting)return;
    const value=suggestions[Number(b.dataset.anQ)][1];form.elements.text.value=value;ask(value);
  });
}
