import {test} from 'node:test';
import assert from 'node:assert/strict';
import {alertEndpoint,readAlertPrefs} from '../../lib/centri/alerts.mjs';
import {alertBatch} from '../../public/centri/alerts.mjs';

const user={id:'utente'},other={id:'altro'};
const now='2027-01-03T08:00:00.000Z';
const prefs={staff:false,bookings:true,games:true,sport:'Calcetto',cities:['Comun Nuovo']};
function example(){
  const ctx={today:'2027-01-03',time:'09:00',now};
  const rows=new Map();
  const store={
    async all(){return [...rows.values()].map(({data:{id,city,members,listed}})=>({id,city,members,listed}))},
    async load(id){return structuredClone(rows.get(id))},
    async has(id){return rows.has(id)},
    async init(items){for(const x of items){assert.ok(!rows.has(x.id));rows.set(x.id,{data:structuredClone(x),revision:1})}},
    async save(x,revision){if(rows.get(x.id).revision!==revision)return false;rows.set(x.id,{data:structuredClone(x),revision:revision+1});return true}
  };
  const make=(id,city='Comun Nuovo',listed=true)=>{
    const c={id,city,name:'Campo '+id,members:[],listed,notifications:[],bookings:[],resources:[{id:'p',name:'Palestra'}],games:[]};
    rows.set(id,{data:c,revision:1});return c;
  };
  const a=make('a'),b=make('b','Bergamo'),d=make('d','Comun Nuovo',false);
  const api=async(action,auth=user)=>{
    const response=await alertEndpoint(store,auth,'a',action,ctx,c=>({games:c.games}));
    assert.match(response.headers.get('cache-control'),/no-store/);
    return {status:response.status,...await response.json()};
  };
  const save=(value=prefs,version=0,who=user)=>api({type:'alerts.save',prefs:value,version},who);
  const get=(who=user)=>api({type:'alerts.get'},who);
  return {a,b,d,api,get,save,ctx,rows,store};
}
const game=(id,overrides={})=>({id,date:'2027-01-04',start:'19:30',sport:'Calcetto',remaining:2,createdAt:now,...overrides});

test('Avvisi disattivati inizialmente, consenso individuale e salvataggio senza toccare il calendario',async()=>{
  const {a,get,save,api,rows,store}=example();
  const before=structuredClone(a);
  assert.equal((await get({id:''})).status,401);
  assert.equal((await get()).prefs.games,false);
  assert.equal(rows.size,3);
  assert.equal((await save({...prefs,staff:true})).status,403);
  assert.equal((await save({...prefs,cities:[]})).status,400);
  assert.equal((await save({...prefs,games:'true'})).status,400);
  assert.equal((await save()).revision,1);
  assert.equal((await save()).status,409);
  assert.equal((await readAlertPrefs(store,user)).prefs.games,true);
  assert.equal((await get(other)).prefs.games,false);
  assert.equal((await api({type:'alerts.read',version:0})).status,409);
  assert.deepEqual(a,before);
  assert.equal(rows.get('a').revision,1);
});
test('Partite aperte per comune e sport con esclusione di partite piene, proprie, passate, private e centri chiusi',async()=>{
  const {a,b,d,save,get}=example();
  a.games.push(game('ok'),game('mine',{mine:true}),game('gone',{date:'2027-01-02'}),game('full',{remaining:0}),
    game('closed',{closed:true}),game('paused',{paused:true}),game('tennis',{sport:'Tennis'}),game('signed',{joined:true}));
  d.games.push(game('private'));
  b.games.push(game('elsewhere'));
  const r=await save({...prefs,cities:['comun NUOVO'],sport:'calcetto'});
  assert.equal(r.items.length,1);assert.equal(r.items[0].centerId,a.id);
  assert.match(r.items[0].text,/2 posti liberi/);
  a.closures=[{from:'2027-01-01',until:'2027-01-04'}];
  assert.equal((await get()).items.length,0);
  assert.equal((await save({...prefs,cities:['Bergamo']},1)).items[0].centerId,b.id);
  a.closures=[];
  assert.equal((await save({...prefs,cities:['Bergamo','Comun Nuovo'],sport:''},2)).items.length,3);
});
test('Un avviso letto non viene ripetuto e un posto nuovamente libero produce una nuova disponibilità',async()=>{
  const {a,save,get,api,ctx}=example();
  a.games.push(game('g'));
  const r=await save();
  const read={type:'alerts.read',version:1,ids:[r.items[0].id,'inventato']};
  const result=await api(read);
  assert.equal(result.items[0].read,true);
  assert.equal((await api({...read,version:2})).revision,2);
  assert.equal((await get()).items[0].read,true);
  ctx.now='2027-01-03T08:30:00.000Z';
  a.games[0].openedAt=ctx.now;
  assert.equal((await get()).items[0].read,false);
  assert.equal((await save({...prefs,games:false},2)).items.length,0);
});
test('Staff multicentro, permessi rivalutati dopo la revoca, nessun recapito o dettaglio di altri utenti',async()=>{
  const {a,b,save,get}=example();
  a.members.push({...user,role:'staff'});b.members.push({...user,role:'owner'});
  await save({...prefs,staff:true});
  for(const c of [a,b])c.bookings.push({id:'b',status:'confirmed',date:'2027-01-05',start:'21:00',end:'22:00',resourceId:'p',
    createdAt:now,phone:'privato',note:'privato',name:'privato',userId:other.id});
  b.notifications.push({userId:'staff',kind:'series',id:'s',at:now,text:'Richiesta abbonamento'},
    {userId:other.id,kind:'cancel',id:'privato',at:now,text:'privato'});
  const data=await get();
  assert.equal(data.items.length,3);
  assert.doesNotMatch(JSON.stringify(data),/privato/);
  b.members=[];
  assert.equal((await get()).items.length,1);
  a.bookings[0].status='cancelled';a.bookings[0].cancelledAt=now;
  assert.match((await get()).items[0].text,/Disdetta/);
});
test('Prenotazioni personali anche in altra sede, nessun promemoria a centro chiuso o partita annullata',async()=>{
  const {b,save,get}=example();
  await save();
  b.bookings.push({id:'p',status:'confirmed',date:'2027-01-04',start:'13:00'});
  for(const [id,kind] of [['1','reminder'],['2','confirmation'],['3','game']])
    b.notifications.push({userId:user.id,kind,id,at:now,text:kind,bookingId:'p',phone:'segreto'});
  assert.equal((await get()).items.length,3);
  b.closures=[{from:'2027-01-04',until:'2027-01-06'}];
  assert.equal((await get()).items.length,2);
  b.closures=[];b.bookings[0].status='cancelled';
  const data=await get();assert.equal(data.items.length,2);
  assert.doesNotMatch(JSON.stringify(data),/segreto/);
  assert.equal((await save({...prefs,bookings:false},1)).items.length,0);
});
test('Dispositivo con consenso esplicito, niente duplicati, storico e notifiche obsolete esclusi',()=>{
  const end='2027-01-06T09:00:00.000Z';
  const rows=['nuovo','letto','consegnato','vecchio','prima'].map(id=>({id,read:id==='letto',at:
    id==='vecchio'?'2027-01-04T08:00:00.000Z':id==='prima'?now:end}));
  const device={enabled:true,since:now,ids:['consegnato']};
  assert.deepEqual(alertBatch(rows,device,end).map(n=>n.id),['nuovo']);
  assert.deepEqual(alertBatch(rows,{...device,enabled:false},end),[]);
});

import {syncAlerts,stopAlerts,openAlerts,alertSettings} from '../../public/centri/alerts.mjs';
function mockScreen(t){
  const env=example();
  const storage=new Map(),shown=[],toasts=[],opened=[],listeners=new Set();
  let dialog,asked=0,unread=false;
  const replace=(name,value)=>{
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true});
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name]});
  };
  replace('window',{isSecureContext:true});
  replace('document',{hidden:false,querySelector:()=>({classList:{toggle(_,v){unread=v}}}),
    addEventListener:(_,fn)=>listeners.add(fn),removeEventListener:(_,fn)=>listeners.delete(fn)});
  replace('location',{href:'https://test.invalid/'});
  replace('navigator',{serviceWorker:{getRegistration:async()=>({showNotification:async(...a)=>shown.push(a)})}});
  replace('Notification',{permission:'default',requestPermission:async()=>{asked++;return Notification.permission='granted'}});
  replace('localStorage',{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)});
  replace('FormData',class{getAll(){return ['Comun Nuovo']}});
  const h={u:user,c:{id:'a',name:env.a.name,city:env.a.city,notifications:[]},demo:true,esc:String,
    centers:[{id:'a',city:'Comun Nuovo',sports:['Calcetto'],role:'player'}],
    network:async action=>env.api(action,h.u),toast:msg=>toasts.push(msg),selectCenter:async(...args)=>opened.push(args),
    close(){if(dialog)dialog.isConnected=false},
    modal(title,html,submit){
      this.close();
      const nodes={};
      const get=key=>nodes[key]??={querySelector:get};
      dialog={title,html,submit,querySelector:get,elements:{namedItem:get},isConnected:true};
      return dialog;
    }};
  const wait=()=>new Promise(resolve=>setImmediate(resolve));
  t.after(()=>{if(listeners.size)stopAlerts()});
  return {...env,h,shown,toasts,opened,listeners,dialog:()=>dialog,asked:()=>asked,unread:()=>unread,wait};
}

test('Dalle preferenze al dispositivo di prova, apertura partita e separazione della sessione successiva',async t=>{
  const v=mockScreen(t);
  try{
    await alertSettings(v.h);
    const f=v.dialog();
    assert.doesNotMatch(f.html,/Centri che gestisco/);
    assert.equal(v.asked(),0);
    await f.submit({games:'on',device:'on',sport:'Calcetto'},f);
    assert.equal(v.asked(),1);
    v.ctx.now='2027-01-03T08:01:00.000Z';
    v.a.games.push(game('nuova',{openedAt:v.ctx.now}));
    syncAlerts(v.h);await v.wait();
    assert.equal(v.unread(),true);
    assert.equal(v.shown.length,1);
    assert.match(v.shown[0][1].body,/partite aperte nella tua zona/);
    syncAlerts(v.h);await v.wait();
    assert.equal(v.shown.length,1);
    await openAlerts(v.h);
    assert.match(v.dialog().querySelector('[data-inbox]').innerHTML,/Partita aperta a Comun Nuovo/);
    assert.equal(v.unread(),false);
    await v.dialog().querySelector('[data-al="item0"]').onclick();
    assert.deepEqual(v.opened,[['a','games']]);
    v.h.u=other;
    syncAlerts(v.h);await v.wait();
    assert.equal(v.shown.length,1);assert.equal(v.unread(),false);
    assert.equal(v.listeners.size,1);
  }finally{stopAlerts()}
  assert.equal(v.listeners.size,0);
});
test('Staff con permesso di sistema negato mantiene gli avvisi nella campanella',async t=>{
  const v=mockScreen(t);
  try{
    Notification.permission='denied';
    v.a.members.push({...user,role:'staff'});v.h.centers[0].role='staff';
    await alertSettings(v.h);
    const f=v.dialog();
    assert.match(f.html,/Centri che gestisco/);
    assert.match(f.html,/name="device" disabled/);
    await f.submit({staff:'on'},f);
    v.ctx.now='2027-01-03T08:01:00.000Z';
    v.a.notifications.push({userId:'staff',kind:'series',id:'s',at:v.ctx.now,text:'Richiesta abbonamento'});
    syncAlerts(v.h);await v.wait();
    assert.equal(v.unread(),true);assert.equal(v.shown.length,0);assert.equal(v.asked(),0);
    await openAlerts(v.h);
    assert.match(v.dialog().querySelector('[data-inbox]').innerHTML,/Richiesta abbonamento/);
    assert.equal(v.unread(),false);
  }finally{stopAlerts()}
});

test('Gli avvisi dei corsi arrivano solo al partecipante e aprono Academy',async()=>{
  const {a,save,get}=example();
  await save();
  await save(prefs,0,other);
  a.notifications.push({id:'cambio-orario',at:now,kind:'academy',userId:user.id,text:'Lezione spostata'});
  assert.equal((await get()).items[0].tab,'academy');
  assert.equal((await get(other)).items.length,0);
});
