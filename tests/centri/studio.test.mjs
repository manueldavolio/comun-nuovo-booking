import test from "node:test";
import assert from "node:assert/strict";
import {studioAction,studioView,seedStudio} from "../../lib/centri/studio.mjs";
import {quote} from "../../lib/centri/book.mjs";
import {renderStudio} from "../../public/centri/studio.mjs";

function setup(){
  let n=0;
  const x={id:()=>"tk-"+(++n),now:"2027-01-08T11:00:00Z",today:"2027-01-08",time:"12:00"};
  const c={id:"cn",name:"Comun Nuovo",resources:[{id:"r",name:"Tendone",sports:["Calcetto"],rates:{Calcetto:5500},active:true}],
    bookings:[],waitlist:[],notifications:[],settings:{},points:{}};
  const u={id:"staff1",name:"Test",role:"manager"};
  const p={id:"p1",name:"Nome privato",role:"player"};
  const guest={id:"",name:"",role:"player"};
  const go=(who,cmd,d)=>studioAction(c,who,{...d,type:"studio."+cmd},x);
  const a={category:"event",title:"Porte aperte",description:"Prova di gruppo",date:"2027-01-14",
    start:"19:30",end:"20:30",capacity:4,price:200,status:"live"};
  const add=opts=>go(u,"save",{...a,...opts}).id;
  const view=who=>studioView(c,who,x).studio;
  return {x,c,u,p,guest,go,a,add,view};
}
test("Iniziative riservate al centro, bozze private e limite di iscrizioni",()=>{
  const {p,u,guest,go,a,add,view}=setup();
  assert.throws(()=>go(p,"save",a));
  const id=add({status:"draft",capacity:1});
  assert.equal(view(guest).length,0);
  assert.throws(()=>go(p,"join",{id}));
  go(u,"save",{...a,id,capacity:1});
  assert.throws(()=>go(guest,"join",{id}));
  go(p,"join",{id});
  assert.equal(view(p)[0].mine,true);
  assert.equal(view(guest)[0].available,false);
  assert.equal(view(guest)[0].entries,undefined);
  assert.equal(view(u)[0].entries[0].name,"Nome privato");
  assert.throws(()=>go(p,"join",{id,manual:true,contact:"Utente"}));
  assert.throws(()=>go({...p,id:"p2"},"join",{id}));
  assert.throws(()=>go({...p,id:"p2"},"leave",{id,entryId:view(u)[0].entries[0].id}));
  assert.throws(()=>go(u,"save",{...a,id,price:1200}));
  go(p,"leave",{id});
  assert.equal(view(p)[0].available,true);
  go(u,"close",{id});
  assert.equal(view(guest).length,0);
});
test("Offerta reale, orario e tariffa controllati, nessun blocco automatico",()=>{
  const {c,guest,add,view,a,x}=setup();
  const opts={category:"offer",resourceId:"r",sport:"Calcetto",price:3500};
  for(const d of [{price:5700},{start:"23:00",end:"23:30"},{start:"19:35"},{date:"2027-02-29"},{sport:"Tennis"},{start:"20:00"}])
    assert.throws(()=>add({...opts,...d}));
  add(opts);assert.throws(()=>add(opts));
  assert.equal(quote(c,guest,{...a,...opts},x).total,3500);
  assert.equal(quote(c,guest,{...a,...opts,start:"19:00",end:"20:00"},x).total,5500);
  assert.equal(c.bookings.length,0);
  assert.equal(view(guest)[0].available,true);
  c.bookings.push({resourceId:"r",date:a.date,start:"20:30",end:"21:30",status:"confirmed"});
  assert.equal(view(guest)[0].available,true);
  c.bookings[0].start="20:00";assert.equal(view(guest)[0].available,false);
  c.bookings[0].status="cancelled";assert.equal(view(guest)[0].available,true);
});
test("Bloccare e rilasciare solo il campo dell’iniziativa futura",()=>{
  const {c,u,add,go}=setup();
  const opts={resourceId:"r",sport:"Calcetto",reserve:true};
  const id=add(opts);
  assert.equal(c.bookings[0].status,"block");
  assert.throws(()=>add(opts));
  go(u,"close",{id});
  assert.equal(c.bookings[0].status,"cancelled");
  const second=add(opts);
  c.bookings[1].date="2027-01-15";
  go(u,"close",{id:second});
  assert.equal(c.bookings[1].status,"block");
});
test("Girone dispari senza duplicati, risultati correggibili, referenti privati",()=>{
  const {u,p,guest,go,add,view}=setup();
  const id=add({category:"tournament",capacity:8});
  go(p,"join",{id,name:"Real"});
  assert.throws(()=>go(p,"join",{id,name:"Altra"}));
  assert.throws(()=>go(u,"join",{id,name:"REAL",manual:true,contact:"Privato"}));
  for(const name of ["Atletico","Beta","C","D"])go(u,"join",{id,name,manual:true,contact:"Privato"});
  assert.throws(()=>go(p,"draw",{id}));
  go(u,"draw",{id});
  assert.throws(()=>go(p,"leave",{id}));
  assert.throws(()=>go(u,"draw",{id}));
  const row=view(guest)[0];
  assert.equal(row.games.length,10);
  assert.equal(new Set(row.games.map(g=>[g.home,g.away].sort().join("/"))).size,10);
  assert.equal(new Set(row.games.map(g=>g.round)).size,5);
  assert.doesNotMatch(JSON.stringify(row),/privato|contact|userId/i);
  const score={id,gameId:row.games[0].id,a:3,b:1};
  assert.throws(()=>go(p,"score",score));
  assert.throws(()=>go(u,"score",{...score,b:-1}));
  go(u,"score",score);
  assert.equal(view(p)[0].standings[0].points,3);
  go(u,"score",{...score,b:3});
  assert.equal(view(p)[0].standings[0].points,1);
  assert.equal(view(p)[0].standings[1].points,1);
  assert.equal(view(p)[0].standings[1].played,1);
});
test("Il centro dimostrativo non viene duplicato. Nessuna azione staff nella vista pubblica",()=>{
  const {x,c,u,guest,view}=setup();
  seedStudio(c,u,x);assert.equal(view(guest).length,0);
  c.demo=true;seedStudio(c,u,x);seedStudio(c,u,x);
  assert.equal(view(guest).length,3);
  const h={u:guest,c:{...c,studio:view(guest)},today:x.today,time:x.time,esc:String,eur:String,date:String,icon:()=>"",tab:"board",partners:{affilia:"https://example.test/affilia"}};
  const board=renderStudio(h);
  assert.match(board,/Prenota/);assert.match(board,/Iscrivi squadra/);
  assert.doesNotMatch(board,/Crea grafica|Affilia il tuo torneo/);
  const admin=renderStudio({...h,tab:"studio",isStaff:true,c:{...c,studio:view(u)}});
  assert.match(admin,/Crea grafica/);assert.match(admin,/Affilia il tuo torneo/);
});
