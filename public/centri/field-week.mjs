import {normalizeSchedule,normalizeFieldWeek,fieldWindows} from './schedule.mjs';

const days=['Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato','Domenica'];
const clocks=Array.from({length:49},(_,i)=>String(i>>1).padStart(2,'0')+(i%2?':30':':00'));
const hours=windows=>windows.map(w=>w.start+'–'+w.end).join(' · ')||'Chiuso';
const options=(value,end)=>clocks.slice(end?1:0,end?49:48)
  .map(t=>'<option'+(value===t?' selected':'')+'>'+t+'</option>').join('');

export function editFieldWeek(h,r){
  const venue=h.c,opening=normalizeSchedule(venue.schedule),esc=h.esc;
  const band=({start,end,rates={}})=>`<div class="a-band a-stack">
    <div class="a-pair">
      <label>Dalle<select data-from>${options(start,false)}</select></label>
      <label>Alle<select data-to>${options(end,true)}</select></label>
    </div>
    <div class="a-week-rates">${r.sports.map(s=>`<label>${esc(s)} · €/h
      <input type="number" step="0.01" min="0" max="10000" inputmode="decimal" data-rate
        placeholder="${(r.rates[s]/100).toFixed(2)}" value="${Object.hasOwn(rates,s)?(rates[s]/100).toFixed(2):''}"></label>`).join('')}</div>
    <div class="a-split"><button type="button" class="a-btn a-slim" data-split>Dividi fascia</button>
    <button type="button" class="a-btn a-slim a-danger" data-delete>Rimuovi</button></div></div>`;
  const form=h.modal('Orari e tariffe · '+r.name,`<div class="adm a-form a-stack a-week">
    <p>Il campo segue gli orari del centro. Se personalizzi un giorno, è aperto solo nelle fasce indicate e sempre entro gli orari del centro.</p>
    <small>Lascia il prezzo vuoto per usare la tariffa base. A cavallo di due fasce paghi in proporzione ai minuti. Le prenotazioni già registrate conservano il prezzo.</small>
    ${days.map((day,i)=>`<details data-weekday><summary>${day}<small></small></summary>
      <div class="a-stack">
        <label>Orari del centro · ${hours(opening[i])}
          <select data-mode><option value="inherit">Segui il centro</option><option value="closed">Campo chiuso</option><option value="custom">Fasce personalizzate</option></select>
        </label>
        <div data-custom class="a-stack"><div class="a-stack" data-list></div>
          <button type="button" class="a-btn a-slim" data-add>Aggiungi fascia</button>
        </div>
      </div>
    </details>`).join('')}
    <button type="submit" class="a-btn a-cta">Salva orari e tariffe</button></div>`,async()=>{
    if(h.c!==venue)throw Error('I dati del centro sono cambiati. Riapri le fasce del campo.');
    const weekly=normalizeFieldWeek(readers.map(read=>read()),r.sports);
    await h.run({type:'settings',resources:venue.resources.map(x=>x.id===r.id?{...x,weekly}:x),settings:venue.settings});
  });
  const readers=Array.from(form.querySelectorAll('[data-weekday]'),(day,i)=>{
    const mode=day.querySelector('[data-mode]'),list=day.querySelector('[data-list]'),add=day.querySelector('[data-add]');
    const saved=r.weekly?.[i];
    mode.value=saved==null?'inherit':saved.length?'custom':'closed';
    const readBand=row=>({
      start:row.querySelector('[data-from]').value,end:row.querySelector('[data-to]').value,
      rates:Object.fromEntries(Array.from(row.querySelectorAll('[data-rate]'),(node,j)=>[r.sports[j],node.value])
        .filter(([,v])=>v!=='').map(([sport,v])=>[sport,Math.round(Number(v)*100)]))
    });
    const read=()=>mode.value==='inherit'?null:mode.value==='closed'?[]:Array.from(list.children,readBand);
    const refresh=()=>{
      const custom=mode.value==='custom';
      day.querySelector('[data-custom]').hidden=!custom;
      if(custom&&!list.children.length)list.innerHTML=(saved?.length?saved:opening[i].length?opening[i]:[{start:'09:00',end:'23:00'}]).map(band).join('');
      list.querySelectorAll('input,select').forEach(node=>node.disabled=!custom);
      const full=list.children.length>=12;
      add.disabled=full;
      for(const row of list.children){
        const {start,end}=readBand(row);
        row.querySelector('[data-split]').disabled=full||clocks.indexOf(end)-clocks.indexOf(start)<2;
      }
      const summary=day.querySelector('summary small');
      try{
        const normalized=normalizeFieldWeek(days.map((_,j)=>j===i?read():null),r.sports);
        summary.textContent=(custom?'Fasce · ':'')+hours(fieldWindows(opening[i],normalized?.[i]));
      }catch(err){summary.textContent=err.message}
    };
    day.oninput=refresh;
    day.onclick=e=>{
      const button=e.target.closest('button');
      if(!button||button.disabled)return;
      const row=button.closest('.a-band');
      if(button===add){
        const start=list.lastElementChild.querySelector('[data-to]').value;
        const pos=Math.min(46,clocks.indexOf(start));
        list.insertAdjacentHTML('beforeend',band({start:clocks[pos],end:clocks[pos+2]}));
      }else if(button.hasAttribute('data-delete')){
        row.remove();
        if(!list.children.length)mode.value='closed';
      }else if(button.hasAttribute('data-split')){
        const value=readBand(row),mid=clocks[(clocks.indexOf(value.start)+clocks.indexOf(value.end))>>1];
        row.querySelector('[data-to]').value=mid;
        row.insertAdjacentHTML('afterend',band({...value,start:mid}));
      }
      refresh();
    };
    refresh();
    return read;
  });
  return form;
}
