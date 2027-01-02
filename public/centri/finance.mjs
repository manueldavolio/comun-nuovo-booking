// Gestiamola Centro · registro gestionale del singolo impianto.
const fnMethodLabels={cash:'Contanti',bank:'Bonifico',card:'POS',online:'Online'};
const fnKinds={member:'Socio',supplier:'Fornitore',customer:'Cliente'};
const fnDocKinds={dues:'Quota associativa',invoice:'Fattura fornitore',credit:'Credito'};
const fnHeaders=['Descrizione','Movimento','Importo (€)','Data','Conto','Categoria / progetto','Note'];
let fnUi={};
const fnDay=d=>d?d.split('-').reverse().join('/'):'';
const fnAccount=x=>x.method==='cash'?'Cassa':'Banca';
const fnContactName=(f,x)=>f.contacts.find(c=>c.id===x.contactId)?.name||'';
const fnEuros=n=>(Math.abs(n)/100).toFixed(2).replace('.',',');
function fnCents(s){
  const v=String(s).trim();
  if(!/^\d{1,8}([.,]\d{1,2})?$/.test(v)||!Number(v.replace(',','.')))throw new Error('Inserisci un importo positivo con al massimo due decimali.');
  return Math.round(Number(v.replace(',','.'))*100);
}
function fnCsvText(rows){
  const cell=v=>'"'+String(v??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"';
  return '\ufeff'+rows.map(row=>row.map(cell).join(';')).join('\r\n');
}
export function financeCsv(rows){
  return fnCsvText([fnHeaders,...rows.filter(x=>!x.voided).map(x=>[x.label,x.amount>0?'Entrata':'Uscita',fnEuros(x.amount),x.date,fnAccount(x),x.category,
    [`[CA|${x.id}]`,fnMethodLabels[x.method],x.ref,x.note,x.match?'Riconciliato '+x.match.ref:''].filter(Boolean).join(' · ')])]);
}
export function parseFinanceCsv(text){
  if(typeof text!=='string'||text.length>250000)throw new Error('Scegli un CSV UTF-8 più piccolo di 250 kB.');
  const result=[],source=text.replace(/^\ufeff/,'').trim(),sep=source.split(/\r?\n/)[0].includes(';')?';':',';
  let row=[],buf='',quoted=false;
  for(let i=0;i<=source.length;i++){
    const ch=source[i]??'\n';
    if(ch==='"'){
      if(quoted&&source[i+1]==='"'){buf+='"';i++}else quoted=!quoted;
    }else if(!quoted&&(ch===sep||ch==='\n'||ch==='\r')){
      row.push(buf.trim());buf='';
      if(ch!==sep){if(row.some(Boolean))result.push(row);row=[]}
    }else buf+=ch;
  }
  const header=result.shift();
  if(quoted||!header||!fnHeaders.every(x=>header.includes(x))||new Set(header).size!==header.length)
    throw new Error('Usa il CSV Prima nota di Gestiamola con le intestazioni originali.');
  if(!result.length||result.length>250)throw new Error('Importa da 1 a 250 righe per volta.');
  return result.map((r,i)=>{
    const [label,direction,value,date,account,category,note]=fnHeaders.map(x=>r[header.indexOf(x)]);
    if(r.length!==header.length||!['Entrata','Uscita'].includes(direction)||!['Cassa','Banca'].includes(account)||!label||!/^\d{4}-\d{2}-\d{2}$/.test(date))
      throw new Error('Controlla la riga '+(i+2)+' del CSV. Usa le date nel formato AAAA-MM-GG.');
    if(/^\[CA\|/i.test(note)||['prenotazioni','ristorazione'].includes(category.toLowerCase()))throw new Error('Rimuovi le righe già provenienti dal calendario o da Campi Aperti.');
    return {label,date,amount:fnCents(value)*(direction==='Entrata'?1:-1),method:account==='Cassa'?'cash':'bank',category:category||'Altro',note:note.replace(/[\r\n\t]+/g,' ')};
  });
}
function fnDownload(name,text){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
  a.href=url;a.download=name+'.csv';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function fnBtn(h,action,title,icon='',kind='',id=''){
  return `<button type="button" class="btn ${kind}" data-fn="${action}" data-id="${h.esc(id)}">${icon?h.icon(icon,17):''}${h.esc(title)}</button>`;
}
function fnOpts(h,items,sel=''){
  return Object.entries(items).map(([v,name])=>`<option value="${h.esc(v)}" ${v===sel?'selected':''}>${h.esc(name)}</option>`).join('');
}
function fnCategories(h,all=false,sel=''){
  const cats=h.c.finance.categories;
  return fnOpts(h,{...(all?{'':'Tutte le categorie',Prenotazioni:'Prenotazioni',Ristorazione:'Ristorazione'}:{}),...Object.fromEntries(cats.map(x=>[x,x]))},sel);
}
function fnCountRows(h){
  const state=fnUi;
  return h.c.finance.entries.filter(x=>x.date.startsWith(state.period.slice(0,state.year?4:7))&&
    (!state.cat||x.category===state.cat)&&(!state.account||fnAccount(x)===state.account)&&
    (state.filter==='void'?x.voided:!x.voided&&(state.filter==='matched'?x.match:state.filter==='open'?!x.match:true)));
}
function fnMetrics(h,items){
  const rows=items.filter(x=>!x.voided);
  const sum=test=>rows.reduce((n,x)=>n+(test(x)?x.amount:0),0);
  const [income,out,cash,bank]=[sum(x=>x.amount>0),-sum(x=>x.amount<0),sum(x=>x.method==='cash'),sum(x=>x.method!=='cash')];
  const metrics=[['Differenza',income-out,'fn-main','Entrate meno uscite'],['Entrate',income,'fn-plus',rows.filter(x=>x.amount>0).length+' movimenti'],['Uscite',out,'fn-minus',rows.filter(x=>x.amount<0).length+' movimenti']];
  return `<div class="fn-metrics">${metrics.map(([label,amount,style,detail])=>`<div class="card ${style}"><span>${label}</span><strong>${h.eur(amount)}</strong><small>${detail}</small></div>`).join('')}
    <div class="card fn-balances"><span>Variazione per conto</span><div class="fn-between">Cassa<b>${h.eur(cash)}</b></div><div class="fn-between">Banca<b>${h.eur(bank)}</b></div></div></div>`;
}
function fnNote(h,rows){
  const s=fnUi,e=h.esc,f=h.c.finance,b=(...args)=>fnBtn(h,...args);
  const list=rows.slice(0,s.limit);
  const groups=new Map();
  for(const x of rows)if(!x.voided){
    const g=groups.get(x.category)||{in:0,out:0};
    x.amount>0?g.in+=x.amount:g.out-=x.amount;groups.set(x.category,g);
  }
  const max=Math.max(1,...Array.from(groups.values(),g=>g.in+g.out));
  return `<div class="fn-between">
    <div class="fn-filters"><input type="month" data-fn-filter="period" aria-label="Mese e anno" value="${s.period}" required>
      <select aria-label="Periodo" data-fn-filter="year">${fnOpts(h,{no:'Mese',yes:'Anno '+s.period.slice(0,4)},s.year?'yes':'no')}</select>
      <select aria-label="Conto" data-fn-filter="account">${fnOpts(h,{'':'Tutti i conti',Cassa:'Cassa',Banca:'Banca'},s.account)}</select>
      <select aria-label="Categoria" data-fn-filter="cat">${fnCategories(h,true,s.cat)}</select>
      <select aria-label="Stato" data-fn-filter="filter">${fnOpts(h,{'':'Tutti i movimenti',open:'Da riconciliare',matched:'Riconciliati',void:'Annullati'},s.filter)}</select></div>
    ${b('reset','Oggi','refresh')}</div>
    ${s.filter==='void'?'':fnMetrics(h,rows)}
    <div class="fn-two">
      <section class="card fn-sheet"><div class="fn-between"><h2>Movimenti <span class="badge">${rows.length}</span></h2>
      <div class="row">${b('in','Entrata','plus')+b('out','Uscita','minus')}</div></div>
      ${list.map(x=>`<button type="button" data-fn="entry" data-id="${e(x.id)}" class="fn-line">
        <span class="fn-day">${fnDay(x.date).slice(0,5)}</span>
        <span class="fn-grow"><b>${e(x.label)}</b><small>${e([x.category,fnContactName(f,x),fnMethodLabels[x.method],x.imported?'CSV':''].filter(Boolean).join(' · '))}</small></span>
        <span class="fn-value ${x.voided?'':x.amount<0?'fn-minus':'fn-plus'}">${x.amount>0?'+':''}${h.eur(x.amount)}
        <small>${x.voided?'Annullato':x.match?'✓ Riconciliato':'Da verificare'}</small></span>${h.icon('chevronRight',15)}</button>`).join('')||'<p class="fn-empty">Nessun movimento per questi filtri.</p>'}
      ${list.length<rows.length?b('more','Mostra altri'):''}</section>
      <aside class="stack"><div class="card stack fn-sheet"><div class="fn-between"><h3>Categorie</h3>${b('category','Nuova','plus')}</div>
      ${[...groups].sort((a,b)=>b[1].in+b[1].out-a[1].in-a[1].out).map(([name,g])=>`<div><div class="fn-between"><b>${e(name)}</b><small>${g.in?'+'+h.eur(g.in):''} ${g.out?'−'+h.eur(g.out):''}</small></div>
        <div class="fn-meter"><i style="width:${100*g.in/max}%"></i><i style="width:${100*g.out/max}%"></i></div></div>`).join('')||'<small>Nessun importo da riepilogare.</small>'}
      </div>
      <div class="card stack fn-sheet"><h3>Scambio dati</h3>
      <small>Trasferisci un mese di prima nota a Gestiamola. Scegli la società e verifica ogni movimento prima di confermare.</small>
      ${b('connect',fnSimulation(h,typeof location!=='undefined'?location.origin:'')?'Prova il collegamento':'Trasferisci a Gestiamola','share','primary')}
      <small>Puoi anche esportare i movimenti filtrati o importare un CSV di Gestiamola.</small>
      ${b('export','Esporta CSV','download')+b('import','Importa CSV','plus')}
      <a class="btn" target="_blank" rel="noopener noreferrer" href="https://gestiamola.asibergamo.com">Apri Gestiamola ${h.icon('arrow',16)}</a>
      <small>Il collegamento si attiva solo quando lo richiedi.</small></div></aside>
    </div>`;
}
function fnDues(h){
  const f=h.c.finance,e=h.esc,b=(...args)=>fnBtn(h,...args);
  const all=[...f.documents].sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
  const open=all.filter(d=>!d.voided&&d.due>0),late=open.filter(d=>d.dueDate<h.today);
  const total=invoice=>open.reduce((n,d)=>n+((d.kind==='invoice')===invoice?d.due:0),0);
  const rows=fnUi.doc==='open'?open:fnUi.doc==='late'?late:fnUi.doc==='done'?all.filter(x=>!x.due&&!x.voided):all;
  return `<div class="fn-between"><div class="row">${b('invoice','Fattura fornitore','plus')+b('dues','Quota associativa','plus')+b('credit','Credito','plus')}</div>${b('docsCsv','Esporta scadenze','download')}</div>
    <div class="fn-metrics fn-trio">${[['Da incassare',h.eur(total(false)),'fn-plus'],['Da pagare',h.eur(total(true)),'fn-minus'],['Scadenze superate',late.length,'fn-main']].map(([label,amount,k])=>`<div class="card ${k}"><span>${label}</span><strong>${amount}</strong></div>`).join('')}</div>
    <div class="card fn-sheet"><div class="fn-between"><h2>Scadenze</h2><select aria-label="Scadenze" data-fn-filter="doc">${fnOpts(h,{open:'Aperte',late:'Scadute',done:'Saldate',all:'Tutte le scadenze'},fnUi.doc)}</select></div>
    ${rows.map(d=>`<button type="button" class="fn-line" data-fn="document" data-id="${e(d.id)}">
      <span class="fn-grow"><b>${e(fnContactName(f,d))}</b><small>${e(fnDocKinds[d.kind]+' · '+d.ref+' · '+d.label)}</small></span>
      <span class="fn-value"><b>${h.eur(d.due)}</b><small class="${!d.voided&&d.due&&d.dueDate<h.today?'fn-minus':''}">${d.voided?'Annullato':!d.due?'Saldato':fnDay(d.dueDate)}</small></span>${h.icon('chevronRight',17)}</button>`).join('')||'<p class="fn-empty">Nessuna scadenza per il filtro selezionato.</p>'}
    </div>`;
}
function fnPeople(h){
  const e=h.esc,f=h.c.finance;
  return `<div class="fn-between"><h2>Persone e fornitori</h2>${fnBtn(h,'newContact','Nuova anagrafica','plus','primary')}</div>
  <div class="card fn-sheet">
  ${[...f.contacts].sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<button type="button" data-fn="contact" data-id="${e(p.id)}" class="fn-line">
    ${h.icon('user',21)}<span class="fn-grow"><b>${e(p.name)}</b><small>${e([fnKinds[p.kind],p.code,p.email].filter(Boolean).join(' · '))}</small></span>
    ${p.expiry?`<small class="${p.expiry<h.today?'fn-minus':''}">Tessera<br>${fnDay(p.expiry)}</small>`:''}${h.icon('chevronRight',16)}</button>`).join('')||'<p class="fn-empty">Aggiungi soci, clienti e fornitori per collegarli a fatture e quote.</p>'}
  </div>`;
}
export function renderFinance(h){
  if(!h.c.finance||!['owner','manager'].includes(h.u.role))return '<p>Accesso riservato ai responsabili.</p>';
  const key=h.c.id+'|'+h.u.id;
  if(fnUi.key!==key)fnUi={key,tab:'note',period:h.today.slice(0,7),limit:40,doc:'open'};
  const b=(...args)=>fnBtn(h,...args);
  const overdue=h.c.finance.documents.filter(x=>!x.voided&&x.due&&x.dueDate<h.today).length;
  return `<div class="fn-shell stack" id="fn-root">
    <div class="fn-between"><div><p class="fn-kicker">${h.esc(h.c.name)} · Amministrazione</p><h1>Gestiamola Centro</h1></div>
    ${b('back','Calendario','calendar')}</div>
    <div class="fn-between"><div class="tabs">${[['note','Prima nota'],['docs','Quote e scadenze'+(overdue?' ('+overdue+')':'')],['people','Anagrafiche']].map(([id,label])=>`<button type="button" data-fn="tab" data-id="${id}" class="${fnUi.tab===id?'active':''}">${label}</button>`).join('')}</div></div>
    ${fnUi.tab==='note'?fnNote(h,fnCountRows(h)):fnUi.tab==='docs'?fnDues(h):fnPeople(h)}
    <small>Registro interno del centro. Gli incassi del calendario e del ristorante entrano automaticamente alla data di pagamento. Le scadenze incidono sulla prima nota solo al saldo o all’acconto.</small>
  </div>`;
}

function fnSubmit(label='Salva'){return `<button type="submit" class="btn primary">${label}</button>`}
function fnWhen(h,first=''){
  return `<label>Data<input type="date" name="date" required ${first?'min="'+first+'"':''} max="${h.today}" value="${h.today}"></label>`;
}
function fnMoney(n){
  return `<label>Importo (€)<input name="amount" type="text" inputmode="decimal" placeholder="0,00" value="${n?fnEuros(n):''}" required></label>`;
}
function fnHow(h){
  return `<label>Metodo<select name="method">${fnOpts(h,fnMethodLabels)}</select></label>`;
}
function fnWhat(h,category){
  return `<label>Descrizione<input name="label" maxlength="150" required></label>
    ${category===false?'':`<label>Categoria / progetto<select name="category">${fnCategories(h,false,category||'Altro')}</select></label>`}`;
}
function fnPerson(h,list,required=true){
  return `<label>Intestatario<select name="contactId" ${required?'required':''}>${required?'':'<option value="">Nessuno</option>'}${fnOpts(h,Object.fromEntries(list.map(x=>[x.id,[x.name,x.code].filter(Boolean).join(' · ')])))}</select></label>`;
}
function fnEditContact(h,p={},next){
  const e=h.esc,kind=p.kind||'member';
  const form=h.modal(p.id?'Modifica anagrafica':'Nuova anagrafica',`
    <label>Tipo<select name="kind" ${p.id||next?'disabled':''}>${fnOpts(h,fnKinds,kind)}</select></label>
    <label>Nome o ragione sociale<input name="name" maxlength="100" required value="${e(p.name)}"></label>
    <label>Email<input name="email" type="email" maxlength="160" value="${e(p.email)}"></label>
    <label>Codice o numero socio<input name="code" maxlength="40" value="${e(p.code)}"></label>
    <label data-expiry>Scadenza tessera<input type="date" name="expiry" value="${e(p.expiry)}"></label>
    ${fnSubmit(next?'Salva e prosegui':'Salva')}
  `,async data=>{
    const created=await h.run({type:'finance.contact',...data,kind:data.kind||kind,id:p.id});
    if(next)fnNewDoc(h,next,created.id);
  });
  const update=()=>{form.querySelector('[data-expiry]').style.display=form.elements.namedItem('kind').value==='member'?'grid':'none'};
  form.onchange=update;update();
}
function fnNewDoc(h,kind,selected=''){
  const group=kind==='invoice'?'supplier':kind==='dues'?'member':'customer';
  const people=h.c.finance.contacts.filter(x=>kind==='credit'||x.kind===group);
  if(!people.length)return fnEditContact(h,{kind:group},kind);
  const form=h.modal(fnDocKinds[kind],`
    ${fnPerson(h,people)}
    ${fnWhat(h,kind==='dues'?false:kind==='invoice'?'Utenze':'Corso')}
    <div class="fields"><label>Numero o riferimento<input name="ref" maxlength="64" required></label>${fnMoney()}</div>
    <div class="fields"><label>Data documento<input type="date" name="date" value="${h.today}" required></label>
      <label>Scadenza<input type="date" name="dueDate" value="${h.today}" required></label></div>
    <small>Registra la scadenza, poi aprila per inserire un acconto o il saldo.</small>${fnSubmit('Salva scadenza')}`,
    async data=>{
      await h.run({type:'finance.document',kind,...data,amount:fnCents(data.amount)});
      fnUi.doc='open';h.render();
    });
  if(selected)form.elements.namedItem('contactId').value=selected;
}
function fnAddEntry(h,expense){
  h.modal(expense?'Registra uscita':'Registra entrata',`
    <div class="fields">${fnMoney()+fnWhen(h)}</div>
    ${fnWhat(h,expense?'Utenze':'Altro')+fnHow(h)+fnPerson(h,h.c.finance.contacts,false)}
    <label>Riferimento univoco facoltativo<input name="ref" maxlength="64"></label>
    <label>Note<input name="note" maxlength="300"></label>
    <small>Per quote e fatture già registrate, usa il pagamento nella sezione Quote e scadenze.</small>
    ${fnSubmit('Registra movimento')}`,
    async data=>{
      await h.run({type:'finance.entry',...data,amount:fnCents(data.amount)*(expense?-1:1)});
      fnReset(h,data.date);
    });
}
function fnDialogButtons(form,actions){
  form.onclick=ev=>{
    const node=ev.target.closest('[data-fn]');if(!node)return;
    const fn=actions[node.dataset.fn];if(fn)fn(node.dataset.id);
  };
}
function fnVoid(h,x,document=false){
  h.modal(document?'Annulla scadenza':'Annulla movimento',`
    <p>${h.esc(x.label)} · ${h.eur(x.amount)}</p>
    <p>Questa voce sarà conservata tra quelle annullate.${x.docId?' Il residuo della scadenza verrà ripristinato.':''}</p>
    <label>Motivo<input name="reason" maxlength="140" required></label>
    <button class="btn danger" type="submit">Conferma annullamento</button>`,
    data=>h.run({type:document?'finance.voidDocument':'finance.void',id:x.id,reason:data.reason}));
}
function fnDocument(h,d){
  const f=h.c.finance,e=h.esc,b=(...args)=>fnBtn(h,...args);
  const payments=f.entries.filter(x=>x.docId===d.id&&!x.voided);
  const form=h.modal(fnDocKinds[d.kind]+' · '+d.ref,`
    <div class="stack"><h3>${e(fnContactName(f,d))}</h3>
      <p>${e(d.label)} · ${e(d.category)}</p>
      <small>Documento del ${fnDay(d.date)} · Scadenza ${fnDay(d.dueDate)}</small>
      <div class="fn-between">Totale <b>${h.eur(d.amount)}</b></div>
      ${payments.map(x=>b('receipt',fnDay(x.date)+' · '+h.eur(x.amount),'wallet','',x.id)).join('')}
      ${d.voided?`<p>Annullato · ${e(d.voided.reason)}</p>`:`<div class="fn-between">Residuo <b>${h.eur(d.due)}</b></div>`}
    </div>
    ${d.due&&!d.voided&&d.date<=h.today?`<div class="fields">${fnMoney(d.due)+fnWhen(h,d.date)}</div>${fnHow(h)}
      ${fnSubmit(d.kind==='invoice'?'Registra pagamento':'Registra incasso')}`:''}
    ${d.date>h.today&&!d.voided?'<small>Puoi registrare il saldo dalla data del documento.</small>':''}
    ${!payments.length&&!d.voided?b('void','Annulla scadenza','trash','danger'):''}`,
    data=>h.run({type:'finance.settle',id:d.id,...data,amount:fnCents(data.amount)}));
  fnDialogButtons(form,{receipt:id=>fnEntry(h,payments.find(x=>x.id===id)),void:()=>fnVoid(h,d,true)});
}
function fnEntry(h,x){
  const e=h.esc,b=(...args)=>fnBtn(h,...args),name=fnContactName(h.c.finance,x);
  const form=h.modal(x.voided?'Movimento annullato':x.amount<0?'Uscita':'Ricevuta interna',`
    <article class="stack fn-receipt">
      <div><h3>${e(h.c.name)}</h3><small>${e(h.c.address)} · ${e(h.c.city)}</small></div>
      <div><small>${x.amount>0?'Incasso':'Pagamento'} del ${fnDay(x.date)}</small><b class="fn-total">${h.eur(Math.abs(x.amount))}</b></div>
      <div><b>${e(x.label)}</b><p>${e(name)}</p></div>
      <div class="fn-between"><span>${e(x.category)}</span><b>${e(fnMethodLabels[x.method])} · ${fnAccount(x)}</b></div>
      ${x.ref?`<p>Rif. ${e(x.ref)}</p>`:''}
      <small>${x.simulated?'DEMO · Nessun pagamento reale · ':''}Movimento ${e(x.id)} · Promemoria interno senza valore fiscale.</small>
    </article>
    ${x.note?`<p>${e(x.note)}</p>`:''}
    <small>Registrato da ${e(x.actor)} ${x.closingId?' · Cassa chiusa':''}</small>
    ${x.voided?`<p>Annullato da ${e(x.voided.actor)} · ${e(x.voided.reason)}</p>`:
    `${x.match?`<div class="stack"><small>Riconciliato il ${fnDay(x.match.date)} · ${e(x.match.ref)}</small>
       ${b('unmatch','Rimuovi riconciliazione','refresh')}</div>`:b('match','Riconcilia movimento','check','primary')}
    <div class="row">${b('print','Stampa / PDF','download')}
    ${!x.bookingId&&!x.foodId&&!x.pass&&!x.match?b('void','Annulla movimento','trash','danger'):''}</div>`}`);
  fnDialogButtons(form,{
    print:()=>window.print(),void:()=>fnVoid(h,x),
    match:()=>h.modal('Riconcilia movimento',`
      <div>${e(x.label)}<small>${fnDay(x.date)} · ${h.eur(x.amount)} · ${fnAccount(x)}</small></div>
      <p>Confronta l’importo con la riga dell’estratto conto o della distinta di cassa.</p>
      <label>Riferimento univoco<input name="ref" maxlength="80" required></label>
      <div class="fields">${fnMoney()+fnWhen(h)}</div>
      <small>Inserisci l’importo senza segno. La verifica non genera altri movimenti.</small>${fnSubmit('Conferma corrispondenza')}`,
      data=>h.run({type:'finance.match',id:x.id,...data,amount:fnCents(data.amount)*Math.sign(x.amount)})),
    unmatch:()=>h.modal('Rimuovi riconciliazione',`<p>Il movimento resta nel registro. Il riferimento ${e(x.match.ref)} sarà di nuovo utilizzabile.</p>${fnSubmit('Rimuovi')}`,()=>h.run({type:'finance.unmatch',id:x.match.id}))
  });
}
function fnImport(h){
  let rows=[],sequence=0;
  const form=h.modal('Importa prima nota',`
    <p>Seleziona un CSV di Gestiamola con le colonne della prima nota, fino a 250 righe. Le categorie mancanti saranno aggiunte.</p>
    ${fnBtn(h,'template','Scarica modello vuoto','download')}
    <label>File CSV<input data-upload type="file" accept=".csv,text/csv" required></label>
    <small>Usa il formato data AAAA-MM-GG. Le voci di banca vengono registrate come bonifico e quelle di cassa come contanti. Escludi gli incassi già presenti in calendario o nel ristorante.</small>
    <div data-preview class="stack" aria-live="polite"></div>
    <button type="submit" class="btn primary" disabled>Conferma importazione</button>`,
    async()=>{
      if(!rows.length)return false;
      await h.run({type:'finance.import',rows});
      fnReset(h,rows.map(r=>r.date).sort().at(-1));
    });
  fnDialogButtons(form,{template:()=>fnDownload('modello-prima-nota',fnCsvText([fnHeaders]))});
  const preview=form.querySelector('[data-preview]'),confirm=form.querySelector('[type=submit]');
  form.querySelector('[data-upload]').onchange=async ev=>{
    const current=++sequence,file=ev.target.files[0];rows=[];confirm.disabled=true;preview.textContent='';
    if(!file)return;
    try{
      if(file.size>250000)throw new Error('Scegli un file entro 250 kB.');
      const text=await file.text();if(current!==sequence)return;
      rows=parseFinanceCsv(text);
      const total=rows.reduce((n,x)=>n+x.amount,0);
      preview.innerHTML=`<b>${rows.length} movimenti · Differenza ${h.eur(total)}</b>
        <div class="fn-preview">${rows.map(x=>`<p>${fnDay(x.date)} · ${h.esc(x.label)} · ${h.eur(x.amount)}</p>`).join('')}</div>
        <small>Controlla il centro di destinazione · ${h.esc(h.c.name)}</small>`;
      if(JSON.stringify(rows).length>155000){
        rows=[];throw new Error('Dati troppo estesi. Dividi il CSV in file più piccoli.');
      }
      confirm.disabled=false;
    }catch(error){if(current===sequence)preview.textContent=error.message}
  };
}
function fnReset(h,date){
  Object.assign(fnUi,{year:false,period:date.slice(0,7),account:'',cat:'',filter:'',limit:40});
  h.render();
}
export function bindFinance(h){
  const root=document.querySelector('#fn-root');
  if(!root||!h.c.finance||!['owner','manager'].includes(h.u.role))return;
  const f=h.c.finance;
  root.onchange=event=>{
    const name=event.target.dataset.fnFilter,value=event.target.value;
    if(!name)return;
    if(name!=='period'||/^\d{4}-\d\d$/.test(value))fnUi[name]=name==='year'?value==='yes':value;
    fnUi.limit=40;h.render();
  };
  fnDialogButtons(root,{
    tab:id=>{fnUi.tab=id;h.render()},
    back:()=>h.go('admin'),reset:()=>fnReset(h,h.today),
    more:()=>{fnUi.limit+=40;h.render()},
    entry:id=>fnEntry(h,f.entries.find(x=>x.id===id)),
    document:id=>fnDocument(h,f.documents.find(d=>d.id===id)),
    contact:id=>fnEditContact(h,f.contacts.find(x=>x.id===id)),
    newContact:()=>fnEditContact(h),
    invoice:()=>fnNewDoc(h,'invoice'),dues:()=>fnNewDoc(h,'dues'),credit:()=>fnNewDoc(h,'credit'),
    in:()=>fnAddEntry(h,false),out:()=>fnAddEntry(h,true),
    category:()=>h.modal('Nuova categoria','<label>Categoria o progetto<input name="category" required maxlength="48"></label>'+fnSubmit(),
      data=>h.run({type:'finance.category',...data})),
    import:()=>fnImport(h),connect:()=>fnConnect(h),
    export:()=>{
      const rows=fnCountRows(h).filter(x=>!x.voided);
      if(!rows.length)return h.toast('Nessun movimento da esportare.');
      fnDownload('prima-nota-'+h.c.name+'-'+fnUi.period.slice(0,fnUi.year?4:7),financeCsv(rows));
    },
    docsCsv:()=>fnDownload('scadenze-'+h.c.name,fnCsvText([['Intestatario','Tipo','Numero','Descrizione','Data','Scadenza','Totale (€)','Residuo (€)','Stato'],
      ...f.documents.map(d=>[fnContactName(f,d),fnDocKinds[d.kind],d.ref,d.label,d.date,d.dueDate,fnEuros(d.amount),fnEuros(d.voided?0:d.due),d.voided?'Annullato':d.due?'Aperto':'Saldato'])]))
  });
}

const fnPrivateSite=origin=>/^https:\/\/[a-z0-9.-]+\.chatgpt\.site$/i.test(origin);
const fnDestination='https://gestiamola.asibergamo.com';
const fnChannel='ca.ledger.1';

// Solo i campi del registro. Nessun nome di giocatori, riferimenti di pagamento,
// recapiti, note o nominativi dello staff nelle voci automatiche.
function fnSimulation(h,origin){
  return h.demo!==false||!!h.c.demo||/^(comun|nord|demo)-/i.test(h.c.id)||
    (fnPrivateSite(origin)&&!/^operativo-[a-f0-9-]{36}$/.test(h.c.id));
}
export function financeTransfer(h,period,origin){
  if(!h.u?.id||!['owner','manager'].includes(h.u.role)||!h.c?.finance)throw Error('Accesso riservato ai responsabili.');
  if(!/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(period))throw Error('Seleziona un mese.');
  const rows=h.c.finance.entries.filter(x=>x.date.startsWith(period+'-')&&!x.voided&&!x.imported)
    .map(x=>({id:x.id,date:x.date,amount:x.amount,category:x.category,account:fnAccount(x),
      label:x.bookingId?'Incasso prenotazione':x.foodId?'Incasso ristorante':x.label}));
  return {centerId:h.c.id,center:h.c.name,period,rows,demo:fnSimulation(h,origin)};
}
function fnConnect(h){
  const actor=h.u.id,center=h.c.id;
  const form=h.modal('Collega Gestiamola',`
    <b>${h.esc(h.c.name)}</b>
    <label>Mese da trasferire<input type="month" name="period" required value="${h.esc(fnUi.period)}"></label>
    <small>Il trasferimento include tutto il mese, senza i filtri della schermata. Sono esclusi annullati e movimenti importati da CSV.</small>
    <div data-transfer-preview class="stack"></div>
    <small>Condividi con Gestiamola centro, mese, identificativi, descrizioni, date, importi, categorie e conti. Controlla eventuali dati personali nelle descrizioni manuali.</small>
    <button class="btn primary" type="submit">Apri Gestiamola e invia per la verifica</button>
    <div aria-live="polite" data-transfer-status></div>`,
    (data,_,button)=>{
      if(popup&&!popup.closed){popup.focus();return false}
      if(!active())throw Error('Riapri la prima nota del centro.');
      const packet=financeTransfer(h,data.period,location.origin);
      if(!packet.rows.length||packet.rows.length>2000)throw Error('Puoi trasferire da 1 a 2.000 movimenti.');
      const tab=window.open(fnDestination+'/campi-aperti','_blank');
      if(!tab)throw Error('Consenti le finestre a comparsa o apri Campi Aperti in una scheda del browser.');
      popup=tab;
      input.disabled=true;
      status.textContent='Accedi a Gestiamola nella nuova finestra. Tieni aperta questa pagina.';
      let nonce='',received=false;
      const started=Date.now();
      const listener=ev=>{
        if(!active()||ev.source!==tab||ev.origin!==fnDestination||ev.data?.channel!==fnChannel)return;
        const next=ev.data.nonce;
        if(!nonce&&ev.data.type==='ready'&&typeof next==='string'&&/^[a-f0-9-]{36}$/i.test(next)){
          nonce=next;
          tab.postMessage({channel:fnChannel,type:'ledger',nonce,packet},fnDestination);
          return;
        }
        if(!nonce||next!==nonce)return;
        if(ev.data.type==='received'){
          received=true;
          status.textContent=packet.demo?'Simulazione aperta in Gestiamola. Nessun movimento salvato.':'Anteprima ricevuta. Completa la verifica in Gestiamola.';
        }
        if(ev.data.type==='done'&&received&&!packet.demo&&Number.isSafeInteger(ev.data.added)&&ev.data.added>0&&ev.data.added<=packet.rows.length){
          status.textContent=ev.data.added+' movimenti importati in Gestiamola.';
          cleanup();
        }
      };
      const tick=()=>{
        if(tab.closed||!active()||Date.now()-started>600000){
          if(!received)status.textContent='Collegamento interrotto. Verifica che il sito sia abilitato e riprova dal browser.';
          cleanup();
          return;
        }
        if(!nonce)tab.postMessage({channel:fnChannel,type:'hello'},fnDestination);
      };
      const timer=window.setInterval(tick,700);
      function cleanup(){
        window.removeEventListener('message',listener);
        window.clearInterval(timer);
        input.disabled=false;popup=null;
        if(button)button.textContent='Apri di nuovo Gestiamola';
      }
      window.addEventListener('message',listener);
      if(button)button.textContent='Torna alla finestra di Gestiamola';
      return false;
    });
  const input=form.elements.namedItem('period');
  const status=form.querySelector('[data-transfer-status]');
  let popup=null;
  function active(){
    return form.isConnected&&h.u.id===actor&&h.c.id===center&&h.c.finance&&['owner','manager'].includes(h.u.role);
  }
  input.onchange=()=>{
    const preview=form.querySelector('[data-transfer-preview]');
    const button=form.querySelector('[type=submit]');
    button.disabled=true;
    try{
      const data=financeTransfer(h,input.value,location.origin);
      const n=data.rows.length;
      const total=data.rows.reduce((sum,row)=>sum+row.amount,0);
      preview.innerHTML=`${data.demo?'<p class="badge">Solo simulazione · nessun salvataggio reale</p>':'<p class="badge">Centro operativo · importazione reale solo dopo conferma in Gestiamola</p>'}
        <b>${n} movimenti · Differenza ${h.eur(total)}</b>
        ${n>2000?'<p>Il mese supera il limite di 2.000 movimenti. Usa il CSV.</p>':''}
        ${n?`<div class="fn-preview">${data.rows.map(x=>`<p>${fnDay(x.date)} · ${h.esc(x.label)} · ${h.eur(x.amount)}</p>`).join('')}</div>`:''}`;
      button.disabled=!n||n>2000;
    }catch(error){preview.textContent=error.message}
  };
  input.onchange();
}
