import test from 'node:test';
import assert from 'node:assert/strict';
import {financeAction,financeView} from '../../lib/centri/finance.mjs';
import {financeCsv,parseFinanceCsv,renderFinance} from '../../public/centri/finance.mjs';

function fixture(){
  const c={id:'center',name:'Centro sportivo',bookings:[{id:'slot',name:'Squadra',resourceId:'indoor',sport:'Tennis'}],
    resources:[{id:'indoor',name:'Tendone'}],payments:[{id:'pay1',bookingId:'slot',date:'2026-12-22',amount:1500,method:'card'}]};
  const u={id:'m',name:'Andrea',role:'manager'};
  let i=0;
  const ctx={id:()=>String(++i),today:'2026-12-24',now:'2026-12-24T11:00:00Z'};
  return {c,u,ctx,act:(type,a={})=>financeAction(c,u,{...a,type:'finance.'+type},ctx),read:()=>financeView(c,u,ctx).finance};
}
const entry={amount:-7190,date:'2026-12-01',method:'bank',category:'Utenze',label:'Luce',ref:'rif-01'};
test('private by role, actors and center',()=>{
  const {c,u,ctx,act,read}=fixture();
  for(const role of ['staff','player','system','other']){
    assert.deepEqual(financeView(c,{...u,role},ctx),{});
    assert.throws(()=>financeAction(c,{...u,role},{type:'finance.entry',...entry},ctx));
  }
  assert.throws(()=>act('entry',{...entry,centerId:'other'}));
  assert.equal(c.finance,undefined);
  assert.throws(()=>act('document',{contactId:'external',kind:'dues'}));
  assert.equal(read().entries.length,1);
  assert.equal(financeView(c,{...u,role:'owner'},ctx).finance.entries.length,1);
});
test('booking income projects once per payment, independently of closing or reloading',()=>{
  const {read,c,act}=fixture();
  c.payments[0].closingId='c1';
  assert.equal(read().entries[0].amount,1500);
  assert.equal(read().entries[0].category,'Prenotazioni');
  assert.equal(read().entries.length,1);
  assert.equal(c.finance,undefined);
  assert.throws(()=>act('void',{id:'pay:pay1',reason:'err'}));
  assert.throws(()=>act('entry',{...entry,ref:'pay1'}));
  assert.throws(()=>act('entry',{...entry,category:'Prenotazioni'}));
  const match={id:'pay:pay1',amount:1500,ref:'CRO-1',date:'2026-12-23'};
  assert.throws(()=>act('match',{...match,amount:-1500}));
  const {id}=act('match',match);
  assert.throws(()=>act('match',match));
  assert.equal(read().entries[0].match.ref,match.ref);
  assert.equal(c.finance.entries.length,0);
  act('unmatch',{id});
  assert.equal(read().entries[0].match,null);
  assert.equal(c.payments.length,1);
});
test('supplier invoice with installments, reconciliation, void and reopening',()=>{
  const {read,act}=fixture();
  const supplier=act('contact',{kind:'supplier',name:'Energia',code:'E1'});
  const invoice={...entry,contactId:supplier.id,kind:'invoice',amount:7190,dueDate:'2027-01-03'};
  const {id}=act('document',invoice);
  assert.throws(()=>act('document',invoice));
  assert.equal(read().entries.length,1);
  const payment={id,amount:2000,method:'bank',date:'2026-12-24'};
  const tx=act('settle',payment);
  assert.equal(read().entries[0].amount,-2000);
  assert.equal(read().documents[0].due,5190);
  assert.throws(()=>act('settle',{...payment,amount:5191}));
  act('settle',{...payment,amount:5190});
  assert.equal(read().documents[0].due,0);
  assert.throws(()=>act('voidDocument',{id,reason:'errato'}));
  const match=act('match',{id:tx.id,amount:-2000,date:payment.date,ref:'B001'});
  assert.throws(()=>act('void',{id:tx.id,reason:'errato'}));
  act('unmatch',match);
  act('void',{id:tx.id,reason:'errato'});
  assert.equal(read().documents[0].due,2000);
  assert.equal(read().entries.find(x=>x.id===tx.id).voided.reason,'errato');
});
test('member dues stay out of income until paid',()=>{
  const {act,read}=fixture();
  const contact=act('contact',{kind:'member',name:'Marta',code:'31',expiry:'2027-12-23'});
  assert.throws(()=>act('contact',{kind:'member',name:'Anna',code:'31'}));
  const {id}=act('document',{kind:'dues',contactId:contact.id,amount:2000,date:entry.date,dueDate:entry.date,label:'2026',ref:'anno'});
  assert.equal(read().entries.length,1);
  act('settle',{id,date:entry.date,method:'cash',amount:2000});
  assert.equal(read().documents[0].due,0);
  assert.equal(read().entries.find(x=>x.docId===id).amount,2000);
});
test('invalid input, CSV atomic import, duplicates, formula protection and fields',()=>{
  const {act,c,read}=fixture();
  for(const amount of [0,1.3,NaN,'200'])assert.throws(()=>act('entry',{...entry,amount}));
  assert.throws(()=>act('entry',{...entry,date:'2026-02-31'}));
  assert.throws(()=>act('entry',{...entry,date:'2027-02-01'}));
  const header='Descrizione;Movimento;Importo (€);Data;Conto;Categoria / progetto;Note';
  const csv=header+'\n"Luce; dicembre";Uscita;71,90;2026-12-20;Banca;Palestra;Rif a\nCorso;Entrata;50;2026-12-20;Cassa;Corso;"Due ""classi"""';
  const rows=parseFinanceCsv(csv);
  assert.equal(rows[0].amount,-7190);
  assert.equal(rows[0].label,'Luce; dicembre');
  assert.equal(rows[1].amount,5000);
  assert.equal(rows[1].note,'Due "classi"');
  assert.throws(()=>act('import',{rows:[rows[0],{...rows[1],method:'fake'}]}));
  assert.equal(c.finance,undefined);
  assert.equal(act('import',{rows}).count,2);
  assert.equal(read().categories.includes('Palestra'),true);
  assert.throws(()=>act('import',{rows}));
  assert.equal(c.finance.entries.length,2);
  const out=financeCsv([{...entry,label:'=2+2',id:'tx'}]);
  assert.match(out,/"'=2\+2"/);
  assert.throws(()=>parseFinanceCsv(out));
  assert.throws(()=>parseFinanceCsv('Bad header'));
});
test('UI renders the current month only, privileged users only, without interpreting contact HTML',()=>{
  const {act,c,u,ctx,read}=fixture();
  act('entry',{...entry,label:'<label>'});
  act('entry',{...entry,date:'2026-11-30',ref:'nov-01',label:'Novembre'});
  const h={c:{...c,finance:read()},u,today:ctx.today,esc:v=>String(v||'').replaceAll('<','&lt;'),eur:v=>String(v),icon:()=>''};
  const page=renderFinance(h);
  assert.match(page,/Gestiamola Centro/);assert.match(page,/&lt;label>/);
  assert.doesNotMatch(page,/Novembre/);
  assert.doesNotMatch(renderFinance({...h,u:{...u,role:'staff'}}),/Tendone/);
});
test('only paid restaurant orders are recorded, by local Rome date',()=>{
  const {act,c,read}=fixture();
  const order={id:'meal1',name:'Paolo',status:'served',paidAt:'2026-12-22T23:30:00Z',method:'cash',total:1900};
  c.food={reservations:[order,{...order,id:'pending',status:'reserved'},{...order,id:'free',total:0}]};
  const items=read().entries;
  assert.equal(items.length,2);
  assert.equal(items[0].category,'Ristorazione');
  assert.equal(items[0].amount,1900);
  assert.equal(items[0].date,'2026-12-23');
  assert.throws(()=>act('entry',{...entry,ref:'meal1'}));
  assert.throws(()=>act('entry',{...entry,category:'Ristorazione'}));
  assert.throws(()=>act('void',{id:'food:meal1',reason:'test'}));
  act('match',{id:'food:meal1',date:'2026-12-23',ref:'CT-01',amount:1900});
  assert.equal(read().entries[0].match.ref,'CT-01');
  assert.equal(c.finance.entries.length,0);
});
