const mealDays=['Dom','Lun','Mar','Mer','Gio','Ven','Sab'];
const mealLabels={reserved:'Prenotato',seated:'Al tavolo',served:'Saldato',cancelled:'Annullato',absent:'Assente'};
const mealMinute=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const mealTime=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const kitchen=h=>h.isStaff && h.tab==='kitchen';
const chef=h=>kitchen(h)&&['manager','owner'].includes(h.u.role);
const mealClosed=(h,date)=>h.c.closures?.some(x=>x.from<=date&&date<=x.until);
function tableState(h){
  const desk=kitchen(h),key=JSON.stringify([h.c.id,h.u.id,h.tab,h.today]);
  const courts=h.c.bookings.filter(b=>b.status==='confirmed'&&b.date>=h.today&&
    (desk || b.userId===h.u.id&&h.u.id)&&!h.c.food.reservations.some(r=>r.bookingId===b.id&&!['cancelled','absent'].includes(r.status)));
  const pre=!desk&&courts.find(b=>b.id===h.foodBookingId);
  const entry=h.hubEntry?.view===h.tab?h.hubEntry:null;
  if(h.meal?.key!==key || pre || entry) {
    const panel=desk?(chef(h)&&entry?.panel==='menu'?'edit':'agenda'):'menu';
    const date=entry?.date&&(desk||entry.date>=h.today)?entry.date:h.today;
    h.meal={key,date:pre?.date||date,bookingId:pre?.id||'',start:pre?.end||'',guests:2,cart:new Map(),panel};
  }
  if(!desk)h.foodBookingId='';
  const s=h.meal;
  s.courts=mealClosed(h,s.date)?[]:courts.filter(b=>b.date===s.date);
  if(!s.courts.some(b=>b.id===s.bookingId)) s.bookingId='';
  s.lines=h.c.food.menu.filter(p=>p.active&&s.cart.get(p.id)>0).map(p=>({...p,qty:s.cart.get(p.id)}));
  return s;
}
function available(h,s) {
  const f=h.c.food, result=[];
  if(mealClosed(h,s.date)||!f.days.includes(new Date(s.date+'T12:00Z').getUTCDay())) return result;
  const rows=f.occupancy.filter(r=>r.date===s.date);
  for(let m=mealMinute(f.opening);m+f.minutes<=mealMinute(f.closing);m+=30){
    const t=mealTime(m);
    if(s.date<h.today||s.date===h.today&&t<h.time) continue;
    let free=f.capacity;
    for(let i=m;i<m+f.minutes;i+=30){
      const step=mealTime(i);
      free=Math.min(free,f.capacity-rows.reduce((n,r)=>n+(r.start<=step&&r.end>step?r.guests:0),0));
    }
    if(free>=s.guests)result.push({t,free});
  }
  return result;
}
function orderPanel(h,s){
  const {esc:e,eur,icon}=h,f=h.c.food;
  const slots=available(h,s);
  const slot=slots.find(x=>x.t===s.start)||slots.find(x=>x.t>=s.start)||slots[0];
  s.start=slot?.t||'';
  const base=s.lines.reduce((n,p)=>n+p.qty*p.price,0), discount=s.bookingId?f.discount:0;
  return `<aside class="card stack meal-order"><div class="spread"><h2>Il tavolo</h2>${icon('users')}</div>
    <div class="fields"><label>Data<input id="meal-day" type="date" min="${h.today}" value="${s.date}"></label>
    <label>Persone<input type="number" id="meal-guests" min="1" max="${f.capacity}" value="${s.guests}"></label></div>
    ${s.courts.length?`<label>Partita associata<select id="meal-game"><option value="">Nessuna partita</option>
      ${s.courts.map(b=>`<option value="${e(b.id)}" ${s.bookingId===b.id?'selected':''}>${b.start}–${b.end} · ${e(kitchen(h)?b.name:b.sport)}</option>`).join('')}</select></label>`:''}
    ${slot?`<label>Orario di arrivo<select id="meal-start">${slots.map(({t,free})=>`<option ${t===s.start?'selected':''} value="${t}">${t} · ${free} posti liberi</option>`).join('')}</select></label>
    <small class="muted">Tavolo disponibile fino alle ${mealTime(mealMinute(s.start)+f.minutes)}.</small>`:
    mealClosed(h,s.date)?'<p class="meal-note">Centro chiuso in questa data. Scegli un altro giorno.</p>':
    '<p class="meal-note">Nessun turno disponibile. Cambia data o numero di persone.</p>'}
    ${s.lines.length?s.lines.map(p=>`<div class="spread"><span>${p.qty} × ${e(p.name)}</span><b>${eur(p.price*p.qty)}</b></div>`).join(''):'<p class="muted">Puoi anche prenotare il solo tavolo e ordinare sul posto.</p>'}
    ${discount?`<span class="badge">Sconto partita −${discount}%</span>`:''}
    <div class="spread meal-total">Preordine <strong>${eur(base-Math.round(base*discount/100))}</strong></div>
    <button class="btn primary" id="meal-book" ${slot?'':'disabled'}>${!h.u.id?'Accedi per prenotare':'Prenota tavolo'} ${icon('arrow',17)}</button>
    <small class="muted">Pagamento al locale. Per allergeni e richieste speciali rivolgiti allo staff.</small>
  </aside>`;
}
function menuPanel(h,s,edit=false){
  const {esc:e,icon,eur}=h;
  const items=h.c.food.menu.filter(p=>edit||p.active);
  const cats=[...new Set(items.map(p=>p.category))];
  return `<div class="stack meal-menu">
    ${edit?`<div class="row"><button id="meal-edit" class="btn primary">${icon('settings',17)} Gestisci sala</button><button data-dish="" class="btn">${icon('plus',17)} Aggiungi voce</button></div>`:''}
    ${!items.length?edit&&h.practice&&chef(h)?`<section class="card stack"><h2>Menu di prova</h2>
      <p>Carica sei piatti e bevande di esempio e abilita le prenotazioni dei tavoli solo per questa sede demo.</p>
      <button id="meal-sample" class="btn primary">Carica menu demo e attiva tavoli</button></section>`:'<p class="card muted">Il menu non è ancora disponibile.</p>':''}
    ${cats.map(cat=>`<section class="card"><h2>${e(cat)}</h2>
      ${items.filter(p=>p.category===cat).map(p=>{
        const qty=s.cart.get(p.id)||0;
        return `<article class="meal-dish"><div><b>${e(p.name)}</b> ${p.active?'':'· Sospeso'}<small>${e(p.detail)}</small></div>
          <strong>${eur(p.price)}</strong>
          ${edit?`<button class="btn" aria-label="Modifica ${e(p.name)}" data-dish="${e(p.id)}">${icon('edit',16)}</button>`:
          `<div class="meal-qty">${qty?`<button aria-label="Rimuovi ${e(p.name)}" data-less="${e(p.id)}">${icon('minus',16)}</button><b>${qty}</b>`:''}
            <button aria-label="Aggiungi ${e(p.name)}" data-more="${e(p.id)}">${icon('plus',16)}</button></div>`}
        </article>`;
      }).join('')}</section>`).join('')}
    </div>`;
}
function agenda(h,s){
  const {esc:e,icon,eur}=h,desk=kitchen(h);
  const rows=h.c.food.reservations.filter(r=>desk?r.date===s.date:r.userId===h.u.id && !!h.u.id)
    .sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
  const open=rows.filter(r=>r.status==='reserved'||r.status==='seated');
  return `<div class="stack">${desk?`<div class="card spread">
    <label>Giorno del servizio<input type="date" id="meal-day" value="${s.date}"></label>
    <b>${open.length} tavoli attivi · ${open.reduce((n,r)=>n+r.guests,0)} coperti</b>
    <b>Comande saldate · ${eur(rows.reduce((n,r)=>n+(r.status==='served'?r.total:0),0))}</b></div>`:''}
    ${!rows.length?'<p class="card muted">Nessun tavolo in agenda.</p>':''}
    ${rows.map(r=>{
      const action=(state,label,danger=false)=>`<button class="btn ${danger?'danger':'primary'}" data-meal-id="${e(r.id)}" data-meal-status="${state}">${label}</button>`;
      return `<section class="card stack"><div class="spread"><div class="row"><b>${e(h.date(r.date))} · ${r.start}–${r.end}</b>
         <span class="badge">${mealLabels[r.status]}</span></div><b>${r.guests} persone</b></div>
         <div class="spread"><h3>${e(r.name)}</h3>${desk?`<span class="row">${icon('phone',15)} ${e(r.phone)}</span>`:''}</div>
         ${r.note?`<div class="meal-note">${e(r.note)}</div>`:''}
         <div class="spread"><span>${e(r.items.map(i=>i.qty+' × '+i.name).join(' · ')||'Solo tavolo')}</span>
         <b>${r.discount?'−'+r.discount+'% · ':''}${eur(r.total)} ${r.method==='card'?'· Carta':r.method==='cash'?'· Contanti':''}</b></div>
         <div class="row">${desk&&['reserved','seated'].includes(r.status)?`<button class="btn" data-order="${e(r.id)}">Comanda</button>`:''}
         ${desk&&r.status==='reserved'?action('seated','Al tavolo')+action('absent','Assente',true):''}
         ${desk&&r.status==='seated'?action('served','Chiudi comanda'):''}
         ${r.status==='reserved'&&(desk||r.date+r.start>h.today+h.time)?action('cancelled','Annulla tavolo',true):''}</div></section>`;
    }).join('')}</div>`;
}
export function renderFood(h){
  const f=h.c.food,s=tableState(h),desk=kitchen(h),{esc:e,icon}=h;
  if(!desk&&!f.enabled&&!h.practice){
    return `<section class="meal card stack"><h1>Menu e tavoli</h1>
      <p>Le prenotazioni al tavolo sono sospese in questo centro.</p>
      <button class="btn" id="meal-back">Torna ai campi</button></section>`;
  }
  if(h.practice&&!desk&&!f.enabled){
    const query=new URLSearchParams({vista:'kitchen',pannello:'menu',center:h.c.id,data:s.date});
    return `<section class="meal card stack"><h1>Ristorazione demo</h1>
      <p>I tavoli non sono ancora attivi in questa sede. Apri la gestione per caricare il menu di prova o abilitare la sala.</p>
      <a class="btn primary" href="${e('/area?'+query)}">Gestisci menu e sala</a></section>`;
  }
  const panels=[...(f.enabled?[['menu',desk?'Nuovo tavolo':'Menu e prenotazione']]:[]),
    ['agenda',desk?'Servizio':'I miei tavoli'],...(chef(h)?[['edit','Menu e sala']]:[])];
  if(!panels.some(([id])=>id===s.panel))s.panel=panels[0][0];
  return `<div class="stack meal"><div class="row"><button class="btn" id="meal-back">${icon('back',17)} ${desk?'Gestione':'Campi'}</button>
    <div class="tabs">${panels.map(([id,label])=>`<button class="${s.panel===id?'active':''}" data-meal-tab="${id}">${label}</button>`).join('')}</div></div>
    <header class="meal-banner"><div><small>${e(h.c.name)} · BAR E RISTORANTE</small><h1>${e(f.title)}</h1>
      <span>${f.enabled?f.opening+' – '+f.closing+' · '+(f.days.length===7?'Tutti i giorni':f.days.map(d=>mealDays[d]).join(', ')):'Prenotazioni sospese'}</span></div>
      ${f.enabled&&f.discount?`<div class="meal-promo"><strong>−${f.discount}%</strong> sul menu con una partita nello stesso giorno</div>`:''}
      ${icon('coffee',112)}</header>
    ${h.practice&&desk&&f.enabled?`<div class="row"><a class="btn" href="/area?vista=food&amp;center=${encodeURIComponent(h.c.id)}&amp;data=${s.date}">Prova un ordine da giocatore</a></div>`:''}
    ${h.practice&&!desk?`<div class="row"><a class="btn" href="/area?vista=kitchen&amp;pannello=ordini&amp;center=${encodeURIComponent(h.c.id)}&amp;data=${s.date}">Apri le comande in sala</a></div>`:''}
    ${s.panel==='agenda'?agenda(h,s):s.panel==='edit'?menuPanel(h,s,true):`<div class="meal-layout">${menuPanel(h,s)}${orderPanel(h,s)}</div>`}</div>`;
}
function editRoom(h){
  const f=h.c.food;
  h.modal('Gestisci la sala',`<label class="tick"><input type="checkbox" name="enabled" ${f.enabled?'checked':''}> Accetta tavoli</label>
    <label>Nome del locale<input required maxlength="60" name="title" value="${h.esc(f.title)}"></label>
    <div class="fields">
    <label>Apertura<input type="time" step="1800" name="opening" required value="${f.opening}"></label>
    <label>Chiusura<input type="time" step="1800" name="closing" required value="${f.closing}"></label>
    <label>Posti totali<input type="number" min="1" max="1000" required name="capacity" value="${f.capacity}"></label>
    <label>Turno (minuti)<input type="number" step="30" min="30" max="240" required name="minutes" value="${f.minutes}"></label></div>
    <div class="row">${[1,2,3,4,5,6,0].map(n=>`<label class="tick"><input type="checkbox" name="day" value="${n}" ${f.days.includes(n)?'checked':''}> ${mealDays[n]}</label>`).join('')}</div>
    <label>Sconto partita (%)<input type="number" min="0" max="100" required name="discount" value="${f.discount}"></label>
    <p class="muted">Valido una volta per ogni campo prenotato nella stessa data. I prezzi già concordati restano invariati.</p>
    <button class="btn primary">Salva impostazioni</button>`,
    (d,form)=>h.run({...d,type:'food.settings',enabled:!!d.enabled,capacity:+d.capacity,minutes:+d.minutes,
      discount:+d.discount,days:new FormData(form).getAll('day').map(Number)}));
}
function editDish(h,id){
  const p=h.c.food.menu.find(i=>i.id===id)||{active:true},e=h.esc;
  h.modal(id?'Modifica voce':'Nuova voce',`<label>Categoria<input required maxlength="40" name="category" placeholder="Es. Pizze" value="${e(p.category)}"></label>
    <label>Nome<input required maxlength="60" name="name" value="${e(p.name)}"></label>
    <label>Ingredienti e allergeni<textarea maxlength="200" name="detail">${e(p.detail)}</textarea></label>
    <label>Prezzo (€)<input type="number" min="0" max="1000" step="0.01" required name="price" value="${id?p.price/100:''}"></label>
    <label class="tick"><input type="checkbox" name="active" ${p.active?'checked':''}> Disponibile nel menu</label>
    <button class="btn primary">Salva voce</button>`,
    d=>h.run({...d,id,type:'food.item',active:!!d.active,price:Math.round(+d.price*100)}));
}
function confirmTable(h,s){
  if(!h.u.id) return h.login();
  const b=s.courts.find(b=>b.id===s.bookingId);
  const desk=kitchen(h),e=h.esc;
  h.modal('Conferma tavolo',`<b>${e(h.date(s.date))} · ${s.start} · ${s.guests} persone</b>
    <label>Nome<input required maxlength="80" name="name" autocomplete="name" value="${e(b?.name||(desk?'':h.u.name))}"></label>
    <label>Telefono<input type="tel" required maxlength="30" autocomplete="tel" name="phone" value="${e(b?.phone||(desk?'':h.u.phone))}"></label>
    <label>Note per la sala<textarea name="note" maxlength="300"></textarea></label>
    ${s.bookingId&&h.c.food.discount?'<small>Lo sconto richiede una prenotazione campo valida anche al momento del saldo.</small>':''}
    <button class="btn primary">Conferma prenotazione</button>`,async data=>{
      await h.run({type:'food.reserve',...data,desk,date:s.date,guests:s.guests,start:s.start,bookingId:s.bookingId,
        items:s.lines.map(({id,qty})=>({id,qty}))});
      s.cart.clear(); s.panel='agenda'; s.bookingId=''; h.close(); h.render(); h.toast('Tavolo confermato');
    });
}
function editOrder(h,id){
  const r=h.c.food.reservations.find(x=>x.id===id);
  const items=h.c.food.menu.filter(p=>p.active||r.items.some(i=>i.id===p.id)).map(p=>({
    ...p,qty:0,...r.items.find(i=>i.id===p.id)
  }));
  const form=h.modal("Comanda · "+r.name,`
    <div class="stack">${items.map((p,i)=>`<label class="meal-line"><span>${h.esc(p.name)} · ${h.eur(p.price)}${p.active?'':' (sospeso)'}</span>
      <input type="number" required min="0" max="${p.active?100:p.qty}" value="${p.qty}" name="qty${i}"></label>`).join('')}</div>
    <div class="spread">Totale ${r.discount?'con sconto '+r.discount+'%':''}<b id="meal-sum"></b></div>
    <button class="btn primary">Aggiorna comanda</button>`,d=>h.run({type:'food.order',id,
      items:items.map((p,i)=>({id:p.id,qty:+d['qty'+i]})).filter(p=>p.qty>0)}));
  const refresh=()=>{
    const subtotal=items.reduce((sum,p,i)=>sum+p.price*Number(form.elements.namedItem('qty'+i).value),0);
    form.querySelector('#meal-sum').textContent=h.eur(subtotal-Math.round(subtotal*r.discount/100));
  };
  form.oninput=refresh; refresh();
}
export function bindFood(h){
  const s=h.meal;
  const on=(sel,event,fn)=>document.querySelectorAll('.meal '+sel).forEach(el=>{el[event]=()=>fn(el)});
  const click=(sel,fn)=>on(sel,'onclick',fn);
  click('#meal-back',()=>h.go(kitchen(h)?'admin':'book'));
  click('[data-meal-tab]',el=>{s.panel=el.dataset.mealTab;h.render()});
  on('#meal-day','onchange',el=>{s.date=el.value||h.today;s.start='';h.render()});
  on('#meal-guests','onchange',el=>{s.guests=Math.max(1,Math.min(h.c.food.capacity,Math.floor(+el.value)));h.render()});
  on('#meal-start','onchange',el=>{s.start=el.value;h.render()});
  on('#meal-game','onchange',el=>{s.bookingId=el.value;s.start=s.courts.find(b=>b.id===el.value)?.end||'';h.render()});
  click('[data-more],[data-less]',el=>{
    const {more,less}=el.dataset,id=more||less;
    s.cart.set(id,Math.min(100,Math.max(0,(s.cart.get(id)||0)+(more?1:-1))));h.render();
  });
  click('#meal-book',()=>confirmTable(h,s));
  click('[data-order]',el=>editOrder(h,el.dataset.order));
  click('#meal-edit',()=>editRoom(h));
  if(h.practice&&chef(h)&&!h.c.food.menu.length)click('#meal-sample',async button=>{
    button.disabled=true;
    try{
      const result=await h.run({type:'food.practiceMenu'});
      h.toast('Sala demo attiva · '+result.added+' prodotti caricati');
    }catch{button.disabled=false}
  });
  click('[data-dish]',el=>editDish(h,el.dataset.dish));
  click('[data-meal-id]',el=>{
    const {mealId:id,mealStatus:status}=el.dataset;
    const r=h.c.food.reservations.find(r=>r.id===id);
    h.modal(el.textContent,`<b>${h.esc(r.name)} · ${r.start} · ${r.guests} persone</b>
      ${status==='served'?`<label>Saldo comanda · ${h.eur(r.total)}<select name="method"><option value="cash">Contanti</option><option value="card">Carta</option></select></label>
      <small>${h.practice?'Il saldo è simulato. Non viene addebitato alcun importo.':'Registra il pagamento già ricevuto al locale. La cassa dei campi rimane separata.'}</small>`:''}
      ${status==='cancelled'?'<p>La prenotazione del campo rimane invariata.</p>':''}
      <button class="btn primary">Conferma</button>`,
      d=>h.run({type:'food.status',id,status,total:r.total,method:d.method}));
  });
}
