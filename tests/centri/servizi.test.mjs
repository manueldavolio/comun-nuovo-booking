import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {bookAction} from "../../lib/centri/book.mjs";
import {serviziAction,serviziView} from "../../lib/centri/servizi.mjs";
import {subscription,readCalendar} from "../../lib/portale/agenda.mjs";
import {calendarItems,eventFile} from "../../public/centri/calendario.mjs";
const owner={id:"tp-owner",name:"Direzione",role:"owner",email:"owner@example.invalid"};
const player={id:"tp-p",name:"Cliente prova",role:"player"},other={id:"tp-z",name:"Altro cliente",role:"player"};
const at=hhmm=>context(new Date("2027-01-04T"+hhmm+":00Z"));
const x=at("09:00");
function example(){
  const c=center(owner,{name:"Club prova",address:"Via Roma 1",city:"Bergamo",portal:{listed:true,fields:[{name:"Fuori",indoor:false,rates:[{sport:"Calcetto",price:6000}]},{name:"Dentro",indoor:true,rates:[{sport:"Calcetto",price:7500}]}]}},x);
  const book=(who,n)=>bookAction(c,who,{type:"book",phone:"00000000",resourceId:c.resources[n].id,date:"2027-01-04",start:"19:00",end:"20:00",sport:"Calcetto"},x).id;
  const id=book(player,0),target=c.resources[1].id;
  const doIt=(u,type,action={},clock=x)=>serviziAction(c,u,{id,target,type:"servizi."+type,...action},clock);
  return {c,doIt,book,id,target};
}
test("Maltempo, consenso del prenotante e prezzo originale anche se il coperto costa di più",()=>{
  const {c,doIt,id,target}=example();
  const b=c.bookings.find(b=>b.id===id),price=b.total;
  assert.throws(()=>doIt(player,"rain"));
  doIt(owner,"rain");
  assert.equal(serviziView(c,player,x).servizi.items[0].offer.id,target);
  assert.throws(()=>doIt(other,"yes"));
  assert.throws(()=>doIt(player,"yes",{target:"inventato"}));
  doIt(player,"yes");
  assert.equal(c.bookings.find(v=>v.id===id).resourceId,target);
  assert.equal(c.bookings.find(v=>v.id===id).total,price);
  assert.throws(()=>doIt(player,"yes"));
});
test("Maltempo, se il coperto si riempie resta il campo originale",()=>{
  const {c,doIt,book,id}=example();
  doIt(owner,"rain");
  book(other,1);
  assert.throws(()=>doIt(player,"yes"));
  assert.equal(c.bookings.find(v=>v.id===id).resourceId,c.resources[0].id);
  assert.equal(serviziView(c,player,x).servizi.items[0].offer,null);
  doIt(player,"no");
});
test("Check-in QR con scadenza, sostituzione, permessi, orari e uso singolo",()=>{
  const {c,doIt}=example();
  doIt(owner,"settings",{enabled:true,before:15,after:10});
  const pass=(u,t)=>doIt(u,"pass",{},at(t)).code;
  const scan=(u,code,t)=>doIt(u,"scan",{code},at(t));
  assert.throws(()=>pass(player,"17:14"));
  assert.throws(()=>pass(other,"17:15"));
  assert.throws(()=>scan(owner,pass(player,"17:15"),"17:20"));
  const old=pass(player,"17:46"),code=pass(player,"17:47");
  assert.throws(()=>scan(owner,old,"17:47"));
  assert.throws(()=>scan(other,code,"17:47"));
  assert.doesNotMatch(JSON.stringify(serviziView(c,owner,at("17:47"))),new RegExp(code));
  assert.equal(scan(owner,code,"17:48").gate,true);
  assert.throws(()=>scan(owner,code,"17:49"));
  assert.throws(()=>pass(player,"17:49"));
  assert.deepEqual(serviziView(c,owner,at("19:09")).servizi.lights,["Fuori"]);
  assert.deepEqual(serviziView(c,owner,at("19:10")).servizi.lights,[]);
});
test("Un QR precedente non apre un ingresso dopo lo spostamento o la cancellazione",()=>{
  for(const key of ["status","resourceId"]){
    const {c,doIt,target}=example();
    const {code}=doIt(player,"pass",{},at("18:03"));
    c.bookings[0][key]=key==="status"?"cancelled":target;
    assert.throws(()=>doIt(owner,"scan",{code},at("18:04")));
  }
});
test("Ingresso dopo l'inizio e simulazione spenta",()=>{
  const {doIt}=example();
  const {code}=doIt(player,"pass",{},at("18:01"));
  assert.equal(doIt(owner,"scan",{code},at("18:02")).gate,false);
});
test("Agenda, orari italiani legali e solari, solo impegni personali ed escaping",()=>{
  const {c,book}=example();
  book(other,1);
  const items=calendarItems({...c,...serviziView(c,player,x),academy:{courses:[{mine:true,title:"Prova, test\nBEGIN:VEVENT",field:"Sala",lessons:[{id:"abc",future:true,date:"2027-07-04",start:"19:00",end:"20:00"}]}]}});
  const ics=eventFile(items,x.now);
  assert.equal(ics.match(/\r\nBEGIN:VEVENT/g).length,2);
  assert.match(ics,/DTSTART:20270104T180000Z/);
  assert.match(ics,/DTSTART:20270704T170000Z/);
  assert.doesNotMatch(ics,/00000000|Cliente|Dentro|@example/);
});
test("Agenda privata revocabile e ruotabile, centri sospesi esclusi",async()=>{
  const {c}=example(); c.listed=true;c.application={status:"approved"};
  const m=new Map([[c.id,c]]);
  const store={load:async id=>m.has(id)?{data:m.get(id),revision:1}:null,all:async()=>[{id:c.id,listed:true,status:"approved"}],init:async rows=>rows.forEach(r=>m.set(r.id,r)),save:async r=>!!m.set(r.id,r)};
  const sub=async type=>(await subscription(store,player,{type},x)).json();
  const invite=async()=> (await sub("activate")).path.split("/").pop();
  const first=await invite();
  assert.match(await readCalendar(store,first,x),/BEGIN:VEVENT/);
  const second=await invite();
  assert.equal(await readCalendar(store,first,x),null);
  c.application.status="suspended";
  assert.doesNotMatch(await readCalendar(store,second,x),/BEGIN:VEVENT/);
  await sub("revoke");
  assert.equal(await readCalendar(store,second,x),null);
  assert.equal((await sub("status")).active,false);
});
