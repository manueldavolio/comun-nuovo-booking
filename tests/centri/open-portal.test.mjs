import {test} from 'node:test';
import assert from 'node:assert/strict';
import {center,context,execute} from '../../lib/centri/hub.mjs';
import {platform} from '../../lib/centri/api.mjs';
import {slots} from '../../public/centri/quotes.mjs';

const now=context(new Date('2026-12-25T09:00:00Z'));
const account=id=>({id,name:'Utente '+id,email:id+'@example.test'});
const [owner,host,player,other]=['owner','host','player','other'].map(account);
function fixture(demo=false){
  const db=new Map();
  const store={
    async all(){return Array.from(db.values(),x=>structuredClone(x.data))},
    async load(id){return structuredClone(db.get(id))},
    async has(id){return db.has(id)},
    async init(cs){for(const c of cs)db.set(c.id,{data:structuredClone(c),revision:1})},
    async save(c,rev){if(rev!==db.get(c.id)?.revision)return false;db.set(c.id,{data:structuredClone(c),revision:rev+1});return true}
  };
  async function send(who,centerId,type,args={},revision=db.get(centerId)?.revision,status=200){
    const res=await platform(new Request('https://example.test/api/centri',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:{...args,type},centerId,revision})}),store,who,{clock:now,demo});
    const result=await res.json();
    assert.equal(res.status,status,type+' '+(result.error||''));
    return result;
  }
  return {send,store};
}
test('Portale, disponibilità e Winter Camp. Il primo accesso registra le date una sola volta e la revoca è persistente',async()=>{
  const {send}=fixture(true);
  const id='comun-'+owner.id;
  const initial=await send(owner,id,'get'),c=initial.center;
  assert.equal(c.closures.length,1);
  assert.deepEqual(c.bookings.filter(b=>b.status==='block'&&b.name.includes('Winter Camp')).map(b=>[b.resourceId,b.date,b.start,b.end]),
    [28,29,30].map(day=>['pal','2026-12-'+day,'14:00','17:00']));
  assert.equal(c.games.length,1);
  assert.equal(c.games[0].remaining,2);
  assert.ok(c.games[0].date>'2027-01-01');
  const times=date=>slots(c,initial.u,{resourceId:'pal',date,minutes:60},now);
  assert.equal(times('2027-01-01').length,0);
  assert.ok(times('2027-01-02').length>0);
  const next=await send(owner,id,'get');
  assert.equal(next.revision,initial.revision);
  await send(owner,id,'closure.remove',{id:c.closures[0].id});
  const end=(await send(owner,id,'get')).center;
  assert.equal(end.closures.length,0);
  assert.equal(end.bookings.length,c.bookings.length);
});
test('Portale multicentro, permessi, ultimo posto concorrente, chiusure, revoca e avvisi per comune',async()=>{
  const {send,store}=fixture();
  const c=center(owner,{name:'Sport',city:'Bergamo',portal:{fields:[{name:'Tendone',prompt:'Al coperto, calcetto 55 €'}]}},now);
  const id=c.id;
  c.listed=true;
  const b=execute(c,host,{type:'book',date:'2027-01-03',resourceId:c.resources[0].id,start:'19:00',end:'20:00',sport:'Calcetto',phone:'123456789'},now);
  await store.init([c]);
  const prefs={staff:false,bookings:true,games:true,cities:['Bergamo'],sport:'Calcetto'};
  await send(player,id,'alerts.save',{prefs,version:0});
  await send(host,id,'alerts.save',{prefs,version:0});
  await send(player,id,'closure.add',{from:'2027-01-03',until:'2027-01-03'},1,400);
  const g=await send(host,id,'game.open',{bookingId:b.id,capacity:1});
  const game=g.result.id;
  const nearby=(await send(player,'different','games.nearby')).items;
  assert.equal(nearby.length,1);
  assert.equal(nearby[0].id,game);
  assert.doesNotMatch(JSON.stringify(nearby),/bookingId|hostId|players|123456789/);
  assert.ok((await send(player,id,'alerts.get')).items.some(i=>i.category==='games'));
  const close=await send(owner,id,'closure.add',{from:'2027-01-03',until:'2027-01-03',reviewedCount:1});
  assert.equal(close.center.bookings.length,1);
  assert.deepEqual((await send(player,'elsewhere','games.nearby')).items,[]);
  assert.deepEqual((await send(player,id,'alerts.get')).items.filter(i=>i.category==='games'),[]);
  await send(player,id,'game.join',{id:game,name:'Ale'},close.revision,400);
  const reopened=await send(owner,id,'closure.remove',{id:close.result.id});
  const joined=await send(player,id,'game.join',{id:game,name:'Ale'},reopened.revision);
  assert.equal(joined.center.games[0].remaining,0);
  await send(other,id,'game.join',{id:game,name:'Luca'},reopened.revision,409);
  assert.equal((await send(other,id,'get')).center.games.length,0);
  assert.equal((await send(host,id,'get')).center.games[0].players[0].name,'Ale');
  assert.ok((await send(host,id,'alerts.get')).items.some(i=>i.text.includes('al completo')));
  assert.equal((await send(player,id,'list')).centers.length,1);
  await send(owner,'ca-alerts-player','get',{},undefined,404);
  await send(player,id,'game.leave',{id:game});
  assert.equal((await send(other,id,'get')).center.games[0].remaining,1);
  await send(host,id,'cancel',{id:b.id});
  assert.equal((await send(player,id,'get')).center.games.length,0);
});
