import test from 'node:test';
import assert from 'node:assert/strict';
import { center, context } from '../../lib/centri/hub.mjs';
import { comunNuovo } from '../../lib/centri/comun-nuovo.mjs';
import { projectWaitlist } from '../../lib/centri/book.mjs';
import { deliver } from '../../lib/centri/outbox.mjs';
import { readCatalog } from '../../lib/portale/catalog.mjs';
import { alertBatch } from '../../public/centri/alerts.mjs';
import { slots, quote } from '../../public/centri/quotes.mjs';

const slot = {resourceId:'coperto', date:'2027-03-29', sport:'Calcetto', start:'20:00', end:'21:00'};
const book = {type:'book', ...slot, name:'Cliente Prova', phone:'+39000000000', customerEmail:'test@example.invalid'};
const wait = {type:'wait', ...slot};
const closure = {type:'closure.add', from:slot.date, until:slot.date, reason:'Test manutenzione'};

// Tutti gli effetti collaterali restano in memoria, incluse le conferme.
async function fixture() {
  let clock = context(new Date('2027-03-26T14:00:00Z'));
  const advance = minutes => { clock=context(new Date(Date.parse(clock.now)+minutes*60000)); };
  const court = center({id:'cn-gestore',name:'Gestore di prova'}, {name:'Centro fittizio',city:'Paese Prova'},clock);
  Object.assign(court,{id:'comun-nuovo',listed:true,publicMinutes:[60,90],
    resources:[{id:slot.resourceId, name:'Campo coperto',active:true,indoor:true,sports:[slot.sport],rates:{Calcetto:5700}}]});
  const data = new Map(), confirmations=[];
  const store = {
    init: async items=>{for(const item of items){assert.ok(!data.has(item.id));data.set(item.id,{revision:1,data:structuredClone(item)});}},
    has: async id=>data.has(id),
    all: async ()=>Array.from(data.values(),({data:{id,name,city,address,logo,color,listed,members,resources,invites}})=>({id,name,city,address,logo,color,listed,members,resources,invites})),
    load: async id=>structuredClone(data.get(id)),
    save: async (item,revision)=>{
      if(data.get(item.id)?.revision!==revision)return false;
      data.set(item.id,{revision:revision+1,data:structuredClone(item)});
      return true;
    }
  };
  await store.init([court]);
  const raw=()=>structuredClone(data.get(court.id));
  const origin='https://qa.example.invalid';
  async function send(user,action,expected=200,revision=data.get(court.id).revision) {
    const req = new Request(origin+'/api/centri',{method:'POST',headers:{origin,'content-type':'application/json'},
      body:JSON.stringify({action,centerId:court.id,revision})});
    req.cookies={get:()=>({value:user})};
    const response=await comunNuovo(req,{clock,staff:user==='staff',authorize:async token=>token==='staff',
      production:true,store,afterBooking:async entry=>confirmations.push(entry.id)});
    const payload=await response.json();
    if(expected)assert.equal(response.status,expected,action.type+' '+(payload.error||''));
    return {...payload,status:response.status,token:response.headers.get('set-cookie')?.split(';')[0].split('=')[1]};
  }
  const guest=async()=>(await send(null,{type:'list'})).token;
  const [a,b,c,d]=await Promise.all([guest(),guest(),guest(),guest()]);
  const venue=async()=>(await readCatalog(store,slot.date,60,clock)).venues[0];
  const available=async()=>(await venue()).fields[0].options.some(o=>o.start===slot.start);
  const enable=(user,options={},status=200)=>send(user,{type:'alerts.save',version:0,
    prefs:{staff:user==='staff',bookings:user!=='staff',games:user!=='staff',cities:['Paese Prova'],sport:slot.sport,...options}},status);
  const alerts=async user=>(await send(user,{type:'alerts.get'})).items;
  return {a,b,c,d,send,raw,confirmations,venue,available,advance,alerts,enable,now:()=>clock.now};
}

test('Due sessioni prenotano in parallelo e tentano una seconda disdetta senza duplicare gli effetti',async()=>{
  const {a,b,send,raw,confirmations,available,advance,alerts,enable}=await fixture();
  await enable('staff');
  await enable(a);
  await enable(b);
  advance(1);
  assert.equal(await available(),true);
  const rev=raw().revision;
  const attempts = await Promise.all([a,b].map(user=>send(user,book,null,rev)));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const index=attempts.findIndex(r=>r.status===200),owner=[a,b][index],other=[a,b][1-index];
  const {id,total}=attempts[index].result;
  assert.equal(total,5700);
  assert.deepEqual(confirmations,[id]);
  assert.equal(raw().data.bookings.length,1);
  assert.equal(await available(),false);
  assert.match((await send(other,book,400)).error,/occupato/);
  await send(other,{type:'cancel',id},400);
  assert.deepEqual(await alerts(other),[]);
  assert.match((await alerts('staff'))[0].text,/Nuova prenotazione/);
  assert.match((await alerts(owner))[0].text,/Prenotazione confermata/);
  advance(1);
  const cancelled=await Promise.all([1,2].map(()=>send(owner,{type:'cancel',id},null)));
  assert.deepEqual(cancelled.map(x=>x.status).sort(),[200,409]);
  assert.equal((await alerts(owner)).filter(n=>n.text.includes('annullata')).length,1);
  assert.match((await alerts('staff'))[0].text,/Disdetta/);
  assert.equal(await available(),true);
  const second=await send(other,book);
  assert.deepEqual(confirmations,[id,second.result.id]);
  assert.equal(raw().data.bookings.filter(b=>b.status==='confirmed').length,1);
});

test('Il portale rispetta la priorità del secondo in lista quando scade il turno del primo',async()=>{
  const {a,b,c,d,send,raw,available,advance,enable,alerts,now}=await fixture();
  const search={type:'search',...slot,minutes:60,city:'Paese Prova'};
  const client=async user=>{
    const data=await send(user,{type:'get'});
    const times=slots(data.center,data.u,{...slot,minutes:60},data);
    if(times.includes(slot.start))assert.equal(quote(data.center,data.u,slot,data).total,5700);
    return times.includes(slot.start);
  };
  await enable(b);await enable(c);
  const {result:{id}}=await send(a,book);
  await send(b,wait);await send(c,wait);
  await send(a,{type:'cancel',id});
  assert.equal(await available(),false);
  assert.equal((await alerts(b)).length,1);
  assert.equal((await alerts(c)).length,0);
  assert.equal(await client(b),true);
  assert.equal(await client(c),false);
  assert.equal(await client(d),false);
  advance(10);
  const before=raw();
  const projected=projectWaitlist(before.data,{...context(new Date(now())),id:()=>assert.fail('Nessun nuovo avviso')});
  assert.deepEqual(projected.waitlist.map(w=>w.status),['expired','offered']);
  const shown=await available();
  assert.equal((await send(d,search)).items.length,0);
  assert.equal((await send(b,search)).items.length,0);
  assert.equal((await send(c,search)).items[0].total,5700);
  assert.deepEqual(raw(),before,'La consultazione non modifica le precedenze');
  assert.match((await send(d,book,400)).error,/occupato/);
  assert.equal(await client(c),true);
  assert.equal(await client(d),false);
  assert.equal(await client(b),false);
  assert.equal((await alerts(b)).length,0);
  assert.equal((await alerts(c)).length,1);
  await send(c,book);
  assert.deepEqual(raw().data.waitlist.map(w=>w.status),['expired','booked']);
  assert.equal(shown,false,'Il turno di chi è secondo in lista deve restare riservato anche nel portale');
});

test('Revoca della chiusura durante il turno in lista, un solo avviso attuale per lo stesso richiedente',async()=>{
  const {a,b,send,alerts,available,advance,enable,raw,now}=await fixture();
  const history=async()=> (await send(b,{type:'get'})).center.notifications.filter(n=>n.kind==='offer');
  await enable(b);
  const {result:{id}}=await send(a,book);
  await send(b,{...wait,whatsapp:true,phone:book.phone});
  await send(a,{type:'cancel',id});
  const first=(await alerts(b))[0].id;
  assert.equal((await history()).length,1);
  // Stesso istante per tutti i cambi di stato. Confrontare solo l'orario non basta.
  const closed=await send('staff',closure);
  assert.deepEqual(await alerts(b),[]);
  assert.deepEqual(await history(),[]);
  assert.equal(await available(),false);
  await send('staff',{type:'closure.remove',id:closed.result.id});
  const offers=await alerts(b);
  assert.notEqual(offers[0].id,first);
  assert.equal(offers.length,1,'Solo il nuovo turno di prenotazione è valido');
  const copy=raw().data;
  const allOffers=copy.notifications.filter(n=>n.kind==='offer');
  assert.equal(allOffers.length,2,'Lo storico interno è conservato');
  assert.deepEqual((await history()).map(n=>n.id),[allOffers[1].id]);
  const env={CENTRI_CHANNELS_JSON:JSON.stringify({[copy.id]:{wa:{
    version:'v22.0',token:'test',phoneId:'1234',templates:{offer:'offerta'}
  }}})};
  let calls=0;
  const fetcher=async()=>{calls++;return Response.json({messages:[{id:'simulazione'}]});};
  const stats=await deliver(copy,context(new Date(now())),{env,fetcher});
  assert.equal(stats.accepted,1);
  assert.equal(stats.skipped,1);
  assert.equal(calls,1);
  assert.deepEqual(allOffers.map(n=>n.delivery),['skipped','accepted']);
  advance(10);
  assert.deepEqual(await alerts(b),[]);
  assert.deepEqual(await history(),[]);
  assert.equal(await available(),true);
});

test('Ultimo posto, rinuncia, pausa per chiusura, riapertura e disdetta del campo dal portale',async()=>{
  const {a,b,c,d,send,raw,confirmations,venue,available,advance,alerts,enable,now}=await fixture();
  await enable(b,{staff:true},403);
  await enable(a);await enable(b);await enable(c);await enable(d,{cities:['Altro comune']});
  const device={enabled:true,since:now(),ids:[]};
  advance(1);
  const {result:{id:bookingId}}=await send(a,book);
  await send(b,{type:'game.open',bookingId,capacity:1},400);
  const {result:{id}}=await send(a,{type:'game.open',bookingId,capacity:1,level:'Intermedio'});
  const catalog=await venue();
  assert.equal(catalog.games[0].remaining,1);
  assert.doesNotMatch(JSON.stringify(catalog),/Cliente Prova|example.invalid|000000000|bookingId|hostId/);
  assert.deepEqual(await alerts(d),[]);
  assert.equal((await alerts(a)).filter(n=>n.category==='games').length,0);
  const notices=await alerts(b);
  assert.equal(notices.length,1);
  assert.match(notices[0].text,/Partita aperta a Paese Prova.+1 posto libero/);
  const batch=alertBatch(notices,device,now());
  assert.equal(batch.length,1);
  device.ids.push(batch[0].id);
  assert.deepEqual(alertBatch(await alerts(b),device,now()),[]);
  await send(b,{type:'alerts.read',version:1,ids:[batch[0].id]});
  assert.equal((await alerts(b))[0].read,true);
  advance(1);
  const join={type:'game.join',id,name:'Campione'};
  const race=await Promise.all([b,c].map(user=>send(user,join,null)));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  const [signed,extra]=race[0].status===200?[b,c]:[c,b];
  assert.equal(raw().data.games[0].players.length,1);
  assert.deepEqual((await venue()).games,[]);
  assert.match((await send(extra,join,400)).error,/esauriti/);
  assert.equal((await alerts(extra)).filter(n=>n.category==='games').length,0);
  assert.equal((await alerts(a)).filter(n=>n.text.includes('al completo')).length,1);
  assert.equal((await alerts(signed)).filter(n=>n.text.includes('Iscrizione confermata')).length,1);
  assert.doesNotMatch(JSON.stringify(await send(extra,{type:'get'})),/Campione|Cliente Prova|example.invalid/);
  advance(1);
  await send(signed,{type:'game.leave',id});
  assert.equal((await venue()).games[0].remaining,1);
  assert.equal(alertBatch(await alerts(b),device,now()).filter(n=>n.category==='games').length,1);
  await send('staff',closure,400);
  const closed=await send('staff',{...closure,reviewedCount:1});
  assert.equal(raw().data.bookings[0].status,'confirmed');
  assert.deepEqual((await venue()).games,[]);
  assert.deepEqual((await venue()).fields[0].options,[]);
  assert.equal((await alerts(extra)).filter(n=>n.category==='games').length,0);
  await send(extra,join,400);
  advance(1);
  await send('staff',{type:'closure.remove',id:closed.result.id});
  assert.equal((await venue()).games.length,1);
  await send(extra,join);
  advance(1);
  await send(a,{type:'cancel',id:bookingId});
  assert.equal(await available(),true);
  assert.deepEqual((await venue()).games,[]);
  assert.equal((await alerts(extra)).filter(n=>n.text.includes('disdetta del campo')).length,1);
  assert.equal((await alerts(signed)).filter(n=>n.text.includes('disdetta del campo')).length,0);
  assert.deepEqual(confirmations,[bookingId]);
});

test('Il promemoria rispetta le 24 ore effettive e scompare dopo la disdetta',async()=>{
  const {a,b,send,advance,alerts,enable}=await fixture();
  await enable(a);await enable(b);
  const {result:{id}}=await send(a,book);
  // 20:00 del 29 marzo = 18:00 UTC dopo il passaggio all’ora legale di Roma.
  const reminders=async user=>(await alerts(user)).filter(n=>n.text.includes('Promemoria'));
  advance(52*60-1);
  await send(b,{type:'get'});
  assert.equal((await reminders(a)).length,0);
  advance(1);
  await send(b,{type:'get'});
  await send(b,{type:'get'});
  assert.equal((await reminders(a)).length,1);
  assert.equal((await reminders(b)).length,0);
  advance(1);
  await send(a,{type:'cancel',id});
  assert.equal((await reminders(a)).length,0);
});
