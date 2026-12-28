import test from "node:test";
import assert from "node:assert/strict";
import {setImmediate as tick} from "node:timers/promises";
import {directory} from "../../lib/portale/multi.mjs";

const clock={today:"2027-01-03",time:"12:00",now:"2027-01-03T11:00:00Z"};
const owner={id:"prova",email:"gestore@example.invalid",name:"Gestore",role:"player"};
const operator={id:"turno",email:"turno@example.invalid",name:"Turno",role:"player"};
const admin={id:"direzione",email:"direzione@example.invalid",name:"Direzione",role:"admin"};
const invited={id:"invito",email:owner.email,inviteUntil:"2027-01-04T11:00:00Z"};
const venue=(n,changes={})=>({
  id:"tp-venue-00000000-0000-4000-8000-"+String(n).padStart(12,"0"),
  name:"Sede",city:"Città",address:"Via di prova",members:[{...owner,role:"owner"}],
  application:{status:"approved"},resources:[],bookings:[],...changes
});
const row=data=>({data,revision:7});
async function list(store,account=owner,options={}){
  const response=await directory(store,account,{type:"list"},{clock,...options});
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  return response.json();
}

test("Al massimo quattro letture simultanee, senza attendere la sede più lenta o alterare l'ordine",async()=>{
  const venues=Array.from({length:10},(_,i)=>venue(i));
  venues[6].name="Alba";
  venues[8].application.status="pending";
  let release,active=0,peak=0;
  const slow=new Promise(resolve=>{release=resolve});
  const calls=[];
  const request=list({
    all:async()=>venues,
    async load(id){
      calls.push(id);
      peak=Math.max(peak,++active);
      if(id===venues[0].id)await slow;
      else await Promise.resolve();
      active--;
      return row(venues.find(c=>c.id===id));
    }
  });
  await tick();
  const whileWaiting=calls.slice();
  release();
  const {items}=await request;
  assert.equal(peak,4);
  assert.deepEqual(whileWaiting,venues.map(c=>c.id));
  assert.deepEqual(items.map(c=>c.id),[8,6,0,1,2,3,4,5,7,9].map(i=>venues[i].id));
});

test("Solo sedi abilitate o con inviti validi, ruoli e inviti verificati di nuovo dopo la lettura",async()=>{
  const invite=n=>venue(n,{members:[],operators:[invited]});
  const entries=[venue(1),invite(2),venue(3),invite(4),invite(5),venue(6),venue(7),
    venue(8,{members:[]}),venue(9,{demo:true}),venue(10,{members:[],operators:[{...invited,inviteUntil:clock.now}]})];
  const fresh=[
    row(venue(1,{members:[]})),row(invite(2)),
    row(venue(3,{members:[],operators:[{email:owner.email,userId:owner.id}]})),
    row(invite(4)),row(venue(5,{members:[]})),null,row(venue(99))
  ];
  const calls=[];
  const result=await list({
    all:async()=>entries,
    async load(id){
      calls.push(id);
      const i=entries.findIndex(c=>c.id===id);
      if(i===1)await tick();
      return fresh[i];
    }
  });
  assert.deepEqual(calls,entries.slice(0,7).map(c=>c.id));
  assert.deepEqual(result.items,[{id:entries[2].id,name:"Sede",city:"Città",address:"Via di prova",role:"operator"}]);
  assert.deepEqual(result.invitations.map(c=>c.id),[entries[1].id,entries[3].id]);
});

test("Richieste concorrenti indipendenti, senza riutilizzo di ruoli o statistiche dopo una revoca",async()=>{
  const shared=venue(1,{operators:[{id:"turno",email:operator.email,userId:operator.id}],
    bookings:[{status:"confirmed",date:clock.today,end:"14:00",total:5000,tapCommissionBps:100}]});
  const venues=[shared,venue(2)];
  let calls=0;
  const store={all:async()=>venues,async load(id){
    calls++;
    await tick();
    return row(venues.find(c=>c.id===id));
  }};
  const [office,desk,manager]=await Promise.all([
    list(store,admin,{users:async()=>[admin,owner,operator]}),list(store,operator),list(store)
  ]);
  assert.equal(calls,5);
  assert.deepEqual(office.users.map(u=>u.centers),[2,2,1]);
  assert.deepEqual(office.stats,{users:3,bookings:1,future:1,volume:5000,commissions:50});
  assert.equal(manager.items.length,2);
  assert.equal(manager.users,undefined);
  assert.deepEqual(desk.items.map(c=>c.role),["operator"]);
  assert.equal(desk.items[0].stats,undefined);
  shared.operators=[];
  assert.deepEqual(await list(store,operator),{items:[]});
  assert.equal(calls,5);
});

test("Un errore blocca nuove letture e viene propagato senza restituire risultati parziali",async()=>{
  const venues=Array.from({length:9},(_,i)=>venue(i));
  let calls=0;
  await assert.rejects(list({
    all:async()=>venues,
    async load(id){
      calls++;
      if(id===venues[0].id)throw Error("Archivio non disponibile");
      await tick();
      return row(venues.find(c=>c.id===id));
    }
  }),/Archivio non disponibile/);
  await tick();
  assert.equal(calls,4);
});
