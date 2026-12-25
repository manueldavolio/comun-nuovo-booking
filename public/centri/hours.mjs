const boardUrl='https://www.bergamotornei.org/spazi-liberi';
const bookingUrl='https://prenotazionicomunnuovo.vercel.app/prenota';
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome'}).format(new Date());
export function renderHours(h){
  return `<section class="card stack nt-hours" aria-label="Orari reali di Comun Nuovo">
    <div class="spread">
      <div><h2>Comun Nuovo · Orari reali</h2><small>Fascia BGT 09:00–23:00 · Turni da 60 minuti · Ora italiana</small></div>
      <a class="link" href="${boardUrl}" target="_blank" rel="noopener noreferrer">Apri su BGT ${h.icon('external',16)}</a>
    </div>
    <div class="nt-hours-filters">
      <label>Campo<select id="nt-field"><option value="palazzetto">Palazzetto</option><option value="tendone">Sintetico / Tendone</option></select></label>
      <label>Data<input id="nt-date" type="date" min="${h.today}" value="${h.today}"></label>
      <button class="btn" type="button" id="nt-refresh">${h.icon('refresh',17)} Aggiorna</button>
    </div>
    <div class="stack" id="nt-available" role="status" aria-live="polite">Controllo gli orari…</div>
    <div class="spread"><small>Scegli e conferma il turno sul sito del centro.</small>
      <a href="${bookingUrl}" class="btn primary" target="_blank" rel="noopener noreferrer">Prenota sul sito del centro ${h.icon('external',16)}</a>
    </div>
  </section>`;
}
let stop;
export function bindHours(h){
  stop?.();
  const box=document.querySelector('.nt-hours');
  if(!box)return;
  const field=box.querySelector('#nt-field'),day=box.querySelector('#nt-date');
  const results=box.querySelector('#nt-available'),btn=box.querySelector('#nt-refresh');
  let seq=0,timer,expanded=false;
  results.addEventListener?.('toggle',event=>{if(event.target.tagName==='DETAILS')expanded=event.target.open},true);
  const refresh=async()=>{
    clearTimeout(timer);
    const id=++seq;
    if(!box.isConnected){stop?.();return}
    const date=day.value,court=field.value;
    day.min=today();
    btn.disabled=false;
    if(!date||!day.checkValidity()){results.textContent='Scegli una data da oggi in poi.';return}
    if(document.hidden){results.textContent='Controllo gli orari…';return}
    btn.disabled=true;
    results.textContent='Controllo gli orari…';
    try{
      const data=await h.network({type:'bgt.hours',field:court,date});
      if(seq!==id||!box.isConnected)return;
      if(data.date!==date||data.field!==court||!Array.isArray(data.slots))throw Error();
      const last=data.slots.filter(t=>t>='17:00');
      const earlier=data.slots.filter(t=>t<'17:00');
      const grid=list=>'<div class="nt-times">'+list.map(t=>'<time>'+h.esc(t)+'</time>').join('')+'</div>';
      results.innerHTML='<small>'+h.esc(h.date(date))+' · Verifica delle '+h.esc(data.checked)+'</small>'+
        (!data.slots.length?'<p>Nessun turno libero nella fascia BGT.</p>':
        (last.length?grid(last):'<p>Nessun turno libero dalle 17 in poi.</p>')+
        (earlier.length?'<details'+(!last.length||expanded?' open':'')+'><summary>Prima delle 17 ('+earlier.length+')</summary>'+grid(earlier)+'</details>':''));
    }catch{
      if(seq===id&&box.isConnected)results.textContent='Orari non verificabili. Riprova o controlla su BGT.';
    }finally{
      if(seq===id&&box.isConnected){btn.disabled=false;timer=setTimeout(refresh,60000)}
    }
  };
  day.onchange=field.onchange=btn.onclick=refresh;
  day.oninput=()=>{seq++;clearTimeout(timer);btn.disabled=false;results.textContent='Conferma la data o premi Aggiorna.'};
  document.addEventListener('visibilitychange',refresh);
  stop=()=>{seq++;clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);stop=undefined};
  void refresh();
}
export function stopHours(){stop?.()}
