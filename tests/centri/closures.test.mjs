import { test } from 'node:test';
import assert from 'node:assert/strict';
import { center, context } from '../../lib/centri/hub.mjs';
import { bookAction, bookView, closureOn, slots } from '../../lib/centri/book.mjs';
import { importAction } from '../../lib/centri/import.mjs';
import { renderAdmin, bindAdmin } from '../../public/centri/admin.mjs';

const owner={id:'a',name:'A',role:'owner'}, manager={id:'m',name:'M',role:'manager'};
const staff={id:'s',name:'S',role:'staff'}, player={id:'p',name:'P',role:'player'};
const range={from:'2026-12-25',until:'2027-01-01',reason:'Chiusura natalizia'};
function setup() {
  const ctx=context(new Date('2026-12-25T09:00:00Z'));
  const c=center(owner,{name:'Stadio',city:'Comune',portal:{fields:[{name:'Tendone',prompt:'Coperto, calcetto 55 €, tennis 20 €'}]}},ctx);
  const a={resourceId:c.resources[0].id,date:range.until,start:'19:00',end:'20:00',sport:'Calcetto',name:'Capitano',phone:'+39 300 000 0000'};
  const run=(u,type,props={})=>bookAction(c,u,{...props,type},ctx);
  return {c,ctx,a,run};
}

test('Chiusura inclusiva per tutti i campi, anche nuovi. Il 2 e il 7 gennaio restano disponibili',()=>{
  const {c,ctx,a,run}=setup();
  const added=run(manager,'closure.add',range);
  c.resources.push({...c.resources[0],id:'nuovo'});
  for(const {id:resourceId} of c.resources) {
    for(const date of [range.from,'2026-12-31',range.until]) {
      const row={...a,date,resourceId};
      assert.equal(closureOn(c,date).id,added.id);
      assert.deepEqual(slots(c,player,row,ctx),[]);
      assert.throws(()=>run(player,'book',row),/Centro chiuso/);
      assert.throws(()=>run(staff,'block',{...row,note:'Allenamento'}),/Centro chiuso/);
      assert.throws(()=>run(player,'wait',row),/Centro chiuso/);
    }
    for(const date of ['2027-01-02','2027-01-07'])assert.ok(slots(c,player,{...a,date,resourceId},ctx).includes('19:00'));
  }
  assert.deepEqual(bookView(c,player,ctx).closures,[range]);
  assert.equal(bookView(c,manager,ctx).closures[0].id,added.id);
  assert.equal(setup().c.closures?.length||0,0);
});

test('Autorizzazioni, giorni reali, sovrapposizioni e revoca delle sole date non passate',()=>{
  const {c,ctx,run}=setup();
  for(const u of [staff,player]) assert.throws(()=>run(u,'closure.add',range),/titolare/);
  for(const invalid of [{from:'2026-12-24'},{until:'2026-12-24'},{until:'2027-02-29'},{reason:'a'.repeat(101)}])
    assert.throws(()=>run(owner,'closure.add',{...range,...invalid}));
  const row=run(owner,'closure.add',range);
  assert.throws(()=>run(staff,'closure.remove',row),/titolare/);
  assert.throws(()=>run(manager,'closure.add',{from:range.until,until:'2027-01-03'}),/sovrappone/);
  const single=run(owner,'closure.add',{from:'2027-01-02',until:'2027-01-02'});
  assert.equal(single.reason,'Chiusura del centro');
  run(manager,'closure.remove',single);
  ctx.today='2026-12-28';
  run(manager,'closure.remove',row);
  assert.equal(closureOn(c,'2026-12-27').until,'2026-12-27');
  assert.equal(closureOn(c,ctx.today),undefined);
  assert.throws(()=>run(owner,'closure.remove',row),/conclusa/);
  assert.deepEqual(bookView(c,player,ctx).closures,[]);
});

test('Impegni da verificare prima della chiusura, pagamenti e blocchi mantenuti. Spostamenti e ripristini controllati',()=>{
  const {c,a,run}=setup();
  const existing=run(player,'book',a);
  run(manager,'pay',{...existing,amount:2000,method:'cash'});
  run(staff,'block',{...a,start:'20:00',end:'21:00',note:'Allenamento'});
  const outside=run(staff,'book',{...a,date:'2027-01-07'});
  const before=structuredClone([c.bookings,c.payments]);
  c.food={reservations:[{status:'reserved',date:a.date}]};
  c.studio=[{status:'live',date:a.date}];
  for(const reviewedCount of [undefined,1,2])assert.throws(()=>run(manager,'closure.add',{...range,reviewedCount}),/Controlla/);
  const closure=run(manager,'closure.add',{...range,reviewedCount:3});
  assert.deepEqual([c.bookings,c.payments],before);
  assert.throws(()=>run(staff,'move',{...a,id:outside.id}),/Centro chiuso/);
  assert.throws(()=>run(staff,'book',{...a,start:'20:00',end:'21:00'}),/Centro chiuso/);
  assert.equal(c.bookings.find(b=>b.id===outside.id).date,'2027-01-07');
  run(manager,'closure.remove',closure);
  assert.throws(()=>run(staff,'book',{...a,start:'20:00',end:'21:00'}),/occupato/);
});

test('La lista di attesa non propone posti durante la chiusura. Alla revoca riprende la coda',()=>{
  const {c,a,run}=setup();
  const existing=run(player,'book',a);
  run({...player,id:'q'},'wait',a);
  run(player,'cancel',existing);
  assert.equal(c.waitlist[0].status,'offered');
  const closure=run(owner,'closure.add',range);
  assert.throws(()=>run(manager,'restore',existing),/Centro chiuso/);
  run({role:'system'},'tick');
  assert.equal(c.waitlist[0].status,'waiting');
  run(manager,'closure.remove',closure);
  assert.equal(c.waitlist[0].status,'offered');
});

test('I promemoria restano sospesi durante la chiusura e riprendono solo se la partita è ancora futura',()=>{
  const {c,a,ctx,run}=setup();
  run(player,'book',a);
  const closed=run(owner,'closure.add',{...range,reviewedCount:1});
  Object.assign(ctx,context(new Date('2027-01-01T10:00:00Z')));
  run({role:'system'},'tick');
  assert.equal(c.bookings[0].remindedAt,undefined);
  run(manager,'closure.remove',closed);
  run({role:'system'},'tick');
  assert.equal(c.bookings[0].remindedAt,ctx.now);
  assert.equal(c.notifications.filter(n=>n.kind==='reminder').length,1);
});

test('Abbonamenti e importazione BGT rispettano le date chiuse',()=>{
  const {c,ctx,a,run}=setup();
  run(owner,'closure.add',range);
  const recurring={...a,date:range.from,until:'2027-01-08'};
  const preview=run(manager,'seriesPreview',recurring);
  assert.deepEqual(preview.rows.map(r=>r.status),['conflict','conflict','available']);
  assert.match(preview.rows[0].conflict.name,/Centro chiuso/);
  assert.deepEqual(preview.rows[1].alternatives,[]);
  run(manager,'series',{...recurring,allowConflicts:true});
  assert.deepEqual(c.bookings.map(b=>b.date),['2027-01-08']);
  const imported=importAction(c,manager,{type:'importPreview',rows:[{...a,id:'M1'}]},ctx);
  assert.equal(imported.rows[0].status,'conflict');
  assert.match(imported.rows[0].reason,/Centro chiuso/);
});

test('Calendario web, pagina chiusure e anteprima per il responsabile',async t=>{
  const {c,ctx,a,run}=setup();
  run(player,'book',a);
  const main={querySelector:q=>q==='.a-tools'?{querySelector:()=>null}:null};
  globalThis.matchMedia=()=>({matches:false});
  globalThis.document={querySelector:()=>main};
  t.after(()=>{delete globalThis.matchMedia;delete globalThis.document});
  let html,dialog;
  const h={c,u:manager,isStaff:true,today:ctx.today,time:ctx.time,esc:String,eur:String,icon:()=>'',
    render(){html=renderAdmin(h)},toast(){},close(){},run(a){return run(manager,a.type,a)},
    modal(title,body,save){dialog={title,body,save};return {elements:{namedItem:()=>({})},querySelector:()=>({})}}};
  const click=(a,id)=>main.onclick({target:{closest:()=>({dataset:{a,id}})},preventDefault(){}});
  h.render();bindAdmin(h);
  await click('nav','closures');
  assert.match(html,/Nuova chiusura/);
  await click('newClosure');
  dialog.save(range);
  assert.match(dialog.body,/1 impegno da verificare/);
  assert.match(dialog.body,/Capitano/);
  assert.match(dialog.body,/checkbox" required/);
  await dialog.save();
  await click('day',range.from);
  assert.match(html,/Centro chiuso · Chiusura natalizia/);
  assert.match(html,/Gestisci chiusure/);
  assert.doesNotMatch(html,/data-a="slot"/);
  await click('view','week');
  assert.match(html,/Chiuso · Chiusura natalizia/);
  await click('day','2027-01-02');
  assert.match(html,/data-a="slot"/);
  assert.doesNotMatch(html,/Centro chiuso/);
  globalThis.matchMedia=()=>({matches:true});
  h.u=owner;h.render();
  assert.match(html,/value="closures">Chiusure/);
  assert.match(html,/a-closed-banner/);
  main.onchange({target:{matches:q=>q==='[data-a-page]',value:'closures'}});
  assert.match(html,/1 impegno da verificare/);
  await click('reopen',c.closures[0].id);
  assert.match(dialog.body,/Conferma revoca/);
  await dialog.save();
  assert.equal(c.closures.length,0);
  run(manager,'closure.add',{...range,reviewedCount:1});
  h.u=staff;h.render();
  assert.match(html,/Centro chiuso/);
  assert.doesNotMatch(html,/Gestisci chiusure|data-id="closures"/);
});
