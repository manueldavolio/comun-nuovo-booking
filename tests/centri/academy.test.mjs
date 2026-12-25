import test from "node:test";
import assert from "node:assert/strict";
import {academyAction,academyView} from "../../lib/centri/academy.mjs";
import {bookAction,bookView} from "../../lib/centri/book.mjs";
import {renderAcademy} from "../../public/centri/academy.mjs";

function setup(){
  let seq=0;
  const x={id:()=>"a"+ ++seq,today:"2027-01-03",time:"12:00",now:"2027-01-03T11:00:00Z"};
  const c={name:"Centro",bookings:[],series:[],notifications:[],closures:[],waitlist:[],points:{},settings:{},
    resources:["r","s","hidden"].map(id=>({id,name:"Campo "+id,sports:["Tennis"],rates:{Tennis:2500},public:id!=="hidden"}))};
  const u={role:"manager",id:"admin"},p={role:"player",id:"unique-person",name:"Studente privato"};
  const q={role:"player",id:"other",name:"Altro"},anonymous={role:"player",id:""},staff={role:"staff",id:"staff1"};
  const go=(user,cmd,d)=>academyAction(c,user,{type:"academy."+cmd,...d},x);
  const view=user=>academyView(c,user,x).academy;
  const coachId=go(u,"coach",{name:"Istruttrice",sport:"Tennis"}).id;
  const base={coachId,date:"2027-01-08",start:"18:00",end:"19:00",resourceId:"r",capacity:2,weeks:3,title:"Tennis base"};
  const create=(data={})=>go(u,"create",{...base,...data}).id;
  const render=user=>renderAcademy({c:{...c,academy:view(user)},u:user,isStaff:user!==anonymous&&user.role!=="player",
    date:v=>v,esc:v=>String(v).replaceAll("<","&lt;"),icon:()=>""});
  return {x,c,u,p,q,anonymous,staff,go,view,coachId,base,create,render};
}

test("Academy · autorizzazioni, data, capienza e campi privati",()=>{
  const {c,u,p,staff,go,base,create}=setup();
  for(const a of [staff,p]){
    assert.throws(()=>go(a,"create",base),/riservata/);
    assert.throws(()=>go(a,"coach",{name:"Nome",sport:"Tennis"}),/riservata/);
  }
  for(const data of [{date:"2027-02-31"},{weeks:0},{weeks:53},{date:"2026-01-08"},{start:"08:00"},{end:"19:15"},
    {resourceId:"hidden"},{capacity:0},{capacity:1.5},{capacity:101},{coachId:"inesistente"}])assert.throws(()=>create(data));
  assert.equal(c.bookings.length,0);
  go(u,"coachToggle",{id:base.coachId});
  assert.throws(()=>create(),/attivo/);
  go(u,"coachToggle",{id:base.coachId});
  create({weeks:1});
  assert.throws(()=>go(u,"coachToggle",{id:base.coachId}),/in programma/);
});

test("Academy · tutte le date o nessuna, comprese chiusure, blocchi, lista d’attesa e istruttore occupato",()=>{
  const {c,x,u,go,base,create}=setup();
  c.closures.push({from:"2027-01-22",until:"2027-01-22",reason:"Chiuso"});
  assert.throws(()=>create(),/chiuso/);
  assert.equal(c.bookings.length,0);
  c.closures=[];
  c.waitlist.push({...base,date:"2027-01-22",userId:"p",status:"waiting",id:"wait"});
  assert.throws(()=>create(),/occupato/);
  assert.equal(c.bookings.length,0);
  assert.equal(c.waitlist[0].status,"waiting");
  assert.equal(c.notifications.length,0);
  c.waitlist=[];
  bookAction(c,u,{...base,type:"block",date:"2027-01-22",note:"Impegno preesistente"},x);
  assert.throws(()=>create(),/occupato/);
  assert.equal(c.bookings.length,1);
  assert.equal(c.academy.courses.length,0);
  create({weeks:2});
  assert.equal(c.bookings.length,3);
  assert.throws(()=>create({weeks:1,resourceId:"s"}),/Istruttore già impegnato/);
  assert.throws(()=>bookAction(c,u,{...base,type:"block",note:"Tentativo"},x),/occupato/);
  const coachId=go(u,"coach",{name:"Altro maestro",sport:"Tennis"}).id;
  create({weeks:1,resourceId:"s",coachId});
});

test("Academy · nessun elenco pubblico, posti, ritiri nominativi, iscrizione manuale ed escaping",()=>{
  const {x,c,u,p,q,anonymous,staff,go,view,create,render}=setup();
  const id=create({title:"<img src=x>"});
  assert.throws(()=>go(anonymous,"join",{id}),/Accedi/);
  go(p,"join",{id});
  assert.throws(()=>go(p,"join",{id,manual:true,name:"Doppio"}),/già iscritto/);
  const entryId=view(staff).courses[0].entries[0].id;
  assert.throws(()=>go(q,"leave",{id,entryId}));
  go(staff,"join",{id,name:"Allievo manuale",manual:true});
  assert.throws(()=>go(q,"join",{id}),/esauriti/);
  assert.equal(view(p).courses[0].mine,true);
  assert.equal(view(q).courses[0].mine,false);
  for(const who of [p,q,anonymous]){
    const json=JSON.stringify({...view(who),bookings:bookView(c,who,x).bookings});
    assert.doesNotMatch(json,/Studente privato|unique-person|Allievo manuale|academyLessonId|"entries"|blockId/);
    assert.doesNotMatch(render(who),/<img|Nuovo corso|Rimuovi/);
  }
  assert.match(render(u),/Studente privato/);
  go(staff,"leave",{id,entryId});
  go(q,"join",{id});
  go(q,"leave",{id});
  assert.equal(view(q).courses[0].count,1);
  c.resources[0].public=false;
  assert.equal(view(p).courses.length,0);
  assert.throws(()=>go(q,"join",{id}));
});

test("Academy · presenze dopo l’inizio, variazioni della rosa e storico",()=>{
  const {x,u,p,q,staff,go,view,create,render}=setup();
  const id=create();
  go(p,"join",{id});
  const first=view(u).courses[0];
  const lessonId=first.lessons[0].id;
  const cmd={id,lessonId,marks:[{id:first.entries[0].id,present:true}]};
  assert.throws(()=>go(staff,"attendance",cmd),/registro/i);
  Object.assign(x,{today:"2027-01-08",time:"18:00",now:"2027-01-08T17:00:00Z"});
  assert.throws(()=>go(p,"attendance",cmd),/riservata/);
  assert.throws(()=>go(staff,"attendance",{...cmd,marks:[]}));
  go(staff,"attendance",cmd);
  go(p,"leave",{id});
  go(q,"join",{id});
  const list=view(u).courses[0].lessons[0].register;
  assert.deepEqual(list,[{...first.entries[0],present:true}]);
  assert.match(render(staff),/Presenze/);
  assert.doesNotMatch(JSON.stringify(view(q)),/register|present|Studente privato/);
  assert.throws(()=>go(u,"cancel",{id,lessonId}));
  go(u,"close",{id});
  assert.equal(view(u).courses[0].lessons[0].register[0].present,true);
});

test("Academy · spostamenti, disdette, notifiche e corsi sospesi dopo la chiusura del centro",()=>{
  const {c,u,p,q,go,view,create}=setup();
  const id=create();
  go(p,"join",{id});
  const [a,b]=view(u).courses[0].lessons;
  const move={id,lessonId:a.id,date:"2027-01-10",start:"18:00",end:"19:00"};
  assert.throws(()=>go(p,"move",move),/riservata/);
  c.closures.push({from:move.date,until:b.date});
  assert.throws(()=>go(u,"move",move),/fermo|chiuso/);
  assert.equal(c.bookings[0].date,a.date);
  assert.equal(view(p).courses[0].open,false);
  assert.throws(()=>go(q,"join",{id}),/sospese/);
  c.closures=[];
  go(u,"move",move);
  assert.equal(c.bookings[0].date,move.date);
  assert.ok(c.notifications.some(n=>n.userId===p.id&&n.text.includes("spostata")));
  go(u,"cancel",{id,lessonId:b.id});
  assert.equal(c.bookings[1].status,"cancelled");
  assert.equal(view(p).courses[0].remaining,2);
  go(u,"close",{id});
  assert.equal(view(q).courses.length,0);
  assert.equal(view(p).courses[0].closed,true);
  assert.ok(c.bookings.every(b=>b.status==="cancelled"));
});

test("Academy · il blocco sostituito non è mai cancellato e sospende le iscrizioni",()=>{
  const {c,u,q,go,view,create}=setup();
  const id=create({weeks:1});
  c.bookings[0].academyLessonId="altro";
  assert.equal(view(q).courses.length,0);
  assert.throws(()=>go(q,"join",{id}));
  go(u,"close",{id});
  assert.equal(c.bookings[0].status,"block");
});

test("Academy · autorizzazione effettiva del centro e protezione dei blocchi anche da agenda",async()=>{
  const {center,execute,view}=await import("../../lib/centri/hub.mjs");
  const {x,p,u,base,c:fixtures}=setup();
  const c=center(u,{name:"Test",city:"Bergamo"},x);
  c.resources=fixtures.resources;
  const coachId=execute(c,u,{type:"academy.coach",name:"Anna",sport:"Tennis"},x).id;
  const cmd={...base,coachId,type:"academy.create"};
  assert.throws(()=>execute(c,{...p,role:"owner"},cmd,x),/riservata/);
  const id=execute(c,u,cmd,x).id;
  execute(c,p,{type:"academy.join",id},x);
  const publicView=view(c,{...p,role:"owner"},x);
  assert.equal(publicView.academy.courses[0].mine,true);
  assert.doesNotMatch(JSON.stringify(publicView.academy),/Studente privato|entries|register/);
  for(const type of ["move","cancel","restore"]){
    assert.throws(()=>execute(c,u,{type,id:c.bookings[0].id},x),/Academy/);
  }
  execute(c,u,{type:"academy.close",id},x);
  assert.equal(c.bookings.filter(b=>b.status==="block").length,0);
});
