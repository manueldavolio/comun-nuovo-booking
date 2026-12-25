import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewSummary,pruneActions,mountCollaudo} from '../../public/centri/collaudo.mjs';
import {renderAdmin,bindAdmin} from '../../public/centri/admin.mjs';

const center = {
  id:'demo',name:'Centro di prova',resources:[{id:'p',name:'Campo A',active:true}],
  series:[{id:'s',name:'Gruppo',resourceId:'p',status:'active',date:'2027-01-03',until:'2027-02-14',start:'19:00',end:'20:00'}],
  bookings:[
    {id:'b',status:'confirmed',seriesId:'s',date:'2027-01-03',start:'19:00',end:'20:00',resourceId:'p',name:'Gruppo',total:5000,paid:5000},
    {id:'z',status:'block',date:'2027-01-03',start:'22:30',end:'23:00',resourceId:'p',name:'<Test>',offGrid:true,
      originalStart:'2027-01-03 22:30',originalEnd:'2027-01-04 00:15',phone:'privato',note:'riservato'}
  ],
  payments:[],closings:[],waitlist:[],closures:[{from:'2026-12-25',until:'2027-01-01',reason:'Chiusura'}]
};
const summary = {snapshot:'2027-01-03T14:00:00Z',bookings:1,future:1,series:1,futureSeries:1,
  paidCents:5000,customers:1,legacyHours:1,blocks:1,fields:1,withoutSport:1};

test('riepilogo del gestore, ora italiana e orari originali a cavallo della mezzanotte',()=>{
  const html = reviewSummary(center,summary);
  assert.match(html,/Solo lettura/);
  assert.match(html,/15:00/);
  assert.match(html,/03\/01\/2027 · 22:30 – 04\/01\/2027 · 00:15/);
  assert.match(html,/&lt;Test&gt;/);
  assert.match(html,/Le cifre senza incasso registrato/);
  assert.doesNotMatch(html,/<Test>|riservato|privato|<form|<a /);
});

test('il pannello amministrativo consente solo la navigazione e le schede locali',async t=>{
  const main = {querySelector:s=>s==='.a-tools'?main:null};
  globalThis.document = {querySelector:()=>main,createElement:()=>({})};
  globalThis.matchMedia = ()=>({matches:false});
  t.after(()=>{renderAdmin({isStaff:false});delete globalThis.document;delete globalThis.matchMedia});
  let html;
  const host = {u:{id:'demo',role:'owner'},c:center,today:'2027-01-03',time:'09:00',ctx:{now:summary.snapshot},
    esc:String,eur:String,icon:()=>'',isStaff:true,render(){html=renderAdmin(host);bindAdmin(host)}};
  host.render();
  for (const [a,id,marker] of [
    ['view','day','a-sheet'],['view','agenda','a-line'],['view','week','a-week'],
    ['nav','series','Abbonamenti'],['nav','cash','Movimenti del giorno'],
    ['nav','reports','data-report-field'],['nav','closures','Chiusure concluse']
  ]) {
    await main.onclick({target:{closest:()=>({dataset:{a,id}})},preventDefault(){}});
    assert.ok(html.includes(marker));
    const buttons = Array.from(html.matchAll(/<button ([^>]+)>/g),([,attrs])=>({
      dataset:{a:attrs.match(/data-a="([^"]+)"/)?.[1],id:attrs.match(/data-id="([^"]+)"/)?.[1]},
      draggable:attrs.includes('draggable'),matches:s=>s==='.a-cell' && attrs.includes('class="a-cell"'),
      removeAttribute(attr){if(attr==='draggable')this.draggable=false;else delete this.dataset.a},
      closest(){return null},remove(){this.gone=true},replaceWith(){this.gone=true}
    }));
    const options = Array.from(html.matchAll(/<option value="([^"]+)"/g),([,value])=>({value,remove(){this.gone=true}}));
    pruneActions({querySelectorAll:s=>s.endsWith('option')?options:s.includes('draggable')?buttons.filter(b=>b.draggable):s.includes('button')?buttons:[]});
    for (const el of buttons.filter(b=>!b.gone)) {
      assert.equal(el.draggable,false);
      if (el.dataset.inspect) {assert.equal(el.dataset.a,undefined);continue}
      assert.ok(['nav','view','day','prev','next','today','zoom','range'].includes(el.dataset.a));
      if(el.dataset.a==='nav') assert.ok(['calendar','closures','series','reports','cash'].includes(el.dataset.id));
    }
    assert.deepEqual(options.filter(x=>!x.gone).map(x=>x.value),['calendar','closures','series','cash','reports']);
    if(marker==='a-sheet') assert.equal(buttons.filter(b=>b.dataset.inspect==='info').length,2);
    if(id==='series') assert.equal(buttons.filter(b=>b.dataset.inspect==='dates').length,1);
  }
});

test('sessione assente o ruolo non autorizzato, solo GET senza cache e nessun dato a video',async t=>{
  const previous = globalThis.fetch;
  globalThis.window = new EventTarget();
  t.after(()=>{globalThis.fetch=previous;delete globalThis.window});
  for (const status of [401,403,200]) {
    const calls = [];
    globalThis.fetch = async (path,options)=>{
      calls.push([path,options.method,options.cache,options.credentials]);
      return Response.json({center,summary,u:{role:'staff'}},{status});
    };
    const root = {replaceChildren(){this.innerHTML=''},querySelector:()=>({})};
    const stop = mountCollaudo(root);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(calls,[['/api/admin/collaudo','GET','no-store','same-origin']]);
    assert.match(root.innerHTML,/Accesso riservato al gestore/);
    assert.ok(!root.innerHTML.includes(center.name));
    stop();
    assert.equal(root.innerHTML,'');
  }
});
