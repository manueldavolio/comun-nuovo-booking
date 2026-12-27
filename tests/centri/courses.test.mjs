import test from "node:test";
import assert from "node:assert/strict";
import {bookAction, slots} from "../../lib/centri/book.mjs";
import {courseAction, courseView} from "../../lib/portale/courses.mjs";

const manager={id:"mgr",name:"Direzione",manager:true,staff:true};
const player={id:"player",name:"Iscritto di prova"};
const other={id:"other",name:"Altro giocatore"};
const clock={today:"2027-01-03",time:"13:00",now:"2027-01-03T12:00:00Z",id:()=>crypto.randomUUID()};
const after={...clock,today:"2027-01-05",now:"2027-01-05T12:00:00Z"};
function fixture() {
  const c={id:"comun-nuovo",name:"Centro di prova",listed:true,notifications:[],payments:[],
    bookings:[],waitlist:[],resources:["court","other"].map(id=>({id,active:true,name:id,sports:["Tennis"]}))};
  const act=(u,a,ctx=clock)=>courseAction(c,u,a,ctx);
  const coach=act(manager,{type:"course.coach",name:"Maestro",bio:"Tennis"});
  const create={type:"course.create",coachId:coach.id,title:"Corso di prova",sport:"Tennis",
    resourceId:"court",date:"2027-01-04",start:"17:00",end:"18:00",price:1700,capacity:1};
  return {act,c,create};
}
const join=(id,quantity=1)=>({type:"course.join",id,expectedTotal:1700*quantity,expectedCount:quantity,all:quantity>1});
const cancel=(id,expectedCount=0)=>({type:"course.cancel",id,expectedCount});

test("Corsi · solo il gestore configura profili e date future su campi pubblici",()=>{
  const {act,c,create}=fixture();
  for (const user of [player,{...manager,desk:true},{id:"staff",staff:true}]) {
    assert.throws(()=>act(user,{...create,manager:true}));
    assert.throws(()=>act(user,{type:"course.coach",name:"Falso"}));
  }
  for(const invalid of [{start:"09:00",date:clock.today},{date:"2027-02-29"},{weeks:17},
    {price:2.5},{capacity:0},{start:"17:15"},{end:"17:00"},{sport:"Altro"},{coachId:"non esiste"}])
    assert.throws(()=>act(manager,{...create,...invalid}));
  c.resources[0].public=false;
  assert.throws(()=>act(manager,create));
  assert.deepEqual(c.bookings,[]);
  assert.deepEqual(c.courses.lessons,[]);
});

test("Corsi · una sovrapposizione blocca l’intero ciclo, anche su campi diversi per il docente",()=>{
  const {act,c,create}=fixture();
  act(manager,{...create,date:"2027-01-11"});
  const before=structuredClone(c);
  assert.throws(()=>act(manager,{...create,weeks:3,resourceId:"other"}),/istruttore/);
  assert.deepEqual(c,before);
  const coachId=act(manager,{type:"course.coach",name:"Tutor"}).id;
  assert.throws(()=>act(manager,{...create,weeks:3,coachId}),/Campo occupato/);
  assert.deepEqual(c.bookings,before.bookings);
  assert.deepEqual(c.courses.lessons,before.courses.lessons);
  assert.throws(()=>act(manager,{type:"course.archive",id:create.coachId,archived:true}),/Annulla/);
});

test("Corsi · iscrizione singola, prenotazione multipla atomica, capienza e privacy",()=>{
  const {act,c,create}=fixture();
  const {id}=act(manager,{...create,weeks:3});
  const last=c.courses.lessons.at(-1).id;
  act(other,join(last));
  assert.throws(()=>act(player,join(id,3)),/esauriti/);
  assert.equal(c.courses.lessons[0].members.length,0);
  assert.throws(()=>act(player,{...join(id),expectedTotal:0}));
  act(other,{type:"course.leave",id:last});
  act(player,{...join(id,3),userId:other.id});
  assert.equal(c.courses.lessons.filter(x=>x.members[0]?.id===player.id).length,3);
  assert.throws(()=>act(other,join(id)));
  assert.throws(()=>act(player,join(id)));
  const list=courseView(c,other,clock);
  assert.equal(list.lessons[0].free,0);
  assert.equal(list.lessons[0].mine,false);
  assert.ok(!JSON.stringify(list).includes(player.name));
  assert.equal(courseView(c,manager,clock).lessons[0].members[0].name,player.name);
  assert.throws(()=>act(other,{type:"course.leave",id}));
  assert.throws(()=>act(player,{type:"course.leave",id},after));
});

test("Corsi · la lezione occupa il campo, la revoca avvisa e libera solo il blocco giusto",()=>{
  const {act,c,create}=fixture();
  const {id}=act(manager,create);
  assert.ok(!slots(c,player,create,clock).includes(create.start));
  act(player,join(id));
  assert.throws(()=>act(player,cancel(id,1)));
  assert.throws(()=>act(manager,cancel(id,0)));
  act(manager,cancel(id,1));
  assert.ok(slots(c,player,create,clock).includes(create.start));
  assert.equal(c.bookings[0].status,"cancelled");
  assert.equal(c.notifications.at(-1).userId,player.id);
  assert.ok(courseView(c,player,clock).lessons[0].cancelled);
  assert.equal(courseView(c,other,clock).lessons.length,0);
  assert.throws(()=>act(player,join(id)));
});

test("Corsi · chiusure, blocchi incoerenti e centri privati non accettano iscrizioni",()=>{
  const {act,c,create}=fixture();
  const {id}=act(manager,create);
  c.listed=false;
  assert.deepEqual(courseView(c,player,clock).lessons,[]);
  assert.throws(()=>act(player,join(id)));
  c.listed=true;
  c.closures=[{from:create.date,until:create.date}];
  assert.throws(()=>act(player,join(id)));
  c.closures=[];
  c.bookings[0].end="19:00";
  assert.throws(()=>act(player,join(id)));
  assert.throws(()=>act(manager,cancel(id)));
});

test("Corsi · un solo incasso al banco, saldo storico, nessuna cancellazione dopo un pagamento",()=>{
  const {act,c,create}=fixture();
  const {id}=act(manager,{...create,capacity:2});
  act(player,join(id));
  act(other,join(id));
  const seatId=c.courses.lessons[0].members[0].seatId;
  const pay={type:"course.pay",id,seatId,method:"card",expectedTotal:create.price};
  assert.throws(()=>act(other,pay));
  assert.throws(()=>act(manager,{...pay,method:"online"}));
  assert.throws(()=>act(manager,{...pay,expectedTotal:123}));
  act(manager,pay);
  assert.throws(()=>act(manager,pay));
  assert.throws(()=>act(player,{type:"course.leave",id}));
  assert.throws(()=>act(manager,cancel(id,2)));
  assert.equal(courseView(c,player,after).lessons[0].paid,1700);
  assert.equal(c.payments.length,1);
  assert.equal(c.payments[0].bookingId,c.bookings[0].id);
  assert.equal(c.payments[0].amount,1700);
  assert.equal(c.payments[0].courseId,id);
  assert.equal(c.payments[0].seatId,seatId);
  assert.equal(c.payments[0].method,"card");
  assert.equal(c.bookings[0].paid,0);
});

test("Corsi · l’utente non può prenotare due lezioni contemporanee",()=>{
  const {act,create}=fixture();
  const {id}=act(manager,create);
  const {id:coachId}=act(manager,{type:"course.coach",name:"Altro"});
  const {id:second}=act(manager,{...create,coachId,resourceId:"other"});
  act(player,join(id));
  assert.throws(()=>act(player,join(second)),/impegno/);
});

test("Corsi · check-in, rinuncia bloccata e valutazione verificata dopo la lezione", async ()=>{
  const {visitAction,visitView}=await import("../../lib/portale/visits.mjs");
  const {act,c,create}=fixture();
  const {id}=act(manager,create);
  act(player,join(id));
  const arriving={...clock,today:create.date,time:"16:30",now:"2027-01-04T15:30:00Z"};
  const bookingId=c.bookings[0].id;
  visitAction(c,player,{type:"visit.issue",bookingId},arriving);
  const {code}=visitView(c,player,arriving).mine[0];
  visitAction(c,manager,{type:"visit.check",code},arriving);
  assert.equal(courseView(c,manager,arriving).lessons[0].members[0].attended,true);
  assert.throws(()=>act(player,{type:"course.leave",id},arriving),/check-in/);
  assert.throws(()=>act(manager,cancel(id,1),arriving),/ingressi/);
  assert.equal(visitView(c,player,after).ready.length,1);
  visitAction(c,player,{type:"visit.rate",bookingId,scores:[5,5,4,4]},after);
  assert.equal(visitView(c,other,after).average,4.5);
});

test("Corsi · agenda ordinaria non può cancellare, spostare o ripristinare il blocco",()=>{
  const {act,c,create}=fixture();
  const {id}=act(manager,create), b=c.bookings[0];
  const staff={id:"mgr",role:"manager"};
  for(const type of ["move","cancel","pay"])
    assert.throws(()=>bookAction(c,staff,{...create,id:b.id,type},clock),/Corsi/);
  act(manager,cancel(id));
  assert.throws(()=>bookAction(c,staff,{id:b.id,type:"restore"},clock),/Corsi/);
});
