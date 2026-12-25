import test from "node:test";
import assert from "node:assert/strict";
import {center,context,execute,view,actor} from "../../lib/centri/hub.mjs";
import {collectAlerts} from "../../lib/centri/alerts.mjs";
import {portalAction} from "../../lib/portale/multi.mjs";
import {cancellationText,isLate,startsAt} from "../../public/centri/cancellation.mjs";

const owner={id:"tp-2500cd8b-dfb9-406c-87ee-d99ca5c76736",name:"Direzione Prova",email:"centro@example.invalid"};
const manager={...owner,id:"tp-responsabile",role:"manager",name:"Responsabile",email:"manager@example.invalid"};
const staff={...owner,id:"tp-staff",role:"staff",name:"Staff",email:"staff@example.invalid"};
const player={id:"tp-2a831605-7c8f-45bf-bf88-fbb02d71a4a8",name:"Arianna Prova",email:"giocatrice@example.invalid"};
const second={...player,id:"tp-1645f7c7-6d63-473f-a40a-9c2a277c157f",name:"Seconda",email:"altra@example.invalid"};
const asOf=iso=>context(new Date(iso));
const early=asOf("2027-01-02T10:00:00Z");
const before=asOf("2027-01-05T16:59:59Z");
const start=asOf("2027-01-05T17:00:00Z");
const slot={date:"2027-01-05",start:"18:00",end:"19:00",resourceId:"pal",sport:"Calcetto"};
const book={...slot,type:"book",name:player.name,phone:"0000000000",expectedTotal:6000};
function makeCenter(){
  const c=center(owner,{name:"Centro di prova",city:"Bergamo"},early);
  Object.assign(c,{id:"comun-nuovo",listed:true,resources:[{id:"pal",name:"Campo 1",active:true,sports:["Calcetto"],rates:{Calcetto:6000}}]});
  c.members.push(manager,staff);
  return c;
}
const policy=hours=>({type:"cancellationPolicy",hours});

test("Ogni centro sceglie la propria soglia, solo la direzione la modifica e le condizioni accettate restano valide",()=>{
  const c=makeCenter(),other=makeCenter();
  for(const u of [staff,player,second])assert.throws(()=>execute(c,u,policy(1),early),/direzione/);
  assert.throws(()=>execute(c,owner,{...policy(1),asPlayer:true},early),/direzione/);
  for(const h of [-1,0.5,169,null,undefined,"12",true])assert.throws(()=>execute(c,owner,policy(h),early),/ore intere/);
  assert.equal(view(c,actor(c,player),early).cancellationHours,24);
  execute(c,manager,policy(12),early);
  assert.equal(view(c,actor(c,player),early).cancellationHours,12);
  assert.equal(view(other,actor(other,player),early).cancellationHours,24);
  assert.throws(()=>execute(c,player,{...book,expectedNotice:24},early),/preavviso di disdetta è cambiato/);
  assert.equal(c.bookings.length,0);
  execute(c,player,{...book,cancellationHours:0},early);
  const [b]=c.bookings;
  execute(c,owner,policy(0),early);
  assert.equal(b.cancellationHours,12);
  assert.equal(view(c,actor(c,player),early).bookings[0].cancellationHours,12);
  assert.equal(view(c,actor(c,second),early).bookings[0].cancellationHours,undefined);
  assert.throws(()=>execute(c,player,{type:"cancel",id:b.id},start),/non consentita/);
  execute(c,player,{type:"cancel",id:b.id,customerRequest:false,lateCancellation:false},before);
  assert.equal(b.lateCancellation,true);
  execute(c,player,book,before);
  const next=c.bookings.at(-1);
  execute(c,player,{type:"cancel",id:next.id},before);
  assert.equal(next.cancellationHours,0);
  assert.equal(next.lateCancellation,false);
  assert.deepEqual(c.payments,[]);
});

test("Il cambio d’ora di Roma non accorcia né allunga il preavviso effettivo e il termine esatto è valido",()=>{
  for(const [date,instant,display] of [["2027-03-28","2027-03-28T16:00:00Z","17:00"],["2027-10-31","2027-10-31T17:00:00Z","19:00"]]){
    const b={...slot,date,cancellationHours:24};
    assert.equal(startsAt(b),Date.parse(instant));
    const onTime=new Date(startsAt(b)-86400000).toISOString();
    assert.equal(isLate(b,onTime),false);
    assert.ok(cancellationText(b,onTime).includes(display));
    assert.equal(isLate(b,new Date(Date.parse(onTime)+1).toISOString()),true);
  }
  for(const [now,late] of [["2027-01-04T17:00:00Z",false],["2027-01-04T17:00:00.001Z",true]]){
    const c=makeCenter(),{id}=execute(c,player,book,early);
    execute(c,player,{type:"cancel",id},asOf(now));
    assert.equal(c.bookings[0].lateCancellation,late);
  }
});

test("Disdetta tardiva su Tap&Play, avvisi al giocatore e gestore, ritiro partita e priorità alla lista d’attesa",async()=>{
  let row={data:makeCenter(),revision:1};
  const store={load:async id=>id===row.data.id?structuredClone(row):null,all:async()=>[structuredClone(row.data)],
    save:async (data,revision)=>{if(row.revision!==revision)return false;row={data:structuredClone(data),revision:revision+1};return true}};
  async function send(user,action,clock=early,manage=false,ok=true){
    const result=await portalAction(store,user,{centerId:row.data.id,action,revision:row.revision,workspace:manage?"manage":"play"},{clock});
    const body=await result.json();
    assert.equal(result.ok,ok,body.error);
    return body;
  }
  await send(player,policy(0),early,false,false);
  await send(owner,policy(24),early,true);
  const {result:{id}}=await send(player,book);
  const game=await send(player,{type:"game.open",bookingId:id,capacity:1});
  await send(second,{type:"game.join",id:game.result.id,name:"Lucrezia"});
  await send(second,{type:"wait",...slot});
  const cancelled=await send(player,{type:"cancel",id},before);
  assert.equal(cancelled.center.bookings[0].lateCancellation,true);
  assert.match(cancelled.center.notifications.find(n=>n.kind==="cancel").text,/Disdetta tardiva/);
  assert.equal(row.data.games[0].cancelled,true);
  assert.equal(row.data.waitlist[0].status,"offered");
  assert.equal(row.data.waitlist[0].expiresAt,start.now);
  const notices=row.data.notifications.filter(n=>n.userId===second.id);
  assert.match(notices.findLast(n=>n.kind==="game").text,/disdetta/);
  assert.ok(notices.some(n=>n.kind==="offer"));
  const events=await collectAlerts(store,owner,{staff:true,since:{staff:early.now}},before);
  assert.ok(events.some(n=>n.text.startsWith("Disdetta tardiva")));
  await send(player,book,before,false,false);
  await send(second,{...book,name:second.name},before);
  assert.equal(row.data.bookings.filter(b=>b.status==="confirmed").length,1);
  assert.equal(row.data.waitlist[0].status,"booked");
  assert.deepEqual(row.data.payments,[]);
});

test("Annullamenti del centro, modifiche del cliente, ripristini e vecchie prenotazioni restano distinti",()=>{
  const c=makeCenter(),{id}=execute(c,player,book,early),[b]=c.bookings;
  execute(c,owner,{type:"cancel",id},before);
  assert.equal(b.lateCancellation,undefined);
  execute(c,owner,{type:"restore",id},before);
  execute(c,manager,{type:"cancel",id,customerRequest:true},before);
  assert.equal(b.lateCancellation,true);
  execute(c,owner,{type:"restore",id},before);
  assert.equal(b.lateCancellation,undefined);
  assert.equal(b.customerCancellation,undefined);
  assert.ok(c.audit.some(a=>a.action==="Disdetta tardiva"));
  delete b.cancellationHours;
  execute(c,owner,policy(72),before);
  execute(c,player,{type:"cancel",id},before);
  assert.equal(b.lateCancellation,false);
});

test("L’assenza è privata, reversibile, solo a partita iniziata e senza effetti sul saldo",()=>{
  const c=makeCenter(),{id}=execute(c,player,book,early),[b]=c.bookings;
  const absent={type:"noShow",id,absent:true};
  assert.throws(()=>execute(c,owner,absent,before),/inizio/);
  for(const u of [player,staff,second])assert.throws(()=>execute(c,u,absent,start),/direzione/);
  const snapshot=structuredClone(b);
  execute(c,manager,absent,start);
  assert.equal(b.noShowAt,start.now);
  assert.equal(view(c,actor(c,player),start).bookings[0].noShowAt,undefined);
  assert.equal(view(c,actor(c,owner),start).bookings[0].noShowAt,start.now);
  assert.throws(()=>execute(c,owner,absent,start),/già aggiornata/);
  assert.throws(()=>execute(c,owner,{type:"move",id,...slot},start),/assenza/);
  assert.throws(()=>execute(c,owner,{type:"cancel",id},start),/assenza/);
  execute(c,owner,{...absent,absent:false},start);
  assert.deepEqual(b,snapshot);
  assert.deepEqual(c.payments,[]);
  assert.deepEqual(c.audit.slice(0,2).map(x=>x.action),["Assenza rimossa","Assenza registrata"]);
  execute(c,owner,{type:"cancel",id},start);
  assert.throws(()=>execute(c,manager,absent,start),/attiva/);
  const block=execute(c,owner,{type:"block",...slot,note:"Manutenzione"},start);
  assert.throws(()=>execute(c,manager,{...absent,id:block.id},start),/attiva/);
});

test("Abbonamento approvato dopo un cambio regole, con la soglia originaria per ogni data",()=>{
  const c=makeCenter();
  const {id}=execute(c,player,{...book,type:"series",until:"2027-01-12",interval:7},early);
  execute(c,owner,policy(6),early);
  execute(c,owner,{type:"approveSeries",id},early);
  assert.deepEqual(c.bookings.map(b=>b.cancellationHours),[24,24]);
  execute(c,owner,{type:"pauseSeries",id,from:slot.date,until:slot.date},before);
  assert.equal(c.bookings[0].lateCancellation,undefined);
});
