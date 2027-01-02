import {fieldsConflict,slotOverlap} from './field-groups.mjs';
import {editFieldWeek} from './field-week.mjs';
import {dayWindows,scheduled,normalizeSchedule,fieldPrice} from './schedule.mjs';
import {availableRefund,paymentRules,depositDue} from './payment-place.mjs';
import {defaultNotice,hoursLabel,isLate,maxNotice,startsAt} from './cancellation.mjs';
import {agendaTotals,centerHeading,serviceIcons,serviceIndex,sportIcon} from './calendar-ui.mjs';
/** Multi-centre back office. Dates and times are civil Europe/Rome strings. */
const adminPanel = (() => {
  let h, c, esc, eur, icon, key, day, view, page, zoom, range, scroll, filter, morning;
  const screens = {
    calendar: ['Calendario','calendar'], closures: ['Chiusure','moon'], series: ['Abbonamenti','refresh'],
    clients: ['Clienti','users'], cash: ['Cassa','wallet'], reports: ['Report','chart'],
    offers: ['Lista di attesa','bell'], trash: ['Cestino','trash'],
    history: ['Cronologia','history'], settings: ['Campi e tariffe','settings']
  };
  const labels = {cash:'Contanti',card:'Carta',online:'Online'};
  const extras = {heating:'Riscaldamento',video:'Riprese BGT',referee:'Arbitro',pizza:'Pizze',drink:'Bevande'};
  const fmt = (date, opts={weekday:'long',day:'numeric',month:'long'}) => {
    const s = new Date(date+'T12:00Z').toLocaleDateString('it-IT',{timeZone:'UTC',...opts});
    return s.charAt(0).toUpperCase()+s.slice(1);
  };
  const stamp = at => new Date(at).toLocaleString('it-IT',{timeZone:'Europe/Rome',dateStyle:'short',timeStyle:'short'});
  const short = date => date.split('-').reverse().join('/');
  const plus = (date,n) => new Date(Date.parse(date+'T12:00Z')+n*86400000).toISOString().slice(0,10);
  const monday = date => plus(date,-((new Date(date+'T12:00Z').getUTCDay()+6)%7));
  const arr = (n,fn) => Array.from({length:n},(_,i)=>fn(i));
  const min = t => +t.slice(0,2)*60+(+t.slice(3,5));
  const hh = n => String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
  const times = (from=0,to=1440) => arr((to-from)/30,i=>hh(from+30*i));
  const opening = date => dayWindows(c,date);
  const windowText = date => opening(date).map(w=>w.start+'–'+w.end).join(' · ');
  function bounds(windows,entries) {
    // Preserve appointments imported outside the current timetable, including off-grid minutes.
    let first=1440,last=0;
    for(const entry of [...windows,...entries]){
      first=Math.min(first,Math.floor(min(entry.start)/30)*30);
      last=Math.max(last,Math.ceil(min(entry.end)/30)*30);
    }
    const split=h.single&&first<afternoon&&last>afternoon;
    return {first,last,split,from:split&&!morning?afternoon:first};
  }
  // The split is a display preference. Booking forms and accounting keep the entire day.
  const afternoon = 16*60;
  const overview = () => h.tap && h.single && page==='calendar';
  const defaultView = () => h.single || !matchMedia('(max-width: 700px)').matches ? 'day' : 'agenda';
  const duration = b => min(b.end)-min(b.start);
  const sum = (list,fn) => list.reduce((s,b)=>s+(fn(b)||0),0);
  const due = b => b.total-b.paid;
  const verify = b => b.originTable==='bookings'&&due(b)>0;
  const balanceLabel = rows => rows.some(verify)?' da verificare':' dovuti';
  const verifyNote = 'Prenotazione importata. Prima di incassare verifica i pagamenti già ricevuti nel vecchio gestionale.';
  const hours = mins => +(mins/60).toFixed(2);
  const res = id => c.resources.find(r=>r.id===id);
  const managers = () => ['owner','manager'].includes(h.u.role);
  const field = b => res(b.resourceId)?.name || 'Campo archiviato';
  const booking = id => c.bookings.find(b=>b.id===id);
  const active = () => c.resources.filter(r=>r.active);
  const live = () => c.bookings.filter(b=>b.status!=='cancelled');
  const sorted = rows => [...rows].sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
  const label = b => b.name || b.note || 'Blocco';
  const agendaName = b => (b.noShowAt?'Assente · ':'')+label(b);
  const cls = b => b.status==='block'?'a-stop':due(b)>0?'a-open':'a-paid';
  const state = b => b.status==='block'?'Blocco':verify(b)?'Da verificare':due(b)>0?'Da pagare':'Pagata';
  const decimal = val => ((val||0)/100).toFixed(2);
  const cents = val => Math.round(Number(String(val).replace(',','.'))*100);
  const empty = text => '<div class="a-blank">'+text+'</div>';
  const badge = (text,cl) => `<span class="a-pill ${cl}"><i class="a-dot"></i>${esc(text)}</span>`;
  const btn = (act,title,id='',cl='',sym='') => `<button type="button" class="a-btn ${cl}" data-a="${act}" data-id="${esc(id)}">${sym?icon(sym,17):''}${esc(title)}</button>`;
  const submit = text => `<button class="a-btn a-cta" type="submit">${esc(text)}</button>`;
  const opt = (value,text,current) => `<option value="${esc(value)}"${String(current)===String(value)?' selected':''}>${esc(text)}</option>`;
  const choices = (name,title,options) => `<label>${title}<select name="${name}" required>${options}</select></label>`;
  const input = (name,title,value='',type='text',attrs='') => `<label>${title}<input type="${type}" name="${name}" value="${esc(value??'')}" ${attrs}></label>`;
  const money = (name,title,value) => input(name,title+' (€)',decimal(value),'number','min="0" step="0.01" required');
  const check = (name,title,val=false) => `<label class="a-check"><input type="checkbox" name="${name}"${val?' checked':''}>${esc(title)}</label>`;
  const pair = (a,b) => '<div class="a-pair">'+a+b+'</div>';
  const note = s => `<div class="a-note">${s}</div>`;
  const stats = items => `<div class="a-metrics">${items.map(([t,v])=>`<div><small>${esc(t)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>`;
  const tabs = (action,items,current) => `<div class="a-tabs">${Object.entries(items).map(([v,t])=>`<button type="button" class="a-tab ${current===v?'a-on':''}" aria-pressed="${current===v}" data-a="${action}" data-id="${v}">${esc(t)}</button>`).join('')}</div>`;
  const line = (main,sub,end='',lead='') => `<div class="a-line">${lead}<div class="a-grow"><strong>${esc(main)}</strong><div class="a-sub">${esc(sub)}</div></div>${end}</div>`;
  const card = body => '<section class="a-card">'+body+'</section>';
  const bookingLine = (b,marks='') => line(agendaName(b),field(b)+' · '+(b.sport || b.note || state(b)),
    marks+badge(b.status==='block'?'Blocco':due(b)?eur(due(b))+balanceLabel([b]):'Pagata',cls(b))+btn('info','Apri',b.id,'a-slim'),
    `<span class="a-time">${short(b.date)}<br>${b.start} – ${b.end}</span>`);
  const actions = (body) => '<div class="a-row">'+body+'</div>';
  function dialog(title,body,save) {
    const form=h.modal(title,`<div class="adm a-form a-stack">${body}</div>`,save || (()=>false));
    listen(form.querySelector('.adm'));
    return form;
  }
  const closed = date => c.closures?.find(r=>r.from<=date&&date<=r.until)||
    (!opening(date).length?{weekly:true,from:date,until:date,reason:'Chiusura settimanale'}:null);
  const hoursLink = () => h.tap&&managers()?'<a class="a-btn a-slim" href="/area?vista=centri&amp;orari='+encodeURIComponent(c.id)+'">'+icon('clock',17)+' Orari e chiusure</a>':'';
  const closedDates = r => r.from===r.until ? short(r.from) : short(r.from)+' – '+short(r.until)+' inclusi';
  function impact(from,until) {
    const within=x=>x.date>=from&&x.date<=until;
    const courts=c.bookings.filter(b=>within(b)&&b.status==='confirmed').map(b=>({...b,detail:field(b)+' · '+label(b)}));
    const tables=(c.food?.reservations||[]).filter(r=>within(r)&&['reserved','seated'].includes(r.status)).map(r=>({...r,detail:'Tavolo · '+r.name}));
    const promotions=(c.studio||[]).filter(i=>within(i)&&i.status==='live').map(i=>({...i,detail:'Iniziativa · '+i.title}));
    return sorted([...courts,...tables,...promotions]);
  }
  function reviewImpact(rows,preview=false) {
    if(!rows.length)return preview?note('Nessuna prenotazione o iniziativa nel periodo.'):'';
    const title=rows.length===1?'1 impegno da verificare':rows.length+' impegni da verificare';
    return `<details class="a-check-closed" ${preview?'open':''}><summary>${title}</summary>
      <p>Gli impegni rimangono in agenda. Verifica le prenotazioni e avvisa gli interessati.</p>
      <div>${rows.map(x=>line(short(x.date)+' · '+x.start+' – '+x.end,x.detail)).join('')}</div></details>`;
  }
  function closureBanner(r) {
    return `<div class="a-split a-closed-banner"><div><strong>Centro chiuso · ${esc(r.reason)}</strong>
      <p>${closedDates(r)} · Tutti i campi</p></div>
      ${!r.weekly&&managers()?btn('nav','Gestisci chiusure','closures','a-slim'):''}</div>`;
  }
  function closures() {
    if(!managers())return '';
    const list=[...(c.closures||[])].sort((a,b)=>a.from.localeCompare(b.from));
    const next=list.filter(x=>x.until>=h.today),past=list.filter(x=>x.until<h.today).reverse();
    return note('Le chiusure valgono tutto il giorno per l’intero centro, anche per i campi aggiunti in seguito. Le prenotazioni già registrate rimangono in agenda.')+
      (next.length?next.map(r=>card(line(closedDates(r),r.reason,actions(
        badge(r.from<=h.today?'In corso':'Programmata','a-stop')+
        btn('day','Calendario',r.from<h.today?h.today:r.from,'a-slim')+btn('reopen','Revoca',r.id,'a-danger a-slim')))+
        reviewImpact(impact(r.from,r.until)))).join(''):card(empty('Nessuna chiusura in corso o programmata.')))+
      (past.length?card('<details class="a-check-closed"><summary>Chiusure concluse</summary>'+past.map(r=>line(closedDates(r),r.reason)).join('')+'</details>'):'');
  }
  function setClosure(initial={}) {
    if(!managers())return;
    const from=initial.from||(day>=h.today?day:h.today);
    const venue=c;
    const form=dialog('Nuova chiusura',
      '<strong>'+esc(c.name)+' · Tutti i campi</strong>'+
      pair(input('from','Primo giorno',from,'date','required min="'+h.today+'"'),input('until','Ultimo giorno incluso',initial.until||from,'date','required min="'+from+'"'))+
      input('reason','Motivo visibile ai clienti',initial.reason||'','text','maxlength="100" placeholder="Es. Chiusura natalizia"')+
      '<small>Lascia vuoto per mostrare “Chiusura del centro”. Entrambe le date sono comprese.</small>'+
      submit('Controlla il periodo'),d=>{
        if(h.c!==venue||!managers())throw Error('I dati del centro sono cambiati. Riapri la gestione delle chiusure.');
        if(d.from<h.today||d.from>d.until)throw Error('Controlla il periodo di chiusura.');
        const clash=c.closures?.find(r=>r.from<=d.until&&r.until>=d.from);
        if(clash)throw Error('Chiusura già presente nel periodo '+closedDates(clash)+'. Controlla le date.');
        const rows=impact(d.from,d.until);
        const confirm=dialog('Conferma la chiusura',
          '<strong>'+esc(c.name)+' · Tutti i campi</strong>'+note(closedDates(d)+'<br>'+esc(d.reason.trim()||'Chiusura del centro'))+
          reviewImpact(rows,true)+
          (rows.length?'<label class="a-check"><input type="checkbox" required name="checked">Ho verificato gli impegni e li mantengo in agenda.</label>':'')+
          actions('<button class="a-btn" type="button" data-back>Indietro</button>'+submit('Conferma chiusura')),async()=>{
            if(h.c!==venue||!managers())throw Error('I dati del centro sono cambiati. Riapri la gestione delle chiusure.');
            await h.run({type:'closure.add',from:d.from,until:d.until,reason:d.reason.trim(),reviewedCount:rows.length,name:closedDates(d)});
            h.close();h.toast('Chiusura registrata · '+closedDates(d));
          });
        confirm.querySelector('[data-back]').onclick=()=>setClosure(d);
        return false;
      });
    const first=form.elements.namedItem('from'),last=form.elements.namedItem('until');
    first.onchange=()=>{
      last.min=first.value||h.today;
      if(last.value<first.value)last.value=first.value;
    };
  }
  function reopen(id) {
    const r=c.closures?.find(x=>x.id===id),venue=c;
    if(!managers()||!r||r.until<h.today)return;
    const period=closedDates({...r,from:r.from<h.today?h.today:r.from});
    dialog('Revoca chiusura',note(esc(c.name)+' · '+period+'<br>'+esc(r.reason))+
      '<p>Gli orari liberi torneranno prenotabili. I blocchi dei singoli campi e gli impegni esistenti rimangono invariati.</p>'+
      submit('Conferma revoca'),async()=>{
        if(h.c!==venue||!managers())throw Error('I dati del centro sono cambiati. Riapri la gestione delle chiusure.');
        await h.run({type:'closure.remove',id,name:period});
        h.close();h.toast('Chiusura revocata · '+period);
      });
  }
  function periodPicker() {
    return `<div class="a-row a-rangeline">
      ${btn('prev','', '', '', 'chevronLeft').replace('type=', 'aria-label="Precedente" type=')}
      <label class="a-btn a-date">${fmt(day)} ${day.slice(0,4)}<input type="date" aria-label="Data" data-date value="${day}"></label>
      ${btn('next','', '', '', 'chevronRight').replace('type=', 'aria-label="Successivo" type=')}
      ${btn('today','Oggi')}
    </div>`;
  }
  function morningButton(rows,first) {
    const count=rows.filter(b=>min(b.start)<afternoon).length;
    return `<button type="button" class="a-morning" data-a="morning" aria-expanded="${morning}" aria-controls="a-schedule">
      ${icon('sun',20)}<strong>Mattina</strong><span>${hh(first)} – 16:00</span>
      <span class="a-morning-count">${count===1?'1 impegno':count+' impegni'}</span>${icon('chevronDown',18)}
    </button>`;
  }
  function calendarBalance(b) {
    if (b.status!=='confirmed') return '';
    if (verify(b)) return 'Da verificare';
    return due(b)>0?'Da incassare '+eur(due(b)):'Pagata · '+eur(b.total);
  }
  function slotContents(b,fit,minutes,step,items) {
    const name=esc(agendaName(b));
    if(!fit){
      const amount=minutes*step/30>77&&b.status==='confirmed'
        ?`<span class="a-amount"><span>${esc(b.sport)} · </span>${eur(b.total)}${due(b)===0?' ✓':''}</span>`:'';
      return `<span class="a-when">${b.start} – ${b.end}</span><strong>${name}</strong>${amount}`;
    }
    const header=`<span class="a-slot-head"><span class="a-when">${b.start}–${b.end}</span>${serviceIcons(h,items)}</span>`;
    let amount='';
    if(b.status==='confirmed'){
      const label=verify(b)?'Da verificare':due(b)>0
        ?`<span>Da incassare </span>${eur(due(b))}`
        :`✓ <span>Pagata · </span>${eur(b.total)}`;
      amount=`<span class="a-balance">${label}</span>`;
    }
    return `${header}<strong>${name}</strong>${amount}`;
  }
  function grid(rows,{from,last},services) {
    const shut=closed(day);
    if(last<=from)return card(empty('Nessun impegno in questa giornata.'));
    const fit=overview(),clock=min(h.time)-from,step=zoom;
    // Both ruler and appointments use the same responsive half-hour, also for off-grid imports.
    const distance=(mins,inset=0)=>fit?`calc(var(--step) * ${mins/30} + ${inset}px)`:`${mins*step/30+inset}px`;
    const sizing=fit?`--scale:${zoom/100}`:`--step:${step}px;--cw:${h.single?step*3.5:step*4}px`;
    const ticks=times(from,last);
    const available=new Set(shut?[]:ticks.filter(t=>scheduled(c,day,t,hh(min(t)+30))));
    const linked=(id,t)=>c.fieldGroups?.length&&rows.some(b=>id!==b.resourceId&&fieldsConflict(c,id,b.resourceId)&&b.start<hh(min(t)+30)&&b.end>t);
    const outside=rows.filter(b=>min(b.end)<=from||min(b.start)>=last||!res(b.resourceId));
    rows=rows.filter(b=>min(b.end)>from&&min(b.start)<last&&res(b.resourceId));
    const list=c.resources.filter(r=>r.active||rows.some(b=>b.resourceId===r.id));
    if(!list.length) return card(empty('Nessun campo attivo. Configura i campi per iniziare.'));
    const zoomTools=fit?`<div class="a-zoom" role="group" aria-label="Dimensione calendario">
      <button type="button" class="a-btn" data-a="zoom" data-id="-25" aria-label="Riduci" ${zoom<=100?'disabled':''}>−</button>
      <button type="button" data-a="zoom" data-id="fit" title="Adatta allo schermo" aria-label="Adatta allo schermo, zoom ${zoom}%">${zoom}%</button>
      <button type="button" class="a-btn" data-a="zoom" data-id="25" aria-label="Ingrandisci" ${zoom>=250?'disabled':''}>+</button>
    </div>`:actions(btn('zoom','−','-4','a-slim')+'<small>'+Math.round(step/44*100)+'%</small>'+btn('zoom','+','4','a-slim'));
    return `<div class="a-sheet" tabindex="0" data-from="${from}" aria-label="Orari dei campi dalle ${hh(from)} alle ${hh(last)}"><div class="a-grid" style="${sizing};--n:${list.length}">
      <div class="a-name">Ora</div>${list.map(r=>fit?
        `<div class="a-name" title="${esc([r.name,...(r.sports||[])].join(' · '))}">${icon(sportIcon(r.sports),18)}<span>${esc(r.name)}</span></div>`:
        `<div class="a-name" title="${esc(r.name)}">${esc(r.name)}</div>`).join('')}
      <div class="a-ruler">${ticks.map(t=>`<div class="a-hour">${t}</div>`).join('')}<div class="a-hour a-last">${hh(last)}</div></div>
      ${list.map(r=>`<div class="a-col">
        ${ticks.map(t=>`<button type="button" aria-label="${esc(r.name)} ${t}" data-id="${esc(r.id)}" data-time="${t}" class="a-cell" ${r.active&&!linked(r.id,t)&&available.has(t)&&(!r.weekly||scheduled(c,day,t,hh(min(t)+30),r.id))?'data-a="slot"':'disabled'}><span>+</span></button>`).join('')}
        ${rows.filter(b=>b.resourceId===r.id).map(b=>{
          const visibleStart=Math.max(from,min(b.start));
          const minutes=Math.min(last,min(b.end))-visibleStart;
          const top=distance(visibleStart-from,fit?1:3);
          const height=fit?`max(1px,${distance(minutes,-2)})`:`${Math.max(1,minutes*step/30-6)}px`;
          const items=services(b);
          const balance=fit?calendarBalance(b):'';
          const details=[agendaName(b),b.start+'–'+b.end,balance||state(b),fit&&b.sport,...items.map(i=>i[1]),b.note].filter(Boolean).join(' · ');
          return `<button type="button" data-a="${b.hold?'nav':'info'}" data-id="${b.hold?'offers':esc(b.id)}" draggable="${!shut&&!b.noShowAt&&b.status==='confirmed'}"
            class="a-event ${cls(b)} ${!fit&&minutes*step/30<59?'a-short':''}${min(b.start)<from?' a-continued':''}" style="top:${top};height:${height}"
            title="${esc(details)}" ${fit?`aria-label="${esc(r.name+' · '+details)}"`:''}>
            ${slotContents(b,fit,minutes,step,items)}</button>`;
        }).join('')}
        ${day===h.today&&clock>=0&&clock<last-from?`<div class="a-now" style="top:${distance(clock)}"></div>`:''}
      </div>`).join('')}</div></div>
      ${outside.length?card('<strong>Fuori griglia</strong>'+outside.map(b=>bookingLine(b,serviceIcons(h,services(b)))).join('')):''}
      <div class="a-split">${actions(badge('Pagata','a-paid')+badge(!fit&&rows.some(verify)?'Saldo da verificare':'Da pagare','a-open')+badge('Blocco','a-stop'))}
      ${zoomTools}</div>`;
  }
  function calendar() {
    const week=view==='week';
    const start=week?monday(day):day;
    const until=week?plus(start,6):start;
    const all=sorted(live().filter(b=>b.date>=start&&b.date<=until));
    const real=all.filter(b=>b.status==='confirmed');
    const holds=view==='day'?c.waitlist.filter(w=>w.date===day&&w.status==='offered'&&w.expiresAt>h.ctx.now)
      .map(w=>({...w,name:'In opzione',status:'block',hold:true,note:'Lista di attesa'})):[];
    const entries=[...all,...holds];
    const branded=overview();
    const services=branded?serviceIndex(c):()=>[];
    const period=bounds(week?arr(7,i=>opening(plus(start,i))).flat():opening(day),entries);
    const rows=period.split&&!morning?entries.filter(b=>min(b.end)>afternoon):entries;
    const shut=!week&&closed(day);
    const outside=!week&&!shut&&entries.some(b=>!opening(day).some(w=>w.start<=b.start&&b.end<=w.end));
    const pending=c.series.filter(s=>s.status==='pending').length;
    const totals=branded?agendaTotals(h,week?arr(7,i=>plus(start,i)):[day],entries,real,verify)
      :stats([['Prenotazioni',real.length],['Ore prenotate',hours(sum(real,duration))],['Incassato',eur(sum(real,b=>b.paid))],[real.some(verify)?'Saldo da verificare':'Da incassare',eur(sum(real,due))]]);
    return `<div class="a-split a-picker">${periodPicker()}${tabs('view',{day:'Giorno',week:'Settimana',agenda:'Agenda'},view)}</div>
      ${shut?closureBanner(shut):''}
      ${outside?note('Alcuni impegni sono fuori dagli orari attuali. Restano visibili in agenda.'):''}
      ${!week&&closed(day)&&real.length?note(overview()?'Verifica in agenda gli impegni presi prima della chiusura.':'La giornata contiene impegni precedenti alla chiusura. Controllali in agenda.'):''}
      ${pending?note(btn('nav','Richieste di abbonamento · '+pending,'series','a-slim','refresh')):''}
      ${branded?totals:''}
      ${h.single?period.split?morningButton(entries,period.first):'':totals}
      <div id="a-schedule" class="a-stack">
      ${week?`<div class="a-week">${arr(7,i=>{
        const date=plus(start,i), group=rows.filter(b=>b.date===date);
        return `<button type="button" class="a-card" data-a="day" data-id="${date}"><strong>${fmt(date,{weekday:'short',day:'numeric',month:'short'})}</strong>
        ${closed(date)?badge('Chiuso · '+closed(date).reason,'a-stop'):''}<small>${group.length} impegni</small>${group.map(b=>`<span class="a-pill ${cls(b)}">${b.start} · ${esc(field(b))}<br>${esc(agendaName(b))}
          ${branded&&b.status==='confirmed'?`<br>${calendarBalance(b)}`:''}${serviceIcons(h,services(b))}</span>`).join('')}</button>`;
      }).join('')}</div>`:view==='agenda'?card(rows.map(b=>bookingLine(b,serviceIcons(h,services(b)))).join('')||empty(period.split&&!morning?'Nessun impegno dalle 16:00.':'Nessun impegno in questa giornata.')):grid(rows,period,services)}
      </div>
      <p class="a-sub">Orari italiani${week||shut?'':' · '+windowText(day)}. Seleziona un impegno per modificarlo o spostarlo.</p>
      ${h.single&&!branded?`<section class="a-totals"><h3>Totali ${week?'della settimana':'della giornata'}</h3>${totals}</section>`:''}`;
  }
  function seriesList() {
    const all=['pending','active','rejected'].map((status,i)=>{
      const rows=c.series.filter(s=>s.status===status);
      if(!rows.length)return '';
      return card(`<h3>${['Da approvare','Abbonamenti','Rifiutati'][i]}</h3>`+rows.map(s=>{
        const dates=c.bookings.filter(b=>b.seriesId===s.id&&b.status==='confirmed');
        const open=dates.filter(b=>due(b)>0);
        const summary=`${field(s)} · ${s.start} – ${s.end} · ${short(s.date)} – ${short(s.until)} · ogni ${s.interval||7} giorni`;
        const controls=i===0?btn('review','Verifica',s.id,'a-cta a-slim')+btn('reject','Rifiuta',s.id,'a-slim'):
          i===1?btn('dates','Date · '+dates.length,s.id,'a-slim')+btn('pause','Sospendi',s.id,'a-slim')+btn('resume','Riprendi',s.id,'a-slim')+btn('renew','Rinnova',s.id,'a-slim'):'';
        return line(s.name,summary,actions((open.length?badge(eur(sum(open,due))+balanceLabel(open),'a-open'):'')+controls));
      }).join(''));
    }).join('');
    return all||card(empty('Crea un abbonamento o attendi una richiesta dei giocatori.'));
  }
  function clientGroups(withLate=false) {
    const groups=new Map();
    for(const b of sorted(c.bookings.filter(b=>b.status==='confirmed'||withLate&&b.lateCancellation))) {
      const k=b.userId || ((b.phone||'').replace(/\D/g,'')+'|'+b.name.trim().toLowerCase());
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(b);
    }
    return [...groups.values()].sort((a,b)=>a[0].name.localeCompare(b[0].name));
  }
  function clients() {
    const groups=clientGroups(true);
    return `<input class="a-input" data-client-search type="search" placeholder="Cerca per nome o telefono" aria-label="Cerca per nome o telefono">
      ${card(groups.map((rows,i)=>{
        const b=rows.at(-1),active=rows.filter(x=>x.status==='confirmed'),debt=sum(active,due);
        const late=rows.length-active.length,absent=active.filter(x=>x.noShowAt).length;
        return line(b.name,[b.phone,active.length===1?'1 prenotazione':active.length+' prenotazioni',b.userId?(c.points[b.userId]||0)+' punti':'',
          late&&(late===1?'1 disdetta tardiva':late+' disdette tardive'),absent&&(absent===1?'1 assenza':absent+' assenze')].filter(Boolean).join(' · '),
          (active.length?badge(debt?eur(debt)+balanceLabel(active):'Saldato',debt?'a-open':'a-paid'):'')+btn('client','Storico',i,'a-slim'));
      }).join('')||empty('I clienti compaiono dopo la prima prenotazione.'))}`;
  }
  function cash() {
    const unclosed=c.payments.filter(p=>!p.closingId);
    const amounts=Object.keys(labels).map(k=>[labels[k],eur(sum(unclosed.filter(p=>p.method===k),p=>p.amount))]);
    const pending=sorted(c.bookings.filter(b=>b.status==='confirmed'&&due(b)>0&&b.date<=day));
    const unpaid=pending.filter(b=>!verify(b)),historical=pending.filter(verify);
    const paid=c.payments.filter(p=>p.date===day);
    return `<div class="a-split"><h3>Turno aperto</h3>${btn('close','Chiudi cassa','','a-cta','wallet')}</div>
      ${stats([...amounts,['Totale turno',eur(sum(unclosed,p=>p.amount))]])}
      ${periodPicker()}
      ${card('<h3>Da incassare fino al '+short(day)+' · '+eur(sum(unpaid,due))+'</h3>'+(unpaid.map(b=>bookingLine(b)).join('')||empty('Nessuna quota in sospeso.')))}
      ${historical.length?card('<details><summary>Importi storici da verificare · '+historical.length+' prenotazioni</summary><p>I pagamenti effettuati prima del passaggio potrebbero non risultare nello storico.</p>'+historical.map(b=>bookingLine(b)).join('')+'</details>'):''}
      ${card('<h3>Movimenti del giorno · '+eur(sum(paid,p=>p.amount))+'</h3>'+(paid.map(p=>line(p.passId?(p.passKind==='network'?'Carnet multicentro':p.passKind==='gift'?'Vendita gift card':'Vendita carnet'):booking(p.bookingId)?.name||'Pagamento',stamp(p.at)+' · '+paymentName(p),eur(p.amount))).join('')||empty('Nessun movimento.')))}
      ${card('<h3>Chiusure precedenti</h3>'+([...c.closings].reverse().map(x=>line(stamp(x.at)+' · '+x.actor,
        `Contanti ${eur(x.cash)} · Carta ${eur(x.card)} · Online ${eur(x.online)} · Contati ${eur(x.counted)} · ${x.note||''}`,
        badge('Differenza '+eur(x.difference),x.difference?'a-stop':'a-paid'))).join('')||empty('Nessun turno chiuso.')))}`;
  }
  function reportData() {
    let a=day,z=plus(a,1);
    if(range==='week'){a=monday(day);z=plus(a,7)}
    if(range==='month'){a=day.slice(0,7)+'-01';z=plus(a,32).slice(0,7)+'-01'}
    if(range==='year'){a=day.slice(0,4)+'-01-01';z=(+day.slice(0,4)+1)+'-01-01'}
    const days=Math.round((Date.parse(z)-Date.parse(a))/86400000);
    const all=sorted(live().filter(b=>b.date>=a&&b.date<z&&(!filter||b.resourceId===filter)));
    const real=all.filter(b=>b.status==='confirmed');
    const ids=new Set(c.bookings.filter(b=>!filter||b.resourceId===filter).map(b=>b.id));
    const paid=sum(c.payments.filter(p=>p.date>=a&&p.date<z&&(ids.has(p.bookingId)||!filter&&p.passId)),p=>p.amount);
    const windows=new Map(arr(days,i=>{const d=plus(a,i);return [d,closed(d)?[]:opening(d)]}));
    const openMinutes=sum([...windows.values()].flat(),duration);
    const inside=b=>sum(windows.get(b.date)||[],w=>Math.max(0,Math.min(min(w.end),min(b.end))-Math.max(min(w.start),min(b.start))));
    const fields=c.resources.filter(r=>(!filter||filter===r.id)&&(r.active||all.some(b=>b.resourceId===r.id))).map(r=>{
      const rows=real.filter(b=>b.resourceId===r.id);
      const blocked=sum(all.filter(b=>b.status==='block'&&b.resourceId===r.id),inside);
      const mins=sum(rows,duration);
      const capacity=Math.max(0,openMinutes-blocked);
      const used=sum(rows,inside);
      return {field:r.name,n:rows.length,h:hours(mins),pct:capacity?Math.round(used/capacity*100):0,value:sum(rows,b=>b.total)};
    });
    return {a,z,real,paid,fields};
  }
  function reports() {
    const {a,z,real,paid,fields}=reportData();
    return `<div class="a-split">${periodPicker()}${tabs('range',{day:'Giorno',week:'Settimana',month:'Mese',year:'Anno'},range)}</div>
      <div class="a-split"><h3>${short(a)} – ${short(plus(z,-1))}</h3>
      <div class="a-row"><select class="a-input" data-report-field style="width:auto" aria-label="Filtra campo">
      ${opt('','Tutti i campi',filter)+c.resources.map(r=>opt(r.id,r.name,filter)).join('')}</select>
      ${btn('csv','Report Comune · CSV','','a-cta','download')}</div></div>
      ${stats([['Prenotazioni',real.length],['Ore utilizzate',hours(sum(real,duration))],['Valore',eur(sum(real,b=>b.total))],['Incassi nel periodo',eur(paid)]])}
      <div class="a-pair a-mobilefull">
        ${card('<h3>Occupazione per campo</h3><small>La percentuale esclude blocchi e giorni di chiusura.</small><br><br>'+fields.map(f=>
          `<div class="a-split"><strong>${esc(f.field)}</strong><small>${f.h} ore · ${f.pct}%</small></div><div class="a-track"><i style="width:${Math.min(100,f.pct)}%"></i></div>`).join(''))}
        ${card('<h3>Valore prenotazioni</h3><small>Totali registrati, a prescindere dal pagamento.</small><br><br>'+fields.map(f=>
          `<div class="a-split"><strong>${esc(f.field)}</strong><small>${f.n} prenotazioni · ${eur(f.value)}</small></div><div class="a-track"><i style="width:${100*f.value/Math.max(1,...fields.map(x=>x.value))}%;background:var(--green)"></i></div>`).join(''))}
      </div>
      ${card('<h3>Utilizzo per fascia oraria</h3><div class="a-table"><table><thead><tr><th>Fascia</th><th>Ore</th><th>Valore proporzionale</th></tr></thead><tbody>'+
        arr(24,i=>{
          const t=i*60;
          const part=b=>Math.max(0,Math.min(min(b.end),t+60)-Math.max(min(b.start),t));
          return `<tr><td>${hh(t)} – ${hh(t+60)}</td><td>${hours(sum(real,part))}</td><td>${eur(Math.round(sum(real,b=>b.total*part(b)/duration(b))))}</td></tr>`;
        }).join('')+'</tbody></table></div>')}`;
  }
  function exportReport() {
    const {a,z,real,fields}=reportData();
    // Excludes personal contact details, administrative notes and transaction data.
    const rows=[
      [c.name,'Utilizzo impianti',short(a),short(plus(z,-1))],[],
      ['Impianto','Prenotazioni','Ore','Valore (€)'],
      ...fields.map(f=>[f.field,f.n,f.h,decimal(f.value).replace('.',',')]),
      ['Totale',real.length,hours(sum(real,duration)),decimal(sum(real,b=>b.total)).replace('.',',')],[],
      ['Data','Impianto','Attività','Inizio','Fine','Ore','Valore (€)'],
      ...real.map(b=>[short(b.date),field(b),b.sport,b.start,b.end,hours(duration(b)),decimal(b.total).replace('.',',')])
    ];
    const safe=v=>'"'+String(typeof v==='number'?String(v).replace('.',','):v??'').replace(/^\s*[=+@\-\t\r\n]/,"'$&").replaceAll('"','""')+'"';
    const file=new Blob(['\ufeff'+rows.map(row=>row.map(safe).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(file);
    link.download='Utilizzo-impianti-'+a+'_'+plus(z,-1)+'.csv';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  function settings() {
    return card(`<div class="a-split"><h3>Impianti del centro</h3>${btn('resource','Aggiungi campo','','a-slim','plus')}</div>`+
      c.resources.map(r=>line(r.name+(r.active?'':' · Inattivo'),r.sports.map(s=>s+' '+eur(r.rates[s])+'/h').join(' · ')+(r.weekly?' · Fasce personalizzate':''),actions(btn('week','Orari e fasce',r.id,'a-slim')+btn('resource','Modifica',r.id,'a-slim')))).join(''))+
      card('<h3>Disdette</h3>'+line('Preavviso · '+hoursLabel(c.cancellationHours??defaultNotice),
        'Per le nuove prenotazioni. Le disdette sotto la soglia sono segnalate come tardive e liberano comunque il campo.',
        btn('cancellationPolicy','Modifica','','a-slim','edit')))+
      card(`<div class="a-split"><h3>Servizi e premi</h3>${btn('extras','Tariffe','','a-slim','edit')}</div>`+
        Object.entries({...extras,reward:'Premio ogni 10 punti'}).map(([k,t])=>line(t,'',eur(c.settings[k]))).join(''))+
      card(`<div class="a-split"><h3>Offerte last minute</h3>${btn('offer','Nuova offerta','','a-slim','plus')}</div>
        <p class="a-sub">Si applica la migliore offerta tra quelle valide. Le tariffe delle prenotazioni esistenti restano invariate.</p>`+
        c.settings.discounts.map((d,i)=>line(res(d.resourceId)?.name,`Entro ${d.hours} ore · ${d.start} – ${d.end} · ${eur(d.price)}/h`,btn('offer','Modifica',i,'a-slim')+btn('removeOffer','Elimina',i,'a-danger a-slim'))).join(''));
  }
  function saveSettings(settings=c.settings,resources=c.resources) {return h.run({type:'settings',resources,settings})}
  function editResource(id) {
    const r=res(id);
    dialog(r?'Modifica campo':'Nuovo campo',
      input('name','Nome',r?.name,'text','required maxlength="60"')+
      check('active','Attivo',r?.active??true)+check('indoor','Al coperto',r?.indoor??true)+
      `<label>Sport e tariffa oraria (€)<textarea name="rates" rows="5" required placeholder="Calcetto 55&#10;Tennis 20">${esc(r?r.sports.map(s=>s+' '+decimal(r.rates[s])).join('\n'):'')}</textarea></label>
       <small>Una voce per riga, ad esempio “Calcetto 55” oppure “Tennis 20”.</small>`+submit('Salva campo'),async d=>{
        const entries=d.rates.trim().split('\n').map(l=>{
          const m=l.trim().match(/^(.+?)\s+(\d+(?:[,.]\d{1,2})?)$/);
          if(!m||['__proto__','constructor','prototype'].includes(m[1]))throw new Error('Indica lo sport e il prezzo su ogni riga');
          return [m[1],cents(m[2])];
        });
        const item={...r,id:r?.id||crypto.randomUUID(),name:d.name.trim(),active:!!d.active,indoor:!!d.indoor,sports:entries.map(x=>x[0]),rates:Object.fromEntries(entries)};
        await saveSettings(c.settings,r?c.resources.map(x=>x.id===id?item:x):[...c.resources,item]);
      });
  }
  function editOffer(id) {
    const ds=[...c.settings.discounts],i=id===''?ds.length:+id,d=ds[i]||{};
    const hours=normalizeSchedule(c.schedule).flat(),{first,last}=bounds(hours,[]);
    dialog('Offerta last minute',choices('resourceId','Campo',active().map(r=>opt(r.id,r.name,d.resourceId)).join(''))+
      pair(input('hours','Ore prima',d.hours||6,'number','min="1" required'),money('price','Prezzo orario',d.price??5000))+
      pair(choices('start','Dalle',times().map(t=>opt(t,t,d.start||hh(first))).join('')),
           choices('end','Alle',times(30,1470).map(t=>opt(t,t,d.end||hh(last))).join('')))+
      submit('Salva offerta'),async v=>{
        if(v.end<=v.start)throw new Error('Controlla la fascia oraria');
        ds[i]={resourceId:v.resourceId,start:v.start,end:v.end,hours:+v.hours,price:cents(v.price)};
        await saveSettings({...c.settings,discounts:ds});
      });
  }
  function summary(b) {
    return note(`<strong>${esc(label(b))}</strong> · ${esc(field(b))}<br>${short(b.date)} · ${b.start} – ${b.end} · ${esc(b.sport||'Blocco')}`);
  }
  function showBooking(b) {
    if(b.courseId&&h.single&&window.courtsAuth?.staff){
      location.assign('/area?vista=servizi&da=gestore&pannello=courses&center='+encodeURIComponent(c.id));
      return;
    }
    const stopped=b.status==='block';
    const items=overview()?[]:Object.entries(extras).filter(([k])=>b.extras?.[k]).map(([k,t])=>b.extras[k]+' × '+t);
    const services=overview()?serviceIcons(h,serviceIndex(c)(b),true):'';
    const text=[b.phone,b.note,items.join(' · ')].filter(Boolean).map(esc).join('<br>');
    const payments=c.payments.filter(p=>p.bookingId===b.id);
    const amount=!stopped&&due(b)>0;
    const shares=(b.shares||[]).filter(s=>s.paid<s.amount);
    const attendance=!stopped&&managers()&&startsAt(b)<=Date.parse(h.ctx.now)
      ?btn('noShow',b.noShowAt?'Rimuovi assenza':'Segna assenza',b.id,'','users'):'';
    const form=dialog(stopped?'Blocco campo':'Prenotazione',
      summary(b)+services+(verify(b)?note(verifyNote):'')+(text?`<p>${text}</p>`:'')+
      (stopped?'':stats([['Totale',eur(b.total)],[b.networkRedemption?'Con carnet':'Incassato',eur(b.paid)],['Residuo',eur(due(b))]]))+
      (b.networkRedemption?note('Saldato con carnet multicentro. Per modifiche consulta il registro della rete.'):'')+
      (b.extension30?note('Mezz’ora aggiuntiva confermata · '+eur(b.extension30.price)):'')+
      (b.noShowAt?note('Assenza registrata il '+esc(stamp(b.noShowAt))+'. Rimuovila per modificare o disdire la prenotazione.'):'')+
      actions((b.noShowAt||b.networkRedemption?'':btn('move','Modifica',b.id,'','edit'))+(b.paid||b.noShowAt?'':btn('cancel',stopped?'Rimuovi blocco':'Disdici',b.id,'a-danger','trash'))+attendance+(stopped?'':btn('receipt','Ricevuta',b.id,'','download')))+
      (payments.length?'<div>'+payments.map(p=>paymentLine(b,p)).join('')+'</div>':'')+
      (amount?'<h3>'+ (h.practice?'Simula un pagamento':'Registra pagamento')+'</h3>'+
        (depositDue(b)?note('Caparra da incassare · '+eur(depositDue(b))+' '+btn('prefill','Intero saldo',b.id,'a-slim')):b.deposit?note('Caparra versata'):'')+
        '<small>Per un acconto inserisci solo la somma ricevuta. Il residuo resta da incassare.</small>'+
        (b.shares?.length>1?choices('share','Quota',opt('0','Intero saldo',0)+shares.map(s=>opt(s.index,'Quota '+s.index+' · '+eur(s.amount-s.paid))).join('')):'')+
        pair(money('amount','Importo',depositDue(b)||due(b)),method())+
        '<small data-residual></small>'+submit(h.practice?'Registra nella demo':'Registra pagamento'):''),
      async d=>{if(!amount)return false;await h.run({type:'pay',id:b.id,amount:cents(d.amount),method:d.method,part:+d.share||undefined})});
    if(form.elements.amount){
      const update=()=>{
        const value=cents(form.elements.amount.value),target=form.querySelector('[data-residual]');
        const part=shares.find(s=>s.index===+form.elements.share?.value);
        const limit=part?part.amount-part.paid:due(b);
        form.elements.amount.max=decimal(limit);
        form.elements.amount.min='0.01';
        target.textContent=value>0&&value<=limit?(value===due(b)?'Saldo completo':'Residuo dopo il pagamento · '+eur(due(b)-value)):'Inserisci un importo fino a '+eur(limit);
      };
      form.elements.amount.addEventListener('input',update);update();
    }
    if(form.elements.share)form.elements.share.onchange=()=>{
      const s=shares.find(x=>x.index===+form.elements.share.value);
      form.elements.amount.value=decimal(s?s.amount-s.paid:due(b));
      form.elements.amount.dispatchEvent(new Event('input'));
    };
  }
  function paymentName(p){
    return (p.refundOf?'Rimborso · ':p.deposit?(p.deposit===p.amount?'Caparra · ':'Inclusa caparra · '):'')+(p.simulated?(p.method==='online'?'Online simulato':'Demo · '+labels[p.method]):labels[p.method]);
  }
  function paymentLine(b,p){
    const remaining=managers()?availableRefund(c.payments,b,p,h.practice):0;
    const label=paymentName(p)+(p.part?' · Quota '+p.part:'')+(p.refundOf?' · '+p.reason+' · '+p.actor:'');
    return line(stamp(p.at),label,eur(p.amount)+(remaining?btn('refund','Rimborso',p.id,'a-slim'):''));
  }
  function refundForm(id){
    const original=c.payments.find(p=>p.id===id);
    const b=booking(original?.bookingId);
    const left=availableRefund(c.payments,b,original,h.practice);
    if(!managers()||!left)return h.toast('Riapri la prenotazione e verifica il movimento.');
    const form=dialog(h.practice?'Simula un rimborso':'Registra un rimborso',
      summary(b)+note(esc(paymentName(original))+' · '+esc(stamp(original.at))+' · Rimborsabile '+eur(left))+
      money('amount','Importo restituito',left)+input('reason','Motivo','','text','minlength="3" maxlength="200" required')+
      note(h.practice?'La prova modifica solo il saldo dimostrativo.':'Questa operazione registra il rimborso in cassa. Restituisci prima la somma tramite il metodo originale. La prenotazione resta attiva fino alla disdetta.')+
      check('confirmed',h.practice?'Confermo la simulazione':'Ho già restituito la somma al cliente')+submit(h.practice?'Simula rimborso':'Registra rimborso'),
      async d=>{
        if(!d.confirmed)throw Error('Conferma la restituzione della somma.');
        await h.run({type:'refund',id:b.id,paymentId:id,amount:cents(d.amount),reason:d.reason,confirmed:true,expectedRemaining:left});
        showBooking(booking(b.id));
        return false;
      });
    form.elements.amount.min='0.01';
    form.elements.amount.max=decimal(left);
    form.elements.confirmed.required=true;
  }
  function receipt(b) {
    dialog('Riepilogo prenotazione',`<div id="a-receipt" class="a-stack"><h3>${esc(c.name)}</h3>
      <small>${esc(c.address)} · ${esc(c.city)}</small>${summary(b)}
      <small>Riferimento ${esc(b.id)}</small><div>
      ${line('Totale','',eur(b.total))}${c.payments.filter(p=>p.bookingId===b.id).map(p=>line(paymentName(p),stamp(p.at),eur(p.amount))).join('')}
      ${b.networkRedemption?line('Saldato con carnet multicentro','Nessun nuovo incasso',eur(b.paid)):line('Incassato','',eur(b.paid))}${line('Residuo','',eur(due(b)))}</div>
      <small>${h.practice?'DEMO · Nessun pagamento reale · ':''}Riepilogo non fiscale</small></div>`+btn('print','Stampa o salva PDF','','a-cta'));
  }
  const method = () => choices('method','Metodo',['cash','card'].filter(k=>paymentRules(c)[k]).map(k=>opt(k,labels[k])).join(''));
  async function review(s,type,until=s.until) {
    const model={...s,until};
    if(type==='approveSeries'||type==='renewSeries') {
      if(!s.custom)delete model.total;
      if(type==='renewSeries') {
        model.skip=[];
        model.date=s.cadenceFrom||s.date;
        while(model.date<=s.until)model.date=plus(model.date,s.interval||7);
      }
    }
    const p=await h.run({...model,type:'seriesPreview'});
    const form=dialog('Verifica abbonamento',summary(model)+
      '<p class="a-sub">Togli la spunta alle date da saltare. I conflitti sono già esclusi.</p><div>'+
      p.rows.map(r=>r.status==='available'?
        `<label class="a-line a-check"><input type="checkbox" name="date" value="${r.date}" checked>
          <span class="a-grow">${short(r.date)}</span>${eur(r.total)}</label>`:
        line(short(r.date),r.conflict?[r.conflict.name,r.conflict.start+' – '+r.conflict.end,'Alternative '+(r.alternatives.join(', ')||'non disponibili')].join(' · '):'Data esclusa',badge('Esclusa','a-stop'))).join('')+
      '</div><div data-series-total></div>'+submit(type==='approveSeries'?'Approva date selezionate':type==='renewSeries'?'Rinnova abbonamento':'Conferma abbonamento'),async()=>{
        const selected=new Set(new FormData(form).getAll('date'));
        const skip=p.rows.filter(r=>!selected.has(r.date)).map(r=>r.date);
        const result=await h.run(type==='series'?{...model,type,skip}:{type,id:s.id,until,skip});
        h.close();h.toast(result.count+' date salvate');
      });
    const subtotal=()=>{
      const ids=new Set(new FormData(form).getAll('date'));
      const selected=p.rows.filter(r=>ids.has(r.date));
      form.querySelector('[data-series-total]').innerHTML=note(selected.length+' date · '+eur(sum(selected,x=>x.total)));
      form.querySelector('button[type=submit]').disabled=!selected.length;
    };
    form.onchange=subtotal;subtotal();
  }
  function editBooking(b=null,rid=b?.resourceId,at=b?.start,mode='book') {
    const r=active().find(x=>x.id===rid)||active()[0];
    if(!r||!active().length)return h.toast('Configura un campo attivo prima di prenotare');
    const moving=!!b,date=b?.date||day;
    const block=mode==='block'||b?.status==='block', multi=mode==='series';
    const planning=moving&&b.originTable==='bookings'&&b.csv?.source==='planning'&&
      !b.courseId&&!b.seriesId&&(block?b.csv.kind==='course':b.csv.kind==='csi');
    if(!moving&&mode==='book'&&at&&scheduled(c,date,at,hh(min(at)+30),r.id)&&!scheduled(c,date,at,hh(min(at)+60),r.id))
      return editBooking(null,r.id,at,'block');
    const mins=moving?duration(b):block?30:60;
    const start=at||'19:00';
    const courts=active().filter(x=>!planning||!block||x.sports.includes(b.sport)).map(x=>opt(x.id,x.name,r.id)).join('');
    const unspecified=(b?.originTable==='bookings'||b?.inheritedSport)&&b.sport==='Non indicato';
    const sportOptions=(court,selected)=>[...new Set([...(unspecified?[b.sport]:[]),...court.sports])].map(s=>opt(s,s,selected)).join('');
    const dropdowns=pair(choices('resourceId','Campo',courts),block?input('date','Data',date,'date','required'):choices('sport','Sport',sportOptions(r,b?.sport)))+
      (block?'':input('date','Data',date,'date','required'))+
      (planning?pair(input('start','Inizio',start,'time','required step="60"'),
        input('end','Fine',hh((min(start)+mins)%1440),'time','required step="60"'))+
        '<small>Puoi modificare anche i minuti. Per terminare a mezzanotte indica le 00:00.</small>':
        pair(choices('start','Inizio',''),choices('end','Fine','')));
    const controls=moving?summary(b):`<div class="a-tools">
      ${[['book','Singola'],['series','Abbonamento'],['block','Blocco']].map(([k,t])=>btn('switch',t,k,'a-slim '+(mode===k?'a-on':''))).join('')}</div>`;
    const services=Object.keys(extras).map(k=>{
      const t=extras[k]+' · '+eur(c.settings[k]);
      return k==='pizza'||k==='drink'?input(k,t,0,'number','min="0" max="100"'):check(k,t);
    }).join('');
    let custom=!!b?.custom||!!b?.paid||b?.originTable==='bookings',changed=false;
    const form=dialog(moving?'Modifica prenotazione':block?'Blocco campo':multi?'Abbonamento':'Nuova prenotazione',controls+dropdowns+
      (multi?pair(input('until','Fino al',plus(date,28),'date','required'),choices('interval','Frequenza',opt('7','Ogni settimana')+opt('14','Ogni 2 settimane'))):'')+
      (b?.seriesId?choices('scope','Applica a',opt('single','Questa data')+opt('future','Questa e tutte le seguenti')):'')+
      (moving?'':block?input('note','Motivo blocco','','text','required maxlength="100"'):
        pair(input('name','Cliente','','text','required maxlength="100" list="a-names"'),input('phone','Telefono','','tel','maxlength="30"'))+
        '<datalist id="a-names">'+clientGroups().map(rows=>opt(rows.at(-1).name,rows.at(-1).phone||rows.at(-1).name)).join('')+'</datalist>'+
        (h.whatsapp&&(!h.single||!multi)?check('whatsapp',h.single?'Conferma via WhatsApp autorizzata':'Conferma e promemoria WhatsApp autorizzati'):'')+
        '<details><summary>Servizi e quote</summary><div class="a-stack">'+services+input('parts','Numero di quote',1,'number','min="1" max="30"')+'</div></details>')+
      (block?'':`<div class="a-note a-stack"><span data-estimate></span>${b?.paid?'':money('total','Prezzo finale',b?.total||0)}
       ${b?.paid?'':btn('standard','Usa tariffa calcolata','','a-slim')}</div>`+
       (moving?'':input('note','Nota o motivo dello sconto','','text','maxlength="500"')))+
      '<div data-conflict aria-live="polite"></div>'+
      (block||moving?'':'<small>Disdetta · Preavviso di '+hoursLabel(c.cancellationHours??defaultNotice)+'</small>')+
      submit(moving?'Conferma modifica':block?'Blocca campo':multi?'Verifica le date':'Salva prenotazione'),
      async d=>{
        const a=read();
        if(!a.start||!a.end||!scheduled(c,a.date,a.start,a.end,a.resourceId))throw Error('Seleziona un orario di apertura del centro.');
        if(multi){await review(a,'series');return false}
        if(moving&&d.scope==='future'&&!window.confirm('Aggiornare questa data e tutte le successive dello stesso abbonamento?'))return false;
        const result=await h.run(a);
        day=d.date;
        if(h.single&&min(a.start)<afternoon){morning=true;scroll=null}
        if(page==='calendar')h.render();
        h.close();
        if(result?.whatsappIssue){
          const issue=result.whatsappIssue==='meta190'?'WhatsApp non inviato. Verifica l’autorizzazione Meta (190).':
            result.whatsappIssue==='notSent'?'WhatsApp non inviato.':'Invio WhatsApp non verificato.';
          h.toast('Prenotazione salvata. '+issue+' Avvisa il cliente.');
        }else h.toast(moving?(result.count||1)+' modifiche salvate':block?'Campo bloccato':'Prenotazione salvata');
      });
    const f=form.elements;
    const field=()=>f.resourceId?.value||r.id;
    const timesOn=(date,n)=>date?times().filter(t=>scheduled(c,date,t,hh(min(t)+n),field())):[];
    const read=()=>{
      const d=Object.fromEntries(new FormData(form));
      const a={type:moving?'move':mode,resourceId:d.resourceId,date:d.date,start:d.start,end:d.end,sport:d.sport};
      if(planning&&a.end==='00:00')a.end='24:00';
      if(moving)Object.assign(a,{id:b.id,scope:d.scope});
      else {
        a.note=d.note;
        if(!block) Object.assign(a,{name:d.name,phone:d.phone,whatsapp:!!d.whatsapp,parts:+d.parts,
          extras:Object.fromEntries(Object.keys(extras).map(k=>[k,d[k]==='on'?1:+d[k]||0]))});
      }
      if(!block&&custom&&d.total!==undefined&&(!moving||changed))a.total=cents(d.total);
      if(multi)Object.assign(a,{until:d.until,interval:+d.interval});
      return a;
    };
    const ends=(n)=>{
      const selected=f.start.value,t=min(selected);
      const ends=selected?arr(block?48:19,i=>t+(block?30:60)+30*i)
        .filter(x=>x<=1440&&scheduled(c,f.date.value,selected,hh(x),field())):[];
      const preferred=ends.length?hh(Math.min(t+n,ends.at(-1))):'';
      f.end.innerHTML=ends.map(x=>opt(hh(x),hh(x),preferred)).join('');
    };
    const starts=(wanted)=>{
      const choices=timesOn(f.date.value,block?30:60);
      const preferred=choices.includes(wanted)?wanted:choices.find(t=>t>=wanted)||choices[0];
      const oldSlot=moving&&f.date.value===b.date&&wanted===b.start&&
        (!choices.includes(wanted)||!scheduled(c,b.date,b.start,b.end,field()));
      f.start.innerHTML=(oldSlot?opt('','Scegli un nuovo orario',''):'')+choices.map(t=>opt(t,t,oldSlot?'':preferred)).join('');
      ends(mins);
    };
    if(!planning)starts(start);
    const update=()=>{
      const a=read();
      const conflict=form.querySelector('[data-conflict]');
      if(!a.date||!a.start||!a.end||planning&&!scheduled(c,a.date,a.start,a.end,a.resourceId)){
        conflict.hidden=false;
        conflict.innerHTML=note(!a.date?'Scegli una data.':closed(a.date)?'Centro chiuso · '+esc(closed(a.date).reason):
          planning?'Controlla inizio, fine e apertura del campo.':
          f.start.options.length?'Scegli una nuova fascia di apertura o cambia data.':'Nessuna fascia utile. Scegli un’altra data.');
        const estimate=form.querySelector('[data-estimate]');
        if(estimate)estimate.textContent='';
        form.querySelector('button[type=submit]').disabled=true;
        return;
      }
      const shut=closed(a.date);
      if(shut){
        const estimate=form.querySelector('[data-estimate]');
        if(estimate)estimate.textContent='';
        conflict.hidden=false;
        conflict.innerHTML=note('Centro chiuso · '+esc(shut.reason))+(multi?note('Questa data sarà esclusa dalla serie.'):'');
        form.querySelector('button[type=submit]').disabled=!multi;
        return;
      }
      conflict.hidden=true;
      const unknown=unspecified&&a.sport===b.sport;
      const standard=form.querySelector('[data-a=standard]');
      if(standard)standard.disabled=!!unknown;
      if(unknown){
        form.querySelector('[data-estimate]').textContent='Sport non indicato. Prezzo importato · '+eur(b.total);
      }else if(!block) {
        let q;
        try{q=planning?{total:fieldPrice(res(a.resourceId),a.sport,a.date,a.start,a.end)}:
          h.quote({...a,total:undefined,extras:moving?b.extras:a.extras})}
        catch(error){
          form.querySelector('[data-estimate]').textContent=error.message;
          form.querySelector('button[type=submit]').disabled=true;
          return;
        }
        const keep=moving&&b.resourceId===a.resourceId&&b.sport===a.sport&&duration(b)===duration(a)&&(!res(a.resourceId)?.weekly||a.date===b.date&&a.start===b.start)&&!changed;
        if(!custom&&f.total)f.total.value=decimal(keep?b.total:Math.max(0,q.total-(b?.reward||0)));
        form.querySelector('[data-estimate]').textContent=(multi?'Prima data · ':'')+'Tariffa '+eur(q.total)+(b?.paid?' · Totale invariato '+eur(b.total):custom?' · Prezzo personalizzato':'');
      }
      const clash=live().find(x=>x.id!==b?.id&&slotOverlap(c,x,a));
      const n=form.querySelector('[data-conflict]');
      n.hidden=!clash;
      if(clash){
        const alt=planning?[]:h.slots({...a,minutes:duration(a)}).sort((x,y)=>Math.abs(min(x)-min(a.start))-Math.abs(min(y)-min(a.start))).slice(0,3);
        n.innerHTML=`<div class="a-note a-error">Occupato · ${esc(label(clash))} ${clash.start} – ${clash.end}
          ${actions(alt.map(t=>btn('alternate',t,t,'a-slim')).join(''))}</div>`;
      }
      form.querySelector('button[type=submit]').disabled=!!clash&&!multi;
    };
    form.oninput=e=>{
      if(e.target===f.total&&f.total){custom=true;changed=true}
      if(e.target===f.resourceId){
        const r=res(f.resourceId.value);
        if(f.sport)f.sport.innerHTML=sportOptions(r,f.sport.value);
      }
      if(!planning&&(e.target===f.date||e.target===f.resourceId))starts(f.start.value||start);
      if(!planning&&e.target===f.start)ends(mins);
      update();
    };
    form.onchange=e=>{
      if(e.target.name==='name'&&f.phone&&!f.phone.value) {
        const rows=clientGroups().filter(rows=>rows.at(-1).name===e.target.value);
        if(rows.length===1)f.phone.value=rows[0].at(-1).phone||'';
      }
    };
    form.querySelectorAll('[data-a=switch]').forEach(x=>x.onclick=e=>{
      e.stopPropagation();
      const t=x.dataset.id!=='block'&&f.start.value&&!scheduled(c,f.date.value,f.start.value,hh(min(f.start.value)+60),f.resourceId.value)?
        timesOn(f.date.value,60).filter(t=>t<f.start.value).at(-1):f.start.value;
      const old=day;day=f.date.value||day;editBooking(null,f.resourceId.value,t,x.dataset.id);day=old;
    });
    const reset=form.querySelector('[data-a=standard]');
    if(reset)reset.onclick=e=>{e.stopPropagation();custom=false;changed=true;update();if(moving)custom=true};
    form.querySelector('[data-conflict]').onclick=e=>{
      const el=e.target.closest('[data-a=alternate]');if(!el)return;
      e.stopPropagation();const d=duration(read());f.start.value=el.dataset.id;ends(d);update();
    };
    update();
  }
  function ledger(rows) {
    const open=rows.filter(b=>b.status==='confirmed'&&due(b)>0);
    const details=rows.map(b=>b.status==='cancelled'?
      line(short(b.date)+' · '+b.start+' – '+b.end,field(b)+' · '+stamp(b.cancelledAt),badge('Disdetta tardiva','a-stop')):open.includes(b)?
      `<label class="a-check a-line"><input type="checkbox" name="dates" value="${esc(b.id)}" ${!verify(b)&&b.date.slice(0,7)===day.slice(0,7)?'checked':''}>
      <span class="a-grow">${short(b.date)} · ${b.start} – ${b.end}<br>${esc(field(b))}${b.noShowAt?' · Assente':''}</span>${eur(due(b))}${btn('info','Apri',b.id,'a-slim')}</label>`:
      bookingLine(b)).join('');
    const form=dialog('Storico e saldo',
      (open.some(verify)?note('Verifica i pagamenti già ricevuti. Le date importate non sono preselezionate.'):'')+
      (open.length?'<p class="a-sub">Seleziona le date da saldare insieme. Mese di riferimento · '+esc(fmt(day,{month:'long',year:'numeric'}))+'.</p>':'')+
      '<div>'+(details||empty('Nessuna data attiva.'))+'</div>'+
      (open.length?'<div data-batch></div>'+method()+submit('Incassa date selezionate'):''),
      async d=>{
        if(!open.length)return false;
        const ids=new FormData(form).getAll('dates');
        const result=await h.run({type:'payBatch',ids,method:d.method});
        h.close();h.toast('Incasso registrato · '+eur(result.total));
      });
    if(!open.length)return;
    const update=()=>{
      const ids=new Set(new FormData(form).getAll('dates'));
      form.querySelector('[data-batch]').innerHTML=note(ids.size+' date · '+eur(sum(open.filter(b=>ids.has(b.id)),due)));
      form.querySelector('button[type=submit]').disabled=!ids.size;
    };
    form.onchange=update;update();
  }
  function offers() {
    const rows=sorted(c.waitlist.filter(w=>['waiting','offered'].includes(w.status)));
    return card(rows.map(w=>line(field(w)+' · '+short(w.date)+' · '+w.start+' – '+w.end,w.phone||'Contatto in app',
      badge(w.status==='offered'?'Opzione fino al '+stamp(w.expiresAt):'In attesa',w.status==='offered'?'a-open':'a-stop')+
      btn('leaveWait','Rimuovi',w.id,'a-slim'))).join('')||empty('Nessuna richiesta in attesa.'));
  }
  function trash() {
    return card(sorted(c.bookings.filter(b=>b.status==='cancelled')).reverse().map(b=>line(label(b)+' · '+field(b),
      short(b.date)+' · '+b.start+' – '+b.end+' · '+(b.reason||'Disdetta')+(b.customerCancellation?' · Richiesta del cliente il '+stamp(b.cancelledAt):''),
      (b.lateCancellation?badge('Disdetta tardiva','a-stop'):'')+btn('restore','Ripristina',b.id,'a-slim','refresh')))
      .join('')||empty('Nessuna prenotazione nel cestino.'));
  }
  function history() {
    return card(c.audit.map(x=>line(x.action+' · '+x.actor,x.detail||'',esc(stamp(x.at)))).join('')||empty('Nessuna modifica registrata.'));
  }
  const pages={calendar,closures,cash,series:seriesList,settings,reports,clients,offers,trash,history};
  function render(host) {
    h=host; c=h.c; esc=h.esc; eur=h.eur; icon=h.icon;
    if(!h.isStaff)return '';
    const ctx=[c.id,h.u.id,h.u.role,!!h.single,!!h.tap].join('|');
    if(key!==ctx) {
      key=ctx;day=h.today;page='calendar';zoom=h.tap&&h.single?100:h.single?56:44;filter='';range='month';scroll=null;
      if(h.tap&&/^\d{4}-\d{2}-\d{2}$/.test(h.demoDate||'')&&Number.isFinite(Date.parse(h.demoDate))&&new Date(h.demoDate).toISOString().slice(0,10)===h.demoDate&&Math.abs(Date.parse(h.demoDate)-Date.parse(day))<400*86400000)day=h.demoDate;
      if(h.tap&&managers()&&h.pannello==='campi')page='settings';
      morning=false;view=defaultView();
    }
    const nav=Object.entries(screens).filter(([id])=>!['settings','closures'].includes(id)||managers());
    const links=(page==='calendar'?'':hoursLink())+btn('go','Assistente','assistant','a-slim','sparkles')+
      (managers()?btn('go',h.tap?'Importa file':'Importa BGT','import','a-slim','download'):'')+
      btn('go',h.u.role==='owner'?'Accessi':'Centro','settings','a-slim','shield');
    const compact=overview();
    const menu=`<div class="a-mobile-nav"><select class="a-input" data-a-page aria-label="Sezione gestionale">${nav.map(([id,[t]])=>opt(id,t,page)).join('')}</select></div>`;
    const newBooking=btn('new','Prenotazione','','a-cta','plus');
    const calendarAction=closed(day)&&view!=='week'?badge('Chiuso','a-stop')
      :compact?newBooking.replace('type=', 'aria-label="Nuova prenotazione" type='):newBooking;
    return `<section class="adm a-stack" id="a-office"${h.single&&page==='calendar'?' data-schedule=""':''}${compact?' data-overview=""':''}>
      ${compact?'':menu}
      <nav class="a-tools a-desktop-nav" aria-label="Gestione campi">${nav.map(([id,[t,s]])=>btn('nav',t,id,'a-tab '+(page===id?'a-on':''),s)).join('')}${compact?hoursLink():''}</nav>
      <div class="a-split a-heading">${compact?menu:''}<h2 class="a-h">${compact?centerHeading(h):''}${screens[page][0]}</h2>${page==='calendar'?calendarAction:page==='closures'?btn('newClosure','Nuova chiusura','','a-cta','plus'):page==='series'?btn('newSeries','Abbonamento','','a-cta','plus'):''}</div>
      ${page==='calendar'&&managers()&&h.tap&&!compact?actions(btn('nav','Campi e tariffe','settings','a-slim','court')+hoursLink()):''}
      ${pages[page]()}
      <div class="a-row">${links}${compact?hoursLink():''}</div></section>`;
  }
  function act(type,id,el) {
    const b=booking(id),s=c.series.find(x=>x.id===id);
    switch(type){
      case 'nav':page=id;break;
      case 'go':return h.go(id);
      case 'prev':case 'next':{
        const n=type==='prev'?-1:1;
        if(page==='reports'&&['month','year'].includes(range)){
          const d=new Date(day.slice(0,7)+'-01T12:00Z');
          d.setUTCMonth(d.getUTCMonth()+n*(range==='month'?1:12));day=d.toISOString().slice(0,10);
        }else day=plus(day,n*((page==='reports'?range==='week':page==='calendar'&&view==='week')?7:1));
        scroll=null;break;
      }
      case 'today':day=h.today;scroll=null;break;
      case 'view':view=id;scroll=null;break;
      case 'range':range=id;break;
      case 'newClosure':return setClosure();
      case 'reopen':return reopen(id);
      case 'day':page='calendar';day=id;view=defaultView();scroll=null;break;
      case 'morning':{
        if(!h.single)return;
        morning=!morning;
        scroll={top:0,left:scroll?.left??0};
        h.render();
        document.querySelector('#a-office .a-morning')?.focus?.({preventScroll:true});
        return;
      }
      case 'zoom':{
        if(overview()){
          const n=id==='fit'?100:Math.max(100,Math.min(250,zoom+Number(id)));
          if(scroll)scroll={top:scroll.top*n/zoom,left:n===100?0:scroll.left*n/zoom};
          zoom=n;
          h.render();
          document.querySelector('#a-office .a-zoom [data-id="fit"]')?.focus({preventScroll:true});
          return;
        }
        const n=Math.max(32,Math.min(68,zoom+Number(id)));
        if(scroll)scroll.top=scroll.top*n/zoom;
        zoom=n;break;
      }
      case 'new':return editBooking();
      case 'newSeries':return editBooking(null,null,null,'series');
      case 'slot':return editBooking(null,id,el.dataset.time);
      case 'move':return editBooking(b);
      case 'info':return showBooking(b);
      case 'refund':return refundForm(id);
      case 'prefill':{
        const {amount,share}=el.form.elements;
        if(share)share.value='0';
        amount.value=decimal(due(b));
        amount.dispatchEvent(new Event('input'));
        return;
      }
      case 'receipt':return receipt(b);
      case 'print':return window.print();
      case 'cancellationPolicy':return dialog('Preavviso di disdetta',
        input('hours','Ore di preavviso',c.cancellationHours??defaultNotice,'number','required min="0" max="'+maxNotice+'" step="1"')+
        note('Da 0 a '+maxNotice+' ore. Imposta 0 per disattivare la segnalazione. La regola vale per le nuove prenotazioni. Nessuna penale automatica.')+
        submit('Salva preavviso'),d=>h.run({type,hours:Number(d.hours)}));
      case 'noShow':return dialog(b.noShowAt?'Rimuovi assenza':'Il cliente non si è presentato?',summary(b)+
        note('La segnalazione è interna al centro. La prenotazione e gli importi restano invariati.')+
        submit(b.noShowAt?'Rimuovi assenza':'Conferma assenza'),()=>h.run({type,id,absent:!b.noShowAt}));
      case 'cancel':return dialog('Conferma disdetta',summary(b)+
        (b.status==='confirmed'&&startsAt(b)>Date.parse(h.ctx.now)?
          check('customerRequest','Disdetta richiesta dal cliente')+
          (isLate(b,h.ctx.now)?note('Se è il cliente a disdire, la richiesta sarà segnalata come tardiva. Preavviso previsto · '+hoursLabel(b.cancellationHours)):''):'')+
        input('reason','Motivo facoltativo','','text','maxlength="200"')+submit('Sposta nel cestino'),
        d=>h.run({type,id,reason:d.reason,customerRequest:!!d.customerRequest}));
      case 'restore':return dialog('Ripristina',summary(b)+submit('Conferma ripristino'),()=>h.run({type,id}));
      case 'review':return review(s,'approveSeries');
      case 'reject':return dialog('Rifiuta richiesta',summary(s)+submit('Conferma rifiuto'),()=>h.run({type:'rejectSeries',id}));
      case 'renew':return dialog('Rinnova abbonamento',summary(s)+note('Fine attuale · '+short(s.until))+input('until','Nuova scadenza',plus(s.until,28),'date','required')+submit('Verifica date'),async d=>{await review(s,'renewSeries',d.until);return false});
      case 'pause':case 'resume': {
        const pause=type==='pause';
        return dialog(pause?'Sospendi abbonamento':'Riprendi abbonamento',summary(s)+
          note(pause?'Verranno sospese solo le date senza incassi.':'Verranno ripristinate solo le date sospese.')+
          pair(input('from','Dal',s.date<h.today&&h.today<=s.until?h.today:s.date,'date','required'),input('until','Al',s.until,'date','required'))+
          (pause?input('reason','Motivo'):'')+submit(pause?'Conferma sospensione':'Ripristina date'),
          async d=>{const r=await h.run({type:pause?'pauseSeries':'resumeSeries',id,...d});h.close();h.toast(r.count+' date aggiornate')});
      }
      case 'dates':return ledger(sorted(c.bookings.filter(b=>b.seriesId===id&&b.status==='confirmed')));
      case 'client':return ledger(clientGroups(true)[Number(id)]);
      case 'close':{
        const amount=sum(c.payments.filter(p=>!p.closingId&&p.method==='cash'),p=>p.amount);
        return dialog('Chiusura cassa',note('Chiude tutti i pagamenti dal turno precedente. Contanti attesi '+eur(amount))+
          money('counted','Contanti contati',Math.max(0,amount))+input('note','Note')+submit('Conferma chiusura'),d=>h.run({type,counted:cents(d.counted),note:d.note}));
      }
      case 'leaveWait':return dialog('Rimuovi dalla lista',note('Il giocatore perderà la priorità per questo orario.')+submit('Rimuovi'),()=>h.run({type,id}));
      case 'csv':return exportReport();
      case 'week':return editFieldWeek(h,res(id));
      case 'resource':return editResource(id);
      case 'offer':return editOffer(id);
      case 'removeOffer':return dialog('Elimina offerta',note('Le prenotazioni esistenti conservano la tariffa.')+submit('Elimina offerta'),
        ()=>saveSettings({...c.settings,discounts:c.settings.discounts.filter((_,i)=>i!==+id)}));
      case 'extras':return dialog('Servizi e premi',Object.entries({...extras,reward:'Premio ogni 10 punti'}).map(([k,t])=>money(k,t,c.settings[k])).join('')+submit('Salva tariffe'),
        d=>saveSettings({...c.settings,...Object.fromEntries(Object.entries(d).map(([k,v])=>[k,cents(v)]))}));
      default:return;
    }
    h.render();
  }
  function listen(node) {
    node.onclick=async e=>{
      const target=e.target.closest('[data-a]');
      if(!target||target.disabled)return;
      e.preventDefault();
      try{await act(target.dataset.a,target.dataset.id,target)}catch(err){h.toast(err.message)}
    };
  }
  function bind(h) {
    const main=document.querySelector('#a-office');
    if(!main||!h.isStaff)return;
    listen(main);
    if(h.tap&&h.single&&h.staff&&h.pannello==="nuova"&&page==="calendar"){
      h.pannello=null;
      if(closed(day))h.toast("Centro chiuso nella data scelta. Seleziona un altro giorno.");
      else if(day===h.demoDate)editBooking();
    }
    const logo=main.querySelector('.a-identity img');
    if(logo){
      logo.onerror=()=>logo.remove();
      if(logo.complete&&!logo.naturalWidth)logo.remove();
    }
    const nav=main.querySelector('.a-tools'),current=nav.querySelector('.a-on');
    if(current)nav.scrollLeft=Math.max(0,current.offsetLeft-nav.offsetLeft-30);
    main.onchange=e=>{
      if(e.target.matches('[data-a-page]')){page=e.target.value;h.render()}
      if(e.target.matches('[data-date]')&&e.target.value.length===10){day=e.target.value;scroll=null;h.render()}
      if(e.target.matches('[data-report-field]')){filter=e.target.value;h.render()}
    };
    main.oninput=e=>{
      if(e.target.matches('[data-client-search]')){
        const term=e.target.value.trim().toLowerCase();
        main.querySelectorAll('.a-line').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(term));
      }
    };
    const sheet=main.querySelector('.a-sheet');if(!sheet)return;
    const first=h.single?null:sorted(live().filter(b=>b.date===day))[0];
    const from=Number(sheet.dataset?.from||0),start=first?.start||(day===h.today?h.time:hh(from));
    sheet.scrollTop=scroll?.top??(h.single?0:Math.max(0,(min(start)-from-30)/30*zoom));
    sheet.scrollLeft=scroll?.left??0;
    sheet.onscroll=()=>{if(sheet.isConnected)scroll={top:sheet.scrollTop,left:sheet.scrollLeft}};
    let dragged=null,target=null;
    const highlight=cell=>{
      target?.classList.remove('a-over');
      target=cell;target?.classList.add('a-over');
    };
    const reset=()=>{highlight(null);dragged=null};
    const over=el=>el?.closest('.a-cell[data-a=slot]');
    const finish=()=>{
      if(dragged&&target) {
        const {id,time}=target.dataset;
        if(scheduled(c,day,time,hh(min(time)+duration(dragged)),id))editBooking(dragged,id,time);
        else h.toast('Lo spostamento supera la fascia di apertura.');
      }
      reset();
    };
    sheet.ondragstart=e=>{
      const el=e.target.closest('.a-event[draggable=true]');if(!el)return;
      dragged=booking(el.dataset.id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','Sposta prenotazione');
    };
    sheet.ondragover=e=>{if(dragged){e.preventDefault();highlight(over(e.target))}};
    sheet.ondrop=e=>{if(dragged){e.preventDefault();highlight(over(e.target));finish()}};
    sheet.ondragend=reset;
    // Keep normal scrolling on touch. Only a deliberate long press grabs a booking.
    let timer,origin;
    function cancelHold(){clearTimeout(timer);origin=null;sheet.querySelector('.a-held')?.classList.remove('a-held');reset()}
    sheet.addEventListener('touchstart',e=>{
      cancelHold();
      const el=e.target.closest('.a-event[draggable=true]');
      if(!el||e.touches.length!==1)return;
      origin=e.touches[0];
      timer=setTimeout(()=>{dragged=booking(el.dataset.id);el.classList.add('a-held')},420);
    },{passive:true});
    sheet.addEventListener('touchmove',e=>{
      if(e.touches.length!==1){cancelHold();return}
      const {clientX:x,clientY:y}=e.touches[0];
      if(!dragged){if(origin&&Math.hypot(x-origin.clientX,y-origin.clientY)>9)cancelHold();return}
      e.preventDefault();highlight(over(document.elementFromPoint(x,y)));
    },{passive:false});
    sheet.addEventListener('touchend',e=>{
      clearTimeout(timer);
      if(dragged){e.preventDefault();finish()}
      sheet.querySelector('.a-held')?.classList.remove('a-held');
    },{passive:false});
    sheet.ontouchcancel=()=>{cancelHold();sheet.querySelector('.a-held')?.classList.remove('a-held')};
  }
  function focusBooking(host,b){
    if(host!==h||host.c!==c||!h.isStaff||booking(b.id)!==b)return;
    page='calendar';day=b.date;view=defaultView();scroll=null;
    morning=min(b.start)<afternoon;
    h.render();
  }
  return {render,bind,focusBooking};
})();
export function renderAdmin(h) {return adminPanel.render(h)}
export function bindAdmin(h) {adminPanel.bind(h)}
export function focusAdminBooking(h,b) {adminPanel.focusBooking(h,b)}

