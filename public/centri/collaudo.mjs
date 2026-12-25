import {renderAdmin, bindAdmin} from './admin.mjs';
import {icons} from './icons.mjs';

const pages = new Set(['calendar','closures','series','cash','reports']);
const navigation = new Set(['prev','next','today','day','view','range','zoom']);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const eur = cents => (Number(cents || 0)/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
const icon = (name,size=20) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[name] || icons.circle}</svg>`;
const lock = `<strong class="co-lock">${icon('shield',17)}Solo lettura</strong>`;
const warning = 'Le cifre senza incasso registrato non provano che il cliente debba ancora pagare.';
const italian = date => date.split('-').reverse().join('/');
const chronological = (a,b) => (a.originalStart || a.date+' '+a.start).localeCompare(b.originalStart || b.date+' '+b.start);

function period(b) {
  if (b.offGrid && b.originalStart && b.originalEnd) {
    const [from,start] = b.originalStart.split(' ');
    const [until,end] = b.originalEnd.split(' ');
    return `${italian(from)} · ${start} – ${from===until?'':italian(until)+' · '}${end}`;
  }
  return `${italian(b.date)} · ${b.start} – ${b.end}`;
}

function record(c,b) {
  const field = c.resources.find(r=>r.id===b.resourceId)?.name || 'Campo archiviato';
  const kind = b.status==='block'?'Blocco':b.status==='cancelled'?'Annullata':b.sport || 'Sport non indicato';
  return `<article class="co-record"><strong>${esc(period(b))}</strong>
    <p>${[field,kind,b.name].filter(Boolean).map(esc).join(' · ')}</p>
    ${b.status==='confirmed'?`<small>Valore ${eur(b.total)} · Incasso registrato ${eur(b.paid)}</small>`:''}</article>`;
}

export function reviewSummary(c,s) {
  const stamp = new Date(s.snapshot).toLocaleString('it-IT',{timeZone:'Europe/Rome',dateStyle:'long',timeStyle:'short'});
  const exceptions = c.bookings.filter(b=>b.offGrid===true).sort(chronological);
  const counts = [
    ['Prenotazioni',s.bookings,`${s.future} future`],
    ['Abbonamenti',s.series,`${s.futureSeries} con date future`],
    ['Clienti',s.customers,`${s.fields} campi`],
    ['Incassi registrati',eur(s.paidCents),'Intero archivio']
  ];
  return `<header class="co-bar adm"><div class="a-split">
    <span>${icon('calendar')}Campi Aperti · Collaudo</span>${lock}</div></header>
    <main class="co-main adm a-stack">
      <div class="co-head"><h1>${esc(c.name)}</h1>
      <p>Copia del calendario al ${esc(stamp)} (ora italiana)</p>
      <small>Le modifiche successive restano nel gestionale attuale. Qui puoi consultare i dati senza modificare prenotazioni o inviare avvisi.</small></div>
      <div class="a-metrics">${counts.map(([title,value,detail])=>`<div><small>${title}</small>
        <strong>${esc(value)}</strong><small>${esc(detail)}</small></div>`).join('')}</div>
      <div class="a-card co-summary"><div class="a-row">
        <span>Blocchi campo <b>${esc(s.blocks)}</b></span>
        <span>Sport non indicato <b>${esc(s.withoutSport)}</b></span>
        <span>Orari fuori griglia <b>${esc(s.legacyHours ?? exceptions.length)}</b></span>
      </div>
      ${exceptions.length?`<details><summary>Vedi gli orari originali fuori griglia</summary>
        <div class="co-exceptions">${exceptions.map(b=>record(c,b)).join('')}</div></details>`:''}
      <small>${warning}</small></div>
      <div class="co-panel"></div>
    </main>
    <dialog class="co-dialog ca-modal adm" aria-labelledby="co-title">
      <header class="a-split">${lock}<button type="button" class="a-btn">Chiudi</button></header>
      <section></section>
    </dialog>`;
}

// Keep only viewing controls in the detached template, before binding the regular admin panel.
export function pruneActions(fragment) {
  for (const option of fragment.querySelectorAll('[data-a-page] option')) {
    if (!pages.has(option.value)) option.remove();
  }
  for (const el of fragment.querySelectorAll('a,form,[draggable]')) {
    if (el.matches('a,form')) el.remove();
    else el.removeAttribute('draggable');
  }
  for (const el of fragment.querySelectorAll('button,[data-a]')) {
    const {a,id} = el.dataset;
    if (el.matches('.a-cell')) {
      const cell = document.createElement('div');
      cell.className = el.disabled?'a-cell co-closed':'a-cell';
      el.replaceWith(cell);
    } else if (a==='info' || a==='dates') {
      // The standard dialogs contain edit and payment forms. Use local details instead.
      el.removeAttribute('data-a');
      el.dataset.inspect = a;
    } else if (a==='nav' && pages.has(id)) {
      if (el.closest('.a-closed-banner')) el.textContent = 'Vedi chiusure';
    } else if (!navigation.has(a)) el.remove();
  }
  fragment.querySelectorAll('.a-row:empty').forEach(el=>el.remove());
}

function adaptPanel(panel,c) {
  const page = panel.querySelector('[data-a-page]').value;
  if (page==='calendar') {
    const foot = panel.querySelector('#a-office > p.a-sub');
    if (foot) foot.textContent = 'Orari italiani · Griglia 09:00 – 23:00. Seleziona un impegno per i dettagli.';
    const empty = panel.querySelector('.a-sheet') ? null : panel.querySelector('.a-blank');
    if (empty && empty.textContent.includes('Configura')) empty.textContent = 'Nessun campo attivo.';
  }
  if (page==='series') {
    const empty = panel.querySelector('.a-blank');
    if (empty) empty.textContent = 'Nessun abbonamento presente.';
  }
  if (page==='cash') {
    panel.querySelector('h3').textContent = 'Incassi importati';
    panel.querySelector('.a-metrics > div:last-child small').textContent = 'Totale';
  }
  for (const message of panel.querySelectorAll('.a-check-closed p')) {
    message.textContent = 'Questi impegni risultano ancora in agenda nel periodo di chiusura.';
  }
  const exceptions = new Map(c.bookings.filter(b=>b.offGrid).map(b=>[b.id,b]));
  for (const el of panel.querySelectorAll('[data-inspect="info"]')) {
    const b = exceptions.get(el.dataset.id);
    if (!b) continue;
    if (el.matches('.a-event')) {
      el.title = period(b);
      el.querySelector('span').textContent = 'Fuori griglia · Vedi orari';
    } else {
      const timing = el.closest('.a-line')?.querySelector('.a-time');
      if (timing) timing.textContent = period(b);
    }
  }
}

function showPanel(root,data) {
  const {center:c,u,today,time,now,summary} = data;
  root.innerHTML = reviewSummary(c,summary);
  const main = root.querySelector('.co-panel');
  const dialog = root.querySelector('dialog');
  dialog.querySelector('button').onclick = ()=>dialog.close();
  main.onclick = event => {
    const button = event.target.closest('[data-inspect]');
    if (!button) return;
    const {inspect,id} = button.dataset;
    const series = inspect==='dates';
    const rows = c.bookings.filter(b=>series?b.seriesId===id && b.status==='confirmed':b.id===id).sort(chronological);
    const title = series?'Date abbonamento':rows[0]?.status==='block'?'Blocco campo':'Prenotazione';
    dialog.querySelector('section').innerHTML = `<h2 id="co-title">${title}</h2>
      ${rows.map(b=>record(c,b)).join('') || '<p>Nessuna data attiva.</p>'}
      <small>${warning}</small>`;
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  // No action transport, writable modal, export or routing hooks on this host.
  const host = {c,u,today,time,ctx:{now},esc,eur,icon,isStaff:true,
    toast() {main.textContent = 'Visualizzazione non disponibile. Ricarica la pagina.'},
    render() {
      const template = document.createElement('template');
      template.innerHTML = renderAdmin(host);
      pruneActions(template.content);
      adaptPanel(template.content,c);
      main.replaceChildren(template.content);
      bindAdmin(host);
    }
  };
  host.render();
}

export function mountCollaudo(root) {
  let request;
  function clear() {
    request?.abort();
    root.replaceChildren();
    // Drop the reference to the snapshot kept by renderAdmin on navigation.
    renderAdmin({isStaff:false});
  }
  async function load() {
    clear();
    request = new AbortController();
    const {signal} = request;
    root.innerHTML = '<p class="co-loading" role="status">Collaudo in sola lettura · Verifica accesso…</p>';
    let restricted = false;
    try {
      const response = await fetch('/api/admin/collaudo',{method:'GET',credentials:'same-origin',cache:'no-store',signal});
      restricted = response.status===401 || response.status===403 || response.redirected;
      if (restricted || !response.ok) throw Error();
      const data = await response.json();
      if (signal.aborted) return;
      restricted = data?.u?.role!=='owner';
      if (restricted) throw Error();
      showPanel(root,data);
    } catch {
      if (signal.aborted) return;
      clear();
      root.innerHTML = `<main class="co-loading adm a-stack"><h1>Collaudo · Solo lettura</h1>
        <p role="alert">${restricted?'Accesso riservato al gestore. Verifica la sessione amministrativa.':'Impossibile caricare il riepilogo. Riprova tra poco.'}</p>
        <div><button type="button" class="a-btn">Riprova</button></div></main>`;
      root.querySelector('button').onclick = load;
    }
  }
  const restore = event => {if (event.persisted) load()};
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',restore);
  load();
  return () => {
    window.removeEventListener('pagehide',clear);
    window.removeEventListener('pageshow',restore);
    clear();
  };
}
