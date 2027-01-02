import test from "node:test";
import assert from "node:assert/strict";
import {actionAt,clockTime,displayEvents,eventStatus,isFootball,mainEvent,tour,validClip,validScore} from "../../app/area/regia-screen.mjs";

const fields=[{id:"f",name:"Campo 1"},{id:"g",name:"Campo 2"}];
const rooms=[{id:"a",name:"Spogliatoio A"},{id:"b",name:"Spogliatoio B"}];
const game={id:"match",fieldId:"f",room:"a",title:"Aurora - Stella",price:50,phone:"privato",sport:"Calcio a 7",start:1100,end:1160,bgt:true};
const booking={...game,id:"other",fieldId:"g",start:1090,bgt:false,title:"Utente privato"};
const schedule={fields,rooms,events:[game,booking,{...game,id:"closed",block:true},{...game,id:"elsewhere",fieldId:"x"},{...game,id:"error",end:1080}]};

test("TV e Replay espongono solo lo sport per le prenotazioni private",()=>{
  const data=displayEvents(schedule);
  assert.deepEqual(data.map(x=>x.id),["other","match"]);
  assert.doesNotMatch(JSON.stringify(data),/privato|Aurora|Stella|price|phone/i);
  assert.equal(data[1].room,"Spogliatoio A");
  const [unconfirmed,shared]=displayEvents({...schedule,events:[{...game,roomIssue:"Conflitto"},{...game,id:"other",roomIds:["a","b"]}]});
  assert.equal(unconfirmed.room,"");
  assert.equal(shared.room,"Spogliatoio A · Spogliatoio B");
  const demo=displayEvents({...schedule,guided:true});
  assert.deepEqual(demo[1].teams,["Aurora","Stella"]);
  assert.equal(demo[0].title,booking.sport);
  assert.doesNotMatch(JSON.stringify(demo),/privato|price|phone/i);
});

test("Tabellone segue orario e campo, con precedenza alle gare BGT in corso",()=>{
  const data=displayEvents(schedule);
  assert.equal(mainEvent(data,1040).id,"other");
  assert.equal(mainEvent(data,1100).id,"match");
  assert.equal(mainEvent(data,1110,"g").id,"other");
  assert.equal(mainEvent([],1110),undefined);
  assert.deepEqual([1099,1100,1159,1160].map(t=>eventStatus(game,t)),["In programma","In corso","In corso","Conclusa"]);
  assert.equal(clockTime(1100),"18:20");
  assert.equal(isFootball(game),true);
  assert.equal(isFootball({sport:"Basket",bgt:false}),false);
});

test("Validazione risultati e tagli della clip",()=>{
  assert.equal(validScore("0","99"),true);
  for(const n of ["",1.5,-1,100,null,NaN])assert.equal(validScore(n,1),false);
  assert.equal(validClip(2,2.5,4),true);
  assert.equal(validClip(1,61,61),true);
  for(const args of [[-1,4,8],[0,9,8],[0,0.2,9],[0,61,61],[NaN,4,8],[2,1,6]])assert.equal(validClip(...args),false);
});

test("Replay tattico a 5 e a 7, due gol e una parata",()=>{
  assert.deepEqual(tour.map(m=>actionAt(m.to-.5).finish),["GOL","PARATA","GOL"]);
  for(const seven of [false,true])for(let t=0;t<=27;t+=.25){
    const {teams,ball}=actionAt(t,seven);
    assert.deepEqual(teams.map(team=>team.length),seven?[7,7]:[5,5]);
    for(const [x,y] of [ball,...teams.flat()])assert.ok(x>=-2&&x<=102&&y>=0&&y<=50);
  }
});
