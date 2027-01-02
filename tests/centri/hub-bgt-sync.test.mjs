import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {bookAction} from "../../lib/centri/book.mjs";
import {bgt,planBgt,syncAll} from "../../lib/portale/ops-bgt.mjs";
import {practiceSites} from "../../lib/portale/ops-network.mjs";

const clock=context(new Date("2027-01-02T08:30:00Z"));
const date="2027-01-08",field="2dde6968-69ff-4efc-853e-9a58eb25e6ce";
const director={id:"chief",name:"Direzione",role:"admin"};
const owner={id:"host",role:"player",managed:true,name:"Gestore"};
const member={...owner,role:"owner"};
const venue=(id=field,name="Palazzetto",sport="Calcetto")=>({id,name,active:true,sports:[sport],rates:{[sport]:6000}});
function site(){
  const c=center(owner,{name:"Centro Test",city:"Comun Nuovo"},clock);
  Object.assign(c,{id:"comun-nuovo",listed:true,resources:[venue()]});
  return c;
}
const game=(values={})=>({id:"match-01",calendarId:"league",mode:5,home:"Frecce",away:"Lupi",
  competition:"Campionato BGT C5",field:"Comun Nuovo Centro Sportivo",
  sourceField:"Comun Nuovo Centro Sportivo - Palazzetto - via Azzurri 2006",
  date,time:"20:00",duration:60,teamsPending:false,status:"scheduled",...values});
const feed=(...fixtures)=>({from:clock.today,until:"2027-08-30",fixtures,source:"feed"});
const seeded=()=>planBgt(site(),feed(game()),clock).agenda;
const manual=(c,change={})=>bookAction(c,member,{type:"book",resourceId:field,date,start:"20:00",end:"21:00",sport:"Calcetto",name:"Frecce – Lupi",...change},clock);
function portal(c=site(),practice=false){
  let saves=0;
  const call=(op,source,payload={},account=director)=>bgt({c,practice,clock,input:{op,...payload},account,
    save:async x=>{c=x;saves++}},async()=>source);
  return {call,get c(){return c},get saves(){return saves}};
}
const confirm=preview=>({confirmed:true,preview:preview.preview,expected:preview.expected});
function memory(c=site()){
  let saves=0,revision=19;
  return {load:async id=>{assert.equal(id,"comun-nuovo");return {data:structuredClone(c),revision}},
    save:async (draft,version)=>{assert.equal(version,revision);revision++;c=draft;saves++;return true},
    get c(){return c},get saves(){return saves}};
}

test("BGT · importazione, ripetizione e variazione applicate senza doppioni, costi, messaggi o effetti di anteprima",()=>{
  const c=site();c.notifications=[{id:"notice"}];
  c.waitlist=[{id:"w",resourceId:field,date,start:"11:00",end:"12:00",userId:"guest",status:"waiting"}];
  const before=structuredClone(c),first=planBgt(c,feed(game()),clock);
  assert.deepEqual(c,before);
  assert.equal(first.changes.length,1);
  const a=first.agenda,b=a.bookings[0];
  assert.equal(b.bgtSync.key,"league/5/match-01");
  assert.equal(b.status,"confirmed");assert.equal(b.total,0);assert.equal(b.paid,0);
  assert.deepEqual(a.waitlist,before.waitlist);assert.deepEqual(a.notifications,before.notifications);
  const copy=structuredClone(a),again=planBgt(a,feed(game()),clock);
  assert.equal(again.changes.length,0);assert.equal(again.stats.present,1);
  const g=game({time:"21:30",duration:90,away:"Falchi"}),move=planBgt(a,feed(g),clock);
  assert.equal(move.changes.length,1);assert.deepEqual(a,copy);
  assert.equal(move.agenda.bookings.length,1);
  const updated=move.agenda.bookings[0];
  assert.deepEqual([updated.id,updated.start,updated.end,updated.total,updated.bgtSync.manual],[b.id,"21:30","23:00",0,false]);
  assert.match(updated.name,/Falchi/);
  assert.equal(planBgt(move.agenda,feed(g),clock).changes.length,0);
});
test("BGT · riconcilia la voce manuale esatta senza acquisirne il controllo",()=>{
  const c=site();const {id}=manual(c);const before=structuredClone(c);
  const plan=planBgt(c,feed(game(),game({id:"copy"})),clock);
  assert.equal(plan.changes.length,0);assert.equal(plan.stats.present,1);
  assert.equal(plan.results.find(x=>x.state==="present").bookingId,id);
  assert.deepEqual(c,before);assert.deepEqual(plan.agenda.bookings,c.bookings);
  c.bgtCalendar={matches:plan.matched};
  for(const delta of [{status:"cancelled"},{date:"2027-01-09"},{time:"22:00",home:"Volpi"}]){
    const next=planBgt(c,feed(game(delta)),clock);
    assert.equal(next.stats.review,1);assert.equal(next.changes.length,0);
    assert.equal(next.agenda.bookings[0].status,"confirmed");
  }
});
test("BGT · cambi di codice e doppio collegamento locale non duplicano o modificano due gare",()=>{
  const c=seeded();
  const moved=planBgt(c,feed(game({time:"22:00",id:"republished"})),clock);
  assert.equal(moved.changes.length,0);
  assert.equal(moved.agenda.bookings.length,1);
  c.bookings.push({...structuredClone(c.bookings[0]),id:"other"});
  const duplicates=planBgt(c,feed(game({status:"cancelled"})),clock);
  assert.equal(duplicates.changes.length,0);
  assert.ok(duplicates.agenda.bookings.every(b=>b.status==="confirmed"));
});
test("BGT · le corrispondenze vaghe non impegnano il palazzetto e le sedi restano distinte",()=>{
  for(const delta of [{mode:7},{sourceField:"Comun Nuovo Centro Sportivo - Sintetico calcio a 5"},
    {field:"Comun Nuovo",sourceField:"",competition:"Winter Cup 2027"},{field:"Palazzetto comunale"}]){
    assert.equal(planBgt(site(),feed(game(delta)),clock).changes.length,0);
  }
  for(const change of [{name:"Sala"},{id:"unknown"},{public:false},{active:false},{sports:["Tennis"]}]){
    const c=site();Object.assign(c.resources[0],change);
    assert.equal(planBgt(c,feed(game()),clock).changes.length,0);
  }
  const demo=site();demo.id=practiceSites[0];demo.listed=false;demo.application={status:"practice"};
  demo.resources=[venue("e258bf7e-b39a-4d12-84c0-2be57f426364","Palacalcetto")];
  const good=game({field:"Brembate Sopra - via Locatelli 36",sourceField:"",competition:"Winter Cup 2027"});
  assert.equal(planBgt(demo,feed(good),clock).changes.length,1);
  assert.equal(planBgt(demo,feed({...good,field:"Brembate Centro Sportivo"}),clock).changes.length,0);
});
test("BGT · chiusure, blocchi, campi modulari e attese conservano sempre il turno precedente",()=>{
  for(const prepare of [
    c=>{c.closures=[{from:date,until:date}]},
    c=>manual(c,{type:"block",name:"Lavori",start:"22:00",end:"23:00"}),
    c=>{c.resources.push(venue("half","Metà"));c.fieldGroups=[{whole:field,parts:["half"]}];manual(c,{resourceId:"half",start:"22:00",end:"23:00"})},
    c=>{c.waitlist=[{resourceId:field,date,start:"22:00",end:"23:00",status:"waiting"}]},
    c=>{c.waitlist=[{resourceId:field,date,start:"22:00",end:"23:00",status:"offered",expiresAt:"2027-01-02T09:00:00Z"}]}
  ]){
    const c=seeded();prepare(c);
    const before=structuredClone(c),plan=planBgt(c,feed(game({time:"22:00"})),clock);
    assert.equal(plan.changes.length,0);assert.deepEqual(plan.agenda,before);assert.deepEqual(c,before);
  }
});
test("BGT · solo annullamento esplicito, orari sconosciuti, rinvii e assenze non liberano il campo",()=>{
  const c=seeded();
  for(const delta of [null,{status:"postponed"},{status:"unknown",time:""},{status:"live"},
    {durationEstimated:true},{teamsPending:true},{time:"23:00"},{field:"Altro comune"}]){
    const source=delta?feed(game(delta)):feed();
    const plan=planBgt(c,source,clock);
    assert.equal(plan.changes.length,0);assert.equal(plan.agenda.bookings[0].status,"confirmed");
  }
  const cancelled=feed(game({status:"cancelled",time:"",field:"",sourceField:""}));
  const drop=planBgt(c,cancelled,clock);
  assert.equal(drop.changes.length,1);assert.equal(drop.agenda.bookings[0].status,"cancelled");
  assert.equal(planBgt(drop.agenda,cancelled,clock).changes.length,0);
});
test("BGT · interventi manuali, incassi, presenze e legami attivi impediscono sovrascritture",()=>{
  const variants=[
    (c,b)=>bookAction(c,member,{type:"move",id:b.id,date,start:"19:00",end:"20:00"},clock),
    (c,b)=>bookAction(c,member,{type:"cancel",id:b.id},clock),
    ...[{paid:500},{total:4500},{note:"Cambiata"},{name:"Nuovo nome"},{userId:"guest"},{phone:"3333333333"},
      {seriesId:"series"},{courseId:"course"},{networkRedemption:{}},{noShowAt:clock.now},{extras:{drink:1}},
      {sport:"Basket"},{noShow:true},{deletedAt:clock.now},{hold:true},{refunded:true},{refundedAt:clock.now},{refund:{}}]
      .map(delta=>(c,b)=>Object.assign(b,delta)),
    ...["reserved","seated"].map(status=>(c,b)=>{c.food={reservations:[{status,bookingId:b.id}]}}),
    ...["payments","checkouts","visits","games","matches"].map(k=>(c,b)=>{c[k]=[{bookingId:b.id}]})
  ];
  for(const change of variants){
    const c=seeded();change(c,c.bookings[0]);const before=structuredClone(c);
    for(const delta of [{time:"22:00"},{status:"cancelled"}]){
      const plan=planBgt(c,feed(game(delta)),clock);
      assert.equal(plan.changes.length,0);assert.deepEqual(plan.agenda,before);
    }
  }
});
test("BGT · il proprietario autenticato può sospendere il cron, il gestore delegato consulta soltanto",async()=>{
  const p=portal();const source=feed(game());
  const view=await p.call("load",source,{},owner);
  assert.equal(view.control,true);
  await p.call("pause",source,{confirmed:true},owner);
  assert.equal(p.c.bgtCalendar.paused,true);
  await p.call("enable",source,{confirmed:true},owner);
  assert.equal(p.c.bgtCalendar.paused,false);
  const manager={...owner,id:"manager"};
  const preview=await p.call("load",source,{},manager);
  assert.equal(preview.control,false);
  await assert.rejects(p.call("sync",source,confirm(preview),manager));
  await assert.rejects(p.call("pause",source,{confirmed:false}));
  assert.equal(p.saves,2);
});
test("BGT · nessuna scrittura da anteprima pubblica o conferma obsoleta",async()=>{
  const p=portal(),source=feed(game());
  const view=await p.call("load",source);
  await assert.rejects(p.call("sync",{...source,source:"public"},confirm(view)));
  await assert.rejects(p.call("sync",feed(game({time:"21:00"})),confirm(view)));
  await assert.rejects(p.call("sync",source,{...confirm(view),expected:[]}));
  assert.equal(p.saves,0);
  await p.call("sync",source,confirm(view));
  assert.equal(p.c.bookings.length,1);assert.equal(p.saves,1);
});
test("BGT · il cron legge solo Comun Nuovo pubblicato, mai prove, sedi private o sospese",async()=>{
  for(const change of [{id:practiceSites[1],listed:false,application:{status:"practice"}},{listed:false},{readOnly:true},{bgtCalendar:{paused:true}}]){
    const c=site();Object.assign(c,change);
    const store=memory(c);
    assert.deepEqual(await syncAll(store,clock,async()=>assert.fail("no external call")),{disabled:true});
    assert.equal(store.saves,0);
  }
  const demo=site();demo.id=practiceSites[1];demo.listed=false;demo.application={status:"practice"};
  const p=portal(demo,true);
  assert.equal((await p.call("load",feed(game()))).enabled,false);
  await assert.rejects(p.call("enable",feed(),{confirmed:true}));assert.equal(p.saves,0);
});
test("BGT · aggiornamento automatico idempotente, errori, revisione concorrente e limite annullamenti",async()=>{
  const store=memory(),source=feed(game());
  await assert.rejects(syncAll(store,clock,async()=>{throw Error("offline")}));
  for(const value of [feed(),{...source,source:"public"}])assert.deepEqual(await syncAll(store,clock,async()=>value),{skipped:true});
  assert.equal(store.saves,0);
  const run=()=>syncAll(store,clock,async()=>source);
  assert.equal((await run()).count,1);assert.equal((await run()).count,0);
  assert.equal(store.saves,1);assert.equal(store.c.bookings.length,1);
  assert.equal(store.c.audit[0].action,"Calendario BGT");
  await assert.rejects(syncAll({...memory(),save:async()=>false},clock,async()=>source),/Agenda cambiata/);
  const many=Array.from({length:6},(_,n)=>game({id:"ref"+n,date:"2027-01-1"+n,home:"Frecce "+n}));
  const bulk=memory(planBgt(site(),feed(...many),clock).agenda);
  await assert.rejects(syncAll(bulk,clock,async()=>feed(...many.map(x=>({...x,status:"cancelled"})))),/Troppe variazioni/);
  assert.equal(bulk.saves,0);
});
test("BGT · nessuna importazione retroattiva e nessuna rimozione se la prenotazione è già iniziata",()=>{
  const past={...clock,today:date,time:"20:00",now:date+"T19:00:00Z"};
  assert.equal(planBgt(site(),feed(game()),past).changes.length,0);
  for(const delta of [{status:"cancelled"},{time:"22:00"}]){
    const c=seeded();
    const plan=planBgt(c,feed(game(delta)),past);
    assert.deepEqual(plan.agenda.bookings,c.bookings);
    assert.equal(plan.changes.length,0);
  }
});
test("BGT · segnala una gara anticipata nel passato o senza indicazione certa del campo",()=>{
  const c=seeded();
  const past=planBgt(c,feed(game({date:clock.today,time:"09:00"})),clock);
  assert.equal(past.stats.review,1);assert.equal(past.results[0].localDate,date);
  assert.equal(past.changes.length,0);assert.deepEqual(past.agenda.bookings,c.bookings);
  const generic=planBgt(c,feed(game({time:"21:00",competition:"Winter Cup 2027",field:"Comun Nuovo",sourceField:""})),clock);
  assert.equal(generic.stats.field,1);assert.equal(generic.results[0].localTime,"20:00");
  assert.equal(generic.changes.length,0);assert.deepEqual(generic.agenda.bookings,c.bookings);
  const m=site();manual(m);
  m.bgtCalendar={matches:planBgt(m,feed(game()),clock).matched};
  assert.equal(planBgt(m,feed(game({date:clock.today,time:"09:00"})),clock).stats.review,1);
});
test("BGT · le ricerche e le prenotazioni del tavolo annullate non bloccano uno spostamento valido",()=>{
  const c=seeded(),bookingId=c.bookings[0].id;
  c.games=[{bookingId,cancelled:true}];
  c.food={reservations:[{bookingId,status:"cancelled"},{bookingId:"other",status:"reserved"}]};
  assert.equal(planBgt(c,feed(game({time:"21:00"})),clock).changes.length,1);
});
test("BGT · identificativi uguali in competizioni distinte, conflitti di orario e variazioni di sede",()=>{
  const alternate=game({calendarId:"other",home:"Cime",away:"Laghi",time:"21:00"});
  const placed=planBgt(site(),feed(game(),alternate),clock);
  assert.equal(placed.changes.length,2);
  assert.equal(new Set(placed.agenda.bookings.map(b=>b.bgtSync.key)).size,2);
  const conflict=planBgt(placed.agenda,feed(game({time:"21:30"}),alternate),clock);
  assert.equal(conflict.stats.busy,1);assert.equal(conflict.stats.present,1);
  assert.equal(conflict.changes.length,0);
  const otherVenue=planBgt(placed.agenda,feed(game({field:"Presezzo Centro sportivo"}),alternate),clock);
  assert.equal(otherVenue.changes.length,0);
  assert.deepEqual(otherVenue.agenda.bookings,placed.agenda.bookings);
});
test("BGT · roll-back delle importazioni massive prima di salvare su archivio",async()=>{
  const rows=Array.from({length:151},(_,n)=>game({id:"item"+n,home:"Frecce "+n,
    date:new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10)}));
  const store=memory();
  await assert.rejects(syncAll(store,clock,async()=>feed(...rows)),/Troppe variazioni/);
  assert.equal(store.saves,0);assert.equal(store.c.bookings.length,0);
});

test("BGT · nessuna assegnazione implicita del sintetico, collegamento esplicito solo per sport e sede",async()=>{
  const c=site(),source=feed(game({mode:7,sourceField:"Comun Nuovo Centro Sportivo - calcio a 7"}));
  c.resources.push({...venue("out","Calcio a sette","Calcio a 7"),indoor:false});
  const p=portal(c);
  assert.equal((await p.call("load",source)).stats.field,1);
  const binding={confirmed:true,field:"out",binding:"cn7"};
  for(const other of [{field},{binding:"pre5"},{binding:"cn5"},{field:"other"}])
    await assert.rejects(p.call("bind",source,{...binding,...other}));
  await p.call("bind",source,binding,owner);
  const loaded=await p.call("load",source);
  assert.equal(loaded.stats.free,1);
  await p.call("sync",source,confirm(loaded));
  assert.equal(p.c.bookings[0].resourceId,"out");
  await p.call("bind",source,{...binding,field:""});
  assert.equal((await p.call("load",source)).stats.field,1);
  assert.equal(p.c.bookings[0].status,"confirmed");
});
