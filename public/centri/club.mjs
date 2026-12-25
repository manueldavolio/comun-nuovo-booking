const submit=(label,tone="primary")=>`<button type="submit" class="btn ${tone}">${label}</button>`;
const btn=(action,label,tone="")=>`<button type="button" class="btn ${tone}" data-cl="${action}">${label}</button>`;
const me=h=>h.c.bookings.filter(b=>b.userId===h.u.id&&b.status==="confirmed"&&b.date>=h.today).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
const option=(h,b)=>`<option value="${h.esc(b.id)}">${h.esc(b.sport)} · ${h.esc(h.date(b.date))} · ${h.esc(b.start)}–${h.esc(b.end)}</option>`;
const code=value=>value.match(/.{1,4}/g).join(" ");
const inputCode=`<label>Codice di 12 caratteri<input name="code" maxlength="24" autocapitalize="characters" autocomplete="off" placeholder="XXXX XXXX XXXX" required></label>`;
const day=d=>d.split("-").reverse().join("/");
const min=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const time=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const menu=h=>h.c.food?.enabled?h.c.food.menu.filter(p=>p.active):[];
const formCode=c=>c.replace(/[- ]/g,"").toUpperCase();
export function availableTables(h,date,guests,from="00:00"){
  const f=h.c.food;
  if(!f?.enabled||!date||!Number.isInteger(guests)||guests<1||date<h.today||
    !f.days.includes(new Date(date+"T12:00Z").getUTCDay())||h.c.closures?.some(s=>s.from<=date&&s.until>=date))return [];
  const occupancy=f.occupancy.filter(r=>r.date===date);
  const starts=[];
  for(let n=min(f.opening);n+f.minutes<=min(f.closing);n+=30){
    const t=time(n);
    if(t<from||date===h.today&&t<h.time)continue;
    let left=f.capacity;
    for(let i=n;i<n+f.minutes;i+=30){
      const step=time(i);
      left=Math.min(left,f.capacity-occupancy.reduce((s,r)=>s+(r.start<=step&&r.end>step?r.guests:0),0));
    }
    if(left>=guests)starts.push({start:t,left,end:time(n+f.minutes)});
  }
  return starts;
}
function packageCard(h,p){
  const e=h.esc,v=h.c.club;
  return `<article class="card stack" data-meal="${e(p.id)}">
    <div class="spread"><b class="cl-cat">${e(p.kind)}</b><span class="badge">${!p.active?"In pausa":!p.ready?"Menu sospeso":h.eur(p.perPerson)+" a persona"}</span></div>
    <h3>${e(p.title)}</h3><p>${p.items.map(t=>e(t.name)).join(" · ")}</p>
    ${!p.ready?"<small>Controlla l’apertura della sala e le voci del menu.</small>":""}
    <div class="row">${v.member&&p.ready&&p.active?btn("reserve","Prenota e preordina","primary"):""}
      ${v.manage?btn("packageToggle",p.active?"Metti in pausa":"Riattiva"):""}</div></article>`;
}
function card(h,p){
  const e=h.esc,v=h.c.club;
  return `<article class="card stack" data-partner="${e(p.id)}">
    <div class="spread"><b class="cl-cat">${e(p.kind)}</b><span class="badge">${p.online?"Fino al "+e(day(p.until)):!p.active?"In pausa":"Non disponibile"}</span></div>
    <h3>${e(p.name)}</h3><p>${e(p.benefit)}</p>
    ${p.sponsor?`<small>Con il sostegno di ${e(p.sponsor)}</small>`:""}
    ${p.sport?`<small>Richiede una prenotazione confermata · ${e(p.sport)}</small>`:""}
    ${p.redeemed?`<b>Utilizzato il ${e(day(p.redeemed.slice(0,10)))}</b>`:p.code?
      `<div class="stack">${p.recheck?"<small>La prenotazione non è più valida. Annulla il codice e scegli un’altra partita.</small>":
        `<div class="cl-code"><small>Mostra allo staff</small><strong>${e(code(p.code))}</strong></div>`}${btn("cancel","Annulla codice")}</div>`:
      p.mine&&p.online?btn("claim","Richiedi vantaggio","primary"):""}
    ${p.mine&&p.kind!=="Sponsor"?btn("exit","Lascia convenzione"):""}
    ${v.manage?`<div class="cl-admin stack">
      <small>${p.kind!=="Sponsor"?p.members+" adesioni · ":""}${p.uses} utilizzi</small>
      ${p.invitation?`<div class="cl-code"><small>Codice riservato ai membri</small><strong>${e(code(p.invitation))}</strong></div>`:""}
      <div class="row">${btn("partnerToggle",p.active?"Metti in pausa":"Riattiva")}${p.invitation?btn("rotate","Cambia codice"):""}</div>
    </div>`:""}
  </article>`;
}
export function renderClub(h){
  const v=h.c.club,f=h.c.food;
  return `<section class="stack" id="cl-root">
    <header class="spread"><div><small>${h.esc(h.c.name)}</small><h1>Club</h1></div>
      ${v.desk?btn("verify","Verifica vantaggio","primary"):""}</header>
    <div class="spread"><div><h2>Terzo tempo e feste</h2><p>Riserva i posti e scegli il menu prima di scendere in campo.</p></div>
      <div class="row">${v.manage&&menu(h).length?btn("package","Crea pacchetto"):""}
        ${v.manage?btn("kitchen","Gestisci sala e menu"):""}${f?.enabled?btn("food","Menu e tavoli"):""}</div></div>
    ${v.packages.length?`<div class="cl-grid">${v.packages.map(p=>packageCard(h,p)).join("")}</div>`:
      `<p class="card">${v.manage?!menu(h).length?"Attiva la sala e aggiungi i prodotti al menu per creare pacchetti.":"Crea una proposta per ogni occasione con i piatti del tuo menu.":"Il centro non ha ancora pubblicato pacchetti."}</p>`}
    <div class="spread"><div><h2>Aziende, ASD e sponsor</h2>
      <p>Attiva una convenzione con il codice del tuo gruppo oppure scopri i vantaggi locali.</p></div>
      <div class="row">${v.member?btn("activate","Inserisci codice","primary"):""}${v.manage?btn("partner","Nuova convenzione o sponsor"):""}</div></div>
    <small>Ogni vantaggio è utilizzabile una volta in sede. La prenotazione conserva il prezzo originale.</small>
    ${v.partners.length?`<div class="cl-grid">${v.partners.map(p=>card(h,p)).join("")}</div>`:"<p class='card'>Nessuna convenzione disponibile in questo momento.</p>"}
    ${!v.member?"<small>Per aderire usa un account Tap&amp;Play.</small>":""}
  </section>`;
}
function packageForm(h){
  const e=h.esc;
  h.modal("Crea pacchetto",`<label>Occasione<select name="kind">${h.c.club.occasions.map(t=>`<option>${e(t)}</option>`).join("")}</select></label>
    <label>Nome<input name="title" maxlength="65" required placeholder="Es. Pizza e limonata"></label>
    <div class="stack"><b>Una porzione a persona</b>${menu(h).map(m=>`<label class="tick"><input type="checkbox" name="menu" value="${e(m.id)}"> ${e(m.name)} · ${h.eur(m.price)}</label>`).join("")}</div>
    <small>Il prezzo segue il menu. Per il terzo tempo serve una prenotazione del campo.</small>
    ${submit("Pubblica pacchetto")}`,(d,f)=>h.run({type:"club.package",kind:d.kind,title:d.title,menu:new FormData(f).getAll("menu")}));
}
function book(h,p){
  const f=h.c.food,e=h.esc;
  const eligible=me(h).filter(b=>!f.reservations.some(r=>r.bookingId===b.id&&!["cancelled","absent"].includes(r.status)));
  const needs=p.kind==="Terzo tempo";
  if(needs&&!eligible.length){
    const ask=h.modal(p.title,`<p>Serve una tua prenotazione confermata per il campo senza tavoli già associati.</p>${btn("book","Prenota un campo","primary")}`);
    ask.querySelector("[data-cl]").onclick=()=>h.go("book");return;
  }
  const max=Math.min(100,f.capacity);
  let expected;
  const dialog=h.modal(p.title,`<div>${p.items.map(t=>e(t.name)).join(" · ")}</div>
    <label>Partita associata<select name="bookingId">${needs?"":'<option value="">Nessuna partita</option>'}${eligible.map(b=>option(h,b)).join("")}</select></label>
    <div class="fields"><label>Giorno<input type="date" required min="${h.today}" value="${h.today}" name="date"></label>
    <label>Persone<input type="number" min="1" max="${max}" required value="${Math.min(max,4)}" name="guests"></label></div>
    <label>Turno del tavolo<select name="start" required></select></label>
    <label>Nome<input name="name" maxlength="80" required value="${e(h.u.name)}"></label>
    <label>Telefono<input type="tel" name="phone" maxlength="30" autocomplete="tel" required></label>
    <div class="stack cl-summary" role="status"></div>
    ${submit("Conferma tavolo e preordine")}`,async data=>{
      await h.run({type:"club.reserve",id:p.id,...data,expected,guests:Number(data.guests)});
      h.go("food");h.toast("Tavolo e preordine confermati. Trovi i dettagli in Menu e tavoli.");
    });
  const a=dialog.elements;
  function refresh(){
    const b=eligible.find(b=>b.id===a.bookingId.value);
    a.date.readOnly=!!b;
    if(b)a.date.value=b.date;
    const guests=Number(a.guests.value),prev=a.start.value;
    const choices=availableTables(h,a.date.value,guests,b?.end);
    a.start.innerHTML=choices.map(r=>`<option value="${e(r.start)}" ${r.start===prev?"selected":""}>${e(r.start)}–${e(r.end)} · ${r.left} posti</option>`).join("");
    const base=guests*p.perPerson;
    expected=base-(b?Math.round(base*f.discount/100):0);
    dialog.querySelector("[type=submit]").disabled=!choices.length;
    dialog.querySelector(".cl-summary").innerHTML=choices.length?
      `<strong>${guests} × ${h.eur(p.perPerson)} ${b&&f.discount?" · Sconto partita "+f.discount+"%":""}</strong>
       <span>Totale preordine · ${h.eur(expected)}</span><small>Confermi un tavolo e un preordine. Nessun addebito online.</small>`:
      "<small>Nessun turno disponibile. Controlla la data e il numero di persone.</small>";
  }
  a.guests.oninput=a.date.onchange=a.bookingId.onchange=refresh;
  refresh();
}
function partnerForm(h){
  const e=h.esc;
  const sponsors=h.c.club.partners.filter(p=>p.kind==="Sponsor"&&p.online);
  const sports=[...new Set(h.c.resources.filter(r=>r.active&&r.public!==false).flatMap(r=>r.sports))];
  const f=h.modal("Nuovo vantaggio",`<label>Tipo<select name="kind">${h.c.club.kinds.map(t=>`<option>${e(t)}</option>`).join("")}</select></label>
    <label>Nome dell’organizzazione<input name="name" required maxlength="70"></label>
    <label>Vantaggio in sede<textarea name="benefit" rows="3" maxlength="230" required placeholder="Es. Prova gratuita di una racchetta"></textarea></label>
    <label>Valido fino al<input name="until" type="date" min="${h.today}" required></label>
    <label>Requisito<select name="sport"><option value="">Nessuna prenotazione richiesta</option>${sports.map(t=>`<option>${e(t)}</option>`).join("")}</select></label>
    <label hidden>Sponsor<select name="sponsorId"><option value="">Nessuno</option>${sponsors.map(p=>`<option value="${e(p.id)}">${e(p.name)}</option>`).join("")}</select></label>
    <small>Le offerte degli sponsor sono visibili a tutti. Per aziende, CRAL e ASD verrà creato un codice da consegnare ai membri.</small>
    ${submit("Pubblica")}`,d=>h.run({type:"club.partner",...d}));
  f.elements.kind.onchange=()=>{
    const sponsor=f.elements.sponsorId;
    sponsor.parentElement.hidden=f.elements.kind.value==="Sponsor"||!sponsors.length;
    if(sponsor.parentElement.hidden)sponsor.value="";
  };
}
function claim(h,p){
  const eligible=me(h).filter(b=>b.sport===p.sport&&b.date<=p.until&&!h.c.closures?.some(s=>s.from<=b.date&&s.until>=b.date));
  if(p.sport&&!eligible.length){
    const ask=h.modal(p.name,`<p>Serve una prenotazione confermata di ${h.esc(p.sport)} entro il ${h.esc(day(p.until))}.</p>${btn("book","Prenota un campo","primary")}`);
    ask.querySelector("[data-cl]").onclick=()=>h.go("book");return;
  }
  h.modal("Richiedi vantaggio",`<b>${h.esc(p.name)}</b><p>${h.esc(p.benefit)}</p>
    ${p.sport?`<label>La tua prenotazione<select name="bookingId">${eligible.map(b=>option(h,b)).join("")}</select></label>`:""}
    <label class="tick"><input type="checkbox" name="consent" required> Richiedo questo vantaggio per il mio account. Mostrerò il codice al centro.</label>
    ${submit("Genera codice personale")}`,d=>h.run({type:"club.claim",id:p.id,consent:!!d.consent,bookingId:d.bookingId}));
}
export function bindClub(h){
  const root=document.querySelector("#cl-root");
  if(!root)return;
  root.onclick=event=>{
    const trigger=event.target.closest("[data-cl]");
    if(!trigger)return;
    const action=trigger.dataset.cl,v=h.c.club,e=h.esc;
    if(["food","kitchen"].includes(action))return h.go(action);
    if(action==="package")return packageForm(h);
    if(action==="partner")return partnerForm(h);
    if(action==="activate")return h.modal("Attiva convenzione",inputCode+`<label class="tick"><input type="checkbox" name="consent" required> Aderisco alla convenzione di questo centro riservata al mio gruppo.</label>${submit("Attiva")}`,
      d=>h.run({type:"club.activate",code:d.code,consent:!!d.consent}));
    if(action==="verify")return h.modal("Verifica vantaggio",inputCode+submit("Verifica codice"),async d=>{
      const code=formCode(d.code);
      const info=await h.run({type:"club.verify",code});
      h.modal("Conferma in sede",`<b>${e(info.name)}</b><p>${e(info.benefit)}</p>
        <small>Conferma soltanto dopo aver consegnato il vantaggio. Il codice non sarà più valido.</small>
        ${submit("Conferma utilizzo")}`,()=>h.run({type:"club.redeem",code,id:info.id,confirm:true}));
    });
    const target=trigger.closest("article");
    const p=v.packages.find(p=>p.id===target?.dataset.meal)||v.partners.find(p=>p.id===target?.dataset.partner);
    if(!p)return;
    if(action==="reserve")return book(h,p);
    if(action==="claim")return claim(h,p);
    const labels={cancel:"Annulla codice personale",rotate:"Sostituisci codice di adesione",exit:"Lascia convenzione",
      partnerToggle:p.active?"Sospendi vantaggio":"Riattiva vantaggio",packageToggle:p.active?"Sospendi pacchetto":"Riattiva pacchetto"};
    const extra={exit:"Un eventuale codice personale in attesa sarà annullato.",rotate:"Il vecchio codice smette di funzionare. Le adesioni già attive restano valide."};
    if(labels[action])h.modal(labels[action],`<b>${e(p.name||p.title)}</b><p>${extra[action]||"Confermi la modifica?"}</p>${submit("Conferma")}`,
      ()=>h.run({type:"club."+action,id:p.id}));
  };
}
