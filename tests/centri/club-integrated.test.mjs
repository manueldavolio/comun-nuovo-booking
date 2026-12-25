import test from "node:test";
import assert from "node:assert/strict";
import {clubEndpoint,emptyClub} from "../../lib/portale/club.mjs";
import {center,context} from "../../lib/centri/hub.mjs";

const cn="comun-nuovo",south="tp-venue-abcdabcd-0001-4002-8003-444444444444";
const day="2026-12-25";
const user=(name,role="player")=>({name,role,id:"tp-internal-"+name,email:name+"@example.invalid"});
const a=user("Anna"),b=user("Bruna"),d=user("Dario"),staff=user("Staff"),manager=user("Manager"),director=user("Director","admin");
const secure={strong:true};
const join=(alias,invite="")=>({type:"club.enter",alias,adult:true,accept:true,invite});
const reward={type:"club.reward",centerId:cn,label:"Maglia del centro",cost:2,checked:true};
const event=code=>({type:"club.event",centerId:cn,label:"Open day",code,checked:true});
const attend=(row,players,codes="")=>({type:"club.attend",...row,players,codes,checked:true});
const noPrivate=v=>assert.doesNotMatch(JSON.stringify(v),/tp-internal-|example\.invalid|RISERVATO|codice-contabile/);

// Isolate every read as Supabase would. A failed compare-and-swap must never
// leave an in-memory mutation or notification on any shared row.
function setup(){
  let seq=0;
  const clock={...context(new Date("2026-12-25T18:00:00Z")),id:()=>String(++seq).padStart(12,"0")+"-abcd-4567-9876-123456789abc"};
  function venue(id,name,owner){
    const c=center(owner,{name,city:"Comun Nuovo"},clock);
    c.id=id;c.listed=true;c.application={status:"approved"};
    c.resources=[{id:"pal",name:"Palazzetto",sports:["Calcetto"],rates:{Calcetto:6000},active:true},
      {id:"closed",name:"RISERVATO",public:false,sports:["Calcetto"],rates:{Calcetto:6000},active:true}];
    c.points={[a.id]:93};
    c.payments=[{id:"codice-contabile",amount:6000}];
    return {id,data:c,revision:7};
  }
  const main=venue(cn,"Comun Nuovo",manager),other=venue(south,"Sud",director);
  const closed=venue("tp-venue-11110000-0001-4002-8003-000044445555","RISERVATO",manager);
  closed.data.application={status:"suspended"};
  main.data.members.push({...staff,role:"staff"});
  const base={date:day,start:"15:00",end:"16:00",sport:"Calcetto",userId:a.id,resourceId:"pal",
    name:"RISERVATO",customerEmail:a.email,phone:"RISERVATO",total:6000,paid:6000,status:"confirmed"};
  main.data.bookings=[
    {...base,id:"first"},{...base,id:"second",start:"16:00",end:"17:00",userId:b.id},
    {...base,id:"late",start:"21:00",end:"22:00"},{...base,id:"old",date:"2026-12-22"},
    {...base,id:"hidden",resourceId:"closed"},{...base,id:"absence",noShowAt:clock.now},
    {...base,id:"refunded",refunded:true},{...base,id:"removed",status:"cancelled"},{...base,id:"paused",paused:true}
  ];
  other.data.bookings=[{...base,id:"overlap",userId:b.id}];
  const rows=[main,other,closed],global={revision:1,data:emptyClub()};
  const hooks={},pushes=[],checks=[];
  const store={
    async all(){return rows.map(r=>structuredClone(r.data))},
    async load(id){return structuredClone(rows.find(r=>r.id===id))},
    async save(c,revision){
      hooks.beforeVenue?.();
      const row=rows.find(r=>r.id===c.id);
      if(!row||row.revision!==revision)return false;
      row.revision++;row.data=structuredClone(c);return true;
    }
  };
  const client={
    from(name){
      assert.equal(name,"tp_club");
      return {select(columns){assert.equal(columns,"revision,data");return this},
        eq(key,id){assert.equal(key,"id");assert.equal(id,1);return this},
        async single(){return {data:structuredClone(global)}}};
    },
    async rpc(name,{p_revision,p_checks,p_data}){
      assert.equal(name,"tp_save_club");checks.push(p_checks);
      hooks.beforeClub?.();
      if(global.revision!==p_revision||Object.entries(p_checks).some(([id,revision])=>rows.find(r=>r.id===id)?.revision!==revision))
        return {data:false};
      global.revision++;global.data=structuredClone(p_data);return {data:true};
    }
  };
  async function run(who,input={type:"club.view"},opts={},status=200){
    const r=await clubEndpoint(client,store,who,input,{clock,notify:ids=>pushes.push(ids),enabled:true,...opts});
    const body=await r.json();
    assert.equal(r.status,status,body.error||input.type);
    assert.match(r.headers.get("cache-control"),/private, no-store/);
    if(status!==200)assert.deepEqual(Object.keys(body),["error"]);
    return body.data??body.archive;
  }
  async function players(){
    const first=(await run(a,join("Volpe"))).common.me;
    const second=(await run(b,join("Cigno",first.code))).common.me;
    return {first,second};
  }
  return {run,global,main,other,players,clock,checks,hooks,pushes};
}

test("Club integrato · adesione esplicita, accesso personale e distinzione delle proiezioni",async()=>{
  const {run,global,checks}=setup();
  await run(a,{type:"club.view"},{enabled:false},503);
  await run({...a,desk:true},{type:"club.view"},{},403);
  await run(null,{type:"club.view"},{},403);
  await run(a,{...join("Volpe"),adult:false},{},400);
  await run(a,{...join("Volpe"),accept:false},{},400);
  await run(a,join("Volpe","SCONOSCIUTO"),{},400);
  assert.equal(global.revision,1);
  const profile=await run(a,{...join("Volpe"),role:"admin",id:b.id,points:9999});
  assert.equal(profile.common.admin,false);
  assert.equal(profile.club.count,0);
  assert.equal(global.data.people[0].uid,a.id);
  assert.deepEqual(Object.keys(checks[0]).sort(),[cn,south].sort());
  await run(a,join("Ancora"),{},400);
  await run(b,join("volpe"),{},400);
  const prospect=await run(b);
  assert.equal(prospect.common.me,null);
  assert.deepEqual(prospect.attendance,[]);
  assert.deepEqual(prospect.studio.reports,[]);
  assert.deepEqual(prospect.club.notices,[]);
  assert.equal(JSON.stringify(prospect).includes(profile.common.me.code),false);
  assert.equal(prospect.common.centers.length,2);
  noPrivate(prospect);noPrivate(profile);
});
test("Club integrato · una presenza per partita, invito al primo incontro, mai doppio punteggio o doppia sede",async()=>{
  const {run,global,main,players}=setup();
  const {first,second}=await players();
  assert.equal((await run(a)).club.count,0);
  const initial=structuredClone(main);
  const desk=await run(manager,undefined,secure);
  assert.deepEqual(desk.attendance.map(r=>r.bookingId),["second","first"]);
  const row=desk.attendance.find(r=>r.bookingId==="first");
  assert.deepEqual(row.people,[{id:first.id,alias:first.alias}]);
  await run(manager,attend(row,[second.id]),secure,400);
  await run(manager,{...attend(row,[first.id]),start:"14:30"},secure,400);
  await run(manager,{...attend(row,[first.id]),checked:false},secure,400);
  const capture=attend(row,[first.id,first.id],[second.code,second.code].join(", "));
  await run(manager,capture,secure);
  await run(manager,capture,secure,400);
  assert.deepEqual(global.data.attendance[0].players,[first.id,second.id]);
  assert.equal(global.data.notifications.length,2);
  const remote=(await run(director,undefined,secure)).attendance.find(r=>r.centerId===south);
  assert.equal(remote.bookingId,"overlap");
  await run(director,attend(remote,[second.id]),secure,400);
  const next=desk.attendance.find(r=>r.bookingId==="second");
  await run(manager,attend(next,[second.id]),secure);
  const owner=await run(a),friend=await run(b);
  assert.equal(owner.club.games,1);
  assert.equal(owner.club.count,2);
  assert.equal(owner.club.earned.filter(x=>x.kind==="Amico in campo").length,1);
  assert.equal(friend.club.games,2);
  assert.equal(friend.club.count,2);
  assert.equal(friend.league.cards.length,1);
  assert.equal(owner.league.cards[0].choices[0].alias,second.alias);
  assert.equal((await run(d)).league.cards,undefined);
  assert.equal(JSON.stringify(friend).includes(first.code),false);
  assert.deepEqual((await run(manager,undefined,secure)).attendance,[]);
  assert.deepEqual(main,initial);
  noPrivate(owner);noPrivate(friend);noPrivate(desk);
  main.data.bookings.find(x=>x.id==="first").noShowAt="2026-12-25T18:05:00Z";
  const corrected=await run(a);
  assert.equal(corrected.club.games,0);
  assert.equal(corrected.club.count,1);
  assert.equal(corrected.league.cards.length,0);
});
test("Club integrato · evento, buono e ritiro legati al profilo e al centro senza modificare incassi o punti storici",async()=>{
  const {run,global,main,other,players}=setup();
  const {first,second}=await players();
  const before=structuredClone([main,other]);
  await run(manager,event(first.code),secure);
  await run(director,{...event(first.code),centerId:south},secure,400);
  const self=(await run(manager,join("Gestore"),secure)).common.me;
  await run(manager,event(self.code),secure,400);
  await run(manager,{...reward,cost:0},secure,400);
  const available=await run(manager,reward,secure);
  const rewardId=available.club.rewards[0].id;
  const take={type:"club.claim",rewardId,pid:second.id,cost:0,amount:30000};
  await run(a,take,{},400);
  const row=available.attendance.find(row=>row.bookingId==="first");
  await run(manager,attend(row,[first.id],second.code),secure);
  const ticket=await run(a,take);
  assert.equal(ticket.club.count,1);
  const [{code,cost}]=ticket.club.claims;
  assert.equal(cost,2);
  assert.equal(global.data.claims[0].pid,first.id);
  assert.equal(new Set(global.data.claims[0].sources).size,2);
  assert.doesNotMatch(JSON.stringify(ticket.club),/"(?:balance|amount|money|price|euro|partner|payment|credit|paid|cash|tax|phone|email)"|€/i);
  assert.equal(JSON.stringify(await run(b)).includes(code),false);
  assert.equal(JSON.stringify(await run(manager,undefined,secure)).includes(code),false);
  await run(a,take,{},400);
  await run(manager,{type:"club.stop",centerId:cn,rewardId},secure);
  const redeem={type:"club.redeem",code,centerId:cn,checked:true};
  await run(director,{...redeem,centerId:south},secure,400);
  await run(manager,{...redeem,checked:false},secure,400);
  await run(a,redeem,secure,400);
  await run(manager,redeem,secure);
  await run(manager,redeem,secure,400);
  const after=await run(a);
  assert.deepEqual(after.club.claims,[]);
  assert.equal(after.club.count,1);
  assert.equal(after.club.notices.filter(x=>x.text.includes("Premio ritirato")).length,1);
  assert.equal(global.data.events.length,1);
  assert.deepEqual([main,other],before);
});
test("Club integrato · i permessi di ogni centro sono ricalcolati dopo revoca, sospensione e cambio ruolo",async()=>{
  const {run,main,players}=setup();
  const {first}=await players();
  const weak=await run(director);
  assert.equal(weak.common.admin,false);
  assert.equal(weak.attendance.length,0);
  await run(director,reward,{},400);
  await run(staff,reward,secure,400);
  await run(manager,{...reward,centerId:south},secure,400);
  const prior=await run(manager,undefined,secure);
  assert.deepEqual(prior.studio.reports.map(r=>r.id),[cn]);
  main.data.members[0].role="staff";main.revision++;
  const changed=await run(manager,undefined,secure);
  assert.equal(changed.attendance.length,0);
  assert.equal(changed.studio.reports.length,0);
  await run(manager,attend(prior.attendance[1],[first.id]),secure,400);
  await run(manager,event(first.code),secure,400);
  await run(manager,{...reward,role:"admin",strong:true},secure,400);
  main.data.application={status:"suspended"};main.revision++;
  await run(director,reward,secure,400);
  const updated=await run(director,undefined,secure);
  assert.equal(updated.common.admin,true);
  assert.deepEqual(updated.common.centers.map(c=>c.id),[south]);
});
test("Club integrato · cambio di revisione del Club o del centro impedisce la conferma senza effetti parziali",async()=>{
  const {run,global,main,players,checks,hooks,pushes}=setup();
  const {first}=await players(),before=structuredClone(global.data);
  const desk=await run(manager,undefined,secure);
  const capture=attend(desk.attendance[1],[first.id]);
  hooks.beforeClub=()=>global.revision++;
  await run(manager,capture,secure,409);
  assert.deepEqual(global.data,before);
  hooks.beforeClub=()=>main.revision++;
  await run(manager,capture,secure,409);
  assert.deepEqual(global.data,before);
  assert.equal(checks.at(-1)[cn],main.revision-1);
  delete hooks.beforeClub;
  const choice=desk.studio.reports[0].options[0];
  const publish={type:"studio.publish",centerId:cn,key:choice.key,price:4200,before:choice.price,confirm:true};
  hooks.beforeVenue=()=>main.revision++;
  await run(manager,publish,secure,409);
  assert.equal(main.data.studio?.length||0,0);
  assert.equal(pushes.length,0);
  delete hooks.beforeVenue;
  await run(manager,publish,secure);
  assert.equal(main.data.studio.length,1);
  assert.equal(pushes.length,1);
  assert.deepEqual(global.data,before);
  await run(manager,capture,secure);
  assert.equal(global.data.attendance.length,1);
});
test("Club integrato · due richieste concorrenti sullo stesso saldo producono un solo buono",async()=>{
  const {run,players,global}=setup();
  const {first}=await players();
  await run(manager,event(first.code),secure);
  const {club}=await run(manager,{...reward,cost:1},secure);
  const input={type:"club.claim",rewardId:club.rewards[0].id};
  // Both actions read the same revision before the first transaction commits.
  await Promise.all([run(a,input),run(a,input,{},409)]);
  assert.equal(global.data.claims.length,1);
  assert.equal((await run(a)).club.count,0);
  assert.equal((await run(a)).club.claims.length,1);
});
test("Club integrato · esportazione e cancellazione personali lasciano separati gli altri profili e l’agenda",async()=>{
  const {run,players,main,global}=setup();
  const {first,second}=await players(),before=structuredClone(main);
  await run(manager,event(first.code),secure);
  await run(a,{type:"studio.alert",centerId:cn,sport:"Calcetto",active:true,push:true});
  const archive=await run(a,{type:"club.export",pid:second.id});
  assert.equal(archive.profilo.alias,first.alias);
  assert.equal(archive.puntiDisponibili,1);
  assert.equal(archive.preferenze[0].push,true);
  assert.equal(JSON.stringify(archive).includes(second.alias),false);
  assert.equal(JSON.stringify(archive).includes(first.code),false);
  noPrivate(archive);
  await run(a,{type:"club.erase",confirm:false},{},400);
  const result=await run(a,{type:"club.erase",pid:second.id,confirm:true});
  assert.equal(result.common.me,null);
  assert.equal(global.data.people.length,1);
  assert.equal(global.data.people[0].id,second.id);
  assert.equal(global.data.people[0].referrer,null);
  assert.equal(global.data.events.length,0);
  assert.equal(global.data.studio.prefs.length,0);
  assert.equal(global.data.notifications.length,0);
  assert.deepEqual(before,main);
});
test("Riepilogo mattutino · una volta, solo al gestore attualmente autorizzato",async()=>{
  const {maintainClub,clubContext,clubView}=await import("../../lib/portale/club.mjs");
  const clock=context(new Date("2026-12-25T06:00:00Z"));
  const c=center(manager,{name:"Comun Nuovo",city:"Comun Nuovo"},clock);
  Object.assign(c,{id:cn,listed:true,resources:[{id:"pal",name:"Palazzetto",sports:["Calcetto"],rates:{Calcetto:6000},active:true}]});
  const store={all:async()=>[c],load:async()=>({data:c})};
  const db=emptyClub(),client={from(){return this},select(){return this},eq(){return this},single:async()=>({data:{revision:1,data:db}}),
    rpc:async()=>({data:true})};
  await maintainClub(client,store,clock);
  assert.equal(db.morning.entries.length,1);
  assert.equal(db.morning.entries[0].time,"07:00");
  await maintainClub(client,store,{...clock,time:"15:00"});
  assert.equal(clubView(clubContext(db,manager,[c],clock,true)).studio.reports[0].morning.time,"07:00");
  assert.deepEqual(clubView(clubContext(db,manager,[c],clock,false)).studio.reports,[]);
  assert.deepEqual(clubView(clubContext(db,a,[c],clock,true)).studio.reports,[]);
});
