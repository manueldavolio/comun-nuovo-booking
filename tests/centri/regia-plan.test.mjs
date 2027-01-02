import {test} from "node:test";
import assert from "node:assert/strict";
import {allocate,booking,capacitySunday,dates,exchange,exchangeChoices,forecast,sampleRequests,season,nextDay} from "../../app/area/regia-plan.mjs";

const date="2027-01-02",days=dates(date),sunday=days[1];
const windows=Object.fromEntries(days.map(day=>[day,[[540,1380]]]));
const a={id:"a",rate:60,indoor:true,sports:["Calcetto"],windows};
const b={...a,id:"b",rate:50,indoor:false};
const sample=sampleRequests([a],date);
const flex={id:"flex",title:"Aurora",fieldId:"a",date,start:1260,end:1320,price:60,flex:true,sport:"Calcetto"};
const first=sample[1];
const event=(f,start,end,props={})=>({...flex,id:"booking",fieldId:f.id,start,end,flex:false,...props});

test("abbonamenti, priorità diverse sulla stessa giornata e importi in centesimi",()=>{
  const {revenue,teams,compact,energy}=allocate(sample,[a],[],date,1200);
  assert.deepEqual([revenue.teams,revenue.revenue],[2,210]);
  assert.deepEqual([teams.teams,teams.revenue,teams.gap,teams.energy],[3,186,30,45]);
  assert.equal(teams.excluded[0].conflict,true);
  assert.equal(compact.gap,0);
  assert.equal(energy.energy,40.5);
  assert.equal(energy.lines.at(-1).start,1200);
  assert.equal(sample.at(-1).start,1230);
  const decimal={...first,price:"25.48"};
  assert.equal(allocate([decimal],[a],[],date).revenue.revenue,25.48);
  const extra=booking({...decimal,end:1140},"p-test");
  assert.equal(extra.paid,0);
  assert.equal(extra.price,25.48);
});

test("il piano protegge data, orari passati, sport, finestre e turni occupati",()=>{
  const request={...first,date};
  for(const rows of [[],[first,first],Array.from({length:7},(_,id)=>({...first,id})),
    ...[{date:"2027-01-09"},{start:-1},{start:1430},{name:"  "},{price:""},{price:Infinity},
      {price:5001},{sport:"Basket"},{fieldId:"altro"},{duration:10},{flex:180}].map(edit=>[{...request,...edit}])]){
    assert.equal(allocate(rows,[a],[],date),null);
  }
  assert.equal(allocate([request],[a],[],date,1081).teams.teams,0);
  assert.equal(allocate([request],[{...a,windows:{}}],[],date).teams.teams,0);
  const closed={...a,windows:{[date]:[[540,1090],[1110,1340]]}};
  assert.equal(allocate([request],[closed],[],date).teams.teams,0);
  const busy=[event(a,1070,1081,{block:true})];
  assert.equal(allocate([request],[a],busy,date).teams.excluded[0].conflict,false);
  assert.equal(allocate([request],[a],[event(a,1020,1080,{bgt:true})],date).teams.teams,1);
});

test("due campi indipendenti, nessuna duplicazione e rispetto dei campi condivisi",()=>{
  const other={...first,id:70,name:"Oratorio",fieldId:""};
  const both=allocate([first,other],[a,b],[],date);
  assert.equal(both.teams.teams,2);
  assert.deepEqual(new Set(both.teams.lines.map(r=>r.fieldId)),new Set(["a","b"]));
  assert.equal(allocate([other],[a,b],[],date).energy.lines[0].fieldId,"b");
  const linked={...b,links:["a"]};
  assert.equal(allocate([first,other],[a,linked],[],date).teams.teams,1);
  assert.equal(allocate([first,{...other,flex:60}],[linked,a],[],date).teams.teams,2);
  const busy=[event(b,first.start,first.start+60,{date:first.date})];
  assert.equal(allocate([first],[a,linked],busy,date).teams.teams,0);
});

test("scambio consensuale solo dopo due conferme, un solo turno extra",()=>{
  const choices=exchangeChoices([a],[flex],date,1110);
  assert.deepEqual(choices.map(q=>q.start),[1200,1320]);
  const proposal={name:"Stella",price:"42.50",key:choices[0].key,first:true,second:true};
  const apply=(patch={},events=[flex])=>exchange({...proposal,...patch},[a],events,date,1110);
  for(const patch of [{first:false},{second:false},{price:""},{price:-1},{price:5001},{name:" aURORA "},{name:""}]){
    assert.equal(apply(patch),null);
  }
  const done=apply();
  assert.equal(done.id,flex.id);
  assert.deepEqual(done.move,{start:1200,end:1260,fieldId:"a"});
  assert.deepEqual([done.extra.start,done.extra.end,done.extra.price],[1260,1320,42.5]);
  assert.equal(apply({},[{...flex,...done.move},done.extra]),null);
  assert.equal(apply({},[flex,{...done.extra,start:600,end:660}]),null);
  assert.equal(flex.start,1260);
});

test("ricontrolla alla conferma e protegge BGT, chiusure, campi collegati e orari scaduti",()=>{
  const key=exchangeChoices([a],[flex],date)[0].key;
  const proposal={key,name:"Stella",price:60,first:true,second:true};
  for(const events of [[flex,event(a,1250,1260,{block:true})],[flex,event(a,1280,1300)],
    ...[{bgt:true},{block:true},{flex:false},{price:65},{sport:"Basket"},{date:sunday}].map(edit=>[{...flex,...edit}])]){
    assert.equal(exchange(proposal,[a],events,date,1080),null);
  }
  assert.equal(exchange(proposal,[a],[flex],date,1201),null);
  assert.equal(exchange(proposal,[{...a,windows:{[date]:[[1260,1380]]}}],[flex],date,1080),null);
  assert.equal(exchange(proposal,[a,{...b,links:["a"]}],[flex,event(b,1200,1260)],date,1080),null);
});

test("domenica, turni interi liberi, mai in passato o su campi condivisi già conteggiati",()=>{
  const hours={[sunday]:[[540,690],[720,900]]};
  const fields=[{...a,windows:hours},{...b,windows:hours,links:["a"]}];
  const week=[event(a,600,660,{date:sunday,block:true}),event(a,810,870,{date:sunday})];
  assert.deepEqual(capacitySunday(fields,week,date).map(x=>x.hours),[2,0]);
  assert.equal(capacitySunday(fields,week,sunday,725)[0].hours,1);
  const plan=forecast(fields,week,date,{sunday:99,trialLead:0});
  assert.equal(plan.extra,2);
  assert.equal(plan.expected,180);
  assert.equal(plan.afterKwh,33);
});

test("simulatore, domanda e tariffa sulle sole frazioni serali con BGT invariato",()=>{
  const rows=[event(a,1050,1110),event(a,1110,1170,{bgt:true}),event(b,1170,1230,{price:50}),
    event(a,1250,1340,{block:true,price:1000})];
  const result=forecast([a,b],rows,date,{delta:10,loss:50,staff:10,unit:1,fixed:5,lead:30,trialLead:0});
  assert.equal(result.daily.length,7);
  assert.deepEqual([result.sales,result.hours,result.kwh,result.base],[170,3,31.5,103.5]);
  assert.equal(result.nightHours,1.5);
  assert.equal(result.expected,137.5);
  assert.equal(result.afterHours,2.25);
  assert.equal(result.afterKwh,27);
  assert.equal(result.projected,83);
  assert.equal(result.change,-20.5);
  assert.equal(result.estimatedExpenses,54.5);
  assert.deepEqual(result.covers.map(x=>x.net),[5040]);
  assert.equal(forecast([b],[],date,{staff:500}).covers[0].years,null);
});

test("stagione ripetuta, esclude l’assistente, altri turni e chiusure, conserva le adiacenze",()=>{
  const schedule=Object.fromEntries(Array.from({length:365},(_,i)=>[nextDay(date,i),[[540,1380]]]));
  const fields=[{...a,windows:schedule},{...b,links:["a"],windows:schedule}];
  const {lines}=allocate([first],fields,[],date).teams;
  const occupied=[
    event(a,1080,1140,{id:"ask-1",date:nextDay(first.date,7)}),
    event(b,1110,1170,{block:true,date:nextDay(first.date,14)}),
    event(a,1020,1080,{date:nextDay(first.date,28)})
  ];
  schedule[nextDay(first.date,21)]=[];
  const result=season(lines,52,fields,occupied,date,1190);
  assert.equal(result.accepted.length,49);
  assert.equal(new Set(result.accepted.map(r=>r.id)).size,49);
  assert.equal(result.total,49*60);
  assert.deepEqual(result.exceptions.map(r=>r.reason),["campo occupato","campo occupato","fuori orario o chiuso"]);
  assert.equal(occupied.length,3);
  assert.equal(season(lines,52,fields,[...occupied,...result.accepted],date).accepted.length,0);
});
