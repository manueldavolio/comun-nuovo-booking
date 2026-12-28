import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {directory,portalAction} from "../../lib/portale/multi.mjs";
import {readCatalog} from "../../lib/portale/catalog.mjs";

const cn="comun-nuovo";
const oldOwner={id:"cn-gestore",name:"Responsabile locale",email:""};
const admin={id:"tp-97b8acab-336b-4ce8-be32-bbb4c3136bef",name:"Direzione",email:"direzione@example.invalid",role:"admin"};
const owner={id:"tp-d5da430b-6e9a-4336-8a8d-4c178c8ad738",name:"Titolare",email:"centro@example.invalid",role:"player"};
const alice={id:"tp-8951c370-5d4f-4d02-bc3e-80f7bfb1ac7f",name:"Alice Prova",email:"alice@example.invalid",role:"player"};
const luca={id:"tp-fdacd3d4-3600-4969-82cc-f962a6ea2a1a",name:"Luca Prova",email:"luca@example.invalid",role:"player"};
const slot={date:"2027-01-09",sport:"Calcetto",start:"18:00",end:"19:00"};
const application=name=>({type:"apply",name,city:"Bergamo",address:"Via di prova 1",
  portal:{listed:true,fields:[{name:"Campo coperto",indoor:true,rates:[{sport:"Calcetto",price:4500}]}]}});
const forged={admin:true,role:"admin",staff:true,account:admin,auth:admin,userId:admin.id};
async function ok(promise){
  const res=await promise;
  const body=await res.json();
  assert.ok(res.ok,JSON.stringify({status:res.status,error:body.error}));
  return body;
}
async function denied(promise){
  const res=await promise;
  assert.ok(res.status>=400&&res.status<500,"Atteso rifiuto della richiesta, ricevuto "+res.status);
}

// Una copia indipendente a ogni lettura rende visibili solo le modifiche salvate con la revisione corretta.
function fixture(){
  const clock=context(new Date("2027-01-03T08:30:00Z"));
  const c=center(oldOwner,{name:"Centro storico",city:"Comun Nuovo",address:"Via del campo"},clock);
  Object.assign(c,{id:cn,listed:true,publicMinutes:[60,90],
    resources:[{id:"pal",name:"Palazzetto",active:true,indoor:true,sports:["Calcetto"],rates:{Calcetto:6000}}]});
  const rows=new Map([[cn,{id:cn,data:c,revision:1}]]);
  const read=id=>structuredClone(rows.get(id)||null);
  const store={
    ids:async()=>[...rows.keys()],
    all:async()=>[...rows.keys()].map(id=>read(id).data),
    load:async id=>read(id),
    has:async id=>rows.has(id),
    async init(items){
      for(const data of items){
        assert.ok(!rows.has(data.id));
        rows.set(data.id,{id:data.id,revision:1,data:structuredClone(data)});
      }
    },
    async save(data,revision){
      if(!rows.has(data.id)||revision!==rows.get(data.id).revision)return false;
      rows.set(data.id,{id:data.id,revision:revision+1,data:structuredClone(data)});
      return true;
    }
  };
  const notices=[],others=[],userCalls=[];
  const opts={clock,canMessage:false,afterBooking:async b=>notices.push(structuredClone(b)),
    afterOther:async b=>others.push(structuredClone(b)),
    users:async()=>{userCalls.push(true);return [admin,owner,alice,luca]}};
  const request=(account,input)=>directory(store,account,input,opts);
  async function apply(name="Centro nuovo",user=owner){
    const {id}=await ok(request(user,application(name)));
    assert.match(id,/^tp-venue-[a-f0-9-]{36}$/i);
    return id;
  }
  const decision=(user,type,id,extra={})=>request(user,{type,id,revision:read(id)?.revision,reason:"Controllo della sede",...extra});
  async function approved(name,user){
    const id=await apply(name,user);
    await ok(decision(admin,"approved",id));
    return id;
  }
  const action=(user,workspace,centerId,action={type:"get"},extra={})=>portalAction(store,user,
    {workspace,centerId,revision:read(centerId)?.revision,action,...extra},opts);
  const play=(user,id,a,extra)=>action(user,"play",id,a,extra);
  const manage=(user,id,a,extra)=>action(user,"manage",id,a,extra);
  const book=(user,id,extra={})=>play(user,id,{type:"book",resourceId:read(id).data.resources[0].id,...slot,
    phone:"+39 000 1111111",name:user.name,customerEmail:user.email,expectedTotal:id===cn?6000:4500,...extra});
  const catalog=()=>readCatalog(store,slot.date,60,clock);
  return {store,read,notices,others,userCalls,request,apply,decision,approved,play,manage,book,catalog};
}

test("Apertura diretta dell'agenda · legge la sola sede autorizzata e ricontrolla i permessi a ogni accesso",async()=>{
  const {store,read,apply,manage,play}=fixture();
  const id=await apply("Sede privata");
  const before=read(id),calls=[];
  store.all=async()=>assert.fail("Elenco non necessario per l'apertura diretta");
  store.load=async key=>{calls.push(key);return read(key)};
  const res=await manage(owner,id);
  assert.equal(res.headers.get("cache-control"),"private, no-store");
  const result=await ok(res);
  assert.equal(result.center.id,id);
  assert.equal(result.u.role,"owner");
  assert.equal(result.revision,before.revision);
  assert.deepEqual(calls,[id]);
  await denied(manage(alice,id,{type:"get",...forged},forged));
  await denied(play(owner,id));
  assert.deepEqual(read(id),before);
  const revoked=read(id).data;
  revoked.members=[];
  assert.ok(await store.save(revoked,before.revision));
  await denied(manage(owner,id));
  assert.deepEqual(calls,[id,id,id,id]);
});

test("La candidatura crea una sede privata del richiedente, senza modificare Comun Nuovo",async()=>{
  const {request,read,play,manage,decision,catalog}=fixture();
  const before=read(cn);
  const {id}=await ok(request(owner,{...application("Nuova sede"),...forged,id:cn,listed:true,
    members:[{...admin,role:"owner"}],application:{status:"approved"}}));
  assert.match(id,/^tp-venue-[a-f0-9-]{36}$/i);
  const data=read(id).data;
  assert.equal(data.listed,false);
  assert.equal(data.application.status,"pending");
  assert.deepEqual(data.members.map(m=>[m.id,m.role]),[[owner.id,"owner"]]);
  assert.equal(data.resources[0].rates.Calcetto,4500);
  assert.deepEqual(read(cn),before);
  await denied(play(alice,id));
  await denied(manage(alice,id,{type:"get",...forged},forged));
  await denied(decision(owner,"approved",id,forged));
  await denied(decision(luca,"commission",id,{commissionBps:400}));
  assert.deepEqual((await catalog()).venues.map(v=>v.id),[cn]);
  assert.equal((await ok(manage(owner,id))).u.role,"owner");
});

test("La direzione decide sulla revisione esaminata. Una sospensione toglie la sede dal portale",async()=>{
  const {apply,read,decision,catalog,play,manage}=fixture();
  const id=await apply();
  const revision=read(id).revision;
  await ok(decision(admin,"rejected",id));
  await denied(decision(luca,"resubmit",id));
  await ok(decision(owner,"resubmit",id));
  assert.equal(read(id).data.application.status,"pending");
  await denied(decision(admin,"approved",id,{revision}));
  await ok(decision(admin,"approved",id));
  assert.equal(read(id).data.listed,true);
  assert.equal(read(id).data.application.status,"approved");
  const visible=(await catalog()).venues.find(v=>v.id===id);
  assert.equal(visible.fields[0].options.find(o=>o.start===slot.start).total,4500);
  await ok(play(alice,id));
  await ok(decision(admin,"suspended",id));
  assert.equal(read(id).data.listed,false);
  await denied(play(alice,id));
  assert.deepEqual((await catalog()).venues.map(v=>v.id),[cn]);
  const identity=read(id).data;
  const result=await manage(owner,id,{type:"branding",name:identity.name,city:identity.city,address:identity.address,
    logo:"",color:"#174ffa",listed:true,application:{status:"approved"}});
  assert.ok(result.status<500);
  assert.equal(read(id).data.listed,false);
  assert.notEqual(read(id).data.application.status,"approved");
  await denied(play(luca,id));
});

test("Le prenotazioni usano account e tariffa verificati e le conferme di Comun Nuovo restano nel centro",async()=>{
  const {approved,book,read,notices,others,play,manage,catalog}=fixture();
  const other=await approved();
  const fake={customerEmail:luca.email,total:1,userId:luca.id,role:"owner",asPlayer:false};
  const a=await ok(book(alice,cn,fake));
  const b=await ok(book(alice,other,{...fake,whatsapp:true}));
  assert.deepEqual(others.map(e=>[e.id,e.customerEmail,e.whatsapp]),[[b.result.id,alice.email,false]]);
  assert.notEqual(a.result.id,b.result.id);
  assert.deepEqual(notices.map(e=>[e.id,e.customerEmail]),[[a.result.id,alice.email]]);
  for(const [id,price,res] of [[cn,6000,a],[other,4500,b]]){
    const [saved]=read(id).data.bookings;
    assert.equal(saved.id,res.result.id);
    assert.equal(saved.total,price);
    assert.equal(saved.paid,0);
    assert.equal(saved.userId,alice.id);
    assert.equal(saved.customerEmail,alice.email);
    assert.equal(res.online,false);
    const mine=await ok(play({...alice},id));
    assert.deepEqual(mine.center.bookings.map(item=>item.id),[saved.id]);
    const foreign=await ok(play(luca,id));
    for(const secret of [alice.email,alice.id,alice.name,saved.id,saved.phone])assert.ok(!JSON.stringify(foreign).includes(secret));
    await denied(play(luca,id,{type:"cancel",id:saved.id,...forged}));
  }
  const publicResult=await catalog();
  assert.ok(!JSON.stringify(publicResult).includes(alice.email));
  for(const v of publicResult.venues)assert.ok(!v.fields[0].options.some(o=>o.start===slot.start));
  await denied(manage(owner,cn));
  assert.equal((await ok(manage(owner,other))).center.bookings[0].id,b.result.id);
  await denied(play(alice,other,{type:"cancel",id:a.result.id}));
  await ok(play(alice,other,{type:"cancel",id:b.result.id}));
  assert.equal(read(cn).data.bookings[0].status,"confirmed");
  assert.equal(read(other).data.bookings[0].status,"cancelled");
  assert.equal(notices.length,1);
});

test("Il ruolo dipende dalla singola sede, dalla modalità e dall’assegnazione attuale",async()=>{
  const {approved,play,manage,read,store,book}=fixture();
  const first=await approved("Centro uno");
  const second=await approved("Centro due");
  const third=await approved("Centro tre",luca);
  for(const id of [first,second])assert.equal((await ok(manage(owner,id))).u.role,"owner");
  await denied(manage(owner,third,{type:"get",...forged},forged));
  await ok(book(alice,first));
  for(const user of [owner,admin]){
    const view=await ok(play(user,first,{type:"get",...forged}));
    assert.equal(view.u.role,"player");
    assert.deepEqual(view.center.members,[]);
    assert.ok(!JSON.stringify(view).includes(alice.email));
    await denied(play(user,first,{type:"cancel",id:read(first).data.bookings[0].id,asPlayer:false}));
  }
  const record=read(second);
  record.data.members.push({...alice,role:"manager"});
  assert.ok(await store.save(record.data,record.revision));
  assert.equal((await ok(manage(alice,second))).u.role,"manager");
  const updated=read(second);
  updated.data.members=updated.data.members.filter(m=>m.id!==alice.id);
  assert.ok(await store.save(updated.data,updated.revision));
  await denied(manage(alice,second));
  assert.equal((await ok(play(alice,second))).u.role,"player");
});

test("La direzione può operare in tutte le sedi senza entrare negli elenchi dei membri",async()=>{
  const {approved,manage,read}=fixture();
  const id=await approved();
  for(const current of [cn,id]){
    const {members,resources}=read(current).data;
    await ok(manage(admin,current));
    await ok(manage(admin,current,{type:"block",resourceId:resources[0].id,...slot,note:"Manutenzione di prova"}));
    const saved=read(current).data;
    assert.equal(saved.bookings[0].status,"block");
    assert.deepEqual(saved.members,members);
    await denied(manage(luca,current));
  }
});

test("Solo la direzione vede l’elenco globale e può impostare commissioni senza attivare pagamenti",async()=>{
  const {approved,apply,read,decision,userCalls,request,book}=fixture();
  const id=await approved();
  const pending=await apply("Sede privata",luca);
  const own=await ok(request(owner,{type:"list",...forged}));
  assert.ok(!JSON.stringify(own).includes(pending));
  assert.equal(own.users,undefined);
  assert.equal(own.stats,undefined);
  assert.equal(userCalls.length,0);
  await denied(decision(owner,"commission",id,{commissionBps:200}));
  for(const commissionBps of [-1,0.5,10001])await denied(decision(admin,"commission",id,{commissionBps}));
  await ok(decision(admin,"commission",id,{commissionBps:200}));
  await ok(book(alice,id));
  await ok(decision(admin,"commission",id,{commissionBps:300}));
  const all=await ok(request(admin,{type:"list"}));
  assert.ok(userCalls.length>0);
  assert.ok(all.items.some(i=>i.id===pending&&i.status==="pending"));
  const summary=all.items.find(i=>i.id===id);
  assert.equal(summary.commissionBps,300);
  assert.equal(summary.stats.commissions,90);
  assert.equal(all.stats.commissions,90);
  assert.equal(all.stats.volume,4500);
  assert.equal(all.stats.users,4);
  assert.equal(all.users.find(u=>u.email===owner.email).role,"manager");
  assert.equal(all.users.find(u=>u.email===alice.email).role,"player");
  assert.equal(all.users.find(u=>u.email===admin.email).role,"admin");
  assert.deepEqual(read(id).data.payments,[]);
});

test("Identificativi estranei alla rete e dati interni non sono centri prenotabili o amministrabili",async()=>{
  const {store,read,decision,play,manage,catalog}=fixture();
  const ids=["ca-alerts-"+luca.id,"tp-directory","operativo-altro","tp-preview-demo"];
  for(const id of ids){
    await store.init([{...read(cn).data,id,application:{status:"approved"},listed:true}]);
    await denied(manage(admin,id));
    await denied(play(luca,id));
    await denied(decision(admin,"suspended",id));
    assert.equal(read(id).data.listed,true);
  }
  assert.deepEqual((await catalog()).venues.map(v=>v.id),[cn]);
});

test("Il solo flag di visibilità non rende pubblica una sede priva di approvazione",async()=>{
  const {apply,store,read,play,book,catalog}=fixture();
  const id=await apply();
  for(const status of ["pending","rejected","suspended"]){
    const row=read(id);
    row.data.listed=true;
    row.data.application.status=status;
    assert.ok(await store.save(row.data,row.revision));
    assert.deepEqual((await catalog()).venues.map(v=>v.id),[cn]);
    await denied(play(alice,id));
    await denied(book(alice,id));
    assert.equal(read(id).data.bookings.length,0);
  }
});

test("Una modifica concorrente non produce prenotazioni né conferme duplicate",async()=>{
  const {play,book,read,notices}=fixture();
  const previous=read(cn).revision;
  await ok(book(alice,cn));
  const attempt={type:"book",resourceId:"pal",...slot,name:luca.name,customerEmail:luca.email,
    phone:"+39 000 2222222",start:"20:00",end:"21:00",expectedTotal:6000};
  const response=await play(luca,cn,attempt,{revision:previous});
  assert.equal(response.status,409);
  assert.equal(read(cn).data.bookings.length,1);
  assert.equal(notices.length,1);
});

test("Last Minute · un aggiornamento della revisione non autorizza un prezzo diverso",async()=>{
  const {book,read,store,notices}=fixture();
  for(const expectedTotal of [undefined,null,0.5,-1,"6000"]){
    assert.equal((await book(alice,cn,{expectedTotal})).status,400);
  }
  const before=read(cn);
  for(const expectedTotal of [4200,4500,6500]){
    const refusal=await book(alice,cn,{expectedTotal,total:expectedTotal});
    assert.equal(refusal.status,409);
    assert.match((await refusal.json()).error,/totale è cambiato/);
    assert.deepEqual(read(cn),before);
  }
  const current=read(cn);
  current.data.settings.discounts=[{resourceId:"pal",start:"18:00",end:"20:00",hours:200,price:4500}];
  await store.save(current.data,current.revision);
  const changed=read(cn);
  assert.equal((await book(alice,cn,{expectedTotal:6000})).status,409);
  assert.deepEqual(read(cn),changed);
  assert.equal(notices.length,0);
  const saved=await ok(book(alice,cn,{expectedTotal:4500}));
  assert.equal(saved.result.total,4500);
  assert.equal(read(cn).data.bookings.length,1);
  assert.equal(notices.length,1);
});

test("Il prezzo da confermare include servizi e punti, senza consumarli al rifiuto",async()=>{
  const {book,read,store,notices}=fixture();
  const row=read(cn);
  row.data.settings.drink=250;row.data.settings.reward=1000;
  row.data.points[alice.id]=10;
  await store.save(row.data,row.revision);
  const before=read(cn);
  const params={extras:{drink:2},parts:2,redeem:true};
  assert.equal((await book(alice,cn,{...params,expectedTotal:5000})).status,409);
  assert.deepEqual(read(cn),before);
  assert.equal(notices.length,0);
  await ok(book(alice,cn,{...params,expectedTotal:5500}));
  const {bookings,points}=read(cn).data;
  assert.equal(points[alice.id],0);
  assert.deepEqual(bookings[0].shares.map(s=>s.amount),[2750,2750]);
  assert.equal(notices.length,1);
});

const week=()=>Array.from({length:7},()=>[{start:"07:30",end:"12:00"},{start:"16:00",end:"24:00"}]);
test("Registrazione e orari del gestore, festività incluse e modifiche protette da conferma",async()=>{
  const {request,read,store,decision,book,play}=fixture();
  const schedule=week();schedule[0]=[];
  const closed={from:"2027-01-05",until:"2027-01-06",reason:"Festività"};
  await denied(request(owner,{...application("Errata"),schedule,closures:[closed,closed]}));
  const {id}=await ok(request(owner,{...application("Centro con orari"),schedule,closures:[closed]}));
  assert.equal((await store.all()).length,2);
  assert.deepEqual(read(id).data.schedule,schedule);
  assert.equal(read(id).data.closures.length,1);
  await denied(decision(alice,"calendar",id,{schedule}));
  await denied(play(owner,id,{type:"schedule",schedule}));
  await ok(decision(admin,"approved",id));
  const readDay=async date=>(await readCatalog(store,date,60,context(new Date("2027-01-03T08:30:00Z")))).venues.find(x=>x.id===id);
  assert.equal((await readDay("2027-01-04")).reopens,"2027-01-07");
  assert.equal((await readDay("2027-01-06")).fields[0].options.length,0);
  const fields=(await readDay("2027-01-07")).fields;
  assert.equal(fields[0].options[0].start,"07:30");
  assert.equal(fields[0].options.at(-1).end,"24:00");
  assert.ok(!fields[0].options.some(s=>s.start==="12:00"));
  await ok(book(alice,id));
  const before=read(id);
  const changes={schedule,closures:[{from:slot.date}]};
  const review=await ok(decision(owner,"calendar",id,changes));
  assert.equal(review.review,1);
  assert.deepEqual(read(id),before);
  await ok(decision(owner,"calendar",id,{...changes,reviewedCount:1}));
  assert.deepEqual(read(id).data.bookings,before.data.bookings);
  assert.equal((await readDay(slot.date)).fields[0].options.length,0);
  const closure=read(id).data.closures.find(x=>x.from===slot.date);
  await ok(decision(admin,"calendar",id,{schedule,removeClosures:[closure.id]}));
  assert.ok((await readDay(slot.date)).fields[0].options.length);
});

test("Il CSV è confinato alla sede, non crea incassi o notifiche e non modifica i dati in anteprima",async()=>{
  const {request,read,manage,play,notices,others}=fixture();
  const schedule=week();
  const {id}=await ok(request(owner,{...application("Sede CSV"),schedule,closures:[{from:"2027-01-10"}]}));
  const resourceId=read(id).data.resources[0].id;
  const booking={line:2,resourceId,...slot,name:"Cliente al banco",phone:"0009999999",total:3200,
    source:"playtomic",paymentStatus:"PAID",externalId:"csv01",paid:3200,whatsapp:true,userId:alice.id};
  const another={...booking,line:3,externalId:"csv02",date:"2026-02-25",start:"12:15",end:"13:30",total:null};
  const preview=rows=>({type:"bookingPreview",rows});
  const apply=rows=>({type:"bookingApply",rows});
  const before=read(id),unrelated=read(cn);
  await denied(manage(alice,id,preview([booking])));
  await denied(manage(owner,cn,apply([booking])));
  await denied(play(owner,id,preview([booking])));
  await denied(manage(owner,id,apply([booking]),{revision:0}));
  const lines=[booking,another,{...booking,line:4,externalId:"csv03",canceled:true},
    {...booking,line:5,externalId:"csv04",date:"2027-01-10"},
    {...booking,line:6,externalId:"csv05",start:"17:30",end:"18:30"},
    {...booking,line:7,externalId:"csv06",resourceId:"pal"},
    {...booking,line:8,externalId:"csv07",start:"12:00",end:"13:00"}];
  const check=await ok(manage(owner,id,preview(lines)));
  assert.deepEqual(check.result.rows.map(x=>x.status),["add","add","canceled","conflict","conflict","conflict","conflict"]);
  assert.equal(check.result.rows[1].total,5625);
  await denied(manage(owner,id,apply([booking,lines[4]])));
  assert.deepEqual(read(id),before);
  assert.equal((await ok(manage(owner,id,apply([booking,another])))).result.count,2);
  const after=read(id);
  assert.equal(after.data.bookings.length,2);
  assert.equal(after.data.bookings[0].paid,0);
  assert.equal(after.data.bookings[0].csv.paymentStatus,"PAID");
  assert.equal(after.data.bookings[0].userId,null);
  assert.equal(after.data.payments.length+after.data.notifications.length+others.length+notices.length,0);
  assert.equal((await ok(manage(admin,id,preview([booking])))).result.rows[0].status,"same");
  assert.equal((await ok(manage(owner,id,preview([{...booking,externalId:"",phone:""}])))).result.rows[0].status,"conflict");
  await denied(manage(owner,id,apply([booking])));
  await denied(manage(owner,id,apply([lines[2]])));
  assert.deepEqual(read(id),after);
  assert.deepEqual(read(cn),unrelated);
});

test("Due centri, quattro prenotanti in contemporanea e due agende isolate",async()=>{
  const {approved,read,store,manage,play,book,others,catalog}=fixture();
  const first=await approved("Centro Nord",owner);
  const second=await approved("Centro Sud",luca);
  const a={...alice,id:"tp-0dcdaf54-9db6-47cd-95c3-052cea14d053",name:"Anna Test",email:"anna@example.invalid"};
  const b={...luca,id:"tp-103b2225-1588-4fc6-918a-869fe33d5796",name:"Bruno Test",email:"bruno@example.invalid"};
  // Both writers per court must reach compare-and-swap before any commit.
  let writes=0,release;
  const barrier=new Promise(resolve=>{release=resolve});
  const save=store.save;
  store.save=async(...args)=>{
    if(++writes===4)release();
    await barrier;
    return save(...args);
  };
  const races=await Promise.all([book(alice,first),book(b,first),book(a,second),book(b,second)]);
  store.save=save;
  for(const [offset,id,manager,foreign,pair] of [[0,first,owner,luca,[alice,b]],[2,second,luca,owner,[a,b]]]){
    const results=races.slice(offset,offset+2);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    const winner=pair[results.findIndex(r=>r.ok)],loser=pair.find(x=>x!==winner);
    const bookings=read(id).data.bookings;
    assert.equal(bookings.length,1);
    assert.equal(bookings[0].userId,winner.id);
    await denied(manage(foreign,id));
    assert.equal((await ok(manage(manager,id))).center.bookings.length,1);
    await denied(play(loser,id,{type:"cancel",id:bookings[0].id}));
    await denied(book(loser,id));
    assert.equal(others.filter(x=>x.centerId===id).length,1);
    await ok(play(winner,id,{type:"cancel",id:bookings[0].id}));
    assert.ok((await catalog()).venues.find(v=>v.id===id).fields[0].options.some(x=>x.start===slot.start));
    await ok(book(loser,id));
    assert.equal(read(id).data.bookings.filter(x=>x.status==="confirmed").length,1);
  }
  assert.equal(others.length,4);
  assert.equal(read(cn).data.bookings.length,0);
});
