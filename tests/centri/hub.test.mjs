import {test} from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {platform} from "../../lib/centri/api.mjs";

const owner={id:"proprietario",name:"Direzione",email:"direzione@example.test"};
const worker={id:"collaboratore",name:"Banco",email:"banco@example.test"};
const client={id:"iscritto",name:"Cliente",email:"utente@example.test"};
const booking={type:"book",resourceId:"sala",date:"2027-01-14",start:"19:30",end:"20:30",
  sport:"Calcetto",name:"Nome privato",phone:"+39 300 000 1000",note:"Solo il banco la legge"};
const question="Inserisci Alfa tutti i giovedì dalle 19:30 alle 20:30 al Palazzetto fino a gennaio 2027 a 25 euro";

// Ogni lettura restituisce una copia separata, come su due processi server distinti.
// Questo rende visibili sovrascritture, aggiornamenti al centro errato e modifiche parziali.
function setup() {
  const clock=context(new Date("2027-01-11T08:00:00Z"));
  const records = new Map();
  const store={
    async all() { return Array.from(records.values(),r=>structuredClone(r.data)); },
    async has(id) { return records.has(id); },
    async load(id) { return structuredClone(records.get(id)); },
    async init(items) {
      for (const c of items) {
        assert.ok(!records.has(c.id));
        records.set(c.id,{data:structuredClone(c),revision:1});
      }
    },
    async save(c,revision) {
      if (records.get(c.id)?.revision!==revision) return false;
      records.set(c.id,{data:structuredClone(c),revision:revision+1});
      return true;
    }
  };
  const make=(id,name,price,listed=true,auth=owner)=>{
    const data=center(auth,{name,city:"Bergamo"},clock);
    data.id=id;
    data.listed=listed;
    data.resources=[{id:"sala",name:"Palazzetto",active:true,indoor:true,
      sports:["Calcetto"],rates:{Calcetto:price}}];
    records.set(id,{data,revision:1});
    return data;
  };
  const call=async(user,id,action={type:"get"},revision=records.get(id)?.revision,options={})=>{
    const req=new Request("https://centri.test/api/centri",{method:"POST",
      headers:{"content-type":"application/json"},
      body:JSON.stringify({action,revision,centerId:id})});
    const response=await platform(req,store,user,{clock,...options});
    assert.match(response.headers.get("cache-control"),/no-store/);
    return {status:response.status,...await response.json()};
  };
  return {call,records,store,make};
}

test("Un account crea due centri con accessi privati e un catalogo separato",async()=>{
  const {call,records}=setup();
  const a=await call(owner,null,{type:"newCenter",name:"Arena",city:"Bergamo"});
  const b=await call(owner,null,{type:"newCenter",name:"Parco",city:"Levate"});
  assert.notEqual(a.result.id,b.result.id);
  assert.equal(records.size,2);
  assert.deepEqual((await call(owner,null,{type:"list"})).centers.map(c=>[c.name,c.role]),[["Arena","owner"],["Parco","owner"]]);
  assert.deepEqual((await call(client,null,{type:"list"})).centers,[]);
  assert.equal((await call(client,a.result.id)).status,404);
  assert.equal((await call(null,a.result.id)).status,404);
  assert.equal((await call(null,null,{type:"newCenter",name:"Altro",city:"Bergamo"})).status,401);
  const updated=await call(owner,a.result.id,{type:"branding",name:"Arena",city:"Bergamo",address:"Via Roma",color:"#0088ff",listed:true});
  assert.equal(updated.status,200);
  assert.deepEqual((await call(null,null,{type:"list"})).centers.map(c=>c.id),[a.result.id]);
  assert.equal((await call(null,b.result.id)).status,404);
});

test("Invito personale, revoca immediata e nuova assegnazione in un solo centro",async()=>{
  const {call,make}=setup();
  make("a","Arena",6000,false);
  make("b","Parco",5000,true,worker);
  const invite=role=>call(owner,"a",{type:"invite",email:worker.email.toUpperCase(),role});
  assert.equal((await invite("staff")).status,200);
  assert.equal((await call(client,"a",{type:"accept",email:worker.email})).status,404);
  assert.equal((await call(worker,"a",booking)).status,403);
  const first=await call(worker,"a",{type:"accept"});
  assert.equal(first.u.role,"staff");
  assert.deepEqual(first.center.members,[]);
  assert.equal((await call(worker,"a",{type:"settings",resources:first.center.resources,settings:first.center.settings})).status,400);
  assert.equal((await call(worker,"a",booking)).status,200);
  assert.equal((await call(worker,"b")).u.role,"owner");
  const rev=(await call(worker,"a")).revision;
  assert.equal((await call(owner,"a",{type:"remove",id:worker.id})).status,200);
  assert.equal((await call(worker,"a")).status,404);
  assert.equal((await call(worker,"a",{type:"cancel",id:"x"},rev)).status,404);
  assert.equal((await call(worker,"b")).u.role,"owner");
  await invite("manager");
  const next=await call(worker,"a",{type:"accept"});
  assert.equal(next.u.role,"manager");
  assert.equal((await call(worker,"a",{type:"settings",resources:next.center.resources,settings:next.center.settings})).status,200);
  assert.equal((await call(worker,"a",{type:"invite",email:client.email,role:"manager"})).status,400);
  assert.equal((await call(owner,"a",{type:"remove",id:owner.id})).status,400);
});

test("A parità di campo il listino è del centro. Le schermate pubbliche espongono solo lo slot",async()=>{
  const {call,records,make}=setup();
  const a=make("a","Arena",6000);
  make("b","Parco",5500);
  a.settings.video=1500;
  a.receipts.push({id:"ricevuta-riservata"});
  a.checkouts.push({id:"transazione-riservata"});
  a.notifications.push({userId:"staff",text:"notifica-riservata"});
  a.invites.push({id:"invito",email:"privata@example.test",role:"staff"});
  const fake={...booking,total:0,role:"manager",userId:owner.id,paid:6000,status:"cancelled",parts:2};
  const first=await call(client,"a",{...fake,extras:{video:1}});
  const second=await call(client,"b",fake);
  assert.equal(first.result.total,7500);
  assert.equal(second.result.total,5500);
  const b=first.center.bookings[0];
  assert.equal(b.userId,client.id);
  assert.equal(b.paid,0);
  assert.equal(b.status,"confirmed");
  assert.equal((await call(null,"a",booking)).status,401);
  assert.equal((await call(client,"a",{type:"pay",id:b.id,amount:7500,method:"online",ref:"finto"})).status,400);
  assert.equal((await call(worker,"a",{type:"cancel",id:b.id})).status,400);
  assert.equal((await call(owner,"b",{type:"cancel",id:b.id})).status,400);
  assert.equal((await call(owner,"b",{type:"share",code:b.shares[1].id})).status,400);
  for (const identity of [null,worker]) {
    const view=await call(identity,"a");
    assert.equal(view.u.role,"player");
    assert.equal(view.center.bookings[0].start,booking.start);
    for(const k of ["userId","name","phone","note","extras","total","shares"]) assert.equal(view.center.bookings[0][k],undefined);
    const serialized=JSON.stringify(view);
    for(const secret of [booking.phone,booking.note,booking.name,client.email,owner.email,"privata@example.test",
        "ricevuta-riservata","transazione-riservata","notifica-riservata",b.shares[0].id]) assert.ok(!serialized.includes(secret));
  }
  assert.equal(records.get("a").data.bookings[0].status,"confirmed");
  assert.equal(records.get("b").data.bookings[0].status,"confirmed");
});

test("Due richieste simultanee sulla stessa revisione producono una sola conferma",async()=>{
  const {call,records,make}=setup();
  make("a","Arena",6000);make("b","Parco",5500);
  const replies=await Promise.all([call(worker,"a",booking,1),call(client,"a",booking,1)]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  assert.equal(records.get("a").revision,2);
  assert.equal(records.get("a").data.bookings.length,1);
  assert.equal(records.get("a").data.notifications.length,1);
  assert.equal(records.get("a").data.audit.length,1);
  assert.equal(records.get("b").revision,1);
  assert.equal((await call(client,"a",{...booking,start:"21:00",end:"22:00"},1)).status,409);
  assert.equal((await call(client,"b",booking,1)).status,200);
  const collision=await call(client,"a",booking,2);
  assert.equal(collision.status,400);
  assert.match(collision.error,/19:30.*20:30/);
  assert.ok(!collision.error.includes(booking.name));
});

test("Le ricorrenze e l’assistente controllano i conflitti nel solo centro selezionato",async()=>{
  const {call,records,make}=setup();
  make("a","Arena",6000);make("b","Parco",5500);
  const overlap={...booking,type:"block",date:"2027-01-21",note:"Manutenzione"};
  await call(owner,"a",overlap);
  const series={...booking,type:"seriesPreview",until:"2027-01-31"};
  const a=await call(client,"a",series);
  const b=await call(client,"b",series);
  assert.equal(a.result.count,2);
  assert.equal(b.result.count,3);
  assert.ok(!JSON.stringify(a.result).includes(overlap.note));
  const command={type:"plan",text:question};
  assert.equal((await call(client,"a",command)).status,400);
  const blocked=await call(owner,"a",command);
  const free=await call(owner,"b",command);
  assert.equal(blocked.result.confirm,false);
  assert.equal(blocked.result.rows.filter(r=>r.status==="conflict").length,1);
  assert.equal(free.result.confirm,true);
  assert.equal(records.get("b").revision,1);
  const action={type:"applyPlan",text:question,rows:free.result.rows,answer:free.result.answer};
  assert.equal((await call(owner,"a",action)).status,400);
  assert.equal((await call(client,"b",action)).status,400);
  assert.equal((await call(owner,"b",{...action,rows:action.rows.slice(1)})).status,400);
  const applied=await call(owner,"b",action);
  assert.equal(applied.status,200);
  assert.equal(applied.result.count,3);
  assert.ok(records.get("b").data.bookings.every(x=>x.name==="Alfa" && x.total===2500));
  assert.equal(records.get("a").data.bookings.length,1);
  assert.equal((await call(owner,"b",action,free.revision)).status,409);
  assert.equal((await call(owner,"b",action)).status,400);
  assert.equal(records.get("b").data.bookings.length,3);
});

test("Il comando di spostamento aggiorna tutte le occorrenze soltanto dopo la conferma",async()=>{
  const {call,records,make}=setup();
  make("a","Arena",6000);make("b","Parco",5500);
  const recurrence={...booking,name:"Alfa",type:"series",until:"2027-01-31",total:2500};
  await call(owner,"a",recurrence);
  await call(owner,"b",recurrence);
  const text="Sposta le prenotazioni di Alfa del giovedì alle 20";
  const {result}=await call(owner,"a",{type:"plan",text});
  assert.equal(result.confirm,true);
  assert.equal(result.rows.length,3);
  assert.ok(records.get("a").data.bookings.every(x=>x.start==="19:30"));
  const done=await call(owner,"a",{type:"applyPlan",text,rows:result.rows,answer:result.answer});
  assert.equal(done.status,200);
  assert.ok(records.get("a").data.bookings.every(x=>x.start==="20:00"&&x.end==="21:00"&&x.total===2500));
  assert.ok(records.get("b").data.bookings.every(x=>x.start==="19:30"&&x.end==="20:30"));
});

test("Le proposte concorrenti non attribuiscono la stessa fascia a due abbonamenti",async()=>{
  const {call,make,records}=setup();
  make("a","Arena",6000);
  const request={...booking,type:"series",until:"2027-01-31",total:0};
  const r1=await call(worker,"a",request);
  const r2=await call(client,"a",request);
  assert.equal(r1.result.status,"pending");
  assert.equal(r2.result.status,"pending");
  assert.equal(records.get("a").data.bookings.length,0);
  assert.equal((await call(owner,"a",{type:"approveSeries",id:r1.result.id})).status,200);
  assert.equal((await call(owner,"a",{type:"approveSeries",id:r2.result.id})).status,400);
  assert.equal(records.get("a").data.bookings.length,3);
  assert.ok(records.get("a").data.bookings.every(x=>x.userId===worker.id&&x.total===6000));
});

test("Confronto fra centri per sport e disponibilità. Il prezzo non espone l’agenda",async()=>{
  const {make,call}=setup();
  make("a","Campo A",6000);
  make("b","Campo B",5500,true,worker);
  make("c","Riservato",4000,false,worker);
  const a={type:"search",sport:"calcetto",date:booking.date,start:"19:30",minutes:60};
  assert.deepEqual((await call(null,null,a)).items.map(x=>[x.id,x.total]),[["b",5500],["a",6000]]);
  assert.deepEqual((await call(worker,null,a)).items.map(x=>x.id),["c","b","a"]);
  assert.equal((await call(owner,"a",booking)).status,200);
  const r=await call(client,null,a);
  assert.deepEqual(r.items.map(x=>x.id),["b"]);
  assert.equal(JSON.stringify(r).includes(booking.phone),false);
  assert.deepEqual((await call(owner,null,{...a,start:"22:30"})).items,[]);
  assert.equal((await call(owner,null,{...a,start:"23:30"})).status,400);
  assert.equal((await call(null,null,{...a,city:"Campo A",start:"20:30"})).items.length,1);
});
test("Riepilogo limitato alle sedi amministrate, con incassi separati dal valore del campo",async()=>{
  const {make,call}=setup();
  make("a","Campo A",6000);make("b","Campo B",5500,false);make("c","Campo C",4000,true,worker);
  const ask=user=>call(user,null,{type:"overview"});
  const b=await call(owner,"a",{...booking,date:"2027-01-11"});
  assert.equal((await call(owner,"a",{type:"pay",id:b.result.id,method:"cash",amount:2200})).status,200);
  assert.equal((await ask(null)).status,401);
  assert.deepEqual((await ask(client)).items,[]);
  assert.deepEqual((await ask(worker)).items.map(r=>r.id),["c"]);
  assert.deepEqual((await ask(owner)).items.map(r=>[r.id,r.bookings,r.minutes,r.value,r.paid,r.due]),
    [["a",1,60,6000,2200,3800],["b",0,0,0,0,0]]);
});
