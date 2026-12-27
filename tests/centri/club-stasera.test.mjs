import test from "node:test";
import assert from "node:assert/strict";
import {staseraAction as act,staseraView as view,staseraPlayers,staseraSeed,staseraPush} from "../../lib/portale/club-stasera.mjs";
import {eraseClub} from "../../lib/portale/club-privacy.mjs";

function setup(){
  let seq=0;
  const clock={today:"2026-12-25",time:"17:00",now:"2026-12-25T16:00:00.000Z"};
  const people=Array.from({length:16},(_,i)=>({id:"profile"+i,uid:"tp-account"+i,alias:"Alias "+i,city:"Bergamo"}));
  const game={id:"private-booking",date:clock.today,userId:people[1].uid,resourceId:"pal",sport:"Calcetto",name:"Privato",phone:"privato",
    start:"20:00",end:"21:00",status:"confirmed",total:6000};
  const main={id:"comun-nuovo",name:"Centro",city:"Comun Nuovo",lat:45.62,lng:9.66,
    bookings:[game],waitlist:[],settings:{discounts:[]},points:{},resources:[
      {id:"pal",name:"Palazzetto",active:true,sports:["Calcetto","Tennis"],rates:{Calcetto:6000,Tennis:2000}},
      {id:"private",name:"Segreto",active:true,public:false,sports:["Yoga"],rates:{Yoga:5000}}]};
  const other={...structuredClone(main),lat:45.70,id:"other",name:"Nord",bookings:[]};
  const db={people,stasera:{}},notes=[];
  const centers=[main,other];
  const as=i=>({me:people[i],account:{id:people[i].uid},centers,db,clock,id:()=>"e"+(++seq),notify:(p,t)=>notes.push([p,t])});
  const search=(i,args={})=>act(as(i),{type:"stasera.search",sport:"Calcetto",role:"Portiere",level:"Intermedio",centerId:main.id,
    radius:0,minutes:60,size:10,group:false,alerts:true,push:true,start:"18:00",end:"22:00",...args});
  const sos=(args={})=>act(as(1),{type:"stasera.open",centerId:main.id,bookingId:game.id,role:"Portiere",level:"Intermedio",free:true,...args});
  return {as,search,sos,game,main,other,clock,notes,db,centers,people};
}

test("Stasera · adesione esplicita, orari validi e campi pubblici",()=>{
  const {as,search,game}=setup();
  const visitor={...as(0),me:null};
  assert.deepEqual(view(visitor),{});
  assert.throws(()=>act(visitor,{type:"stasera.open"}));
  assert.throws(()=>search(0,{alerts:false,group:false}));
  assert.throws(()=>search(0,{start:"20:30",end:"20:00"}));
  assert.throws(()=>search(0,{sport:"Yoga"}));
  assert.throws(()=>search(0,{role:"ignoto"}));
  assert.throws(()=>search(0,{radius:200}));
  assert.throws(()=>search(0,{size:31}));
  assert.throws(()=>act(as(0),{type:"stasera.open",centerId:"comun-nuovo",bookingId:game.id,role:"Portiere",level:"Intermedio",host:as(1).me.id}));
  assert.doesNotMatch(JSON.stringify(view(as(0))),/privato|privat|account|Segreto|Yoga|profile|Alias/i);
});

test("SOS · ruolo, raggio e impegni. Un unico posto e nessun dato della prenotazione",()=>{
  const {as,search,sos,main,other,centers,notes,people,game,db}=setup();
  other.bookings.push({...game,id:"other-booking",userId:people[7].uid});
  const before=structuredClone(centers);
  search(0);
  search(2,{role:"Giocatore"});
  search(3,{level:"Principiante"});
  search(4,{centerId:other.id,radius:5});
  search(5,{centerId:other.id,radius:10});
  search(6,{end:"20:00"});
  search(7);
  sos();
  assert.throws(()=>sos());
  assert.deepEqual(notes.map(n=>n[0]),[people[0].id,people[5].id]);
  const offer=view(as(0)).calls[0];
  assert.ok(offer.free);
  assert.doesNotMatch(JSON.stringify(offer),/private-booking|Privato|profile|account|phone|6000/);
  const push=staseraPush({db,clock:as(0).clock,centers},people[0].uid);
  assert.deepEqual(push,[{id:"stasera-"+offer.id,at:as(0).clock.now,category:"games",tab:"club",centerId:main.id}]);
  for(const i of [1,2,3,4,6,7])assert.deepEqual(staseraPush(as(i),people[i].uid),[]);
  const join=i=>act(as(i),{type:"stasera.join",id:offer.id});
  for(const i of [1,2,3,4,6,7])assert.throws(()=>join(i));
  join(0);
  assert.equal(view(as(1)).calls[0].guest,people[0].alias);
  assert.equal(view(as(0)).calls[0].organizer,people[1].alias);
  assert.throws(()=>join(5));
  assert.deepEqual(staseraPlayers(as(1),main.id,game.id),[people[1].id,people[0].id]);
  assert.deepEqual(staseraPush(as(5),people[5].uid),[]);
  assert.throws(()=>act(as(5),{type:"stasera.close",id:offer.id}));
  act(as(0),{type:"stasera.leave",id:offer.id});
  assert.throws(()=>join(0));
  join(5);
  act(as(1),{type:"stasera.close",id:offer.id});
  assert.deepEqual(view(as(5)).calls,[]);
  assert.deepEqual(centers,before);
});

test("SOS · ricerca attivata dopo l'invito, rifiuto, revoca e cambio in agenda",()=>{
  const {as,search,sos,notes,game,people,main,clock}=setup();
  sos();
  assert.equal(notes.length,0);
  search(0);search(0);
  assert.equal(notes.length,1);
  const {id}=view(as(0)).calls[0];
  act(as(0),{type:"stasera.dismiss",id});
  search(0);
  assert.deepEqual(view(as(0)).calls,[]);
  assert.equal(notes.length,1);
  search(2);
  act(as(2),{type:"stasera.stop"});
  assert.deepEqual(staseraPush(as(2),people[2].uid),[]);
  search(3);
  main.games=[{bookingId:game.id,players:[]}];
  assert.throws(()=>act(as(3),{type:"stasera.join",id}));
  main.games=[];
  game.status="cancelled";
  assert.deepEqual(view(as(3)).calls,[]);
  assert.throws(()=>act(as(3),{type:"stasera.join",id}));
  game.status="confirmed";
  game.start="20:30";
  assert.throws(()=>act(as(3),{type:"stasera.join",id}));
  game.start="20:00";
  clock.time="20:00";
  assert.throws(()=>act(as(3),{type:"stasera.join",id}));
});

test("Stasera · gruppo compatibile, volontario e disponibilità del campo controllata fino alla conferma",()=>{
  const {as,search,centers,main,game,notes,people}=setup();
  const tennis=(i,args)=>search(i,{sport:"Tennis",role:"Giocatore",size:2,group:true,alerts:false,...args});
  main.settings.discounts=[{resourceId:"pal",start:"19:00",end:"20:00",hours:3,price:1600}];
  main.waitlist.push({date:game.date,resourceId:"pal",start:"18:00",end:"19:00",status:"offered",expiresAt:"2026-12-25T16:15:00Z"});
  const before=structuredClone(centers);
  tennis(0);tennis(1);
  assert.equal(view(as(0)).best.needsCaptain,true);
  tennis(2,{level:"Avanzato",captain:true});
  assert.equal(view(as(2)).best.count,1);
  tennis(3,{captain:true});
  assert.equal(notes.length,2);
  const g=view(as(3)).group;
  assert.equal(g.start,"19:00");
  assert.equal(g.total,1600);
  assert.match(g.href,/vista=book.*campo=pal.*sport=Tennis.*center=comun-nuovo/);
  assert.equal(g.lead,true);
  assert.equal(view(as(0)).group.href,undefined);
  assert.equal(view(as(1)).group,undefined);
  assert.deepEqual(centers,before);
  assert.equal(staseraPush(as(3),people[3].uid).length,1);
  act(as(3),{type:"stasera.silence"});
  assert.equal(staseraPush(as(3),people[3].uid).length,0);
  assert.equal(view(as(3)).group.id,g.id);
  const b={...game,userId:people[9].uid,id:"tennis",sport:"Tennis",start:g.start,end:g.end};
  main.bookings.push(b);
  assert.ok(view(as(0)).group.unavailable);
  assert.equal(view(as(3)).group.href,undefined);
  b.userId=people[3].uid;
  assert.ok(view(as(0)).group.confirmed);
  assert.equal(view(as(3)).group.href,undefined);
  assert.deepEqual(new Set(staseraPlayers(as(3),main.id,b.id)),new Set([people[3].id,people[0].id]));
  act(as(0),{type:"stasera.stop"});
  assert.equal(view(as(0)).preferences,undefined);
  assert.deepEqual(staseraPlayers(as(3),main.id,b.id),[people[3].id]);
});
test("SOS · riapertura con id nuovo, rifiuti rispettati e un solo avviso per persona e prenotazione",()=>{
  const {as,search,sos,game,centers,notes,people}=setup();
  const before=structuredClone(centers);
  search(0);search(2);sos();
  const first=view(as(0)).calls[0].id;
  assert.equal(view(as(1)).mine.length,0);
  act(as(2),{type:"stasera.dismiss",id:first});
  act(as(1),{type:"stasera.close",id:first});
  assert.equal(view(as(1)).mine[0].bookingId,game.id);
  assert.deepEqual(staseraPush(as(0),people[0].uid),[]);
  search(3);sos({free:false});
  const next=view(as(0)).calls[0];
  assert.notEqual(next.id,first);
  assert.equal(next.free,false);
  assert.equal(view(as(1)).mine.length,0);
  assert.deepEqual(view(as(2)).calls,[]);
  assert.throws(()=>sos());
  assert.throws(()=>act(as(0),{type:"stasera.join",id:first}));
  assert.throws(()=>act(as(2),{type:"stasera.join",id:next.id}));
  search(0);
  assert.deepEqual(notes.map(n=>n[0]),[people[0].id,people[2].id,people[3].id]);
  assert.deepEqual(staseraPush(as(0),people[0].uid),[]);
  assert.equal(staseraPush(as(3),people[3].uid).length,1);
  act(as(0),{type:"stasera.join",id:next.id});
  act(as(1),{type:"stasera.close",id:next.id});
  assert.equal(view(as(1)).mine[0].bookingId,game.id);
  assert.deepEqual(centers,before);
});

test("Stasera · il ritiro del profilo scioglie il gruppo prima della prenotazione, senza link o push residui",()=>{
  for(const leaving of [0,2]){
    const {as,search,people,centers,notes,db}=setup(),before=structuredClone(centers);
    search(0,{group:true,size:2,captain:true});search(2,{group:true,size:2});
    assert.ok(view(as(0)).group.href);
    eraseClub(as(leaving),{confirm:true});
    const left=leaving===0?2:0;
    assert.equal(view(as(left)).group,undefined);
    assert.equal(db.stasera.groups.length,0);
    assert.deepEqual(staseraPush(as(left),people[left].uid),[]);
    assert.match(notes.at(-1)[1],/gruppo si è sciolto/);
    search(left,{group:true,size:2,captain:true});
    assert.equal(view(as(left)).best.count,1);
    assert.deepEqual(centers,before);
  }
});

test("Stasera · gruppi incompleti precedenti o puliti senza agenda, nessun link o push",()=>{
  for(const legacy of [true,false]){
    const {as,search,people,db}=setup();
    for(const i of [0,2,3])search(i,{group:true,size:3,captain:i===0});
    const group=db.stasera.groups[0];
    if(legacy)delete group.size;
    eraseClub({...as(3),centers:undefined,notify:undefined},{confirm:true});
    for(const i of [0,2]){
      const current=view(as(i)).group;
      assert.equal(current.unavailable,true);
      assert.equal(current.incomplete,true);
      assert.equal(current.href,undefined);
      assert.deepEqual(staseraPush(as(i),people[i].uid),[]);
    }
  }
});

test("Stasera · il ritiro dopo la conferma preserva il campo e gli altri presenti",()=>{
  const {as,search,people,centers,game,main}=setup();
  search(0,{group:true,size:2,captain:true});search(2,{group:true,size:2});
  const g=view(as(0)).group;
  const extra={...game,id:"other",userId:people[0].uid,start:g.start,end:g.end};
  main.bookings.push(extra);
  const before=structuredClone(centers);
  eraseClub(as(2),{confirm:true});
  assert.deepEqual(centers,before);
  assert.ok(view(as(0)).group.confirmed);
  assert.deepEqual(staseraPlayers(as(0),main.id,extra.id),[people[0].id]);
  extra.status="cancelled";
  assert.equal(view(as(0)).group.href,undefined);
  assert.deepEqual(staseraPush(as(0),people[0].uid),[]);
});

test("Stasera · la prova propone un SOS vero nel solo archivio di esempio",()=>{
  const {as,centers}=setup();
  const before=structuredClone(centers);
  staseraSeed(as(0));
  assert.equal(view(as(0)).calls[0].free,true);
  assert.deepEqual(centers,before);
});

test("SOS · più giorni fino a 21 giorni, cambio anno, portiere e quota confermata separatamente",()=>{
  const {as,search,sos,game,centers,notes,people,clock}=setup();
  const last="2027-01-15";
  game.date=last;
  const before=structuredClone(centers);
  const {days,mine}=view(as(1));
  assert.equal(days.length,22);
  assert.equal(days[0],clock.today);
  assert.equal(days.at(-1),last);
  assert.equal(mine[0].total,6000);
  for(const dates of [[],[last,last],["2026-12-24"],["2027-01-16"],["2026-12-32"],[{}],""])assert.throws(()=>search(0,{dates}));
  assert.throws(()=>search(0,{dates:[last],group:true}));
  search(0,{dates:[last,clock.today]});
  search(2,{dates:[clock.today]});
  search(3,{dates:[last],role:"Difensore"});
  search(4,{dates:[last],push:false});
  assert.deepEqual(view(as(0)).preferences.dates,[clock.today,last]);
  for(const shareCents of [-1,0,600.5,6001,"600",NaN])assert.throws(()=>sos({free:false,shareCents}));
  assert.throws(()=>sos({free:true,shareCents:600}));
  sos({free:false,shareCents:600});
  assert.deepEqual(notes.map(n=>n[0]),[people[0].id,people[4].id]);
  assert.match(notes[0][1],/portiere.*15\/01.*20:00.*6,00 €/);
  const offer=view(as(0)).calls[0];
  assert.equal(offer.shareCents,600);
  assert.doesNotMatch(JSON.stringify(offer),/private-booking|Privato|profile|account|phone|6000|Alias/i);
  assert.equal(staseraPush(as(0),people[0].uid).length,1);
  assert.deepEqual(staseraPush(as(4),people[4].uid),[]);
  assert.deepEqual(view(as(2)).calls,[]);
  const join=shareCents=>act(as(0),{type:"stasera.join",id:offer.id,shareCents});
  assert.throws(()=>join());
  assert.throws(()=>join(599));
  join(600);
  assert.equal(view(as(1)).calls[0].guest,people[0].alias);
  assert.throws(()=>act(as(4),{type:"stasera.join",id:offer.id,shareCents:600}));
  assert.deepEqual(centers,before);
});

test("SOS · le preferenze per i prossimi giorni scadono e sono revocabili, con controlli al momento della risposta",()=>{
  const {as,search,sos,game,other,people,clock,db}=setup();
  game.date="2026-12-26";
  game.start="09:00";game.end="10:00";
  const dates=[game.date,"2026-12-27"];
  const opts={dates,start:"09:00",end:"11:00"};
  const push=()=>staseraPush({...as(0),pushPrefs:{games:true,cities:["Comun Nuovo"],since:{games:clock.now}}},people[0].uid);
  assert.throws(()=>search(0,{...opts,dates:[clock.today]}));
  search(0,opts);
  sos({free:false,shareCents:600});
  const id=view(as(0)).calls[0].id;
  assert.equal(push().length,1);
  const join=()=>act(as(0),{type:"stasera.join",id,shareCents:600});
  other.bookings.push({...game,id:"other",userId:people[0].uid});
  assert.deepEqual(push(),[]);
  assert.throws(join);
  other.bookings=[];
  game.total=500;
  assert.throws(join);
  game.total=6000;
  clock.today=game.date;clock.time="08:00";
  assert.equal(view(as(0)).calls[0].id,id);
  act(as(0),{type:"stasera.stop"});
  assert.deepEqual(push(),[]);
  assert.throws(join);
  assert.equal(db.stasera.requests.length,0);
  search(0,opts);
  clock.time="09:00";
  assert.throws(join);
  clock.time="11:00";
  assert.deepEqual(view(as(0)).preferences.dates,["2026-12-27"]);
  game.date="2027-01-17";
  assert.deepEqual(view(as(1)).mine,[]);
});

test("SOS · accesso rapido solo dalle proprie prenotazioni Tap&Play valide",async()=>{
  const {renderMine}=await import("../../public/centri/player.mjs");
  const {as,game,main,clock}=setup();
  const h={tap:true,c:{...main,series:[]},u:as(1).account,today:clock.today,time:clock.time,icon:()=>"",esc:String,date:String,eur:String};
  const link=/area\?vista=club&pannello=stasera&da=sos&center=comun-nuovo&partita=private-booking/;
  assert.match(renderMine(h),link);
  for(const props of [{tap:false},{demo:true},{guest:true},{u:as(0).account},{time:"20:00"}])
    assert.doesNotMatch(renderMine({...h,...props}),link);
  game.date="2027-01-15";
  assert.match(renderMine(h),link);
  game.date="2027-01-16";
  assert.doesNotMatch(renderMine(h),link);
  game.date=clock.today;
  h.c.matches=[{bookingId:game.id}];
  assert.doesNotMatch(renderMine(h),link);
});

test("SOS · cambio prima dell’invio, centri coincidenti e doppio consenso alle notifiche sul dispositivo",()=>{
  const {as,search,sos,game,main,other,clock,people}=setup();
  const expected=view(as(1)).mine[0];
  const request={free:false,shareCents:600,expected};
  game.start="20:30";
  assert.throws(()=>sos(request),/partita è cambiata/);
  game.start="20:00";
  assert.throws(()=>sos({...request,shareCents:null}),/quota/);
  other.lat=main.lat;
  other.lng=main.lng;
  search(0);
  search(2,{centerId:other.id,radius:0});
  search(3,{push:false});
  sos(request);
  assert.deepEqual(view(as(2)).calls,[]);
  const push=(id,change={})=>staseraPush({...as(id),pushPrefs:{games:true,cities:[main.city],sport:game.sport,
    since:{games:clock.now},...change}},people[id].uid);
  assert.equal(push(0).length,1);
  assert.deepEqual(push(3),[]);
  for(const p of [{games:false},{cities:["Roma"]},{sport:"Tennis"},{since:{}},{cities:[]}])
    assert.deepEqual(push(0,p),[]);
  act(as(0),{type:"stasera.silence"});
  assert.deepEqual(push(0),[]);
  assert.deepEqual(view(as(0)).calls,[]);
});

test("SOS · aggiungere un giorno conserva gli avvisi in coda, revoca e nuova adesione non recuperano inviti passati",()=>{
  const {as,search,sos,game,people,clock}=setup();
  game.date="2026-12-26";
  const dates=[game.date];
  const push=()=>staseraPush(as(0),people[0].uid);
  search(0,{dates});
  sos();
  const queued=push();
  assert.equal(queued.length,1);
  clock.now="2026-12-25T16:01:00Z";
  search(0,{dates:[...dates,"2026-12-27"]});
  assert.deepEqual(push(),queued);
  search(0,{dates,push:false});
  assert.deepEqual(push(),[]);
  clock.now="2026-12-25T16:02:00Z";
  search(0,{dates});
  assert.deepEqual(push(),[]);
  assert.equal(view(as(0)).calls.length,1);
});
