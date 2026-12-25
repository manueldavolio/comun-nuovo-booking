import {test} from 'node:test';
import assert from 'node:assert/strict';
import {actor,center,context,execute,view} from '../../lib/centri/hub.mjs';
import {slots} from '../../lib/centri/book.mjs';
import {bindAdmin,renderAdmin} from '../../public/centri/admin.mjs';

const ctx=context(new Date('2027-01-03T08:30:00Z'));
const owner={id:'cn-gestore',name:'Gestione',email:'direzione@example.invalid'};
const client={id:'utente',name:'Cliente'};
const slot={date:ctx.today,resourceId:'pal',start:'17:00',end:'18:00',sport:'Calcetto'};
function setup(){
  const c=center(owner,{name:'Comun Nuovo',city:'Comun Nuovo'},ctx);
  c.id='comun-nuovo';c.listed=true;c.publicMinutes=[60,90];
  c.resources=['pal','ten'].map(id=>({id,active:true,name:id,indoor:true,sports:['Calcetto'],rates:{Calcetto:7000},legacy:'riservato'}));
  const b={...slot,id:'codice-storico',status:'confirmed',originTable:'bookings',sport:'Non indicato',
    userId:null,whatsapp:false,name:'Nome riservato',phone:'+39000000000',note:'Nota riservata',paid:0,custom:true,total:5500,
    shares:[{id:'quota-codice-storico',index:1,paid:0,amount:5500}],parts:1,extras:{},legacy:{source:'riservata',originalSport:null}};
  const block={...slot,id:'blocco-storico',status:'block',originTable:'admin_blocks',sport:'',start:'19:00',end:'20:00',
    name:'Motivo riservato',note:'Riservato',paid:0,total:0,shares:[]};
  c.bookings.push(b,block,{...b,date:'2026-11-18',id:'passato'},{...block,id:'rimosso',status:'cancelled',beforeCancel:'block'});
  c.notifications.push({userId:'staff',text:'Storico riservato',id:'avviso'});
  c.audit.push({action:'importazione riservata'});
  const go=(who,type,data={})=>execute(c,who,{...data,type},ctx);
  const read=who=>view(c,actor(c,who),ctx);
  return {c,b,block,go,read};
}

test('Lo storico e i blocchi di Comun Nuovo lasciano visibili solo le occupazioni necessarie',()=>{
  const {c,b,block,go,read}=setup();
  for(const who of [{},client,{id:'staff'},{...client,role:'owner'}]){
    const visible=view(c,who,ctx);
    assert.deepEqual(visible.bookings,[b,block].map(({resourceId,start,end,date})=>({resourceId,start,end,date,status:'block'})));
    assert.doesNotMatch(JSON.stringify(visible),/riservat|00000000|legacy|originTable|storico|Non indicato|cn-gestore|direzione@/i);
    assert.deepEqual(slots(visible,client,{...slot,minutes:90},ctx),slots(c,client,{...slot,minutes:90},ctx));
  }
  assert.equal(read(owner).bookings[0].phone,b.phone);
  assert.throws(()=>go(client,'share',{code:b.shares[0].id}),/Quota non trovata/);
  for(const type of ['pay','restore','move','cancel','plan','settings','team.match','game.open','finance.entry','studio.save'])
    assert.throws(()=>go({...client,role:'owner'},type,{id:b.id,bookingId:b.id,...slot,amount:100,method:'cash',capacity:2}));
  assert.equal(b.paid,0);
  assert.equal(c.bookings.length,4);
});

test('Il titolare online vede le proprie quote e può aprire una partita senza pubblicare i recapiti',()=>{
  const {c,go,read}=setup();
  const {id}=go(client,'book',{...slot,resourceId:'ten',name:'Nome cliente',phone:'3000000001',parts:2});
  const booking=c.bookings.find(x=>x.id===id);
  booking.note='Nota interna del banco';
  booking.legacy={source:'Archivio'};
  const mine=read(client);
  assert.equal(mine.bookings.find(x=>x.id===id).shares.length,2);
  assert.doesNotMatch(JSON.stringify(mine),/Nota interna|Archivio|3000000001/);
  go(client,'game.open',{bookingId:id,capacity:1});
  const publicView=read({});
  assert.equal(publicView.games[0].remaining,1);
  assert.equal(publicView.games[0].bookingId,undefined);
  assert.equal(JSON.stringify(publicView).includes(id),false);
  assert.doesNotMatch(JSON.stringify(publicView),/Nome cliente|3000000001|Archivio|Nota interna/);
});

test('Spostamento e incasso delle prenotazioni storiche senza inventare una tariffa o uno sport',()=>{
  const {b,block,go,c}=setup();
  const before=structuredClone(b);
  assert.throws(()=>go(owner,'move',{...slot,id:b.id,sport:b.sport,start:'18:30',end:'19:30'}),/occupato/);
  assert.deepEqual(b,before);
  go(owner,'move',{id:b.id,date:b.date,resourceId:'ten',start:'18:30',end:'20:00'});
  assert.equal(b.total,5500);
  assert.equal(b.sport,'Non indicato');
  assert.deepEqual(b.legacy,before.legacy);
  assert.throws(()=>go(owner,'book',{...slot,sport:b.sport,total:b.total,originTable:'bookings'}),/Sport non disponibile/);
  assert.throws(()=>go(owner,'pay',{id:block.id,amount:100,method:'cash'}),/non incassabile/);
  go(owner,'pay',{id:b.id,amount:2000,method:'card'});
  assert.throws(()=>go(owner,'move',{...slot,id:b.id,total:9000}),/incasso/);
  go(owner,'move',{...slot,id:b.id,sport:b.sport});
  go(owner,'pay',{id:b.id,amount:3500,method:'cash'});
  assert.equal(b.paid,5500);
  assert.equal(b.shares[0].paid,5500);
  assert.equal(c.payments.reduce((n,p)=>n+p.amount,0),5500);
  assert.equal(b.sport,'Non indicato');
  assert.throws(()=>go(owner,'cancel',{id:b.id}),/incassata/);
  go(owner,'move',{...slot,id:block.id,start:'19:00',end:'19:30'});
  assert.equal(block.sport,'');
  go(owner,'cancel',{id:block.id});
  go(owner,'restore',{id:block.id});
  assert.equal(block.status,'block');
});

test('Il rinnovo di una serie importata usa il totale verificato in archivio e non accetta un prezzo del browser',()=>{
  const {b,c,go}=setup();
  const series={...slot,id:'serie',originTable:'subscriptions',name:'Società',sport:b.sport,total:b.total,
    custom:true,interval:7,status:'active',until:slot.date,userId:null,skip:[],parts:1};
  c.series.push(series);
  b.seriesId=series.id;
  const preview={...series,total:1,date:'2027-01-10',until:'2027-01-17'};
  assert.equal(go(owner,'seriesPreview',preview).total,11000);
  assert.throws(()=>go(client,'seriesPreview',preview),/Sport non disponibile/);
  assert.throws(()=>go(owner,'series',preview),/Sport non disponibile/);
  const renewed=go(owner,'renewSeries',{id:series.id,until:preview.until,total:1});
  const rows=c.bookings.filter(x=>x.seriesId===renewed.id);
  assert.equal(rows.length,2);
  assert.ok(rows.every(x=>x.sport===b.sport&&x.total===5500&&!x.legacy));
  go(owner,'move',{id:rows[0].id,date:'2027-01-11',start:'19:00',end:'20:00'});
  assert.equal(rows[0].total,5500);
});

test('Il modulo del gestore lascia selezionato Non indicato e distingue i saldi da verificare',async t=>{
  const {b,read}=setup();
  const main={querySelector:q=>q==='.a-tools'?{querySelector:()=>null}:null};
  const old=globalThis.FormData;
  globalThis.matchMedia=()=>({matches:false});
  globalThis.document={querySelector:()=>main};
  globalThis.FormData=class {constructor(){return Object.entries({...slot,sport:'Non indicato'})}};
  t.after(()=>{delete globalThis.matchMedia;delete globalThis.document;globalThis.FormData=old;renderAdmin({isStaff:false})});
  let dialog,html;
  const h={u:{...owner,role:'owner'},c:read(owner),isStaff:true,ctx,...ctx,esc:String,eur:String,icon:()=>'',
    render(){html=renderAdmin(h)},toast(text){assert.fail(text)},quote(){assert.fail('Nessuna tariffa da inventare')},
    modal(title,body,save){
      const nodes=new Map();
      dialog={body,save,elements:{date:{value:b.date},start:{value:b.start},end:{value:b.end},total:{value:'55.00'}},querySelectorAll:()=>[],
        querySelector(q){if(!nodes.has(q))nodes.set(q,{});return nodes.get(q)}};
      return dialog;
    }};
  const click=(a,id)=>main.onclick({target:{closest:()=>({dataset:{a,id}})},preventDefault(){}});
  h.render();bindAdmin(h);
  await click('move',b.id);
  assert.match(dialog.body,/value="Non indicato" selected/);
  assert.equal(dialog.querySelector('button[type=submit]').disabled,false);
  assert.equal(dialog.querySelector('[data-a=standard]').disabled,true);
  assert.match(dialog.querySelector('[data-estimate]').textContent,/5500/);
  await click('info',b.id);
  assert.match(dialog.body,/verifica i pagamenti/);
  await click('nav','cash');
  assert.match(html,/Importi storici da verificare/);
});
