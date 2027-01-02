import {paymentPlaces,paymentPlace,paymentLabel,paymentRules,paymentSummary} from "./payment-place.mjs";
/** Account, ruoli e configurazione del solo centro selezionato. */
function mgButton(h,action,label,icon='',kind='',id=''){
  return `<button class="btn ${kind}" type="button" data-mg="${action}" data-id="${h.esc(id)}">${icon?h.icon(icon,18):''}${h.esc(label)}</button>`;
}

function mgHead(h,title){
  return `<div class="mg-spread"><div><p class="mg-overline">${h.esc(h.c.name)} · ${h.roles[h.u.role]}</p>
    <h1>${h.esc(title)}</h1></div>
    ${mgButton(h,'admin','Calendario','calendar')}</div>`;
}

function mgStaffLinks(h) {
  const b=(...args)=>mgButton(h,...args);
  const management=['manager','owner'].includes(h.u.role);
  return `<div class="mg-actions">
    ${b('admin','Gestione','calendar','primary')}${b('assistant','Assistente','sparkles')}
    ${management&&h.tap?'<a class="btn" href="/area?vista=centri&amp;orari='+encodeURIComponent(h.c.id)+'">'+h.icon('clock',18)+' Orari e chiusure</a>':''}
    ${management?b('import',h.tap?'Importa CSV':'Importa BGT','download'):''}
    ${h.tab==='account'?b('settings','Centro e accessi','shield'):''}
  </div>`;
}

function mgManaged(x) {
  return ['owner','manager','staff'].includes(x.role);
}

async function mgOverview(h) {
  const managed=h.centers.filter(mgManaged);
  if(managed.length<2||!h.u.id)return;
  const userId=h.u.id,centerId=h.c.id;
  const form=h.modal('Riepilogo dei miei centri',
    '<div class="mg mg-stack" data-overview role="status" aria-live="polite">Carico i dati della giornata…</div>');
  const target=form.querySelector('[data-overview]');
  try{
    const data=await h.overview();
    if(!form.isConnected||userId!==h.u.id||centerId!==h.c.id)return;
    const rows=data.filter(x=>mgManaged(x)&&managed.some(v=>v.id===x.id));
    if(!rows.length){target.textContent='Nessun centro accessibile.';return}
    const e=h.esc;
    const totals={};
    for(const k of ['bookings','minutes','value','paid','due']){
      totals[k]=rows.reduce((n,r)=>n+r[k],0);
    }
    const metrics=r=>`<div class="mg-amounts">${[
      ['Valore',r.value],['Incassato oggi',r.paid],['Da incassare',r.due]
    ].map(([label,amount])=>`<div><small>${label}</small><b>${e(h.eur(amount))}</b></div>`).join('')}</div>`;
    const quantity=r=>`${e(r.bookings)} ${r.bookings===1?'prenotazione':'prenotazioni'} · ${Math.floor(r.minutes/60)} h${r.minutes%60?' '+(r.minutes%60)+' min':''}`;
    target.innerHTML=`<p class="mg-overline">Oggi · ${e(h.today.split('-').reverse().join('/'))}</p>
      <section class="mg-info"><b>${rows.length} centri · ${quantity(totals)}</b>${metrics(totals)}</section>
      <p class="muted">Valore e residuo si riferiscono alle prenotazioni di oggi. Gli incassi includono tutti i pagamenti ricevuti oggi, anche per altre date.</p>
      ${rows.map(r=>`<button type="button" class="mg-example" data-overview-id="${e(r.id)}">
        <span class="mg-spread"><b>${e(r.name)} ${h.icon('chevronRight',17)}</b><small>${e(h.roles[r.role])}</small></span>
        <span>${quantity(r)}</span>${metrics(r)}</button>`).join('')}`;
    target.onclick=async ev=>{
      const el=ev.target.closest('[data-overview-id]');
      if(!el||userId!==h.u.id||!rows.some(r=>r.id===el.dataset.overviewId))return;
      try{await h.selectCenter(el.dataset.overviewId,'admin')}catch(error){h.toast(error.message)}
    };
  }catch(error){if(form.isConnected)target.textContent=error.message||'Riepilogo non disponibile.'}
}

function mgPersonal(h) {
  const {c,u,esc:e,icon}=h,b=(...args)=>mgButton(h,...args);
  const me=c.profiles.find(p=>p.mine);
  const points=c.points[u.id]||0;
  const centers=h.centers.filter(x=>x.invited||x.role!=='player'||c.id===x.id);
  const name=u.name||me?.name||'Il mio account';
  const subscriptions=c.series.filter(s=>s.userId===u.id&&s.status==='active'&&s.until>=h.today).length;
  return `<div class="mg-spread">
    <div class="mg-id"><div class="mg-avatar">${e(name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase())}</div>
    <div><p class="mg-overline">Campi Aperti</p><h1>${e(name)}</h1>${u.email?`<p class="muted">${e(u.email)}</p>`:''}</div></div>
    ${b('logout','Esci','back')}</div>
    <div class="mg-grid">
      <section class="mg-box">
        <div class="mg-spread"><h2>I miei centri</h2>${b('choose','Cerca','search')}</div>
        ${centers.filter(mgManaged).length>1?b('overview','Riepilogo dei miei centri','chart','primary'):''}
        <div>${centers.map(x=>`<button type="button" class="mg-venue" data-mg="center" data-id="${e(x.id)}">
          <span class="mg-emblem">${x.logo?`<img alt="" referrerpolicy="no-referrer" src="${e(x.logo)}">`:icon('court',22)}</span>
          <span><b>${e(x.name)}</b><small>${e(x.city)} · ${x.invited?'Accetta invito':h.roles[x.role]}</small></span>
          ${icon(x.id===c.id&&!x.invited?'check':'chevronRight',20)}</button>`).join('')}</div>
        <p class="muted">Usa questo account anche per altri centri. Ruoli, prenotazioni e punti cambiano in base al centro scelto.</p>
        <div>${b('new','Registra un centro','plus')}</div>
      </section>
      <section class="mg-box">
        <p class="mg-overline">${e(c.name)}</p><h2>La mia attività</h2>
        <div class="mg-counts">
          <div><strong>${points}</strong><small>Punti</small></div>
          <div><strong>${subscriptions}</strong><small>Abbonamenti</small></div>
          <div><strong>${me?.stats?.played||0}</strong><small>Partite</small></div>
        </div>
        ${c.settings.reward>0?`<div class="mg-progress"><progress aria-label="Punti per il premio" value="${Math.min(10,points)}" max="10"></progress>
          <p>${points>=10?'Puoi utilizzare un premio da '+h.eur(c.settings.reward)+' su una prenotazione singola.':
           'Ancora '+(10-points)+' punti per uno sconto di '+h.eur(c.settings.reward)+'.'}</p></div>`:''}
        ${me?`<p><b>${e(me.name)}</b> · ${e(me.sport)} · ${e(me.role)} · Livello ${e(me.level)}/5</p>`:'<p>Completa il profilo sportivo per entrare in squadra.</p>'}
        <div class="mg-actions">${b('mine','Prenotazioni','calendar')}${b('sport','Profilo sportivo','user')}</div>
        <p class="muted">${me?.alerts?'Ricevi avvisi in app quando cercano il tuo ruolo.':'Puoi attivare gli avvisi per il tuo ruolo dal profilo sportivo.'}</p>
        <div class="mg-actions">${b('alerts','Avvisi e notifiche','bell')}${b('theme','Cambia tema','moon')}</div>
      </section>
    </div>
    ${h.isStaff?`<section class="mg-box"><div class="mg-spread"><h2>${e(c.name)} · ${h.roles[u.role]}</h2>${mgStaffLinks(h)}</div></section>`:''}`;
}

function mgVenue(h){
  const {c,u,esc:e}=h;
  const b=(...args)=>mgButton(h,...args);
  const owner=u.role==='owner';
  const methods=paymentRules(c);
  const branding=owner?`<form id="mg-branding" class="mg-stack">
    <label>Nome del centro<input name="name" maxlength="70" required value="${e(c.name)}"></label>
    <label>Comune<input name="city" maxlength="70" required value="${e(c.city)}"></label>
    <label>Indirizzo<input name="address" maxlength="140" required value="${e(c.address)}"></label>
    ${h.tap?`<p class="muted">Il calendario usa il logo accanto al titolo e il colore del centro sotto i nomi dei campi.${c.listed && !globalThis.courtsAuth?.director?' Se cambi nome, comune, indirizzo o logo, il centro torna privato fino alla verifica della direzione.':''}</p>`:''}
    <div class="mg-logo"><label>Colore<input type="color" name="color" required value="${e(c.color)}"></label>
      <label>Logo · URL HTTPS<input type="url" name="logo" maxlength="500" placeholder="https://…" value="${e(c.logo)}"></label></div>
    <label class="mg-check"><input type="checkbox" name="listed" ${h.demo?"disabled":""} ${c.listed?'checked':''}>${h.office?'Abilita le proposte a BGT':'Mostra questo centro nella ricerca'}</label>
    <p class="muted">${h.office?'Il calendario resta privato. Ogni annuncio richiede conferma su BGT.':h.demo?'Nella prova il centro resta in archivio separato.':'Quando il centro appare nella ricerca, i clienti possono trovare i campi e prenotare.'}</p>
    <button class="btn primary" type="submit">Salva impostazioni</button>
    </form>`:`<div><b>${e(c.name)}</b><p class="muted">${e(c.address)} · ${e(c.city)}</p></div>`;
  const staffLine=(p,invite=false)=>`<div class="mg-person"><div><b>${e(p.name||p.email)}</b><small>
    ${p.name&&p.email?e(p.email)+' · ':''}${h.roles[p.role]}${p.id===u.id?' · Tu':''}</small></div>
    ${p.id!==u.id&&p.role!=='owner'?b('remove',invite?'Ritira invito':'Revoca','','danger',p.id):''}</div>`;
  return `${mgHead(h,'Centro e accessi')}
    <div class="mg-grid">
      <section class="mg-box">
        <div class="mg-spread"><h2>Profilo del centro</h2>${b('share','Copia link','share')}</div>
        ${branding}
      </section>
      <section class="mg-box">
        <h2>${owner?'Persone e ruoli':'I miei permessi'}</h2>
        ${owner?`<div>${c.members.map(m=>staffLine(m)).join('')}</div>
          ${c.invites.length?`<h3>In attesa di accettazione</h3><div>${c.invites.map(x=>staffLine(x,true)).join('')}</div>`:''}
          ${h.isolated?'<p class="muted">L’accesso è personale. Gli inviti allo staff sono disponibili nel portale multicentro pubblico.</p>':`<div>${b('invite','Invita collaboratore','plus','primary')}</div>`}`:
          `<div>${staffLine(u)}</div>`}
        <div class="mg-info">
          <p><b>Staff</b> gestisce prenotazioni, abbonamenti, incassi e report.</p>
          <p><b>Responsabile</b> gestisce anche impianti, tariffe e importazione delle prenotazioni.</p>
          <p><b>Titolare</b> gestisce anche accessi, dati e visibilità del centro.</p>
        </div>
        <h3>Pagamento in sede</h3>
        ${owner||u.role==='manager'?`<form id="mg-payment-place" class="mg-stack">
          <label>Dove si paga?<select name="paymentPlace" required>${Object.entries(paymentPlaces).map(([key,label])=>
            `<option value="${key}" ${paymentPlace(c)===key?'selected':''}>${label[0].toUpperCase()+label.slice(1)}</option>`).join('')}</select></label>
          <b>Metodi accettati per i campi</b>
          <label class="mg-check"><input name="cash" type="checkbox" ${methods.cash?'checked':''}> Contanti</label>
          <label class="mg-check"><input name="card" type="checkbox" ${methods.card?'checked':''}> Carta al POS</label>
          <label>Caparra per prenotazione (€)<input type="number" min="0" max="10000" step="0.01" name="deposit" value="${(methods.deposit/100).toFixed(2)}" required></label>
          <p class="muted">I metodi valgono per gli incassi da ora in poi. Il luogo e la caparra si applicano alle nuove prenotazioni. Con zero non è prevista una caparra. La prenotazione resta confermata anche prima dell’incasso.</p>
          <button type="submit" class="btn primary">Salva condizioni di pagamento</button>
        </form>`:`<p>Pagamento ${paymentLabel(c)} · ${paymentSummary(c)}</p>`}
        <h3>Servizi del centro</h3>
        <div class="mg-info">
          <span>Pagamenti online · ${!h.demo&&h.online?'Configurati':'Non attivi'}</span>
          <span>WhatsApp · ${!h.demo&&h.whatsapp?'Configurato':'Non attivo'}</span>
        </div>
      </section>
    </div>
    ${mgStaffLinks(h)}`;
}

export function renderSettings(h) {
  return `<div class="mg mg-stack" id="mg-root">${h.tab==='settings'&&h.isStaff?mgVenue(h):mgPersonal(h)}</div>`;
}

function mgLink(h,invited=false) {
  const url=h.portalUrl('book');
  const form=h.modal(invited?'Invito registrato':'Link del centro',`
    <p>${h.office?'Il link riapre questa sede solo con il tuo account.':h.demo?'Il link apre il calendario di prova e richiede accesso all’anteprima.':invited?'Condividi questo link con il collaboratore. Deve accedere con l’indirizzo invitato e accettare il ruolo. Nessuna email inviata automaticamente.':
    h.c.listed?'Condividi il link del centro.':'Un centro privato è accessibile solo a chi dispone dei permessi o di un invito.'}</p>
    <label>Link di ${h.esc(h.c.name)}<input name="share" type="url" value="${h.esc(url)}" readonly></label>
    <button class="btn primary" type="submit">Copia link</button>`,async()=>{
    try{await navigator.clipboard.writeText(url);h.close();h.toast('Link copiato')}
    catch{form.elements.share.select();h.toast('Seleziona il link e copialo manualmente')}
    return false;
  });
}
function mgInvite(h){
  const center=h.c.id;
  h.modal('Invita collaboratore',`
    <p>${h.esc(h.c.name)} · Usa l’email con cui il collaboratore accede a Campi Aperti.</p>
    <label>Email<input name="email" type="email" maxlength="200" required></label>
    <label>Ruolo<select name="role"><option value="staff">Staff</option><option value="manager">Responsabile</option></select></label>
    <button type="submit" class="btn primary">Registra invito</button>`,async d=>{
      if(h.c.id!==center)throw new Error('Hai cambiato centro. Ripeti l’invito.');
      await h.run({type:'invite',email:d.email,role:d.role});
      mgLink(h,true);return false;
    });
}
export function bindSettings(h) {
  const root=document.querySelector('#mg-root');
  if(!root)return;
  const center=h.c.id;
  root.onclick=async ev=>{
    const button=ev.target.closest('[data-mg]');
    if(!button||button.disabled||h.c.id!==center)return;
    const {mg,id}=button.dataset;
    try{
      if(['admin','settings','mine','assistant','import'].includes(mg))return h.go(mg);
      if(mg==='overview')return await mgOverview(h);
      if(mg==='theme'||mg==='alerts')return document.querySelector('.quick [data-nav="'+mg+'"]')?.click();
      if(mg==='sport'){h.go('team');document.querySelector('.tm-tabs [data-tm="profile"]')?.click();return}
      if(mg==='logout')return await h.logout();
      if(mg==='new')return h.newCenter();
      if(mg==='choose')return h.choose();
      if(mg==='center'){
        const x=h.centers.find(v=>v.id===id);
        if(x)await h.selectCenter(id,x.role==='player'?'book':'admin');
        return;
      }
      if(mg==='share')return mgLink(h);
      if(h.u.role!=='owner')return;
      if(mg==='invite')return mgInvite(h);
      if(mg==='remove'){
        const person=[...h.c.members,...h.c.invites].find(x=>x.id===id);
        if(!person||person.role==='owner')return;
        h.modal('Revoca accesso',`<p>Revocare l’accesso a <b>${h.esc(person.email||person.name)}</b> per ${h.esc(h.c.name)}?</p>
          <button type="submit" class="btn danger">Conferma revoca</button>`,async()=>{
          if(h.c.id!==center)throw new Error('Controlla il centro selezionato');
          await h.run({type:'remove',id});
        });
      }
    }catch(error){h.toast(error.message)}
  };
  const payment=root.querySelector('#mg-payment-place');
  if(payment)payment.onsubmit=async ev=>{
    ev.preventDefault();
    if(h.c.id!==center||!['owner','manager'].includes(h.u.role))return;
    const submit=payment.querySelector('button[type=submit]');
    if(submit.disabled)return;
    submit.disabled=true;
    try{
      const {cash,card,deposit,paymentPlace}=payment.elements;
      if(!cash.checked&&!card.checked)throw Error('Seleziona almeno un metodo di pagamento.');
      await h.run({type:'paymentPlace',paymentPlace:paymentPlace.value,
        paymentRules:{cash:cash.checked,card:card.checked,deposit:Math.round(deposit.valueAsNumber*100)}});
      h.toast('Condizioni di pagamento aggiornate');
    }catch(error){h.toast(error.message)}finally{submit.disabled=false}
  };
  const form=root.querySelector('#mg-branding');
  if(form)form.onsubmit=async ev=>{
    ev.preventDefault();
    if(h.c.id!==center||h.u.role!=='owner')return;
    const d=Object.fromEntries(new FormData(form));
    const submit=form.querySelector('button[type=submit]');
    if(submit.disabled)return;
    submit.disabled=true;
    try{
      await h.run({type:'branding',name:d.name,address:d.address,city:d.city,color:d.color,logo:d.logo,listed:!!d.listed});
      h.toast('Profilo del centro aggiornato');
    }catch(error){h.toast(error.message)}finally{submit.disabled=false}
  };
}
function mgExamples(h) {
  const {c,today,time}=h;
  const month=d=>d.toLocaleDateString('it-IT',{month:'long',year:'numeric',timeZone:'UTC'});
  const field=c.resources.find(r=>r.active);
  const current=new Date(today+'T12:00Z');
  const end=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+2,1));
  const rows=[['chart','Riepilogo mensile',`Quanto abbiamo incassato${field?' al '+field.name:''} a ${month(current)}? Quali sono le fasce meno utilizzate?`]];
  if(field)rows.push(['refresh','Crea un abbonamento',`Prenota Squadra Blu ogni martedì dalle 14:00 alle 15:00 al ${field.name} fino a ${month(end)} a 40 €, escluse le festività.`]);
  const next=c.bookings.filter(b=>b.status==='confirmed'&&b.date+b.start>today+time&&b.start>='10:00')
    .sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start))[0];
  if(next){
    const dow=new Date(next.date+'T12:00Z').toLocaleDateString('it-IT',{weekday:'long',timeZone:'UTC'});
    const hour=String(Number(next.start.slice(0,2))-1).padStart(2,'0')+next.start.slice(2);
    const resource=c.resources.find(r=>r.id===next.resourceId);
    if(resource)rows.push(['clock','Sposta le date future',`Sposta le prenotazioni di ${next.name} del ${dow} alle ${hour} al ${resource.name}.`]);
  }
  return rows;
}
export function renderAssistant(h){
  if(!h.isStaff)return '';
  return `<div id="mg-assistant" class="mg mg-stack">
    ${mgHead(h,'Assistente')}
    <div class="mg-grid mg-ask">
      <section class="mg-box">
        <h2>Cosa vuoi verificare?</h2>
        <p class="muted">L’assistente riconosce le formule degli esempi e verifica i dati di questo centro. Ogni modifica richiede la tua conferma.</p>
        <form class="mg-stack" id="mg-request">
          <label>Richiesta<textarea name="text" rows="4" required maxlength="500" placeholder="Quanto abbiamo incassato questo mese?"></textarea></label>
          <div class="mg-spread"><button type="submit" class="btn primary">${h.icon('sparkles',18)} Mostra anteprima</button>
          ${mgButton(h,'clear','Cancella testo')}</div>
        </form>
        <div aria-live="polite" class="mg-stack" id="mg-preview"></div>
      </section>
      <aside class="mg-box"><h2>Prova una richiesta</h2>
        ${mgExamples(h).map(([icon,title,text])=>`<button class="mg-example" type="button" data-mg="sample">
          <b>${h.icon(icon,18)} ${h.esc(title)}</b><span>${h.esc(text)}</span></button>`).join('')}
        <p class="muted">Per spostare più partite indica il nome esatto, il giorno e il campo. Controlla le singole date prima di confermare.</p>
      </aside>
    </div>
  </div>`;
}

function mgRows(h,p) {
  const e=h.esc;
  const summary=`<p class="mg-answer">${e(p.answer)}</p>`;
  if(!p.rows)return summary;
  const conflicts=p.rows.filter(r=>r.status==='conflict').length;
  const rows=p.rows.map(r=>{
    const change=r.previous?r.previous+' → '+r.start+' – '+r.end:'';
    const details=r.status==='skipped'?'Festività esclusa':
      r.status==='conflict'?r.error||[r.conflict?.name||'Campo occupato',r.conflict?r.conflict.start+' – '+r.conflict.end:'',
        r.alternatives?.length?'Orari liberi '+r.alternatives.join(', '):''].filter(Boolean).join(' · '):
      [r.field,change,r.total!=null?h.eur(r.total):''].filter(Boolean).join(' · ');
    const icon=r.status==='conflict'?'info':r.status==='skipped'?'minus':'check';
    return `<div class="mg-change mg-${r.status==='conflict'?'conflict':r.status==='skipped'?'skip':'ok'}">
      ${h.icon(icon,18)} <b>${e(r.date.split('-').reverse().join('/'))}</b><span>${e(details)}</span></div>`;
  }).join('');
  return summary+(conflicts?`<p class="mg-conflict">Conflitti da risolvere · ${conflicts}. Modifica la richiesta e ripeti il controllo.</p>`:'')+
    `<div>${rows}</div>`+(p.confirm?`<form class="mg-stack" id="mg-apply">
      <label class="mg-check"><input type="checkbox" required>Ho controllato le date e gli orari di ${e(h.c.name)}</label>
      <button class="btn primary" type="submit">Conferma e salva · ${p.rows.filter(r=>r.status==='available').length} date</button>
    </form>`:'<p class="muted">Nessuna modifica effettuata.</p>');
}

export function bindAssistant(h){
  const root=document.querySelector('#mg-assistant');
  if(!root||!h.isStaff)return;
  const form=root.querySelector('#mg-request'),text=form.elements.text;
  const preview=root.querySelector('#mg-preview'),submit=form.querySelector('button[type=submit]');
  const center=h.c.id;
  const current=source=>root.isConnected&&center===h.c.id&&source===text.value.trim();
  text.oninput=()=>{preview.replaceChildren()};
  root.onclick=ev=>{
    const el=ev.target.closest('[data-mg]');
    if(!el)return;
    if(el.dataset.mg==='admin')return h.go('admin');
    if(el.dataset.mg==='sample'||el.dataset.mg==='clear'){
      text.value=el.querySelector('span')?.textContent||'';
      preview.replaceChildren();
      text.focus();text.scrollIntoView({block:'nearest'});
    }
  };
  form.onsubmit=async ev=>{
    ev.preventDefault();
    const source=text.value.trim();
    if(!source||submit.disabled||!current(source))return;
    submit.disabled=true;
    preview.textContent='Verifico i dati del centro…';
    try{
      const p=await h.run({type:'plan',text:source});
      if(!current(source))return;
      preview.innerHTML=mgRows(h,p);
      preview.scrollIntoView({block:'nearest'});
      const apply=preview.querySelector('#mg-apply');
      if(apply)apply.onsubmit=async event=>{
        event.preventDefault();
        if(!current(source)||!apply.isConnected)return;
        const commit=apply.querySelector('button');
        if(commit.disabled)return;
        commit.disabled=true;
        try{
          const saved=await h.run({type:'applyPlan',text:source,rows:p.rows,answer:p.answer});
          h.go('admin');
          h.toast('Date salvate · '+saved.count);
        }catch(error){preview.textContent=error.message}
      };
    }catch(error){if(current(source))preview.textContent=error.message}
    finally{submit.disabled=false}
  };
}
