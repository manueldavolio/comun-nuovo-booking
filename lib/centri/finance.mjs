// Prima nota gestionale di un singolo centro. Gli incassi del calendario
// hanno una sola fonte (payments o comande saldate) e non vengono mai copiati nel registro.
const fnAllowed=u=>!!u?.id&&['owner','manager'].includes(u.role);
const fnMethods=['cash','card','bank','online'];
const fnInitial=()=>({
  categories:['Quota associativa','Corso','Evento','Affiliazione','Tesseramento','Contributi','Sponsorizzazioni','Attrezzature','Utenze','Manutenzione','Collaborazioni','Altro'],
  entries:[],contacts:[],documents:[],matches:[]
});
function fnCheck(ok,msg){if(!ok)throw new Error(msg)}
function fnText(v,max=100,optional=false){
  if(v==null&&optional)return '';
  fnCheck(typeof v==='string'&&(optional||v.trim())&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v),'Controlla lunghezza e contenuto dei campi.');
  return v.trim();
}
function fnDate(d,max='2099-12-31'){
  fnCheck(typeof d==='string'&&/^(19|20)\d{2}-\d{2}-\d{2}$/.test(d)&&d<=max&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d,'Data non valida o futura.');
  return d;
}
function fnAmount(x,signed=false){
  fnCheck(Number.isSafeInteger(x)&&Math.abs(x)<=1000000000&&(signed?x!==0:x>0),'Controlla l’importo.');
  return x;
}
function fnLookup(list,id){
  const found=list.find(x=>x.id===id);
  fnCheck(found,'Voce non trovata in questo centro.');
  return found;
}
function fnContact(f,id){return id?fnLookup(f.contacts,id).id:''}
function fnCategory(f,category){
  fnCheck(f.categories.includes(category),'Categoria non disponibile.');
  return category;
}
function fnMethod(v){
  fnCheck(fnMethods.includes(v),'Metodo non valido.');
  return v;
}
function fnPayments(c){
  const bookings=new Map(c.bookings.map(b=>[b.id,b]));
  const fields=new Map(c.resources.map(r=>[r.id,r.name]));
  const income=c.payments.map(p=>{
    const b=bookings.get(p.bookingId);
    return {id:'pay:'+p.id,bookingId:p.bookingId,date:p.date,at:p.at,amount:p.amount,method:p.method,category:p.passId?'Buoni e carnet':p.courseId?'Corsi':'Prenotazioni',
      label:p.passId?(p.passKind==='network'?(p.refundOf?'Rimborso carnet multicentro':'Vendita carnet multicentro'):p.passKind==='gift'?'Vendita gift card':'Vendita carnet'):b?[fields.get(b.resourceId),b.sport,b.name].filter(Boolean).join(' · '):'Incasso prenotazione',
      ref:p.id,actor:p.actor,closingId:p.closingId||'',...(p.passId?{pass:true,simulated:!!p.simulated}:{})};
  });
  const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'});
  for(const order of c.food?.reservations||[]){
    if(order.status!=='served'||!order.paidAt||!Number.isSafeInteger(order.total)||order.total<=0)continue;
    income.push({id:'food:'+order.id,foodId:order.id,date:calendar.format(new Date(order.paidAt)),at:order.paidAt,
      amount:order.total,method:order.method,category:'Ristorazione',label:'Tavolo · '+order.name,
      ref:order.id,actor:'Ristorante'});
  }
  return income;
}
function fnDocuments(f){
  const settled=new Map();
  for(const x of f.entries)if(x.docId&&!x.voided)settled.set(x.docId,(settled.get(x.docId)||0)+Math.abs(x.amount));
  return f.documents.map(d=>({...d,due:d.amount-(settled.get(d.id)||0)}));
}
export function financeView(c,u,ctx){
  if(!fnAllowed(u))return {};
  const f=c.finance||fnInitial(), matches=new Map(f.matches.map(m=>[m.entryId,m]));
  const entries=[...fnPayments(c),...f.entries].map(x=>({...x,match:matches.get(x.id)||null}))
    .sort((a,b)=>b.date.localeCompare(a.date)||String(b.at||'').localeCompare(a.at||''));
  return {finance:{categories:[...f.categories],entries,documents:fnDocuments(f),contacts:f.contacts.map(x=>({...x}))}};
}

export function financeAction(c,u,a,ctx){
  fnCheck(fnAllowed(u),'Servono i permessi di titolare o responsabile.');
  fnCheck(!a.centerId||a.centerId===c.id,'Centro non valido.');
  const f=c.finance||fnInitial();
  const stamp=()=>({id:ctx.id(),actor:u.name||u.id,at:ctx.now});
  const save=(list,row)=>{
    list.push(row);
    c.finance=f;
    return {id:row.id};
  };
  if(a.type==='finance.category'){
    const category=fnText(a.category,48);
    fnCheck(!['Prenotazioni','Ristorazione',...f.categories].some(x=>x.toLowerCase()===category.toLowerCase()),'Categoria già presente.');
    f.categories.push(category);c.finance=f;return {category};
  }
  if(a.type==='finance.contact'){
    const old=a.id?fnLookup(f.contacts,a.id):null;
    const kind=a.kind;
    fnCheck(['member','supplier','customer'].includes(kind)&&(!old||kind===old.kind),'Tipo di contatto non valido.');
    const name=fnText(a.name),code=fnText(a.code,40,true),email=fnText(a.email,160,true);
    fnCheck(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email non valida.');
    fnCheck(!code||!f.contacts.some(x=>x.id!==old?.id&&x.kind===kind&&x.code.toLowerCase()===code.toLowerCase()),'Codice già presente.');
    const fields={kind,name,code,email,expiry:kind==='member'&&a.expiry?fnDate(a.expiry):''};
    if(old){Object.assign(old,fields);return {id:old.id}}
    return save(f.contacts,{...stamp(),...fields});
  }
  if(a.type==='finance.document'){
    const {kind}=a,contactId=fnContact(f,a.contactId);
    fnCheck(['invoice','dues','credit'].includes(kind),'Tipo documento non valido.');
    const contact=fnLookup(f.contacts,contactId);
    fnCheck(kind==='credit'||contact.kind===(kind==='invoice'?'supplier':'member'),'Controlla l’intestatario.');
    const ref=fnText(a.ref,64),date=fnDate(a.date),dueDate=fnDate(a.dueDate);
    fnCheck(date<=dueDate,'La scadenza precede il documento.');
    fnCheck(!f.documents.some(d=>!d.voided&&d.contactId===contactId&&d.kind===kind&&d.ref.toLowerCase()===ref.toLowerCase()&&d.date.slice(0,4)===date.slice(0,4)),'Documento già presente per questa anagrafica.');
    return save(f.documents,{...stamp(),kind,date,dueDate,ref,contactId,amount:fnAmount(a.amount),label:fnText(a.label,150),
      category:kind==='dues'?'Quota associativa':fnCategory(f,a.category)});
  }
  if(a.type==='finance.settle'){
    const d=fnLookup(fnDocuments(f),a.id),amount=fnAmount(a.amount),date=fnDate(a.date,ctx.today);
    fnCheck(!d.voided&&amount<=d.due&&date>=d.date,'Verifica il residuo e la data del documento.');
    return save(f.entries,{...stamp(),date,method:fnMethod(a.method),docId:d.id,label:d.label,ref:d.ref,category:d.category,contactId:d.contactId,amount:d.kind==='invoice'?-amount:amount});
  }
  if(a.type==='finance.entry'||a.type==='finance.import'){
    const batch=a.type==='finance.import',rows=batch?a.rows:[a];
    fnCheck(Array.isArray(rows)&&rows.length>=1&&rows.length<=250,'Seleziona da 1 a 250 righe.');
    const refs=new Set(f.entries.filter(x=>x.ref&&!x.voided).map(x=>x.ref.toLowerCase()));
    for(const p of fnPayments(c))refs.add(p.ref.toLowerCase());
    const keys=new Set(f.entries.filter(x=>x.imported&&!x.voided).map(x=>JSON.stringify([x.date,x.amount,x.method,x.label,x.note])));
    const newCategories=new Set();
    const additions=rows.map(r=>{
      const ref=fnText(r.ref,64,true),note=fnText(r.note,300,true),category=fnText(r.category,48);
      fnCheck(!/^\[CA\|/i.test(note)&&!['prenotazioni','ristorazione'].includes(category.toLowerCase()),'Gli incassi automatici e le esportazioni del centro non si importano.');
      if(!f.categories.includes(category)){
        fnCheck(batch,'Categoria non disponibile.');
        newCategories.add(category);
      }
      const label=fnText(r.label,150),key=JSON.stringify([r.date,r.amount,r.method,label,note]);
      fnCheck(!batch||!keys.has(key),'Riga duplicata nel CSV o già importata. Controlla le note e i riferimenti.');
      keys.add(key);
      fnCheck(!ref||!refs.has(ref.toLowerCase()),'Riferimento già registrato. Nessuna riga importata.');
      if(ref)refs.add(ref.toLowerCase());
      return {...stamp(),label,note,method:fnMethod(r.method),amount:fnAmount(r.amount,true),
        category,date:fnDate(r.date,ctx.today),contactId:fnContact(f,r.contactId),ref,imported:batch};
    });
    f.categories.push(...newCategories);f.entries.push(...additions);c.finance=f;
    return {count:additions.length,id:additions[0].id};
  }
  if(a.type==='finance.match'){
    const x=fnLookup([...f.entries,...fnPayments(c)],a.id),ref=fnText(a.ref,80);
    fnCheck(!x.voided&&x.amount===fnAmount(a.amount,true),'Il segno o l’importo non corrispondono.');
    fnCheck(!f.matches.some(m=>m.entryId===x.id||m.ref.toLowerCase()===ref.toLowerCase()),'Movimento o riferimento già riconciliato.');
    return save(f.matches,{...stamp(),entryId:x.id,ref,date:fnDate(a.date,ctx.today)});
  }
  if(a.type==='finance.unmatch'){
    const match=fnLookup(f.matches,a.id);
    f.matches.splice(f.matches.indexOf(match),1);return {id:match.id};
  }
  if(a.type==='finance.void'||a.type==='finance.voidDocument'){
    const doc=a.type==='finance.voidDocument',x=fnLookup(doc?f.documents:f.entries,a.id);
    fnCheck(!x.voided,'Voce già annullata.');
    fnCheck(!f.matches.some(m=>m.entryId===x.id),'Prima rimuovi la riconciliazione.');
    fnCheck(!doc||!f.entries.some(e=>e.docId===x.id&&!e.voided),'Annulla prima i pagamenti associati.');
    x.voided={actor:u.name||u.id,at:ctx.now,reason:fnText(a.reason,140)};
    return {id:x.id};
  }
  throw new Error('Operazione di prima nota non riconosciuta.');
}
