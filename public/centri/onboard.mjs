// Analisi locale e deterministica. I casi incerti richiedono un prezzo esplicito.
const sportsLexicon=[
  ['Calcetto','calcetto|futsal|calcio (?:a )?(?:5|cinque)|5v5'],
  ['Calcio a 7','calcio (?:a )?(?:7|sette)|7v7'],
  ['Calcio a 8','calcio (?:a )?(?:8|otto)|calciotto|8v8'],
  ['Calcio','calcio(?: a (?:11|undici))?|11v11'],
  ['Beach volley','beach ?volley(?:ball)?'],['Beach tennis','beach tennis'],
  ['Tennis tavolo','tennis tavolo|tennistavolo|ping[ -]?pong'],
  ['Tennis','tennis'],['Padel','padel|paddle'],['Pallavolo','pallavolo|volley(?:ball)?'],
  ['Basket','basket(?:ball)?|pallacanestro'],['Pickleball','pickleball'],
  ['Badminton','badminton|volano'],['Squash','squash'],['Pilates','pilates'],
  ['Yoga','yoga'],['Rugby','rugby'],['Pallamano','pallamano'],['Evento','event[oi]|fest[ae]'],
  ['Danza','danza'],['Fitness','fitness'],['Nuoto','nuoto'],['Bocce','bocce']
];
const optionLexicon=[
  ['heating','riscaldamento','Riscaldamento'],
  ['video','ripres[ae](?: video)?|video','Riprese video'],
  ['referee','arbitr[oi]|arbitraggio','Arbitro'],['pizza','pizz[ae]','Pizza'],
  ['drink','bibit[ae]|bevand[ae]|drink','Bibita'],['reward','premio(?: fedeltà)?|fedeltà','Premio ogni 10 punti']
];
function extractRates(value,lexicon){
  const text=String(value||'').slice(0,600).toLowerCase().replace(/\s+/g,' ');
  const keys=lexicon.map(([,pattern])=>'('+pattern+')').join('|');
  const tags=[...text.matchAll(new RegExp('\\b(?:'+keys+')\\b','g'))];
  if(!tags.length)return [];
  const labels=tags.map(m=>lexicon[m.slice(1).findIndex(Boolean)][0]);
  const raw=text.replace(new RegExp('\\b(?:'+keys+')\\b','g'),s=>' '.repeat(s.length));
  const amounts=[...raw.matchAll(/\b(?:gratis|gratuito|gratuita|\d+(?:[.,]\d+)*)\b/g)];
  const numberedCourt=/\b(?:camp[oi]|n\.?|numero|sala|campo n\.?)\s*\d|\b\d+\s*(?:camp[oi]|post[oi]|ore?|minuti?|m²|metri)\b/.test(raw);
  const uncertain=amounts.length!==tags.length || numberedCourt || /\b(?:weekend|sabato|domenica|ferial\w*|festiv\w*|sconto|promo|fasce?|dalle|fino|minuti?|min|person[ae]|giocator[ei]|ciascuno|ore|mensil[ei]|abbonamento|circa|oppure|per testa|a partire da|a partita|a turno|a lezione|sessione|a settimana)\b|-\s*\d|%/.test(raw);
  const reverse=amounts[0]?.index<tags[0].index;
  const ordered=amounts.every((a,i)=>reverse
    ?a.index<tags[i]?.index && a.index>(tags[i-1]?.index??-1)
    :a.index>tags[i]?.index && a.index<(tags[i+1]?.index??Infinity));
  const found=new Map();
  labels.forEach((key,i)=>{
    const amount=amounts[i];
    const price=amount?.[0].startsWith('grat')?0:/^\d{1,5}(?:[.,]\d{1,2})?$/.test(amount?.[0])?
      Math.round(Number(amount[0].replace(',','.'))*100):null;
    found.set(key,uncertain||found.has(key)||!ordered||price>1000000?null:price);
  });
  return [...found];
}
export function parseCourt(prompt){
  const text=String(prompt||'').slice(0,600).toLowerCase();
  const open=/\b(?:scopert[oa]|apert[oa]|outdoor|estern[oa]|non copert[oa])\b/.test(text);
  const closed=/\b(?:copert[oa]|indoor|intern[oa]|chius[oa])\b/.test(text.replace(/non copert[oa]/g,''));
  return {indoor:open===closed?null:closed,rates:extractRates(text,sportsLexicon).map(([sport,price])=>({sport,price}))};
}
export function parseServices(prompt){
  return Object.fromEntries(extractRates(prompt,optionLexicon));
}
const euros=n=>n==null?'':String(n/100);
const asCents=v=>v===''?null:Math.round(Number(v)*100);
const initialCourt=()=>({name:'',prompt:'',rates:[],indoor:null});
const weather=v=>`<option value="">Scegli</option><option value="yes" ${v===true?'selected':''}>Al coperto</option><option value="no" ${v===false?'selected':''}>All’aperto</option>`;
function profileScreen(d,e){
  return `<p class="muted">Dai un’identità al tuo centro. Potrai gestire più sedi con lo stesso account.</p>
    <label>Nome del centro<input name="name" required maxlength="70" value="${e(d.name)}" placeholder="Es. Centro sportivo Le Querce"></label>
    <div class="fields"><label>Comune<input name="city" required maxlength="70" value="${e(d.city)}"></label>
    <label>Quanti campi hai?<input type="number" min="1" max="80" step="1" required name="count" value="${d.fields.length}"></label></div>
    <label>Indirizzo<input name="address" maxlength="140" required placeholder="Via e numero civico" value="${e(d.address)}"></label>
    <label class="setup-color">Colore del portale<input type="color" name="color" value="${d.color}"></label>`;
}
function pricesScreen(d,e){
  return `<p class="muted">Descrivi ogni campo con sport e prezzo in euro per un’ora. Al prossimo passaggio puoi correggere ogni voce o inserirla a mano.</p>
    ${d.fields.map((field,i)=>`<section class="setup-block stack">
      <label>Campo ${i+1}<input required maxlength="70" name="field${i}" placeholder="Es. Tendone" value="${e(field.name)}"></label>
      <label>Sport, tariffe orarie e copertura<textarea rows="2" name="prompt${i}" maxlength="600" placeholder="Al coperto, calcetto 55 €/ora e tennis 20 €/ora">${e(field.prompt)}</textarea></label>
      ${i?`<button type="button" class="link" data-copy="${i}">Usa la descrizione del campo precedente</button>`:''}</section>`).join('')}
    <label>Servizi e premi facoltativi<textarea name="servicesPrompt" maxlength="600" rows="2" placeholder="Riscaldamento 5 €, video 30 €, arbitro 25 €, pizza 8 €, bibita 3 €, premio 5 €">${e(d.servicesPrompt)}</textarea></label>`;
}
function reviewScreen(h,d){
  const e=h.esc;
  return `<div class="setup-preview" style="--setup-color:${d.color}"><b>${e(d.name)}</b><span>${e(d.city)} · ${e(d.address)}</span></div>
  <p class="muted">Controlla le tariffe orarie. Se il testo è ambiguo, completa le caselle vuote. Puoi aggiungere anche sport personalizzati.</p>
  <datalist id="setup-sports">${sportsLexicon.map(([name])=>`<option value="${e(name)}"></option>`).join('')}</datalist>
  ${d.fields.map((f,i)=>`<section class="setup-block stack">
    <div class="fields"><h3>${e(f.name)}</h3><select required name="indoor${i}" aria-label="Copertura campo ${i+1}">${weather(f.indoor)}</select></div>
    ${f.prompt?`<small>${e(f.prompt)}</small>`:''}
    ${f.rates.map((r,j)=>`<div class="setup-rate">
      <label>Sport<input name="sport${i}_${j}" required list="setup-sports" placeholder="Es. Tennis" maxlength="35" value="${e(r.sport)}"></label>
      <label>€/ora<input type="number" min="0" max="10000" required name="price${i}_${j}" step="0.01" value="${euros(r.price)}" placeholder="€"></label>
      <button type="button" class="square" data-delete="${i},${j}" aria-label="Rimuovi sport" ${f.rates.length===1?'disabled':''}>${h.icon('trash',16)}</button>
    </div>`).join('')}
    <button class="link" type="button" data-add-sport="${i}" ${f.rates.length>=30?'disabled':''}>${h.icon('plus',16)} Aggiungi sport</button></section>`).join('')}
    <h3>Servizi extra e premi</h3><small>Importi in euro per servizio o unità. Imposta 0 per disattivare una voce.</small>
    ${d.servicesPrompt?`<small>${e(d.servicesPrompt)}</small>`:''}
    <div class="fields">${optionLexicon.map(([k,,name])=>`<label>${name}<input type="number" name="${k}" required min="0" max="10000" step="0.01" value="${euros(d.services[k])}"></label>`).join('')}</div>
    ${h.demo?'<small>In modalità prova il centro resta privato.</small>':h.office?`<label class="tick"><input name="listed" type="checkbox" ${d.listed?'checked':''}> Abilita le proposte a BGT</label><small>La sede e il calendario restano privati. Ogni annuncio richiede conferma su BGT.</small>`:`<label class="tick"><input name="listed" type="checkbox" ${d.listed?'checked':''}> ${h.rete?"Mostra nel catalogo di prova dopo l’approvazione":"Pubblica subito e accetta prenotazioni"}</label>
    <small>${h.rete?"La direzione riceverà la richiesta. ":""}Lascia la casella vuota per iniziare in privato. Potrai pubblicare il centro dalle impostazioni.</small>`}`;
}
function collect(d,step,form){
  const values=Object.fromEntries(new FormData(form));
  if(step===0){
    Object.assign(d,{name:values.name.trim(),city:values.city.trim(),address:values.address.trim(),color:values.color});
    d.fields=Array.from({length:Number(values.count)},(_,i)=>d.fields[i]||initialCourt());
  }
  if(step===1){
    d.fields.forEach((f,i)=>{
      f.name=values['field'+i].trim();
      const prompt=values['prompt'+i].trim();
      if(f.prompt!==prompt || !f.rates.length){
        Object.assign(f,parseCourt(prompt),{prompt});
        if(!f.rates.length)f.rates.push({sport:'',price:null});
      }
    });
    if(d.servicesPrompt!==values.servicesPrompt){
      d.servicesPrompt=values.servicesPrompt;
      d.services=Object.fromEntries(optionLexicon.map(([k])=>[k,0]));
      Object.assign(d.services,parseServices(d.servicesPrompt));
    }
  }
  if(step===2){
    d.fields.forEach((f,i)=>{
      const w=values['indoor'+i];
      f.indoor=w===''?null:w==='yes';
      f.rates.forEach((r,j)=>{
        r.sport=values['sport'+i+'_'+j].trim();
        r.price=asCents(values['price'+i+'_'+j]);
      });
    });
    optionLexicon.forEach(([k])=>{d.services[k]=asCents(values[k])});
    d.listed=!!values.listed;
  }
}
export function onboard(h,onCreate){
  const d={name:'',city:'',address:'',color:'#0962ea',fields:[initialCourt()],servicesPrompt:'',
    services:Object.fromEntries(optionLexicon.map(([key])=>[key,0])),listed:false};
  const titles=['Il tuo centro','Campi e tariffe','Verifica il portale'];
  function show(step,position=0){
    const content=step===0?profileScreen(d,h.esc):step===1?pricesScreen(d,h.esc):reviewScreen(h,d);
    const form=h.modal(titles[step],`<div class="setup stack">
      <div class="setup-steps" aria-label="Passaggio ${step+1} di 3">${titles.map((_,i)=>`<span class="${i<=step?'done':''}"></span>`).join('')}<b>${step+1} / 3</b></div>
      ${content}
      <div class="setup-actions">
        ${step?`<button type="button" class="btn" data-prev>Indietro</button>`:''}
        <button type="submit" class="btn primary">${['Continua','Genera anteprima','Crea portale'][step]} ${h.icon(step===2?'check':'arrow',18)}</button>
      </div></div>`,async(_data,current)=>{
        collect(d,step,current);
        if(step===0&&(!d.name||!d.city||!d.address))throw new Error('Completa i dati del centro');
        if(step===1){
          const names=d.fields.map(f=>f.name.toLowerCase());
          if(names.includes('')||new Set(names).size!==names.length)throw new Error('Scegli un nome diverso per ogni campo');
        }
        if(step<2){show(step+1);return false}
        const {name,city,address,...portal}=d;
        return await onCreate({name,city,address,portal});
      });
    const dialog=form.closest('dialog');
    dialog.scrollTop=position;
    const prev=form.querySelector('[data-prev]');
    if(prev) prev.onclick=()=>{collect(d,step,form);show(step-1)};
    for(const button of form.querySelectorAll('[data-copy]'))button.onclick=()=>{
      const i=Number(button.dataset.copy);
      form.elements.namedItem('prompt'+i).value=form.elements.namedItem('prompt'+(i-1)).value;
    };
    for(const button of form.querySelectorAll('[data-add-sport],[data-delete]'))button.onclick=()=>{
      collect(d,step,form);
      const [i,j]=(button.dataset.delete||button.dataset.addSport).split(',').map(Number);
      if(j===undefined)d.fields[i].rates.push({sport:'',price:null});
      else d.fields[i].rates.splice(j,1);
      const next=show(step,dialog.scrollTop);
      if(j===undefined)next.elements.namedItem('sport'+i+'_'+(d.fields[i].rates.length-1)).focus();
    };
    return form;
  }
  return show(0);
}
