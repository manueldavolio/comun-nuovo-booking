import test from "node:test";
import assert from "node:assert/strict";
import {ask,cascade,free,lockers,shift,stage} from "../../app/area/regia-model.mjs";
import {center,context} from "../../lib/centri/hub.mjs";
import {practiceSites} from "../../lib/portale/ops-network.mjs";
import {portfolio} from "../../lib/portale/portfolio.mjs";
import {practiceRequest} from "../../lib/portale/practice.mjs";
import {previewAgenda} from "../../lib/portale/regia.mjs";

const clock=context(new Date("2027-01-08T10:00:00Z")),date=clock.today;
const field={id:"a",name:"Coperto",indoor:true,sports:["Calcetto"],links:["parte"],rate:60,windows:{[date]:[[540,1380]]}};
const game=(id,start,end,props={})=>({id,date,fieldId:field.id,start,end,people:12,...props});

test("Il ritardo sposta solo la sequenza coinvolta, senza modificare l’agenda",()=>{
  const delayed=game("gara",1050,1130,{delay:20,bgt:true});
  const rows=[delayed,game("secondo",1170,1260),game("primo",1110,1170),game("fisso",1280,1340,{bgt:true}),
    game("domani",1110,1170,{date:shift(date,1)}),game("altro",1110,1170,{fieldId:"b"})];
  const before=structuredClone(rows);
  const proposal=cascade(delayed,rows,[field]);
  assert.deepEqual(proposal.moves,{primo:{fieldId:"a",start:1130,end:1190},secondo:{fieldId:"a",start:1190,end:1280}});
  assert.deepEqual(proposal.affected.map(e=>e.id),["primo","secondo"]);
  assert.deepEqual(rows,before);
  assert.equal(cascade({...delayed,delay:0},rows,[field]),null);
});

test("Una gara fissa, una chiusura o un campo collegato bloccano anche gli spostamenti precedenti",()=>{
  const delayed=game("ritardo",1050,1130,{delay:20}),rows=[delayed,game("primo",1110,1170)];
  for(const fixed of [{bgt:true},{block:true},{fieldId:"parte"}]){
    assert.equal(cascade(delayed,[...rows,game("fisso",1170,1230,fixed)],[field]),null);
  }
  for(const windows of [{},{[date]:[[540,1180]]},{[date]:[[540,1150],[1160,1380]]}]){
    assert.equal(cascade(delayed,rows,[{...field,windows}]),null);
  }
});

test("Spogliatoi, 20 minuti prima e dopo l’attività con un intervallo di pulizia aggiuntivo",()=>{
  const pair=start=>[game("a",1080,1140),game("b",start,start+60)];
  const config={fixed:{a:"s1",b:"s1"},clean:10};
  const conflict=lockers(pair(1189),config);
  assert.deepEqual(conflict.events.map(e=>[e.roomStart,e.roomEnd]),[[1060,1160],[1169,1269]]);
  assert.ok(conflict.events.every(e=>/pulizia/i.test(e.roomIssue)));
  assert.ok(lockers(pair(1190),config).events.every(e=>!e.roomIssue));
  const automatic=lockers(pair(1189),{clean:10});
  assert.notEqual(automatic.events[0].room,automatic.events[1].room);
  assert.ok(automatic.events.every(e=>!e.roomIssue));
});

test("Le assegnazioni rispettano le capienze anche dopo una modifica manuale",()=>{
  const group=game("gruppo",1100,1160,{people:18});
  const automatic=lockers([group]);
  const assigned=automatic.rooms.find(r=>r.id===automatic.events[0].room);
  assert.ok(assigned.capacity>=group.people);
  const manual=lockers([group],{fixed:{gruppo:"s1"},caps:[12,16,20,10]});
  assert.match(manual.events[0].roomIssue,/capienza/i);
  const crowded=lockers([group],{people:{gruppo:100}});
  assert.ok(crowded.events[0].roomIssue);
  assert.equal(group.people,18);
});

test("Disponibilità riferita al giorno, al campo e alle parti collegate, con estremi adiacenti ammessi",()=>{
  const busy=[game("occupato",1080,1140),game("collegato",1200,1260,{fieldId:"parte"}),
    game("altro",1140,1200,{fieldId:"b"}),game("domani",1140,1200,{date:shift(date,1)})];
  assert.ok(free(field,date,1140,1200,busy));
  for(const [a,b] of [[1139,1200],[1140,1201],[520,550],[1360,1400],[1140,1140]]){
    assert.equal(free(field,date,a,b,busy),false);
  }
  assert.equal(free(field,shift(date,1),1140,1200,[]),false);
});

test("L’assistente trova i martedì da febbraio a maggio 2027 e propone solo le date libere",()=>{
  const dates=["02-02","02-09","02-16","02-23","03-02","03-09","03-16","03-23","03-30","04-06","04-13","04-20","04-27",
    "05-04","05-11","05-18","05-25"].map(d=>"2027-"+d);
  const windows=Object.fromEntries(dates.filter(d=>d!==dates[1]).map(d=>[d,[[540,1380]]]));
  const busy=[game("prima",1140,1200,{date:dates[0]}),game("dopo",1320,1380,{date:dates[0]}),
    game("diviso",1230,1260,{date:dates[2],fieldId:"parte"}),game("fisso",1200,1320,{date:dates[3],bgt:true}),
    game("chiuso",1250,1320,{date:dates[4],block:true})];
  const data={date,fields:[{...field,windows}],busy};
  const result=ask("Squadra CSI tutti i martedì dalle 20 alle 22 da febbraio a maggio",data);
  assert.deepEqual(result.choices.map(e=>e.date),[dates[0],...dates.slice(5)]);
  assert.match(result.message,/13 date libere su 17/);
  assert.deepEqual(ask("Martedì da febbraio a maggio 2027, dalle 20 alle 22 per CSI",data).choices,result.choices);
  assert.ok(result.choices.every(e=>e.fieldId===field.id&&e.start===1200&&e.end===1320&&e.price===120&&e.title==="Squadra CSI"));
  assert.equal(ask("Martedì dalle 22 alle 20",data).choices,undefined);
});

test("L’assistente confronta gli importi pagati con i sette giorni precedenti ed esclude i blocchi",()=>{
  const week=[{paid:25,price:80},{paid:17.5,price:90},{block:true,paid:50}];
  const read=prevPaid=>ask("Confronta gli incassi",{date,fields:[field],week,prevPaid}).message;
  assert.match(read(35),/42,5.*35.*\+7,5/);
  assert.match(read(50),/42,5.*50.*-7,5/);
});

const admin={id:"admin-di-prova",role:"admin"},claims={aal:"aal2",session_id:"sessione-di-prova"};
const input={type:"portfolio",practice:true,regia:true,days:7,date};
function venue(id=practiceSites[0]){
  const c=center(admin,{name:"Centro "+id.at(-1),city:"Prova"},clock);
  const court={id:"a",name:"Coperto",active:true,indoor:true,sports:["Calcetto"],rates:{Calcetto:6000},access:"codice-riservato"};
  const row={resourceId:"a",date,start:"18:00",end:"19:00",sport:"Calcetto",name:"Cliente riservato",phone:"0001112233",
    email:"persona@example.invalid",note:"Appunto riservato",userId:"utente-riservato",total:6000,paid:2500,status:"confirmed"};
  const entry=(id,change)=>({...row,id,...change});
  return {...c,id,listed:false,demo:true,application:{status:"practice"},members:[],operators:[],publicMinutes:[60],
    resources:[court,{...court,id:"privato",public:false},{...court,id:"disattivo",active:false}],
    closures:[{from:shift(date,3),until:shift(date,3),reason:"Motivo riservato"}],
    bookings:[entry("attuale"),entry("precedente",{date:shift(date,-7)}),entry("remota",{date:shift(date,-8)}),
      entry("chiusa",{date:shift(date,3)}),entry("successiva",{date:shift(date,7)}),entry("sospesa",{paused:true}),entry("ritirata",{status:"cancelled"}),
      entry("privata",{resourceId:"privato"}),entry("inattiva",{resourceId:"disattivo"})]};
}
const memory=sites=>({
  all:async()=>sites,
  load:async id=>({id,data:sites.find(c=>c.id===id),revision:1}),
  save:async()=>assert.fail("Una richiesta di regia non deve scrivere sul centro")
});
const read=(store,params=input,account=admin,session=claims)=>practiceRequest(store,account,"directory",params,session,clock);

test("L’API rifiuta ruoli non amministrativi e sessioni prive di AAL2 prima di leggere le sedi",async()=>{
  const denied={all:async()=>assert.fail("Archivio consultato senza autorizzazione")};
  for(const [user,session] of [[{...admin,role:"manager"},claims],[{...admin,role:"operator"},claims],
    [{...admin,desk:true},claims],[admin,{...claims,aal:"aal1"}],[admin,{aal:"aal2"}],[null,claims]]){
    const res=await read(denied,input,user,session);
    assert.equal(res.status,403);
    assert.doesNotMatch(await res.text(),/regia|fields|entries/);
  }
});

test("Solo le tre sedi di pratica non pubblicate espongono la regia su richiesta esplicita di sette giorni",async()=>{
  const copies=practiceSites.map(venue),before=structuredClone(copies);
  const live={...venue(),id:"comun-nuovo",listed:true,demo:false,application:{status:"approved"}};
  const store=memory([...copies,live]);
  const response=await read(store);
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  const {sites}=await response.json();
  assert.deepEqual(sites.map(s=>s.id),practiceSites);
  assert.ok(sites.every(s=>s.regia&&!s.published));
  assert.deepEqual(sites.map(s=>s.regia.scene),["swap","delay","rooms"]);
  for(const options of [{regia:false},{days:1},{days:30}]){
    const result=await read(store,{...input,...options});
    assert.equal(result.status,200);
    assert.ok((await result.json()).sites.every(s=>!("regia" in s)));
  }
  const prod=await portfolio(store,admin,input,clock);
  assert.equal(prod.status,200);
  const normal=(await prod.json()).sites;
  assert.deepEqual(normal.map(s=>s.id),[live.id]);
  assert.ok(!("regia" in normal[0]));
  for(const change of [{listed:true},{application:{status:"approved"}},{id:live.id}]){
    assert.equal(previewAgenda({...copies[0],...change},date),null);
  }
  assert.deepEqual(copies,before);
});

test("Dalla pratica arrivano solo gli orari utili, senza contatti, credenziali o testi liberi",async()=>{
  const resp=await read(memory([venue()]));
  const site=(await resp.json()).sites[0],reg=site.regia;
  assert.doesNotMatch(JSON.stringify(site),/riservato|@|0001112233|phone|note|userId|access|email/i);
  assert.deepEqual(reg.fields.map(f=>f.id),["a"]);
  assert.equal(reg.fields[0].rate,60);
  assert.equal(reg.fields[0].windows[shift(date,3)],undefined);
  assert.deepEqual(reg.entries.map(e=>e.id),["attuale"]);
  assert.equal(reg.entries[0].paid,25);
  assert.equal(reg.prevPaid,25);
  assert.deepEqual(reg.busy,[{fieldId:"a",date:shift(date,7),start:1080,end:1140}]);
  const before=structuredClone(reg),view=stage(reg,date,{},false);
  assert.deepEqual(view.week.map(e=>e.id),["attuale"]);
  assert.equal(free(view.fields[0],shift(date,7),1080,1140,view.busy),false);
  assert.deepEqual(reg,before);
});

test("Sull’agenda di prova la simulazione di un ritardo ricalcola solo la copia",()=>{
  const base={fields:[field],entries:[game("corrente",1080,1140),game("seguente",1140,1200)],busy:[]};
  const state={lateId:"corrente",delay:30};
  const start=stage(base,date,state,false);
  const proposal=cascade(start.events[0],start.events,[field]);
  assert.equal(proposal.affected[0].to,1170);
  const after=stage(base,date,{...state,moves:proposal.moves},false);
  assert.equal(after.events[1].start,1170);
  assert.equal(after.events[1].roomStart,1150);
  assert.equal(after.events[0].adjusted,true);
  assert.equal(base.entries[1].start,1140);
});

test("Il login della direzione mantiene sede e strumento riservato. Nessuna scorciatoia fuori dalla demo",async()=>{
  const {tools}=await import("../../app/area/regia-tabs.mjs");
  const vm=await import("node:vm"),fs=await import("node:fs");
  const source=fs.readFileSync(new URL("../../app/gioca/account.js",import.meta.url),"utf8").replace(/export /g,"");
  for(const [key] of tools){
    const location=new URL("https://tapandplay.it/area?vista=centri&pannello=demo&center="+practiceSites[1]+"#"+key);
    location.replace=x=>{location.href=x};
    const ctx=vm.createContext({location,URL,URLSearchParams});
    vm.runInContext(source,ctx);
    ctx.loginPage();
    ctx.enter(admin);
    assert.equal(location.hash,"#"+key);
    assert.equal(location.searchParams.get("center"),practiceSites[1]);
    location.search="?vista=centri&pannello=rete";
    ctx.loginPage();
    assert.equal(location.hash,"");
  }
});
