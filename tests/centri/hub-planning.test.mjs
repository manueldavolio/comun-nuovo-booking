import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {bookAction,bookView} from "../../lib/centri/book.mjs";
import {courseAction,courseView} from "../../lib/portale/courses.mjs";
import {planning} from "../../lib/portale/ops-planning.mjs";
import {practiceSites} from "../../lib/portale/ops-network.mjs";

const clock=context(new Date("2027-01-02T09:30:00Z"));
const venueId="tp-venue-00000000-0000-4000-8000-000000000022";
const owner={id:"test-owner",role:"player",name:"Direzione"};
const admin={id:"test-admin",role:"admin",name:"Direzione"};
const guest={id:"test-guest",role:"player",name:"Visitatore"};
const field=(id,config={})=>({id,name:"Campo "+id,sports:["Calcetto"],rates:{Calcetto:6000},active:true,indoor:true,...config});
const game=(line=1,overrides={})=>({
  line,kind:"csi",name:"Atletico - Oratorio",resourceId:"A",sport:"Calcetto",date:"2027-01-07",
  start:"20:45",end:"21:30",...overrides
});
const internal=(line=2,x={})=>game(line,{kind:"course",name:"Corso bambini",start:"15:10",end:"16:40",...x});
const publish=(line=3,x={})=>game(line,{kind:"lesson",name:"Tecnica",start:"17:00",end:"18:00",
  price:1250,capacity:8,coachId:"c1",...x});
const make=()=>{
  const c=center(owner,{name:"Centro Test",city:"Bergamo"},clock);
  Object.assign(c,{id:venueId,application:{status:"approved"},listed:true,
    members:[{...owner,role:"owner"},{id:"test-manager",role:"manager"},{id:"test-staff",role:"staff"}],
    resources:[field("A"),field("B"),field("C",{public:false}),field("D",{active:false})],
    courses:{coaches:[{id:"c1",name:"Allenatore A",bio:"privato"},{id:"c2",name:"Allenatore B",archived:true}],lessons:[]}});
  return c;
};
function api(c=make(),account=owner,practice=false){
  let saves=0;
  async function send(op,entries,extra={}){
    return planning({c,clock,account,practice,input:{id:c.id,op,entries,...extra},
      save:async next=>{saves++;c=next}});
  }
  return {send,get c(){return c},get saves(){return saves},
    preview:entries=>send("preview",entries),
    apply:(entries,extra)=>send("apply",entries,{confirmed:true,...extra})};
}
const ready=(entries,plan)=>entries.flatMap(x=>{
  const result=plan.rows.find(y=>y.line===x.line);
  return result.status==="ready"?[{...x,expectedTotal:result.total}]:[];
});
const states=result=>result.rows.map(x=>x.status);

test("Planning · autorizzazione, separazione demo e proiezioni minime",async()=>{
  for(const account of [owner,admin,{id:"test-manager",role:"player"}]){
    const view=await api(make(),account).send("load");
    assert.equal(view.venue,"Centro Test");
    assert.equal(view.today,clock.today);
    assert.deepEqual(view.coaches,[{id:"c1",name:"Allenatore A"}]);
    assert.deepEqual(view.fields.map(f=>[f.id,f.public]),[["A",true],["B",true],["C",false]]);
    assert.ok(!JSON.stringify(view).includes("privato"));
  }
  for(const user of [guest,{id:"test-staff",role:"manager"},{...admin,desk:true},null]){
    await assert.rejects(api(make(),user).send("load"),/direzione/);
  }
  const rejected=make();rejected.application.status="suspended";
  await assert.rejects(api(rejected).send("load"),/direzione/);
  await assert.rejects(api().send("load",null,{id:"comun-nuovo"}),/direzione/);
  await assert.rejects(api(make(),admin,true).send("load"),/direzione/);
  const demo={...make(),id:practiceSites[0],listed:false,application:{status:"practice"}};
  await assert.rejects(api(demo,admin,false).send("load"),/direzione/);
  await assert.rejects(api(demo,owner,true).send("load"),/direzione/);
  const p=api(demo,admin,true);
  await p.apply([{...game(),expectedTotal:4500},{...publish(),expectedTotal:1250}],{publish:true});
  assert.equal(p.c.listed,false);
  assert.equal(p.c.application.status,"practice");
  assert.deepEqual(courseView(p.c,guest,clock).lessons,[]);
});

test("Planning · CSI e corsi al minuto, quote, campi privati e zero messaggi",async()=>{
  const p=api(),entries=[
    game(3,{externalId:"A123",phone:"1234567",paid:4500,userId:"guest",whatsapp:true,raw:"dati superflui"}),
    internal(5,{resourceId:"C"}),publish(7),game(9,{start:"21:30",end:"22:25",total:1700})
  ];
  p.c.waitlist.push({id:"old",userId:"guest",resourceId:"B",sport:"Calcetto",status:"waiting",date:"2027-01-07",start:"18:00",end:"19:00"});
  const before=structuredClone(p.c),preview=await p.preview(entries);
  assert.deepEqual(preview.rows.map(x=>[x.line,x.status,x.total]),[[3,"ready",4500],[5,"ready",0],[7,"ready",1250],[9,"ready",1700]]);
  assert.equal(preview.count,4);
  assert.deepEqual(p.c,before);
  assert.equal(p.saves,0);
  const selected=ready(entries,preview);
  await assert.rejects(p.apply(selected),/iscrizioni/);
  await assert.rejects(p.apply(selected,{confirmed:false,publish:true}),/conferma/);
  assert.deepEqual(p.c,before);
  assert.equal(p.saves,0);
  const saved=await p.apply(selected,{publish:true});
  assert.deepEqual(saved,preview);
  assert.equal(p.saves,1);
  assert.deepEqual(p.c.bookings.map(b=>[b.status,b.name,b.total,b.paid,b.phone,b.userId,b.whatsapp]),[
    ["confirmed","Atletico - Oratorio",4500,0,"",null,false],
    ["block","Corso · Corso bambini",0,0,"",null,false],
    ["block","Corso · Tecnica",0,0,"",null,false],
    ["confirmed","Atletico - Oratorio",1700,0,"",null,false]
  ]);
  assert.equal(p.c.bookings[0].csv.source,"planning");
  assert.ok(!JSON.stringify(p.c).includes("dati superflui"));
  assert.equal(p.c.courses.lessons.length,1);
  const lesson=courseView(p.c,guest,clock).lessons[0];
  assert.ok(lesson.open);
  assert.equal(lesson.price,1250);
  assert.equal(lesson.free,8);
  assert.deepEqual(p.c.waitlist,before.waitlist);
  assert.deepEqual(p.c.notifications,before.notifications);
  assert.deepEqual(p.c.payments,before.payments);
  const book=bookView(p.c,guest,clock).bookings;
  assert.equal(book.length,3);
  assert.ok(book.every(b=>b.status==="block"&&!b.csv&&!b.name&&!b.note));
  assert.deepEqual(states(await p.preview(entries)),Array(4).fill("same"));
  await assert.rejects(p.apply(selected,{publish:true}),/Già presente/);
  assert.equal(p.saves,1);
  // A published lesson is enrolled and billed through the ordinary subsystem.
  courseAction(p.c,guest,{type:"course.join",id:lesson.id,expectedCount:1,expectedTotal:1250},clock);
  assert.equal(courseView(p.c,guest,clock).lessons[0].free,7);
  assert.deepEqual(p.c.payments,[]);
});

test("Planning · assegnazioni di campo, chiusure, lista d’attesa, gruppi e impegni dello stesso istruttore",async()=>{
  const p=api();
  p.c.resources.push(field("Whole"));
  p.c.fieldGroups=[{whole:"Whole",parts:["A","B"]}];
  p.c.closures=[{from:"2027-01-05",until:"2027-01-06"}];
  p.c.waitlist=[
    {status:"waiting",date:"2027-01-08",start:"20:30",end:"22:00",resourceId:"A"},
    {status:"offered",expiresAt:"2027-01-02T09:35:00.000Z",date:"2027-01-09",start:"20:30",end:"22:00",resourceId:"B"},
    {status:"offered",expiresAt:"2027-01-02T09:29:00.000Z",date:"2027-01-10",start:"20:30",end:"22:00",resourceId:"A"}
  ];
  const entries=[game(),game(2),game(3,{resourceId:"B"}),game(4,{resourceId:"Whole"}),
    game(5,{date:"2027-01-05"}),game(6,{start:"08:30",end:"10:00"}),
    game(7,{date:"2027-01-08"}),game(8,{date:"2027-01-09",resourceId:"Whole"}),game(9,{date:"2027-01-10"}),
    publish(10),publish(11,{resourceId:"B"}),publish(12,{resourceId:"B",start:"18:00",end:"19:00"})];
  const preview=await p.preview(entries);
  assert.deepEqual(states(preview),["ready","same","ready","conflict","conflict","conflict","conflict","conflict","ready","ready","conflict","ready"]);
  assert.match(preview.rows[10].reason,/istruttore/);
  await p.apply(ready(entries,preview),{publish:true});
  assert.equal(p.c.bookings.length,5);
  assert.equal(p.c.courses.lessons.length,2);
  assert.deepEqual(p.c.waitlist.map(w=>w.status),["waiting","offered","offered"]);
});

test("Planning · applicazione atomica e ricontrollo disponibilità e tariffe",async()=>{
  const p=api(),entries=[internal(),game()];
  const selected=ready(entries,await p.preview(entries));
  p.c.resources[0].rates.Calcetto=7200;
  await assert.rejects(p.apply(selected),/Importo cambiato/);
  await assert.rejects(p.apply(entries),/Importo cambiato/);
  assert.equal(p.c.bookings.length,0);
  p.c.resources[0].rates.Calcetto=6000;
  bookAction(p.c,{id:owner.id,role:"manager"},{type:"block",resourceId:"A",date:"2027-01-07",start:"20:00",end:"21:00",note:"Manutenzione"},clock);
  const before=structuredClone(p.c);
  await assert.rejects(p.apply(selected),/occupato/);
  assert.deepEqual(p.c,before);
  assert.equal(p.saves,0);
  await p.apply([selected[0]]);
  assert.equal(p.c.bookings.length,2);
  assert.equal(p.saves,1);
});

test("Planning · variazioni, spostamenti manuali e annullamenti non vengono sovrascritti",async()=>{
  const p=api(),entries=[game(1,{externalId:"Gara 16"}),internal(),publish()];
  await p.apply(ready(entries,await p.preview(entries)),{publish:true});
  assert.deepEqual(states(await p.preview([
    game(1,{externalId:"gara 16",date:"2027-01-08"}),internal(2,{resourceId:"A",name:"Diverso"}),
    publish(3,{price:1800})])),["conflict","conflict","conflict"]);
  p.c.bookings[0].status="cancelled";
  p.c.bookings[1].date="2027-01-08";
  p.c.courses.lessons[0].cancelledAt=clock.now;
  assert.deepEqual(states(await p.preview(entries)),Array(3).fill("conflict"));
});

test("Planning · dati non validi, fasce prenotabili e capienza del file",async()=>{
  const p=api();
  const bad=[
    game(1,{name:""}),game(2,{name:"<b>Squadra</b>"}),game(3,{externalId:"x".repeat(121)}),
    game(4,{date:"2027-02-29"}),game(5,{date:"2027-01-02",start:"10:00"}),game(6,{date:"2028-01-04"}),
    game(7,{start:"24:00"}),game(8,{end:"19:00"}),game(9,{total:"500"}),game(10,{total:-1}),
    game(11,{total:5.5}),game(12,{kind:"event"}),game(13,{sport:"Tennis"}),game(14,{resourceId:"D"}),
    game(15,{resourceId:"other"}),game(16,{canceled:true}),
    publish(17,{coachId:"c2"}),publish(18,{coachId:"missing"}),publish(19,{price:-1}),publish(20,{capacity:0}),
    publish(21,{capacity:101}),publish(22,{resourceId:"C"}),publish(23,{start:"17:15"})];
  assert.deepEqual(states(await p.preview(bad)),Array(bad.length).fill("invalid"));
  for(const x of [[],[null],[game(),game()],[game(0)],Array.from({length:201},(_,i)=>game(i+1))])
    await assert.rejects(p.preview(x));
  const entries=Array.from({length:200},(_,i)=>game(i+1,{date:new Date(Date.parse(clock.today)+(i+1)*86400000).toISOString().slice(0,10)}));
  const preview=await p.preview(entries);
  assert.equal(preview.count,200);
  await p.apply(ready(entries,preview));
  assert.equal(p.c.bookings.length,200);
  assert.equal(p.saves,1);
});

import {directory,portalAction} from "../../lib/portale/multi.mjs";
import {practiceRequest} from "../../lib/portale/practice.mjs";
const claims={aal:"aal2",session_id:"planning-demo"};
function connection(practice){
  const c=make();
  c.networkName="Rete di prova";
  if(practice)Object.assign(c,{id:practiceSites[0],listed:false,members:[],operators:[],demo:true,
    application:{status:"practice"},entrance:{enabled:false}});
  const promo={type:"offer",date:"2027-01-07",start:"20:30",end:"21:30",resourceId:"A",sport:"Calcetto",entries:[],games:[],capacity:1,price:2000};
  c.studio=[{...promo,id:"s1",title:"Campagna riservata",status:"draft"},{...promo,id:"s2",title:"Promozione pubblica",status:"live"}];
  const row={id:c.id,data:c,revision:7};
  const store={
    async all(){return [structuredClone(row.data)]},
    async load(id){return id===row.id?structuredClone(row):null},
    async save(data,rev){
      if(data.id!==row.id||row.revision!==rev||this.stale)return false;
      row.revision++;row.data=structuredClone(data);return true;
    }
  };
  const id=c.id;
  const adminUser=practice?admin:owner;
  const asUser=user=>({...user,email:"test@example.invalid"});
  const ops=(args={},user=adminUser,auth=claims)=>{
    const data={id,type:"ops",module:"planning",practice,date:"2027-01-07",op:"load",...args};
    return practice?practiceRequest(store,asUser(user),"directory",data,auth,clock):directory(store,asUser(user),data,{clock});
  };
  const action=(a,workspace="manage",user=workspace==="play"&&!practice?guest:adminUser,office=workspace==="services")=>{
    const data={centerId:id,practice,office,workspace,action:a,revision:row.revision};
    return practice?practiceRequest(store,asUser(user),"area",data,claims,clock):portalAction(store,asUser(user),data,{clock});
  };
  return {id,row,store,ops,action};
}
async function response(req,expected=200){
  const r=await req,body=await r.json();
  assert.equal(r.status,expected,body.error||"Stato inatteso");
  assert.equal(r.headers.get("cache-control"),"private, no-store");
  if(r.status!==200)assert.deepEqual(Object.keys(body),["error"]);
  return body;
}

for(const practice of [false,true]){
  const mode=practice?"demo con doppia verifica":"sede approvata";
  test("Planning · accessi, anteprima, scrittura unica, revisioni e privacy in "+mode,async()=>{
    const {id,row,store,ops,action}=connection(practice);
    const entries=[game(1,{externalId:"MATCH-456"}),internal(2),publish(3)];
    for(const user of [guest,{...admin,desk:true},{id:"test-staff",role:"owner"}])await response(ops({},user),403);
    if(practice){
      await response(ops({},admin,{aal:"aal1",session_id:"prova"}),403);
      await response(ops({},admin,{aal:"aal2"}),403);
      await response(ops({},owner),403);
      await response(ops({id:venueId}),403);
      await response(directory(store,{...admin,email:"admin@example.invalid"},{id,type:"ops",module:"planning",date:"2027-01-07",op:"load"},{clock}),403);
    }else{
      await response(ops({id:practiceSites[0]}),403);
      await response(ops({},{id:"test-manager"}));
    }
    const before=structuredClone(row);
    const load=await response(ops());
    assert.deepEqual(load.revisions,{[id]:7});
    const preview=await response(ops({op:"preview",entries,revisions:load.revisions}));
    assert.equal(preview.saved,false);
    assert.deepEqual(preview.rows.map(x=>x.total),[4500,0,1250]);
    const apply={op:"apply",entries:ready(entries,preview),confirmed:true,publish:true,revisions:preview.revisions};
    await response(ops(apply,guest),403);
    await response(ops({...apply,publish:false}),400);
    await response(ops({...apply,revisions:{}}),409);
    await response(ops({...apply,revisions:{[id]:6}}),409);
    await response(ops({...apply,revisions:{[id]:7,other:7}}),409);
    store.stale=true;
    await response(ops(apply),409);
    store.stale=false;
    assert.deepEqual(row,before);
    const done=await response(ops(apply));
    assert.deepEqual(done.revisions,{[id]:8});
    assert.equal(done.saved,true);
    assert.equal(row.data.bookings.length,3);
    assert.equal(row.data.audit[0].action,"Importazione planning");
    assert.equal(row.data.audit.length,1);
    assert.deepEqual(row.data.notifications,[]);
    assert.deepEqual(row.data.payments,[]);
    assert.deepEqual(row.data.studio,before.data.studio);
    if(practice){
      assert.equal(row.data.listed,false);
      assert.equal(row.data.demo,true);
      assert.equal(row.data.entrance.enabled,false);
      assert.deepEqual(row.data.members,[]);
      assert.equal(row.data.application.status,"practice");
      await response(action({type:"get"},"play",guest),403);
    }
    const manager=await response(action({type:"get"}));
    assert.equal(manager.center.bookings[0].name,"Atletico - Oratorio");
    assert.equal(manager.center.bookings[1].start,"15:10");
    const player=await response(action({type:"get"},"play"));
    assert.deepEqual(player.center.bookings.map(b=>b.status),["block","block","block"]);
    assert.equal(player.center.studio.length,1);
    assert.equal(player.center.studio[0].available,false);
    assert.doesNotMatch(JSON.stringify(player),/Atletico|Oratorio|Corso bambini|MATCH-456|Campagna riservata|Importazione planning|coachId|externalId/);
    const courses=await response(action({type:"services.view"},"services",practice?admin:guest,false));
    assert.deepEqual(courses.data.courses.lessons.map(l=>l.title),["Tecnica"]);
    assert.doesNotMatch(JSON.stringify(courses),/Atletico|Corso bambini|MATCH-456|Campagna riservata|Importazione planning/);
    if(practice)assert.equal(row.data.listed,false);
    await response(action({type:"book",resourceId:"A",sport:"Calcetto",date:"2027-01-07",start:"20:30",end:"21:30",
      name:"Gioco",phone:"1234567",expectedTotal:2000},"play"),400);
    assert.equal(row.data.bookings.length,3);
  });

  test("Planning · modifica al minuto, prezzo, blocco e annullamento in "+mode,async()=>{
    const {id,row,ops,action}=connection(practice);
    const entries=[game(),internal(),publish()];
    const preview=await response(ops({op:"preview",entries}));
    await response(ops({op:"apply",entries:ready(entries,preview),confirmed:true,publish:true,revisions:preview.revisions}));
    const [match,block,lesson]=row.data.bookings;
    const move={id:match.id,type:"move",date:match.date,start:"20:45",end:"21:30",total:3900};
    await response(action(move,"play"),400);
    await response(action({type:"cancel",id:match.id},"play"),400);
    await response(action(move));
    assert.equal(row.data.bookings[0].total,3900);
    assert.equal(row.data.bookings[0].start,"20:45");
    await response(action({...move,start:"20:49",end:"21:43",total:undefined}));
    assert.equal(row.data.bookings[0].end,"21:43");
    assert.equal(row.data.bookings[0].total,3900);
    await response(action({...move,start:"21:44",end:"21:43"}),400);
    await response(action({...move,start:"17:10",end:"17:55"}),400);
    await response(action({...move,sport:"Basket"}),400);
    await response(action({...move,resourceId:"D"}),400);
    await response(action({...move,start:"08:05",end:"08:55"}),400);
    await response(action({...move,start:"25:35"}),400);
    await response(action({...move,id:block.id,start:"15:10",end:"16:11",resourceId:"B"}));
    assert.equal(row.data.bookings[1].status,"block");
    assert.equal(row.data.bookings[1].total,0);
    assert.equal(row.data.bookings[1].end,"16:11");
    assert.equal(row.data.bookings[1].sport,"Calcetto");
    await response(action({...move,id:lesson.id}),400);
    await response(action({type:"cancel",id:lesson.id}),400);
    await response(action({type:"cancel",id:block.id}));
    await response(action({type:"cancel",id:match.id}));
    assert.equal(row.data.bookings[0].status,"cancelled");
    assert.equal(row.data.bookings[1].status,"cancelled");
    await response(action({type:"restore",id:match.id}));
    assert.equal(row.data.bookings[0].start,"20:49");
    await response(action({type:"course.cancel",id:lesson.courseId,expectedCount:0},"services"));
    assert.equal(row.data.bookings[2].status,"cancelled");
    const review=await response(ops({op:"preview",entries}));
    assert.deepEqual(states(review),Array(3).fill("conflict"));
    assert.equal(row.data.id,id);
    assert.equal(row.data.listed,!practice);
  });
}
test("Planning · nessun marcatore inviato dal client abilita minuti liberi agli altri utenti o alle prenotazioni normali",()=>{
  const c=make(),staff={...owner,role:"owner"};
  const tag={csv:{source:"planning",kind:"csi"},originTable:"bookings"};
  for(const user of [staff,guest]){
    assert.throws(()=>bookAction(c,user,{...game(),...tag,type:"book",phone:"1234567"},clock),/30 minuti/);
  }
  const {id}=bookAction(c,staff,{...game(1,{start:"20:00",end:"21:00"}),...tag,type:"book"},clock);
  assert.equal(c.bookings[0].csv,undefined);
  assert.throws(()=>bookAction(c,staff,{...game(),...tag,type:"move",id},clock),/30 minuti/);
  c.bookings[0].csv={source:"csv"};c.bookings[0].originTable="bookings";
  assert.throws(()=>bookAction(c,staff,{...game(),...tag,type:"move",id},clock),/30 minuti/);
});
