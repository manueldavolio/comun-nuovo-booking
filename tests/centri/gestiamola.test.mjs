// Nessun popup reale. Controlla ruolo, riduzione dei dati, messaggistica e isolamento della finestra.
import assert from 'node:assert/strict';
import test from 'node:test';
import {financeTransfer,renderFinance,bindFinance} from '../../public/centri/finance.mjs';
const trial='https://centro-di-prova.example.chatgpt.site';
const origin='https://campi.example.test';
const target='https://gestiamola.asibergamo.com';
const month='2027-01';
function source(){
  const item={id:'manual-1',amount:-800,date:'2027-01-03',label:'Lampada',category:'Utenze',method:'cash',actor:'riservato',note:'riservato',ref:'riservato'};
  const entries=[item,
    {...item,id:'pay:1',category:'Prenotazioni',method:'online',bookingId:'riservato',amount:6500,label:'riservato'},
    {...item,id:'food:1',category:'Ristorazione',method:'card',foodId:'riservato',amount:1000,label:'riservato'},
    {...item,id:'2',date:'2027-02-01'},{...item,id:'3',voided:{}},{...item,id:'4',imported:true}];
  return {u:{role:'owner',id:'actor'},c:{id:'campo-11',name:'Centro 11',finance:{entries,categories:['Utenze'],contacts:[],documents:[]}},
    today:'2027-01-10',demo:false,esc:x=>x||'',eur:String,icon:()=>''};
}

test('Trasferimento mensile minimizzato e privo di annullati, reimportazioni e dati della prenotazione',()=>{
  const h=source(),prior=structuredClone(h.c);
  const out=financeTransfer(h,month,origin);
  assert.deepEqual(out.rows.map(x=>[x.id,x.amount,x.label,x.account]),[
    ['manual-1',-800,'Lampada','Cassa'],['pay:1',6500,'Incasso prenotazione','Banca'],['food:1',1000,'Incasso ristorante','Banca']]);
  assert.ok(!JSON.stringify(out).includes('riservato'));
  assert.equal(out.demo,false);
  assert.equal(financeTransfer(h,month,trial).demo,true);
  assert.equal(financeTransfer({...h,demo:true},month,origin).demo,true);
  assert.deepEqual(h.c,prior);
  assert.throws(()=>financeTransfer(h,'2027',origin));
  for(const role of ['staff','player'])assert.throws(()=>financeTransfer({...h,u:{...h.u,role}},month,origin));
});

test('Controlli sul popup, origine, canale e nonce. Nessun dato sensibile nell’indirizzo o nel saluto.',()=>{
  const h=source(),root={},status={},input={value:month},submit={};
  let onMessage,tick,send,opened;
  const posts=[];
  const child={closed:false,postMessage(data,dest){posts.push({data,dest})}};
  const form={elements:{namedItem:()=>input},isConnected:true,querySelector(q){
    return q==='[data-transfer-status]'?status:q==='[type=submit]'?submit:{};
  }};
  h.modal=(title,body,cb)=>{send=cb;return form};
  globalThis.document={querySelector:()=>root};
  globalThis.location={origin};
  globalThis.window={open(url){opened=url;return child},
    setInterval(fn){tick=fn;return 1},clearInterval(){tick=null},
    addEventListener(name,fn){assert.equal(name,'message');onMessage=fn},
    removeEventListener(name,fn){assert.equal(fn,onMessage);onMessage=null}};
  try{
    renderFinance(h);bindFinance(h);
    root.onclick({target:{closest:()=>({dataset:{fn:'connect'}})}});
    assert.equal(opened,undefined);
    assert.equal(send({period:month},form,submit),false);
    assert.equal(opened,target+'/campi-aperti');
    tick();
    const channel='ca.ledger.1',nonce=crypto.randomUUID();
    assert.deepEqual(posts,[{data:{channel,type:'hello'},dest:target}]);
    const evt={source:child,origin:target,data:{channel,type:'ready',nonce}};
    onMessage({...evt,source:{}});
    onMessage({...evt,origin:target+'.example.test'});
    onMessage({...evt,data:{...evt.data,channel:'altro'}});
    onMessage({...evt,data:{...evt.data,nonce:'no'}});
    assert.equal(posts.length,1);
    onMessage(evt);onMessage(evt);
    assert.deepEqual(posts[1],{data:{channel,type:'ledger',nonce,packet:financeTransfer(h,month,origin)},dest:target});
    assert.equal(posts.length,2);
    onMessage({...evt,data:{channel,type:'received',nonce}});
    assert.match(status.textContent,/ricevuta/);
    onMessage({...evt,data:{channel,type:'done',nonce:crypto.randomUUID(),added:3}});
    assert.match(status.textContent,/ricevuta/);
    onMessage({...evt,data:{channel,type:'done',nonce,added:3}});
    assert.match(status.textContent,/3 movimenti importati/);
    assert.equal(onMessage,null);assert.equal(tick,null);
  }finally{delete globalThis.window;delete globalThis.document;delete globalThis.location}
});
test('Sul dominio privato soltanto un centro operativo senza flag di prova propone il trasferimento reale',()=>{
  const h=source();
  h.c.id='operativo-83760493-4914-4f75-b0ed-100d9125a20e';
  assert.equal(financeTransfer(h,month,trial).demo,false);
  h.c.demo=true;
  assert.equal(financeTransfer(h,month,trial).demo,true);
  h.c.demo=false;
  for(const demo of [undefined,true])assert.equal(financeTransfer({...h,demo},month,trial).demo,true);
  h.c.id='comun-test';assert.equal(financeTransfer(h,month,origin).demo,true);
});
