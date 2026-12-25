import {slots,quote} from './quotes.mjs';
import {gameButton,bindGameButton} from './games.mjs';
const closure=(c,d)=>c.closures?.find(r=>r.from<=d&&d<=r.until);
function closedDay(h,r){
  let next=plus(r.until,1);
  while(closure(h.c,next))next=plus(closure(h.c,next).until,1);
  return `<div class="stack gm-closed" role="status">
    <strong>${h.icon('moon',18)} Centro chiuso fino a ${h.esc(h.date(plus(next,-1)))} compreso</strong>
    <p>${h.esc(r.reason)}</p>
    <button class="btn primary" id="after-closure" data-resume="${next}">Vedi gli orari di ${h.esc(h.date(next))}</button>
  </div>`;
}
let day='',sport='',minutes=60,chosen=null,offset=0,expanded=new Set(),period='evening',past=false;
let portalBooking=false,preview=false;
const plus=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const offsetFor=(h,d)=>Math.max(0,Math.floor((Date.parse(d)-Date.parse(h.today))/86400000)-2);
const fmt=(date,opts)=>new Date(date+'T12:00Z').toLocaleDateString('it-IT',{...opts,timeZone:'UTC'});
const cap=v=>v.charAt(0).toUpperCase()+v.slice(1);
const time=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const end=(start,dur=minutes)=>time(+start.slice(0,2)*60+ +start.slice(-2)+dur);
const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const field=(h,id)=>h.c.resources.find(r=>r.id===id&&r.public!==false);
const durations=c=>[60,90,120,150,180,240,300,360,420,480,540,600].filter(n=>!Array.isArray(c.publicMinutes)||c.publicMinutes.includes(n));
const label={heating:"Riscaldamento",video:"Riprese BGT",referee:"Arbitro",pizza:"Pizze",drink:"Bevande"};
const ico={heating:"flame",video:"video",referee:"flag",pizza:"pizza",drink:"coffee"};
const activeSports=c=>[...new Set(c.resources.filter(r=>r.active&&r.public!==false).flatMap(r=>r.sports))];
function ticket(h,b){
  return `<div class="summary-top"><b>${h.esc(field(h,b.resourceId)?.name)} · ${h.esc(b.sport)}</b><span>${cap(h.date(b.date))} · ${b.start}–${b.end}</span></div>`;
}
export function resetBooking(){day=sport='';minutes=60;offset=0;chosen=null;expanded.clear();period="evening";past=false;portalBooking=preview=false}
function reset(){chosen=null;expanded.clear()}
function getSlots(h,r){return slots(h.c,h.player,{resourceId:r.id,date:day,minutes},h.ctx)}
function pick(h,r,start){const a={resourceId:r.id,sport,date:day,start,end:end(start)};return {...a,...quote(h.c,h.player,a,h.ctx)}}
// Only consume the entry link once. Subsequent refreshes use the player's current selection.
export function openPortalLink(h,params,root){
  if(!h.single&&!h.rete||h.staff||params.get('da')!=='portale'||params.get('vista')!==h.tab||
      params.has('paid')||params.has('quota'))return;
  const one=key=>params.getAll(key).length===1?params.get(key):null;
  if(h.tab==='games'&&params.has('partita')){
    const id=one('partita');
    const game=h.c.games?.find(g=>g.id===id&&!g.paused&&!g.closed&&g.remaining>0&&g.date+g.start>h.today+h.time);
    const card=game&&[...root.querySelectorAll('article[data-game-id]')].find(el=>el.dataset.gameId===id);
    if(card)card.scrollIntoView({block:'center'});
    else h.toast('Questa partita non ha più posti disponibili. Controlla le altre partite aperte.');
    return;
  }
  if(h.tab!=='book')return;
  preview=params.getAll('provaOrario').includes('1');
  if(!['campo','sport','data','ora','durata'].some(key=>params.has(key))){
    if(preview)h.render();
    return;
  }
  const r=field(h,one('campo')),s=one('sport'),d=one('data'),start=one('ora');
  const duration=durations(h.c).find(n=>String(n)===one('durata'));
  // Match the catalogue's 365-day window and reject dates normalised by Date.parse.
  if(!r?.active||!r.sports.includes(s)||!duration||!/^\d{4}-\d{2}-\d{2}$/.test(d)||
     d<h.today||d>plus(h.today,365)||!Number.isFinite(Date.parse(d))||plus(d,0)!==d||
     !/^(?:09|1\d|2[0-2]):(?:00|30)$/.test(start)||end(start,duration)>'23:00'){
    if(preview)h.render();
    h.toast('La selezione del portale non è disponibile. Scegli un campo e un orario.');
    return;
  }
  day=d;offset=offsetFor(h,d);sport=s;minutes=duration;portalBooking=true;
  reset();expanded.add(r.id);
  // renderBook checks current slots and recalculates the entire quote before displaying it.
  chosen={resourceId:r.id,start};
  h.render();
  if(!chosen)h.toast('Questo orario non è più disponibile. Scegli un altro orario o giorno.');
  root.querySelector(chosen?'.recap':'.gm-closed, .available')?.scrollIntoView({block:'center'});
}
function monthPanel(h){
  const first=plus(h.today,offset);
  const title=cap(fmt(day,{month:'long',year:'numeric'}));
  return `<div class="date-line"><label class="month-title">${h.icon('calendar')}${title}${h.icon('chevronDown',16)}<input type="date" aria-label="Scegli una data" id="ca-date" min="${h.today}" value="${day}"></label>
    <div class="row"><button id="to-today" class="link">Oggi</button>
    <button class="square" id="week-before" aria-label="Giorni precedenti" ${!offset?'disabled':''}>${h.icon("chevronLeft",19)}</button>
    <button class="square" id="week-after" aria-label="Giorni successivi">${h.icon("chevronRight",19)}</button></div></div>
    <div class="days">${range(7,i=>{
      const d=plus(first,i);
      return `<button data-day="${d}" aria-pressed="${day===d}"><span>${cap(fmt(d,{weekday:"short"}))}</span>${+d.slice(-2)}</button>`;
    }).join("")}</div>`;
}
function places(h,r){
  const {esc,icon,eur}=h;
  const all=getSlots(h,r),evening=all.filter(t=>t>="17:00"),starts=period==="evening"&&evening.length?evening:all;
  const visible=expanded.has(r.id)?all:starts.slice(0,6);
  const list=visible.map(t=>pick(h,r,t));
  const price=chosen?.resourceId===r.id?chosen:list[0];
  const standard=Math.round(r.rates[sport]*minutes/60);
  return `<div class="venue-times">
    <div class="place-head"><div class="place-kind">${icon(r.indoor?'home':'court',21)}</div>
    <div class="place-name"><h3>${esc(r.name)}</h3><span>${r.indoor?'Al coperto':'All’aperto'} · ${minutes} min</span></div>
    <strong>${price?.discount?`<s>${eur(standard)}</s> ${eur(price.total)}`:eur(standard)}</strong></div>
    ${all.length?`<div class="time-picks">${list.map(a=>`<button data-pick="${a.start}" data-field="${esc(r.id)}" aria-pressed="${chosen?.resourceId===r.id&&chosen.start===a.start}">${a.start}${a.discount?`<small>${icon('bolt',13)} ${eur(a.total)}</small>`:""}</button>`).join("")}</div>`:'<p class="muted">Nessun orario libero per questa durata.</p>'}
    <div class="spread">${all.length>visible.length||expanded.has(r.id)?`<button class="link" data-expand="${esc(r.id)}">${expanded.has(r.id)?"Mostra meno":"Tutti gli orari ("+all.length+")"}${icon("chevronDown",15)}</button>`:'<span></span>'}
    <button class="link subtle" data-wait="${esc(r.id)}">${icon("bellPlus",16)} Avvisami</button></div>
  </div>`;
}
function recap(h){
  const {esc,eur,icon,c}=h;
  return `<aside class="recap stack">
    <div class="card stack${portalBooking&&chosen?'':' booking-box'}"><h2>${preview?'Anteprima della prenotazione':'La tua prenotazione'}</h2>
      <div class="recap-info">
      <div>${icon('pin')}<span>${esc(c.name)}<small>${esc(c.address)} · ${esc(c.city)}</small></span></div>
      <div>${icon('calendar')}${cap(h.date(day))}</div>
      <div>${icon('clock')}${chosen?chosen.start+' – '+chosen.end+' · ':''}${minutes} min</div>
      <div>${icon('ball')}${esc(sport)}${chosen?' · '+esc(field(h,chosen.resourceId).name):''}</div></div>
    ${chosen?.discount?`<span class="deal">${icon('bolt',16)} Offerta last minute · risparmi ${eur(chosen.discount)}</span>`:""}
    <div class="recap-total spread"><span>Totale campo</span><strong>${chosen?eur(chosen.total):'—'}</strong></div>
    <button id="continue" class="btn primary large" ${!chosen?"disabled":""}>${chosen?(preview?"Concludi la prova":"Prenota · "+eur(chosen.total)):"Seleziona un orario"}</button>
    ${preview?'<a class="link repeat" href="/gioca">Torna al portale</a>':''}
    <button class="link repeat" id="recurring">${icon('repeat',18)} Richiedi un campo fisso</button>
    </div>
    ${c.settings.reward?`<div class="card loyalty"><div class="spread"><b>${icon('gift',20)} Punti fedeltà</b><strong>${c.points[h.u.id]||0}</strong></div><p>Ogni 10 punti hai ${eur(c.settings.reward)} di sconto su una prenotazione.</p></div>`:''}
    </aside>`;
}
export function renderBook(h){
  const {esc,c,icon,eur}=h;
  const allowed=durations(c),sports=allowed.length?activeSports(c):[];
  if(!allowed.includes(minutes)){minutes=allowed[0]||60;reset()}
  if(!day||day<h.today){day=h.time>='22:00'?plus(h.today,1):h.today;offset=0;reset()}
  if(!sports.includes(sport)){sport=sports[0];reset()}
  const shut=closure(c,day);
  const courts=c.resources.filter(r=>r.active&&r.public!==false&&r.sports.includes(sport));
  if(chosen){
    const r=courts.find(r=>r.id===chosen.resourceId);
    chosen=r&&getSlots(h,r).includes(chosen.start)?pick(h,r,chosen.start):null;
  }
  return `<section class="hero"><div>
    <button id="where" class="location">${icon('pin',17)} ${esc(c.city)} ${icon('chevronDown',16)}</button>
    <h1>Prenota un campo</h1>
    <p>${esc(c.name)} <span>·</span> ${esc(c.address)}</p>
    </div></section>
    ${h.launchpad?.(h)||""}
    ${preview?'<p class="summary-top" role="status">Anteprima · Nessun campo verrà prenotato.</p>':''}
    ${h.demo&&c.id==='comun-'+h.u.id?`<aside class="nt-trial spread"><span><strong>Calendario di prova</strong> · Le prenotazioni qui sono simulate.</span><button class="link" data-nav="realHours">${icon('calendar',17)} Orari reali di Comun Nuovo</button></aside>`:""}
    ${!sports.length?`<div class="card stack empty"><h2>Nessun campo disponibile</h2><p>${h.isStaff?"Configura il primo campo in Gestione › Campi e tariffe.":"Prova in un altro centro."}</p><button class="btn primary" id="empty">${h.isStaff?'Gestisci i campi':'Cambia centro'}</button></div>`:`
    <div class="ca-columns"><section class="card booking-panel">
      <div class="sport-tabs">${sports.map(s=>`<button data-sport="${esc(s)}" aria-pressed="${sport===s}">${icon(({Calcetto:"ball",Tennis:"tennis",Pilates:"heart",Pickleball:"court",Padel:"court",Evento:"calendar"})[s]||'trophy',22)}${esc(s)}</button>`).join("")}</div>
      ${monthPanel(h)}
      ${h.centers.length>1?'<button class="link ca-compare" id="compare-centers">'+icon('search',17)+' Confronta i centri</button>':''}
      ${shut?closedDay(h,shut):`<div class="spread available"><h2>Orari disponibili</h2>
       <label class="duration">${icon('clock',18)}<select id="duration" aria-label="Durata">${allowed.map(n=>`<option value="${n}" ${minutes===n?'selected':''}>${n} min</option>`).join("")}</select></label>
      </div>
      ${courts.map(r=>places(h,r)).join("")}`}
    </section>
    ${shut?`<aside class="card stack gm-alt"><h2>Vuoi giocare?</h2><p>Scopri quali partite cercano giocatori o confronta gli orari degli altri centri.</p><button class="btn" data-nav="games">${icon("users",18)} Partite aperte</button>${h.centers.length>1?'<button class="link" data-nav="choose">Cambia centro</button>':''}</aside>`:recap(h)}</div>
    ${chosen?`<div class="mobile-confirm"><span><strong>${esc(field(h,chosen.resourceId).name)}</strong><small>${chosen.start}–${chosen.end}</small></span><button class="btn primary" id="mobile-continue">${preview?"Fine prova":"Prenota"} · ${eur(chosen.total)}</button></div>`:""}`}`;
}
function setDay(h,d,scroll=false){
  if(!d||d<h.today)return;
  day=d;reset();
  if(scroll)offset=offsetFor(h,d);
  h.render();
}
export function bindBook(h){
  const on=(sel,fn)=>document.querySelectorAll(sel).forEach(b=>b.onclick=()=>fn(b.dataset));
  on('#after-closure',v=>setDay(h,v.resume,true));
  on('#where',h.choose);on('#empty',()=>h.isStaff?h.go("admin"):h.choose());
  on('[data-sport]',v=>{sport=v.sport;reset();h.render()});
  on('[data-day]',v=>setDay(h,v.day));
  on('#to-today',()=>setDay(h,h.today,true));
  on('#week-before',()=>{offset=Math.max(0,offset-7);setDay(h,plus(h.today,offset))});
  on('#compare-centers',()=>compareCenters(h));
  on('#week-after',()=>{offset+=7;setDay(h,plus(h.today,offset))});
  const date=document.querySelector('#ca-date'),duration=document.querySelector('#duration');
  if(date)date.onchange=()=>setDay(h,date.value,true);
  if(duration)duration.onchange=()=>{minutes=+duration.value;reset();h.render()};
  on('[data-expand]',v=>{if(expanded.has(v.expand))expanded.delete(v.expand);else expanded.add(v.expand);h.render()});
  on('[data-pick]',v=>{chosen=pick(h,field(h,v.field),v.pick);h.render()});
  on('[data-wait]',v=>joinWait(h,field(h,v.wait)));
  on('#continue,#mobile-continue',()=>checkout(h,chosen));
  on('#recurring',()=>{if(!chosen)return h.toast("Seleziona il primo giorno e l’orario del tuo abbonamento.");checkout(h,chosen,true)});
}
function contact(h,singleBooking=false){
  return `${singleBooking&&h.single?'<label>Email per la conferma<input name="customerEmail" type="email" autocomplete="email" maxlength="254" required placeholder="nome@esempio.it"></label>':''}<label>Telefono<input name="phone" type="tel" autocomplete="tel" required placeholder="Il tuo numero" maxlength="30"></label>
    ${h.whatsapp&&(!h.single||singleBooking)?'<label class="tick"><input name="whatsapp" type="checkbox">'+(h.single?'Ricevi la conferma via WhatsApp':'Conferme e promemoria via WhatsApp')+'</label>':'<small>Riceverai gli avvisi nella sezione con la campanella.</small>'}`;
}
function joinWait(h,r){
  if(!h.u.id)return h.login();
  const free=getSlots(h,r);
  const options=range(28,i=>time(540+30*i)).filter(t=>!free.includes(t)&&end(t)<="23:00"&&day+t>h.today+h.time);
  if(!options.length)return h.toast("Nessuna fascia occupata da monitorare in questa giornata.");
  h.modal("Avvisami se si libera",`<b>${h.esc(r.name)} · ${cap(h.date(day))}</b><label>Fascia oraria<select name="start">${options.map(t=>`<option value="${t}">${t} – ${end(t)}</option>`).join('')}</select></label>${contact(h)}<p>Quando si libera il campo hai 10 minuti per confermare.</p><button class="btn primary">Entra nella lista di attesa</button>`,async data=>{
    await h.run({type:'wait',date:day,resourceId:r.id,sport,start:data.start,end:end(data.start),phone:data.phone,whatsapp:!!data.whatsapp,asPlayer:true});
    h.go('mine');
  });
}
export function bookOffer(h,i){
  if(!h.u.id)return h.login();
  const r=field(h,i.resourceId);
  if(!r?.active||!i.available)return h.toast("Questa proposta non è disponibile.");
  const min=s=>+s.slice(0,2)*60+ +s.slice(-2);
  const duration=min(i.end)-min(i.start);
  if(!durations(h.c).includes(duration))return h.toast("Durata non disponibile online.");
  day=i.date;minutes=duration;sport=i.sport;period='all';
  offset=7*Math.floor((Date.parse(day)-Date.parse(h.today))/604800000);
  reset();expanded.add(r.id);
  if(!getSlots(h,r).includes(i.start))return h.toast("Questo orario è già occupato.");
  chosen=pick(h,r,i.start);
  h.go("book");checkout(h,chosen);
}
function checkout(h,selected,series=false){
  if(!selected)return;
  if(preview){
    h.modal('Anteprima della prenotazione',`<p>Nessun campo è stato prenotato. Per prenotare davvero, apri il sito del centro e seleziona di nuovo campo, giorno e orario.</p>
      <a class="btn primary" href="https://prenotazionicomunnuovo.vercel.app/centri/apri?vista=book">Vai alle prenotazioni di Comun Nuovo</a>`);
    return;
  }
  if(!h.u.id)return h.login();
  const {c,icon,eur,esc}=h;
  const {resourceId,start,end:finish,sport:s,date}=selected;
  const base={asPlayer:true,resourceId,start,end:finish,sport:s,date};
  const form=h.modal(series?"Richiedi l’abbonamento":"Completa la prenotazione",`
    ${ticket(h,base)}
    ${series?`<div class="fields"><label>Frequenza<select name="interval"><option value="7">Ogni settimana</option><option value="14">Ogni due settimane</option></select></label><label>Fino al<input name="until" type="date" min="${plus(date,7)}" max="${plus(date,366)}" value="${plus(date,28)}" required></label></div>`:''}
    <label>Nome e cognome<input name="name" autocomplete="name" required maxlength="80" value="${esc(h.u.name)}"></label>${contact(h,!series)}
    ${!series&&h.c.sport?.cancelHours?`<small>Disdetta online fino a ${h.c.sport.cancelHours===1?"1 ora":h.c.sport.cancelHours+" ore"} prima dell’inizio. Dopo contatta il centro.</small>`:""}
    <div class="extras">${Object.entries(label).filter(([k])=>c.settings[k]>0&&(k!=="heating"||field(h,resourceId).indoor)).map(([k,v])=>`<label class="extra">${icon(ico[k],19)}<span>${v}<small>${eur(c.settings[k])}${['drink','pizza'].includes(k)?' cad.':''}</small></span>${['pizza','drink'].includes(k)?`<input type="number" min="0" max="100" name="${k}" value="0">`:`<input type="checkbox" name="${k}" value="1">`}</label>`).join("")}</div>
    ${!series?`<label>Dividi il pagamento<select name="parts">${range(30,i=>`<option value="${i+1}">${i?(i+1)+' quote':'Pago io'}</option>`).join("")}</select></label>${(c.points[h.u.id]||0)>=10&&c.settings.reward?`<label class="tick"><input type="checkbox" name="redeem">Usa 10 punti · sconto di ${eur(c.settings.reward)}</label>`:""}`:""}
    <label>Note facoltative<input name="note" maxlength="300"></label>
    <div id="ca-total" class="summary-top"></div>
    ${h.guest?'<small>Ritrovi la prenotazione su questo dispositivo finché conservi i cookie e non esci dal profilo.</small>':''}
    <button type="submit" class="btn primary">${series?"Verifica le date":"Conferma prenotazione"}</button>`,
    async d=>{
      const a=actions(d);
      if(series){
        const preview=await h.run({...a,type:"seriesPreview"});
        const form2=h.modal("Verifica le date",`<p>Riporta solo le date che vuoi prenotare. Il centro dovrà confermare la richiesta.</p>${preview.rows.map(r=>`<label class="tick"><input type="checkbox" data-occ="${r.date}" ${r.status==="available"?"checked":"disabled"}>${cap(h.date(r.date))} · ${r.status==="available"?eur(r.total):"Occupato"}</label>`).join("")}<b id="series-total"></b><button class="btn primary">Invia richiesta</button>`,async(_,el)=>{
          const skip=[...el.querySelectorAll("[data-occ]:not(:checked)")].map(x=>x.dataset.occ);
          await h.run({...a,skip,type:"series"});h.go('mine');
        });
        form2.onchange=()=>{const checks=[...form2.querySelectorAll("[data-occ]:checked")];form2.querySelector("#series-total").textContent=checks.length+" date · "+eur(checks.reduce((sum,v)=>sum+preview.rows.find(r=>r.date===v.dataset.occ).total,0))};
        form2.onchange();return false;
      }
      const result=await h.run({...a,type:"book"});
      reset();past=false;h.go("mine");
      detail(h,h.c.bookings.find(b=>b.id===result.id),true);return false;
    });
  function actions(d){return {...base,name:d.name,phone:d.phone,customerEmail:d.customerEmail,whatsapp:!!d.whatsapp,note:d.note,redeem:!!d.redeem,parts:+d.parts||1,
    ...(series?{until:d.until,interval:+d.interval}:{}),extras:Object.fromEntries(Object.keys(label).map(k=>[k,+d[k]||0]))}}
  form.oninput=()=>{
    try{const a=actions(Object.fromEntries(new FormData(form))),p=quote(c,h.player,a,h.ctx);
      form.querySelector("#ca-total").innerHTML=`<b>${series?"Per ogni data":"Totale"} · ${eur(p.total)}</b>${a.parts>1?`<small>${a.parts} quote da circa ${eur(Math.round(p.total/a.parts))}</small>`:""}<small>${series?"Il totale viene calcolato sulle date disponibili.":h.online?"Paga al bar o online dopo la conferma.":"Pagamento al bar dopo la conferma."}</small>`
    }catch{form.querySelector("#ca-total").textContent="Controlla le quantità"}};
  form.oninput();
}

function checkoutBtn(h,s,code=false){
  if(s.paid>=s.amount)return '<span class="badge">Pagata</span>';
  return h.online?`<button type="button" class="btn primary" data-amount="${s.index}">Paga ${h.eur(s.amount-s.paid)}</button>`:`<span class="muted">Al bar · ${h.eur(s.amount-s.paid)}</span>`;
}
function payBtn(h,el,a){
  el.onclick=async()=>{el.disabled=true;try{
    const r=await h.run({type:'checkout',...a});
    if(new URL(r.url).protocol!=='https:')throw new Error('Checkout non valido');
    location.assign(r.url);
  }catch(e){h.toast(e.message);el.disabled=false}};
}
function detail(h,b,just=false){
  if(!b)return;
  const {esc,eur,icon}=h;
  const deadline=h.c.sport?.deadlines?.find(d=>d.id===b.id);
  const cancelled=b.status==='cancelled';
  const shut=closure(h.c,b.date);
  const f=h.modal(just?'Prenotazione confermata':'La tua prenotazione',`${ticket(h,b)}
    <div class="spread"><b>Totale ${eur(b.total)}</b><span>${cancelled?'Annullata':b.total===b.paid?'Pagata':'Da pagare '+eur(b.total-b.paid)}</span></div>
    ${Object.entries(b.extras||{}).filter(([,n])=>n).map(([k,n])=>`<span>${label[k]} × ${n}</span>`).join("")}
    ${cancelled?"":b.shares.map(s=>`<div class="spread share-row"><span>Quota ${s.index} · ${eur(s.amount)}</span><div class="row">${checkoutBtn(h,s)}${!h.lab&&!h.isolated&&b.parts>1&&s.paid<s.amount?`<button type="button" data-copy="${esc(s.id)}" class="btn">${icon("share",16)} Link</button>`:""}</div></div>`).join("")}
    ${!cancelled&&b.parts>1&&(h.lab||h.isolated)?'<small>Puoi consultare le quote qui. I link per i giocatori sono disponibili nel portale pubblico.</small>':""}
    ${shut&&!cancelled?'<small>Il centro è chiuso in questa data. La prenotazione è rimasta in agenda. Per conferma contatta la struttura.</small>':""}
    ${gameButton(h,b)}
    ${!cancelled&&!shut&&h.c.food?.enabled&&b.date>=h.today?`<button type="button" class="btn primary" id="book-table">${icon("coffee",18)} Prenota un tavolo ${h.c.food.discount?" · −"+h.c.food.discount+"%":""}</button>`:""}
    ${!cancelled&&!shut&&!h.c.games?.some(g=>g.mine&&g.bookingId===b.id)?`<button type="button" id="invite-team" class="btn">${icon("users",18)} Organizza la partita</button>`:""}
    ${deadline&&!cancelled?`<small>Disdetta online entro il ${esc(deadline.label)}.${deadline.blocked?" Termine scaduto, contatta il centro.":""}</small>`:""}
    ${!deadline?.blocked&&!b.paid&&!cancelled&&b.date+b.start>h.today+h.time?`<button type="button" class="btn danger" id="cancel-booking">Disdici prenotazione</button>`:""}`);
  f.querySelectorAll("[data-amount]").forEach(el=>payBtn(h,el,{id:b.id,part:+el.dataset.amount}));
  f.querySelectorAll("[data-copy]").forEach(btn=>btn.onclick=async()=>{
    const url=new URL(h.portalUrl("book"));url.searchParams.set("quota",btn.dataset.copy);
    try{if(navigator.share)await navigator.share({title:"Quota campo",url:url.href});else{await navigator.clipboard.writeText(url.href);h.toast("Link copiato")}}
    catch(err){if(err.name!=="AbortError")prompt("Copia il link della quota",url.href)}
  });
  bindGameButton(h,f,b);
  const cancel=f.querySelector('#cancel-booking');
  if(cancel)cancel.onclick=()=>h.modal("Confermi la disdetta?",ticket(h,b)+(h.c.games?.some(g=>g.mine&&g.bookingId===b.id)?'<p>La disdetta ritira anche la partita aperta. Gli iscritti non potranno più partecipare.</p>':'')+'<button class="btn danger">Conferma disdetta</button>',async()=>{await h.run({type:'cancel',asPlayer:true,id:b.id});h.go("mine")});
  const table=f.querySelector('#book-table');if(table)table.onclick=()=>{h.foodBookingId=b.id;h.go('food')};
  const team=f.querySelector('#invite-team');if(team)team.onclick=()=>h.go('team');
}
export async function openShare(h,code){
  if(!h.u.id){sessionStorage.setItem('ca-share',JSON.stringify({code,center:h.c.id}));return h.login()}
  try{
    const b=await h.run({type:'share',code});
    const f=h.modal("Quota della partita",ticket(h,b)+checkoutBtn(h,b.share,true));
    const el=f.querySelector("[data-amount]");if(el)payBtn(h,el,{code});
  }catch(e){h.toast(e.message)}
}
export function renderMine(h){
  const {u,c,esc,icon,eur}=h;
  const mine=c.bookings.filter(b=>b.userId===u.id&&field(h,b.resourceId));
  const items=mine.filter(b=>(b.status==='cancelled'||b.date+b.end<h.today+h.time)===past).sort((a,b)=>(past?-1:1)*(a.date+a.start).localeCompare(b.date+b.start));
  const waits=c.waitlist.filter(w=>w.userId===u.id&&field(h,w.resourceId)&&['offered','waiting'].includes(w.status));
  const series=c.series.filter(s=>s.userId===u.id&&field(h,s.resourceId));
  return `<section class="mine stack"><div class="spread"><h1>Le mie prenotazioni</h1><button class="btn primary" id="new-me">${icon('plus',17)} Prenota</button></div><div class="tabs"><button class="${!past?"active":""}" id="upcoming">In programma</button><button class="${past?"active":""}" id="past">Storico</button></div>
    ${items.map(b=>`<div class="card spread">${ticket(h,b)}<strong>${b.status==="cancelled"?"Annullata":b.paid>=b.total?"Pagata":eur(b.total-b.paid)+" da pagare"}</strong><button class="btn" data-detail="${esc(b.id)}">Dettagli e quote</button></div>`).join("")||'<div class="card muted">Nessuna prenotazione per questo periodo.</div>'}
    ${waits.length?'<h2>Lista di attesa</h2>':''}
    ${waits.map(w=>`<div class="card spread">${ticket(h,w)}${w.status==='offered'?`<button class="btn primary" data-accept="${esc(w.id)}">Conferma entro le ${new Date(w.expiresAt).toLocaleTimeString("it-IT",{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Rome'})}</button>`:"In attesa"}<button class="btn" data-leave="${esc(w.id)}">Esci dalla lista</button></div>`).join("")}
    ${series.length?'<h2>Abbonamenti</h2>':''}
    ${series.map(s=>`<div class="card spread">${ticket(h,s)}<span>Fino al ${h.date(s.until)}</span><b>${({active:"Confermato",pending:"Da approvare",rejected:"Rifiutato"})[s.status]}</b></div>`).join("")}</section>`;
}
export function bindMine(h){
  const on=(sel,cb)=>document.querySelectorAll(sel).forEach(btn=>btn.onclick=()=>cb(btn.dataset));
  on('#new-me',()=>h.go("book"));on('#past',()=>{past=true;h.render()});on('#upcoming',()=>{past=false;h.render()});
  on('[data-detail]',d=>detail(h,h.c.bookings.find(b=>b.id===d.detail)));
  on('[data-leave]',d=>h.run({type:"leaveWait",asPlayer:true,id:d.leave}).catch(()=>{}));
  on('[data-accept]',d=>{
    const w=h.c.waitlist.find(w=>w.id===d.accept);
    checkout(h,{...w,sport:w.sport||field(h,w.resourceId)?.sports[0]});
  });
}

function compareCenters(h){
  const sports=[...new Set(h.centers.flatMap(c=>c.sports))].sort((a,b)=>a.localeCompare(b,"it"));
  const options=range(27,i=>time(540+30*i)).filter(t=>end(t)<="23:00");
  const preferred=chosen?.start||options.find(t=>t>='19:30')||options.at(-1);
  const f=h.modal("Confronta i centri",`<label>Sport<select name="sport">${sports.map(s=>`<option ${s===sport?'selected':''}>${h.esc(s)}</option>`).join("")}</select></label>
    <div class="fields"><label>Giorno<input type="date" name="date" min="${h.today}" value="${day}" required></label>
    <label>Inizio · ${minutes} min<select name="start">${options.map(t=>`<option ${t===preferred?"selected":""}>${t}</option>`).join("")}</select></label></div>
    <label>Centro o comune<input name="city" type="search" maxlength="100" placeholder="Tutte le località"></label>
    <button class="btn primary" type="submit">${h.icon("search",18)} Cerca disponibilità</button>
    <div class="stack" id="ca-comparison" aria-live="polite"></div>`,async data=>{
    const params={...data,minutes};
    const items=await h.search(params);
    if(!f.isConnected||['date','start','city','sport'].some(k=>f.elements.namedItem(k).value!==params[k]))return false;
    const out=f.querySelector('#ca-comparison');
    out.innerHTML=items.map((item,i)=>`<button class="venue" type="button" data-result="${i}">
      ${h.icon(item.indoor?"home":"court",22)}<span><b>${h.esc(item.name)} · ${h.esc(item.field)}</b>
      <small>${h.esc(item.city)} · ${item.start}–${item.end}${item.discount?' · Last minute':''}</small></span><b>${h.eur(item.total)}</b></button>`).join('')||'<p class="muted">Nessun campo disponibile. Prova un altro orario o comune.</p>';
    out.querySelectorAll('button').forEach(b=>b.onclick=async()=>{
      const item=items[+b.dataset.result];
      try{
        await h.selectCenter(item.id,"book");
        if(h.c.id!==item.id)return;
        day=item.date;minutes=item.minutes;sport=item.sport;offset=offsetFor(h,day);
        const r=field(h,item.resourceId);
        if(!r?.active||!r.sports.includes(sport)||!getSlots(h,r).includes(item.start)){
          h.render();h.toast("Disponibilità cambiata. Scegli un altro campo.");return;
        }
        expanded.add(r.id);chosen=pick(h,r,item.start);h.render();
        document.querySelector('.booking-panel')?.scrollIntoView({block:'start'});
        if(chosen.total!==item.total)h.toast("Il prezzo è cambiato. Controlla il totale.");
      }catch(e){h.toast(e.message)}
    });
    return false;
  });
  f.oninput=()=>{f.querySelector('#ca-comparison').replaceChildren()};
}
