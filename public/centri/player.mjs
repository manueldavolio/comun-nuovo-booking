import {paymentLabel,validPaymentPlace,paymentPlace,paymentRules,paymentSummary,depositDue} from './payment-place.mjs';
import {slots,quote} from './quotes.mjs';
import {dayWindows,scheduled} from './schedule.mjs';
import {gameButton,bindGameButton} from './games.mjs';
import {cancellationText,defaultNotice} from './cancellation.mjs';
const closure=(c,d)=>c.closures?.find(r=>r.from<=d&&d<=r.until)||
  (!dayWindows(c,d).length?{until:d,reason:"Chiusura settimanale",weekly:true}:null);
function closedDay(h,r){
  const limit=plus(day,365);
  let next=plus(r.until,1);
  while(next<=limit){
    const shut=closure(h.c,next);
    if(!shut)break;
    next=plus(shut.until,1);
  }
  return `<div class="stack gm-closed" role="status">
    <strong>${h.icon('moon',18)} Centro chiuso${next<=limit?' fino a '+h.esc(h.date(plus(next,-1)))+' compreso':''}</strong>
    <p>${h.esc(r.reason)}</p>
    ${next<=limit?`<button class="btn primary" id="after-closure" data-resume="${next}">Vedi gli orari di ${h.esc(h.date(next))}</button>`:""}
  </div>`;
}
let day='',sport='',minutes=60,chosen=null,offset=0,expanded=new Set(),period='evening',past=false;
const plus=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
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
export function resetBooking(){day=sport='';minutes=60;offset=0;chosen=null;expanded.clear();period="evening";past=false}
function reset(){chosen=null;expanded.clear()}
function getSlots(h,r){return slots(h.c,h.player,{resourceId:r.id,date:day,minutes},h.ctx)}
function pick(h,r,start){const a={resourceId:r.id,sport,date:day,start,end:end(start)};return {...a,...quote(h.c,h.player,a,h.ctx)}}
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
  const all=getSlots(h,r),evening=all.filter(t=>t>="16:00"),starts=period==="evening"&&evening.length?evening:all;
  const visible=expanded.has(r.id)?all:starts.slice(0,6);
  const list=visible.map(t=>pick(h,r,t));
  const price=chosen?.resourceId===r.id?chosen:list[0];
  const standard=price?.standard??Math.round(r.rates[sport]*minutes/60);
  return `<div class="venue-times">
    <div class="place-head"><div class="place-kind">${icon(r.indoor?'home':'court',21)}</div>
    <div class="place-name"><h3>${esc(r.name)}</h3><span>${r.indoor?'Al coperto':'All’aperto'} · ${minutes} min</span></div>
    <strong>${price?.discount?`<s>${eur(standard)}</s> ${eur(price.total)}`:!price&&r.weekly?"":eur(standard)}</strong></div>
    ${all.length?`<div class="time-picks">${list.map(a=>`<button data-pick="${a.start}" data-field="${esc(r.id)}" aria-pressed="${chosen?.resourceId===r.id&&chosen.start===a.start}">${a.start}${a.discount?`<small>${icon('bolt',13)} ${eur(a.total)}</small>`:r.weekly?`<small>${eur(a.total)}</small>`:""}</button>`).join("")}</div>`:'<p class="muted">Nessun orario libero per questa durata.</p>'}
    <div class="spread">${all.length>visible.length||expanded.has(r.id)?`<button class="link" data-expand="${esc(r.id)}">${expanded.has(r.id)?"Mostra meno":"Tutti gli orari ("+all.length+")"}${icon("chevronDown",15)}</button>`:'<span></span>'}
    <button class="link subtle" data-wait="${esc(r.id)}">${icon("bellPlus",16)} Avvisami</button></div>
  </div>`;
}
function recap(h){
  const {esc,eur,icon,c}=h;
  return `<aside class="recap stack">
    <div class="card stack booking-box"><h2>La tua prenotazione</h2>
      <div class="recap-info">
      <div>${icon('pin')}<span>${esc(c.name)}<small>${esc(c.address)} · ${esc(c.city)}</small></span></div>
      <div>${icon('calendar')}${cap(h.date(day))}</div>
      <div>${icon('clock')}${chosen?chosen.start+' – '+chosen.end+' · ':''}${minutes} min</div>
      <div>${icon('ball')}${esc(sport)}${chosen?' · '+esc(field(h,chosen.resourceId).name):''}</div></div>
    ${chosen?.discount?`<span class="deal">${icon('bolt',16)} Offerta last minute · risparmi ${eur(chosen.discount)}</span>`:""}
    <div class="recap-total spread"><span>Totale campo</span><strong>${chosen?eur(chosen.total):'—'}</strong></div>
    <button id="continue" class="btn primary large" ${!chosen?"disabled":""}>${chosen?"Prenota · "+eur(chosen.total):"Seleziona un orario"}</button>
    <button class="link repeat" id="recurring">${icon('repeat',18)} Richiedi un campo fisso</button>
    </div>
    ${c.settings.reward?`<div class="card loyalty"><div class="spread"><b>${icon('gift',20)} Punti fedeltà</b><strong>${c.points[h.u.id]||0}</strong></div><p>Ogni 10 punti hai ${eur(c.settings.reward)} di sconto su una prenotazione.</p></div>`:''}
    </aside>`;
}
export function renderBook(h){
  const {esc,c,icon,eur}=h;
  const allowed=durations(c),sports=allowed.length?activeSports(c):[];
  if(!allowed.includes(minutes)){minutes=allowed[0]||60;reset()}
  if(!day||day<h.today){
    const todayWindows=dayWindows(c,h.today);
    const later=todayWindows.some(w=>w.end>end(h.time,allowed[0]||60));
    day=todayWindows.length&&!closure(c,h.today)&&!later?plus(h.today,1):h.today;
    offset=0;reset();
  }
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
    ${h.demo&&c.id==='comun-'+h.u.id?`<aside class="nt-trial spread"><span><strong>Calendario di prova</strong> · Le prenotazioni qui sono simulate.</span><button class="link" data-nav="realHours">${icon('calendar',17)} Orari reali di Comun Nuovo</button></aside>`:""}
    ${!sports.length?`<div class="card stack empty"><h2>Nessun campo disponibile</h2><p>${h.isStaff?"Configura il primo campo in Gestione › Campi e tariffe.":"Prova in un altro centro."}</p><button class="btn primary" id="empty">${h.isStaff?'Gestisci i campi':'Cambia centro'}</button></div>`:`
    <div class="ca-columns"><section class="card booking-panel">
      <div class="sport-tabs">${sports.map(s=>`<button data-sport="${esc(s)}" aria-pressed="${sport===s}">${icon(({Calcetto:"ball",Tennis:"tennis",Pilates:"heart",Pickleball:"court",Padel:"court",Evento:"calendar"})[s]||'trophy',22)}${esc(s)}</button>`).join("")}</div>
      ${monthPanel(h)}
      ${h.centers.length>1?'<button class="link ca-compare" id="compare-centers">'+icon('search',17)+' Confronta i centri</button>':''}
      ${shut?closedDay(h,shut):`<div class="spread available"><h2>Orari disponibili</h2>
       <label class="duration">${icon('clock',18)}<select id="duration" aria-label="Durata">${allowed.map(n=>`<option value="${n}" ${minutes===n?'selected':''}>${n} min</option>`).join("")}</select></label>
      </div>
      <small class="muted">Apertura · ${dayWindows(c,day).map(w=>esc(w.start+'–'+w.end)).join(' · ')}</small>
      ${courts.map(r=>places(h,r)).join("")}`}
    </section>
    ${shut?`<aside class="card stack gm-alt"><h2>Vuoi giocare?</h2><p>Scopri quali partite cercano giocatori o confronta gli orari degli altri centri.</p><button class="btn" data-nav="games">${icon("users",18)} Partite aperte</button>${h.centers.length>1?'<button class="link" data-nav="choose">Cambia centro</button>':''}</aside>`:recap(h)}</div>
    ${chosen?`<div class="mobile-confirm"><span><strong>${esc(field(h,chosen.resourceId).name)}</strong><small>${chosen.start}–${chosen.end}</small></span><button class="btn primary" id="mobile-continue">Prenota · ${eur(chosen.total)}</button></div>`:""}`}`;
}
function setDay(h,d,scroll=false){
  if(!d||d<h.today)return;
  day=d;reset();
  if(scroll)offset=Math.max(0,Math.floor((Date.parse(d)-Date.parse(h.today))/86400000)-2);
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
  const options=range(48,i=>time(30*i)).filter(t=>!free.includes(t)&&scheduled(h.c,day,t,end(t),r.id)&&day+t>h.today+h.time);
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
function checkout(h,selected,series=false,review=null){
  if(!selected)return;
  if(!h.u.id)return h.login();
  const {c,icon,eur,esc}=h;
  const viewer=h.u.id;
  let shownTotal;
  const {resourceId,start,end:finish,sport:s,date}=selected;
  const base={asPlayer:true,resourceId,start,end:finish,sport:s,date,expectedPayment:JSON.stringify([paymentPlace(c),paymentRules(c)]),expectedNotice:c.cancellationHours??defaultNotice};
  const notice=cancellationText({...base,cancellationHours:base.expectedNotice},h.ctx.now,series);
  const form=h.modal(series?"Richiedi l’abbonamento":"Completa la prenotazione",`
    ${ticket(h,base)}
    ${series?`<div class="fields"><label>Frequenza<select name="interval"><option value="7">Ogni settimana</option><option value="14">Ogni due settimane</option></select></label><label>Fino al<input name="until" type="date" min="${plus(date,7)}" max="${plus(date,366)}" value="${plus(date,28)}" required></label></div>`:''}
    <label>Nome e cognome<input name="name" autocomplete="name" required maxlength="80" value="${esc(h.u.name)}"></label>${contact(h,!series)}
    <div class="extras">${Object.entries(label).filter(([k])=>c.settings[k]>0&&(k!=="heating"||field(h,resourceId).indoor)).map(([k,v])=>`<label class="extra">${icon(ico[k],19)}<span>${v}<small>${eur(c.settings[k])}${['drink','pizza'].includes(k)?' cad.':''}</small></span>${['pizza','drink'].includes(k)?`<input type="number" min="0" max="100" name="${k}" value="0">`:`<input type="checkbox" name="${k}" value="1">`}</label>`).join("")}</div>
    ${!series?`<label>Dividi il pagamento<select name="parts">${range(30,i=>`<option value="${i+1}">${i?(i+1)+' quote':'Pago io'}</option>`).join("")}</select></label>${(c.points[h.u.id]||0)>=10&&c.settings.reward?`<label class="tick"><input type="checkbox" name="redeem">Usa 10 punti · sconto di ${eur(c.settings.reward)}</label>`:""}`:""}
    <label>Note facoltative<input name="note" maxlength="300"></label>
    ${review?'<div role="status" id="ca-change" class="summary-top"></div>':''}
    <div id="ca-total" class="summary-top"></div>
    <small><strong>Disdette</strong> · ${esc(notice)}</small>
    ${h.tap?'<small><a href="/informazioni#condizioni" target="_blank" rel="noopener">Condizioni di prenotazione</a> · <a href="/informazioni#privacy" target="_blank" rel="noopener">Privacy</a></small>':''}
    ${h.guest?'<small>Ritrovi la prenotazione su questo dispositivo finché conservi i cookie e non esci dal profilo.</small>':''}
    ${review?'<label class="tick"><input name="reviewed" type="checkbox" required><span id="ca-reviewed"></span></label>':''}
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
      if(!Number.isSafeInteger(shownTotal)||review&&!d.reviewed)throw Error("Controlla il totale prima di confermare.");
      const expectedTotal=shownTotal;
      let result;
      try{
        result=await h.run({...a,type:"book",expectedTotal});
      }catch(error){
        if(error.status!==409)throw error;
        if(!form.isConnected||!form.closest("dialog")?.open)return false;
        if(!error.refreshed||viewer!==h.u.id||c.id!==h.c.id){
          h.modal("Prenotazione non confermata","<p>Ricarica la pagina per verificare la disponibilità e il prezzo aggiornato.</p>");
        }else if(!chosen||["resourceId","sport","date","start","end"].some(key=>chosen[key]!==base[key])){
          h.modal("Orario non più disponibile","<p>La prenotazione non è stata effettuata. Scegli un altro orario nell’agenda aggiornata.</p>");
        }else{
          checkout(h,chosen,false,{values:d,expectedTotal});
        }
        return false;
      }
      reset();past=false;h.go("mine");
      detail(h,h.c.bookings.find(b=>b.id===result.id),true,result.whatsappIssue);return false;
    });
  function actions(d){return {...base,name:d.name,phone:d.phone,customerEmail:d.customerEmail,whatsapp:!!d.whatsapp,note:d.note,redeem:!!d.redeem,parts:+d.parts||1,
    ...(series?{until:d.until,interval:+d.interval}:{}),extras:Object.fromEntries(Object.keys(label).map(k=>[k,+d[k]||0]))}}
  if(review){
    for(const input of form.elements){
      if(!input.name||input.readOnly||input.name==="reviewed"||!Object.hasOwn(review.values,input.name))continue;
      if(input.type==="checkbox")input.checked=true;
      else input.value=review.values[input.name];
    }
  }
  form.oninput=()=>{
    try{const a=actions(Object.fromEntries(new FormData(form))),p=quote(c,h.player,a,h.ctx);
      if(review){
        if(shownTotal!==p.total)form.elements.reviewed.checked=false;
        form.querySelector("#ca-change").textContent=review.expectedTotal!==p.total
          ?"Il totale è cambiato da "+eur(review.expectedTotal)+" a "+eur(p.total)+". Nessuna prenotazione effettuata."
          :"L’agenda è cambiata. Nessuna prenotazione effettuata. Ricontrolla i dati aggiornati.";
        form.querySelector("#ca-reviewed").textContent="Accetto il totale di "+eur(p.total);
      }
      shownTotal=p.total;
      form.querySelector("#ca-total").innerHTML=`<b>${series?"Per ogni data":"Totale"} · ${eur(p.total)}</b>${a.parts>1?`<small>${a.parts} quote da circa ${eur(Math.round(p.total/a.parts))}</small>`:""}<small>${series?"Il totale viene calcolato sulle date disponibili. ":""}Pagamento ${paymentLabel(c)}${h.online?" o online":""} dopo la conferma.</small><small>${paymentSummary(c,p.total)}</small>`
    }catch{shownTotal=undefined;form.querySelector("#ca-total").textContent="Controlla le quantità"}};
  form.oninput();
  if(review)form.querySelector("#ca-change").scrollIntoView({block:"center"});
}

function checkoutBtn(h,s,booking){
  if(s.paid>=s.amount)return '<span class="badge">Pagata</span>';
  return h.online?`<button type="button" class="btn primary" data-amount="${s.index}">Paga ${h.eur(s.amount-s.paid)}</button>`:`<span class="muted">${cap(paymentLabel(validPaymentPlace(booking.paymentPlace)?booking:h.c))} · ${h.eur(s.amount-s.paid)}</span>`;
}
function payBtn(h,el,a){
  el.onclick=async()=>{el.disabled=true;try{
    const r=await h.run({type:'checkout',...a});
    if(new URL(r.url).protocol!=='https:')throw new Error('Checkout non valido');
    location.assign(r.url);
  }catch(e){h.toast(e.message);el.disabled=false}};
}
function detail(h,b,just=false,whatsappIssue){
  if(!b)return;
  const {esc,eur,icon}=h;
  const cancelled=b.status==='cancelled';
  const shut=closure(h.c,b.date);
  const f=h.modal(just?'Prenotazione confermata':'La tua prenotazione',`${ticket(h,b)}
    ${whatsappIssue?'<p role="status">'+(whatsappIssue==='notSent'?'WhatsApp non inviato.':'Invio WhatsApp non verificato.')+' La prenotazione resta confermata. Non ripeterla.</p>':''}
    <div class="spread"><b>Totale ${eur(b.total)}</b><span>${cancelled?(b.lateCancellation?'Disdetta tardiva':'Annullata'):b.total===b.paid?'Pagata':'Da pagare '+eur(b.total-b.paid)}</span></div>
    ${b.networkPaid?'<small>Saldo coperto da carnet multicentro</small>':''}
    ${b.extension30?'<small>Inclusi 30 minuti extra · '+eur(b.extension30.price)+'</small>':''}
    ${!cancelled&&b.paid<b.total?`<small>${paymentSummary({paymentRules:{...paymentRules(h.c),deposit:0}})}${depositDue(b)?" · Caparra da versare "+eur(depositDue(b)):b.deposit?" · Caparra versata":""}</small>`:""}
    ${h.practice&&!cancelled&&!shut&&b.paid<b.total?`<div class="stack"><b>Prova privata · Nessun addebito</b>
      ${depositDue(b)&&depositDue(b)<b.total-b.paid?`<button type="button" class="btn" data-sim="deposit">Simula caparra online · ${eur(depositDue(b))}</button>`:""}
      <button type="button" class="btn primary" data-sim="balance">Simula saldo online · ${eur(b.total-b.paid)}</button></div>`:""}
    ${Object.entries(b.extras||{}).filter(([,n])=>n).map(([k,n])=>`<span>${label[k]} × ${n}</span>`).join("")}
    ${cancelled?"":b.shares.map(s=>`<div class="spread share-row"><span>Quota ${s.index} · ${eur(s.amount)}</span><div class="row">${checkoutBtn(h,s,b)}${!h.isolated&&b.parts>1&&s.paid<s.amount?`<button type="button" data-copy="${esc(s.id)}" class="btn">${icon("share",16)} Link</button>`:""}</div></div>`).join("")}
    ${!cancelled&&b.parts>1&&h.isolated?'<small>Puoi consultare le quote qui. I link per i giocatori sono disponibili nel portale pubblico.</small>':""}
    ${shut&&!cancelled?'<small>Il centro è chiuso in questa data. La prenotazione è rimasta in agenda. Per conferma contatta la struttura.</small>':""}
    ${gameButton(h,b)}
    ${!cancelled&&!shut&&h.c.food?.enabled&&b.date>=h.today?`<button type="button" class="btn primary" id="book-table">${icon("coffee",18)} Prenota un tavolo ${h.c.food.discount?" · −"+h.c.food.discount+"%":""}</button>`:""}
    ${!cancelled&&!shut&&!h.c.games?.some(g=>g.mine&&g.bookingId===b.id)?`<button type="button" id="invite-team" class="btn">${icon("users",18)} Organizza la partita</button>`:""}
    ${!b.paid&&!cancelled&&b.date+b.start>h.today+h.time?`<small>${esc(cancellationText(b,h.ctx.now))}</small><button type="button" class="btn danger" id="cancel-booking">Disdici prenotazione</button>`:""}`);
  if(h.practice)f.querySelectorAll("[data-sim]").forEach(btn=>btn.onclick=()=>{
    const deposit=btn.dataset.sim==="deposit";
    const expectedAmount=deposit?depositDue(b):b.total-b.paid;
    h.modal("Prova di pagamento online",ticket(h,b)+
      `<p>Simulazione privata, senza carte né addebiti reali.</p><button class="btn primary">Simula il pagamento di ${eur(expectedAmount)}</button>`,
      async()=>{
        await h.run({type:"practicePay",id:b.id,deposit,expectedAmount});
        detail(h,h.c.bookings.find(item=>item.id===b.id));
        return false;
      });
  });
  f.querySelectorAll("[data-amount]").forEach(el=>payBtn(h,el,{id:b.id,part:+el.dataset.amount}));
  f.querySelectorAll("[data-copy]").forEach(btn=>btn.onclick=async()=>{
    const url=new URL(h.portalUrl("book"));url.searchParams.set("quota",btn.dataset.copy);
    try{if(navigator.share)await navigator.share({title:"Quota campo",url:url.href});else{await navigator.clipboard.writeText(url.href);h.toast("Link copiato")}}
    catch(err){if(err.name!=="AbortError")prompt("Copia il link della quota",url.href)}
  });
  bindGameButton(h,f,b);
  const cancel=f.querySelector('#cancel-booking');
  if(cancel)cancel.onclick=()=>h.modal("Confermi la disdetta?",ticket(h,b)+
    '<p>'+esc(cancellationText(b,h.ctx.now))+'</p><p>L’orario si libera. Chi è in lista d’attesa avrà la priorità.</p>'+
    '<button class="btn danger">Conferma disdetta</button>',async()=>{await h.run({type:'cancel',asPlayer:true,id:b.id});h.go("mine")});
  const table=f.querySelector('#book-table');if(table)table.onclick=()=>{h.foodBookingId=b.id;h.go('food')};
  const team=f.querySelector('#invite-team');if(team)team.onclick=()=>h.go('team');
}
export async function openShare(h,code){
  if(!h.u.id){sessionStorage.setItem('ca-share',JSON.stringify({code,center:h.c.id}));return h.login()}
  try{
    const b=await h.run({type:'share',code});
    const f=h.modal("Quota della partita",ticket(h,b)+checkoutBtn(h,b.share,b));
    const el=f.querySelector("[data-amount]");if(el)payBtn(h,el,{code});
  }catch(e){h.toast(e.message)}
}
const inHistory=(h,b)=>b.status==='cancelled'||b.date+b.end<h.today+h.time;
export function focusMineBooking(h,b){
  if(b.userId!==h.u.id||!field(h,b.resourceId))return;
  past=inHistory(h,b);
  h.render();
}
export function renderMine(h){
  const {u,c,esc,icon,eur}=h;
  const mine=c.bookings.filter(b=>b.userId===u.id&&field(h,b.resourceId));
  const items=mine.filter(b=>inHistory(h,b)===past).sort((a,b)=>(past?-1:1)*(a.date+a.start).localeCompare(b.date+b.start));
  const waits=c.waitlist.filter(w=>w.userId===u.id&&field(h,w.resourceId)&&['offered','waiting'].includes(w.status));
  const series=c.series.filter(s=>s.userId===u.id&&field(h,s.resourceId));
  return `<section class="mine stack"><div class="spread"><h1>Le mie prenotazioni</h1><button class="btn primary" id="new-me">${icon('plus',17)} Prenota</button></div><div class="tabs"><button class="${!past?"active":""}" id="upcoming">In programma</button><button class="${past?"active":""}" id="past">Storico</button></div>
    ${items.map(b=>`<div class="card spread">${ticket(h,b)}<strong>${b.status==="cancelled"?(b.lateCancellation?"Disdetta tardiva":"Annullata"):b.paid>=b.total?"Pagata":eur(b.total-b.paid)+" da pagare"}</strong><button class="btn" data-detail="${esc(b.id)}">Dettagli e quote</button></div>`).join("")||'<div class="card muted">Nessuna prenotazione per questo periodo.</div>'}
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
  const options=range(48,i=>time(30*i)).filter(t=>end(t)<="24:00");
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
        day=item.date;minutes=item.minutes;sport=item.sport;offset=Math.max(0,Math.floor((Date.parse(day)-Date.parse(h.today))/86400000)-2);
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

// No push preference or queue is involved. Reloaded by the existing centre
// refresh, the offer disappears on expiry, closure or a new occupation.
export function extraTimeNotice(h){
  if(!h.tap||h.staff||h.isStaff||!h.u?.id)return "";
  return h.c.bookings.filter(b=>b.userId===h.u.id&&b.extend30).map(b=>{
    const offer=b.extend30;
    return `<section class="card spread" role="status" style="border:1px solid #87b4f7;margin-bottom:12px">
      <div><strong>${h.icon("clock",17)} Altri 30 minuti?</strong>
      <p>${h.esc(field(h,b.resourceId)?.name)} · ${offer.start}–${offer.end} · +${h.eur(offer.price)}</p></div>
      <button type="button" class="btn primary" data-extend-slot="${h.esc(b.id)}">Vedi proposta</button>
    </section>`;
  }).join("");
}
export function bindExtraTime(h){
  document.querySelectorAll("[data-extend-slot]").forEach(button=>button.onclick=()=>{
    const b=h.c.bookings.find(item=>item.id===button.dataset.extendSlot&&item.userId===h.u.id);
    const offer=b?.extend30;
    if(!offer)return h.toast("La proposta è scaduta.");
    h.modal("Prolunga la partita",ticket(h,b)+
      `<div class="spread"><strong>${offer.start}–${offer.end}</strong><b>+${h.eur(offer.price)}</b></div>
      <div class="spread"><span>Nuovo totale</span><strong>${h.eur(offer.total)}</strong></div>
      <p>Restano ${h.eur(offer.total-b.paid)} da saldare ${h.esc(paymentLabel(validPaymentPlace(b.paymentPlace)?b:h.c))}. Nessun addebito automatico.</p>
      <small>Conferma prima delle ${offer.start}. Ricontrolliamo il campo prima di prolungare la prenotazione.</small>
      <button class="btn primary" type="submit">Conferma fino alle ${offer.end} · +${h.eur(offer.price)}</button>`,
      async()=>{
        const result=await h.run({type:"extend30",asPlayer:true,id:b.id,confirmed:true,
          expectedEnd:offer.end,expectedPrice:offer.price,expectedTotal:offer.total});
        h.go("mine");
        h.toast("Partita prolungata fino alle "+result.end+" · Totale "+h.eur(result.total));
      });
  });
}
