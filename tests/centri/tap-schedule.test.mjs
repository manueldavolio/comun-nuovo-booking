import test from "node:test";
import assert from "node:assert/strict";
import {actor,center,context,execute,view} from "../../lib/centri/hub.mjs";
import {bookAction,onlineSlot,quote,slots} from "../../lib/centri/book.mjs";
import {search,validSearch} from "../../lib/centri/search.mjs";
import {dayWindows,normalizeSchedule,scheduled} from "../../public/centri/schedule.mjs";
import * as client from "../../public/centri/quotes.mjs";

const owner={id:"o",name:"Titolare",role:"owner"};
const manager={id:"m",name:"Responsabile",role:"manager"};
const staff={id:"s",name:"Banco",role:"staff"};
const player={id:"p",name:"Giocatore",role:"player"};
const monday="2027-01-04",sunday="2027-01-10";
const early={start:"07:30",end:"09:00"},late={start:"22:00",end:"24:00"};
const slot={resourceId:"pal",sport:"Calcetto",date:monday,start:"07:30",end:"08:30",phone:"0001112222"};
const week=()=>[[{...early},{...late}],[],[],[],[],[],[{start:"00:00",end:"01:00"}]];
const fixture=(schedule)=>{
  const ctx=context(new Date("2027-01-03T08:30:00Z"));
  const c=center(owner,{name:"Centro di prova",city:"Bergamo",schedule},ctx);
  c.members.push(manager,staff);
  c.listed=true;
  c.resources=[{id:"pal",name:"Pala",active:true,indoor:true,sports:["Calcetto"],rates:{Calcetto:6000}}];
  const run=(auth,type,fields={})=>execute(c,auth,{...fields,type},ctx);
  return {c,ctx,run};
};

test("Settimana da lunedì a domenica, chiusura ricorrente, fasce e vincoli d'importazione",()=>{
  const legacy=normalizeSchedule();
  assert.equal(legacy.length,7);
  assert.ok(legacy.every(d=>d[0].start==="09:00"&&d[0].end==="23:00"));
  legacy[0][0].start="07:00";
  assert.equal(legacy[1][0].start,"09:00");
  assert.equal(dayWindows({},monday)[0].start,"09:00");
  const raw=week();
  raw[0].reverse();
  const c={schedule:normalizeSchedule(raw)};
  assert.deepEqual(dayWindows(c,monday),[early,late]);
  assert.deepEqual(dayWindows(c,"2027-01-05"),[]);
  assert.deepEqual(dayWindows(c,sunday),week()[6]);
  assert.deepEqual(dayWindows(c,"2027-02-29"),[]);
  assert.ok(scheduled(c,monday,"07:37","08:46"));
  assert.ok(scheduled(c,monday,"23:00","24:00"));
  assert.ok(!scheduled(c,monday,"08:30","22:30"));
  assert.ok(!scheduled(c,monday,"07:60","08:00"));
  assert.ok(!scheduled(c,monday,"23:30","00:30"));
  const touching=week();
  touching[0]=[early,{start:"09:00",end:"12:00"}];
  assert.deepEqual(normalizeSchedule(touching)[0],[{start:"07:30",end:"12:00"}]);
  for(const bad of [null,{},[],Array(7),week().slice(1),[...week(),[]],Array(7).fill([]),
    Array(7).fill([{start:"14:00",end:"14:30"}])])assert.throws(()=>normalizeSchedule(bad));
  for(const day of [null,[null],Array(2),[early,late,late],[early,{start:"08:30",end:"11:00"}],
    [{start:"07:15",end:"09:00"}],[{start:"7:30",end:"10:00"}],[{start:"10:00",end:"09:00"}],
    [{start:"12:00",end:"12:00"}],[{start:"23:00",end:"24:30"}]]) {
    assert.throws(()=>normalizeSchedule([day,...week().slice(1)]));
  }
});

test("Il centro imposta gli orari alla creazione, solo titolare e responsabile possono cambiarli",()=>{
  const {c,ctx,run}=fixture();
  assert.equal(c.schedule,undefined);
  assert.deepEqual(view(c,player,ctx).schedule,normalizeSchedule());
  assert.throws(()=>run(player,"book",slot),/09:00/);
  for(const user of [staff,player,{...player,role:"owner"}])assert.throws(()=>run(user,"schedule",{schedule:week()}));
  assert.throws(()=>run(owner,"schedule",{schedule:week(),asPlayer:true}));
  run(owner,"schedule",{schedule:week()});
  assert.match(c.audit[0].action,/Orari/);
  assert.deepEqual(view(c,actor(c,player),ctx).schedule,week());
  for(const schedule of [undefined,null,Array(7).fill([])])assert.throws(()=>run(manager,"schedule",{schedule}));
  assert.deepEqual(c.schedule,week());
  run(manager,"schedule",{schedule:normalizeSchedule()});
  assert.deepEqual(c.schedule,normalizeSchedule());
  assert.deepEqual(fixture(week()).c.schedule,week());
  assert.throws(()=>fixture([]));
});

test("Disponibilità e preventivi identici su browser e server, inclusi mezzanotte, pausa e ultima ora",()=>{
  const {c,ctx,run}=fixture(week());
  assert.deepEqual(Object.keys(client),["quote","slots"]);
  const expected=["07:30","08:00","22:00","22:30","23:00"];
  for(const api of [{slots,quote},client]) {
    assert.deepEqual(api.slots(c,player,slot,ctx),expected);
    assert.deepEqual(api.slots(c,player,{...slot,minutes:90},ctx),["07:30","22:00","22:30"]);
    assert.deepEqual(api.slots(c,player,{...slot,minutes:30},ctx),[]);
    assert.deepEqual(api.slots(c,staff,{...slot,date:"2027-01-05"},ctx),[]);
    assert.deepEqual(api.slots(c,player,{...slot,date:sunday},ctx),["00:00"]);
    assert.equal(api.quote(c,player,{...slot,start:"23:00",end:"24:00"},ctx).total,6000);
    assert.throws(()=>api.quote(c,staff,{...slot,start:"08:30",end:"09:30"},ctx),/orario/);
  }
  for(const user of [player,staff,owner]) {
    for(const times of [{start:"07:35",end:"08:35"},{start:"08:30",end:"09:30"},{date:"2027-01-05"},
      {start:"08:00",end:"08:30"},{start:"23:30",end:"24:30"}])assert.throws(()=>run(user,"book",{...slot,...times}));
  }
  assert.throws(()=>run(staff,"block",{...slot,start:"08:30",end:"09:30",note:"Lavori"}),/orario/);
  assert.throws(()=>run(player,"wait",{...slot,date:"2027-01-05"}),/chiuso/);
  run(staff,"block",{...slot,end:"08:00",note:"Lavori"});
  run(player,"book",{...slot,start:"23:00",end:"24:00"});
  assert.deepEqual(slots(c,player,slot,ctx),["08:00","22:00"]);
});

test("Un nuovo orario mantiene gli impegni precedenti e vincola spostamenti, ripristini e lista d'attesa",()=>{
  const {c,ctx,run}=fixture();
  const old={...slot,start:"12:00",end:"13:00"};
  const {id}=run(staff,"book",old);
  run(player,"wait",old);
  const bookings=structuredClone(c.bookings);
  run(manager,"schedule",{schedule:week()});
  assert.deepEqual(c.bookings,bookings);
  assert.equal(view(c,player,ctx).waitlist.length,0);
  assert.throws(()=>run(staff,"move",{...old,id,start:"10:00",end:"11:00"}),/orario/);
  run(staff,"cancel",{id});
  assert.equal(c.waitlist[0].status,"waiting");
  assert.throws(()=>run(staff,"restore",{id}),/orario/);
  run(owner,"schedule",{schedule:normalizeSchedule()});
  assert.equal(c.waitlist[0].status,"offered");
  run(owner,"schedule",{schedule:week()});
  assert.equal(c.waitlist[0].status,"waiting");
  run(manager,"schedule",{schedule:normalizeSchedule()});
  run(player,"leaveWait",{id:c.waitlist[0].id});
  run(manager,"restore",{id});
  run(manager,"schedule",{schedule:week()});
  run(manager,"move",{...slot,id});
  assert.equal(c.bookings[0].start,"07:30");
  c.bookings[0].start="07:35";
  c.bookings[0].whatsapp=true;
  assert.doesNotThrow(()=>bookAction(c,{role:"system"},{type:"tick"},ctx));
});

test("Chiusure straordinarie e settimanali si combinano senza perdere serie o alterare le altre date",()=>{
  const {c,ctx,run}=fixture(week());
  const {id}=run(manager,"closure.add",{from:monday,until:"2027-01-06",reason:"Manutenzione"});
  assert.deepEqual(dayWindows(c,monday),week()[0]);
  assert.deepEqual(slots(c,player,slot,ctx),[]);
  assert.throws(()=>run(owner,"book",slot),/Centro chiuso/);
  const series={...slot,until:"2027-01-18"};
  const preview=run(manager,"seriesPreview",series);
  assert.deepEqual(preview.rows.map(r=>r.status),["conflict","available","available"]);
  assert.throws(()=>run(manager,"series",series),/Conflitti/);
  run(manager,"closure.remove",{id});
  assert.ok(slots(c,player,slot,ctx).length);
  assert.deepEqual(slots(c,player,{...slot,date:"2027-01-05"},ctx),[]);
  const closed={...series,start:"14:00",end:"15:00"};
  assert.equal(run(player,"seriesPreview",closed).count,0);
  assert.throws(()=>run(manager,"series",{...closed,allowConflicts:true}),/Nessuna data/);
  const created=run(manager,"series",series);
  assert.equal(c.bookings.length,3);
  assert.throws(()=>run(manager,"move",{...slot,id:c.bookings[0].id,date:"2027-01-05",scope:"future"}),/chiuso/);
  run(manager,"pauseSeries",{id:created.id});
  run(owner,"schedule",{schedule:normalizeSchedule()});
  assert.throws(()=>run(manager,"resumeSeries",{id:created.id}),/orario/);
  assert.throws(()=>run(manager,"renewSeries",{id:created.id,until:"2027-02-01"}),/Conflitti/);
  assert.ok(c.bookings.every(b=>b.paused));
});

test("Ricerca e proposte pubbliche rispettano le aperture del singolo centro",async()=>{
  const {c,ctx,run}=fixture(week()),other=fixture().c;
  const store={all:async()=>[c,other],load:async id=>({data:id===c.id?c:other})};
  const request={...slot,start:"23:00",end:"24:00",minutes:60};
  assert.ok(validSearch(request,ctx));
  assert.ok(!validSearch({...request,start:"23:30"},ctx));
  assert.deepEqual((await search(store,player,request,ctx)).map(r=>r.id),[c.id]);
  const offer={...request,category:"offer",title:"Ultima ora",status:"live",price:4500};
  assert.throws(()=>run(manager,"studio.save",{...offer,start:"23:10"}));
  assert.throws(()=>run(manager,"studio.save",{...offer,start:"13:00",end:"14:00"}));
  run(manager,"studio.save",offer);
  assert.ok(onlineSlot(c,offer));
  assert.equal(quote(c,player,request,ctx).total,4500);
  run(manager,"schedule",{schedule:normalizeSchedule()});
  assert.ok(!onlineSlot(c,offer));
  assert.deepEqual(view(c,player,ctx).studio,[]);
  assert.deepEqual(await search(store,player,request,ctx),[]);
});

test("Nella notte del cambio d'ora a Roma non sono disponibili fasce inesistenti",()=>{
  const schedule=week();
  schedule[6]=[{start:"00:00",end:"05:00"}];
  const {c}=fixture(schedule);
  const date="2027-03-28",ctx=context(new Date("2027-03-27T23:15:00Z"));
  assert.deepEqual(slots(c,player,{...slot,date},ctx),["00:30","01:00","03:00","03:30","04:00"]);
  assert.throws(()=>bookAction(c,staff,{...slot,type:"book",date,start:"01:30",end:"03:30"},ctx),/orario/);
});
