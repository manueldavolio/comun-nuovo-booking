import test from 'node:test';
import assert from 'node:assert/strict';
import {renderAdmin,bindAdmin} from '../../public/centri/admin.mjs';
import {centerHeading,serviceIndex,sportIcon} from '../../public/centri/calendar-ui.mjs';

const today='2027-01-04';
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const icon=name=>'<svg data-icon="'+name+'"></svg>';
const eur=value=>(value/100)+' €';
function fixture(){
  const resource={id:'a',active:true,name:'Padel "1"',sports:['Padel']};
  const b={id:'b',resourceId:'a',status:'confirmed',date:today,start:'16:00',end:'17:00',total:6000,paid:2000,
    sport:'Padel',name:'Gruppo <Test>',extras:{heating:1,video:1},arrivals:2};
  const table={id:'t',bookingId:'b',date:today,status:'reserved',guests:8,start:'19:30'};
  const c={id:'demo',name:'Demo',color:'#bc1240',logo:'https://example.invalid/logo.png',
    resources:[resource],bookings:[b],payments:[],series:[],closures:[],waitlist:[],
    food:{reservations:[table]},schedule:Array.from({length:7},()=>[{start:'16:00',end:'20:00'}])};
  const h={c,tap:true,single:true,isStaff:true,today,time:'10:00',ctx:{now:today+'T10:00:00Z'},icon,esc,eur,u:{role:'owner',id:'gestore'}};
  return {c,b,table,h,render:()=>renderAdmin(h)};
}
const buttons=html=>html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)||[];
const event=(html,id)=>buttons(html).find(t=>t.includes('data-id="'+id+'"')&&t.includes('a-event'));

test('Il calendario mostra il residuo, separa gli importi incerti e mantiene il dettaglio corretto',()=>{
  const {c,b,render}=fixture();
  c.bookings.push({...b,start:'17:00',end:'18:00',id:'csv',originTable:'bookings',paid:0},
    {...b,id:'past',status:'cancelled'},{...b,id:'stop',status:'block',start:'18:00',end:'19:00'});
  const before=structuredClone(c);
  const html=render();
  assert.ok(html.indexOf('a-dashboard')<html.indexOf('a-sheet'));
  assert.equal(html.split('a-dashboard').length,2);
  assert.match(event(html,'b'),/Da incassare 40 €/);
  assert.doesNotMatch(event(html,'b'),/60 €/);
  assert.match(event(html,'csv'),/Da verificare/);
  assert.doesNotMatch(event(html,'csv'),/Da incassare/);
  assert.match(html,/Incassato<\/small><strong>20 €/);
  assert.match(html,/Da incassare<\/small><strong>40 €/);
  assert.match(html,/Saldo da verificare · 60 €/);
  assert.match(html,/Occupazione<\/small>\s*<strong>67%/);
  assert.doesNotMatch(event(html,'stop'),/Da incassare/);
  assert.equal(event(html,'past'),undefined);
  assert.deepEqual(c,before);
  b.paid=b.total;
  assert.match(event(render(),'b'),/Pagata · 60 €/);
});

test('Gli indicatori corrispondono alla prenotazione, senza codici di accesso',()=>{
  const {b,table,c,render}=fixture();
  c.entrance={pin:'segreto-da-escludere'};
  const slot=event(render(),'b');
  for(const name of ['Tavolo · 8 posti alle 19:30','Riscaldamento','Riprese BGT','Check-in · 2'])assert.ok(slot.includes(name));
  assert.doesNotMatch(slot,/segreto-da-escludere|<Test>/);
  assert.match(slot,/&lt;Test>/);
  for(const status of ['absent','cancelled','pending']){
    table.status=status;
    assert.doesNotMatch(event(render(),'b'),/Tavolo/);
  }
  table.status='seated';
  table.date='2027-01-05';
  assert.doesNotMatch(event(render(),'b'),/Tavolo/);
  assert.deepEqual(serviceIndex({})({...b,arrivals:0,extras:{}}),[]);
  assert.deepEqual(serviceIndex(c)({...b,status:'block',arrivals:3}),[['calendarCheck','Check-in · 3',3]]);
});

test('Marchio configurato, colori e risorse senza sport o logo valido',()=>{
  const {c,h,render}=fixture();
  assert.match(render(),/data-icon="tennis"/);
  assert.match(render(),/Padel &quot;1&quot;/);
  assert.match(centerHeading(h),/--venue:#bc1240/);
  assert.match(centerHeading(h),/logo.png/);
  for(const logo of ['javascript:ignored','http://example.invalid/x','https://example.invalid/x"bad','']){
    c.logo=logo;c.color='invalid';
    assert.doesNotMatch(centerHeading(h),/<img|invalid/);
  }
  assert.equal(sportIcon(), 'court');
  assert.equal(sportIcon(['Calcio a 7']), 'ball');
  h.isStaff=false;
  assert.equal(render(),'');
  h.isStaff=true;h.tap=false;
  assert.doesNotMatch(render(),/a-dashboard|a-identity|a-services/);
});

test('Agenda e settimana conservano servizio, saldo e capacità di tutto il periodo',async t=>{
  const {h,c,b,render}=fixture();
  c.bookings.push({...b,id:'next',date:'2027-01-05',total:2000,paid:0});
  const old=globalThis.document;
  t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document});
  const root={querySelector:q=>q==='.a-tools'?{querySelector:()=>null}:null};
  globalThis.document={querySelector:()=>root};
  let html;
  h.render=()=>{html=render();bindAdmin(h)};
  h.toast=msg=>assert.fail(msg);
  h.render();
  for(const id of ['week','agenda','day']){
    await root.onclick({target:{closest:()=>({dataset:{a:'view',id}})},preventDefault(){}});
    assert.match(html,/Tavolo · 8 posti/);
    assert.match(html,/40 €/);
    assert.equal(html.match(/Occupazione<\/small>\s*<strong>([^<]+)/)?.[1],id==='week'?'7%':'25%');
    assert.ok(html.includes('Da incassare</small><strong>'+(id==='week'?'60':'40')+' €'));
  }
});
