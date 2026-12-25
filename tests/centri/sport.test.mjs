import {test} from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {teamAction} from "../../lib/centri/team.mjs";
import {bookAction} from "../../lib/centri/book.mjs";
import {checkCancellation,sportAction,sportView,wasAbsent,wasPresent} from "../../lib/centri/sport.mjs";
import {renderSport} from "../../public/centri/sport.mjs";

const at=iso=>context(new Date(iso+"Z"));
const before=at("2027-01-08T11:00:00"),during=at("2027-01-10T19:30:00"),after=at("2027-01-10T20:00:00");
const owner={id:"direzione",name:"Direzione",role:"owner"};
const manager={id:"responsabile",name:"Responsabile",role:"manager"};
const worker={id:"staff-member",role:"staff"};
const host={id:"private-host",role:"player",name:"Nome prenotante"};
const rival={id:"private-away",role:"player",name:"Avversario"};
const other={id:"other",role:"player"};
const anon={id:"",role:"player"};
const data=(c,u=host,ctx=after)=>sportView(c,u,ctx).sport;
const policy=(c,hours,u=owner)=>sportAction(c,u,{type:"sport.policy",hours},before);
const mark=(c,state,key="booking",u=manager,ctx=after)=>sportAction(c,u,{
  type:"sport.attendance",bookingId:c.bookings[0].id,key,state
},ctx);
const opt=(c,u,visible=true)=>sportAction(c,u,{type:"sport.visibility",visible},after);
function setup(){
  const c=center(owner,{name:"Bergamo Sport",city:"Bergamo"},before);
  c.members.push(manager,worker);
  c.resources.push({id:"r",name:"Tendone",sports:["Calcetto"],rates:{Calcetto:5000},active:true});
  const book=(date="2027-01-10")=>bookAction(c,host,{type:"book",resourceId:"r",date,start:"20:00",end:"21:00",sport:"Calcetto",phone:"+39000000000"},before).id;
  return {c,book};
}
function match(){
  const {c,book}=setup(),bookingId=book();
  const team=(u,action,args,ctx=before)=>teamAction(c,u,{type:"team."+action,...args},ctx);
  const create=(u,name)=>{
    team(u,"profile",{name,sport:"Calcetto",role:"Giocatore",level:3});
    return team(u,"create",{name,sport:"Calcetto",level:3}).id;
  };
  const home=create(host,"Luca"),away=create(rival,"Marta");
  const matchId=team(host,"match",{teamId:home,bookingId,capacity:5}).id;
  team(host,"challenge",{matchId,targetId:away});
  team(rival,"accept",{matchId,teamId:away});
  const score=(home,away)=>team(host,"score",{matchId,home,away},after);
  return {c,score,participant:c.matches[0].players[1].id};
}

test("Elo per giocatore dai risultati del capitano, ricalcolato senza duplicati",()=>{
  const {c,score}=match();
  assert.deepEqual(data(c).ratings,[]);
  score(2,1);
  assert.deepEqual(data(c).ratings,[{sport:"Calcetto",points:1016,played:1,wins:1,draws:0,delta:16}]);
  assert.equal(data(c,rival).ratings[0].points,984);
  assert.deepEqual(data(c,host,during).ratings,[]);
  score(2,2);
  assert.equal(data(c).ratings[0].draws,1);
  assert.equal(data(c).ratings[0].points,1000);
  score(1,2);
  assert.equal(data(c).ratings[0].points,984);
  assert.equal(data(c,rival).ratings[0].wins,1);
  assert.equal(data(c,rival).ratings[0].played,1);
  c.bookings[0].status="cancelled";
  assert.deepEqual(data(c).ratings,[]);
});
test("Punteggi per sport e in ordine di gioco, nessun accesso a campi privati",()=>{
  const {c,score}=match();
  score(2,0);
  for(const [id,date,sport] of [["next","2027-01-12","Calcetto"],["another","2027-01-11","Tennis"]]){
    c.bookings.unshift({...c.bookings.at(-1),id,date,sport});
    c.matches.unshift({...c.matches.at(-1),bookingId:id,score:{home:0,away:0}});
  }
  const clock=at("2027-01-15T10:00:00");
  assert.deepEqual(data(c,host,clock).ratings.map(x=>[x.sport,x.played,x.points]),[["Calcetto",2,1015],["Tennis",1,1000]]);
  c.resources[0].public=false;
  assert.deepEqual(data(c,host,clock).ratings,[]);
});
test("Classifica facoltativa, niente assenze o identificativi degli altri giocatori",()=>{
  const {c,score,participant}=match();
  score(1,0);
  assert.throws(()=>opt(c,other),/profilo/);
  assert.deepEqual(data(c,other).boards,[]);
  opt(c,host);opt(c,rival);
  assert.deepEqual(data(c,other).boards[0].players.map(p=>p.name),["Luca","Marta"]);
  assert.ok(!JSON.stringify(data(c,anon)).includes("Marta"));
  opt(c,host,false);
  assert.deepEqual(data(c,other).boards[0].players.map(p=>p.name),["Marta"]);
  mark(c,"absent",participant);
  for(const u of [other,host,worker,anon]){
    const s=data(c,u);
    assert.ok(!s.totals&&!s.attendance&&!s.players);
    assert.ok(!JSON.stringify(s).includes(rival.id));
    assert.deepEqual(s.mine||[],[]);
  }
  assert.equal(data(c,rival).reliability.percent,0);
  assert.equal(data(c,rival).ratings.length,0);
  mark(c,"present",participant);
  assert.equal(data(c,rival).ratings[0].points,984);
  assert.equal(data(c,rival).reliability.percent,100);
});
test("Solo direzione, registrazioni verificate e correggibili, nessuna penale",()=>{
  const {c,participant}=match();
  const original=structuredClone(c.bookings);
  for(const u of [host,worker,anon,{id:"intruso",role:"owner"}])assert.throws(()=>mark(c,"absent","booking",u));
  assert.throws(()=>mark(c,"present","booking",owner,before),/iniziata/);
  assert.throws(()=>mark(c,"absent","booking",owner,during),/fine/);
  assert.throws(()=>mark(c,"invalid"));
  assert.throws(()=>mark(c,"absent","unknown"));
  mark(c,"present","booking",owner,during);
  assert.equal(data(c).reliability.percent,100);
  assert.equal(wasPresent(c,c.bookings[0],host.id),true);
  mark(c,"absent");
  assert.equal(wasPresent(c,c.bookings[0],host.id),false);
  mark(c,"absent");
  assert.equal(c.audit.length,2);
  assert.doesNotMatch(JSON.stringify(c.audit),/Assente|Nome prenotante/);
  assert.equal(wasAbsent(c,c.bookings[0],host.id),true);
  assert.equal(wasAbsent(c,c.bookings[0],rival.id),false);
  assert.deepEqual(data(c).reliability,{absent:1,present:0,percent:0});
  assert.equal(data(c,manager).players.length,1);
  mark(c,"clear");
  assert.equal(wasAbsent(c,c.bookings[0],host.id),false);
  assert.equal(data(c).reliability.percent,null);
  assert.deepEqual(c.bookings,original);
  assert.equal(c.payments.length,0);
  mark(c,"absent",participant);
  c.bookings[0].start="19:30";
  assert.equal(data(c,rival).reliability.percent,null);
  assert.equal(wasAbsent(c,c.bookings[0],rival.id),false);
  c.bookings[0].status="cancelled";
  assert.throws(()=>mark(c,"present"));
});
test("Omonimi senza profilo e date future non modificano l’affidabilità",()=>{
  const {c,book}=setup();
  book();
  c.bookings[0].userId=null;
  mark(c,"absent");
  assert.equal(data(c,owner).attendance.length,1);
  assert.equal(data(c,owner).totals.length,0);
  assert.equal(data(c).reliability.percent,null);
  assert.throws(()=>mark(c,"present",undefined,owner,before));
});
test("Disdetta facoltativa applicata solo alle nuove prenotazioni, con scadenza esatta",()=>{
  const {c,book}=setup();
  const a=book();
  assert.equal(data(c,host,before).cancelHours,0);
  assert.throws(()=>policy(c,6,worker));
  for(const hours of [-1,169,"1",2.5,null])assert.throws(()=>policy(c,hours));
  policy(c,24);
  const b=book("2027-01-11");
  policy(c,0);
  const d=book("2027-01-12");
  const cancel=(id,ctx=after,u=host)=>checkCancellation(c,u,{type:"cancel",id},ctx);
  assert.doesNotThrow(()=>cancel(a,during));
  assert.doesNotThrow(()=>cancel(b,at("2027-01-10T19:00:00")));
  assert.throws(()=>cancel(b,at("2027-01-10T19:00:01")),/scaduto/);
  assert.doesNotThrow(()=>cancel(d,at("2027-01-12T18:59:59")));
  assert.doesNotThrow(()=>cancel(b,after,manager));
  assert.doesNotThrow(()=>cancel(b,after,other));
  assert.deepEqual(data(c,other).deadlines,[]);
  assert.equal(data(c).deadlines[0].id,b);
  assert.equal(data(c).deadlines[0].blocked,true);
});
test("Cambio all’ora legale a Roma, il preavviso si misura in ore effettive",()=>{
  const {c,book}=setup();
  policy(c,24);
  const id=book("2027-03-28");
  const ctx=at("2027-03-27T18:00:01");
  assert.match(data(c,host,ctx).deadlines[0].label,/27\/03\/2027.*19:00/);
  assert.throws(()=>checkCancellation(c,host,{type:"cancel",id},ctx),/scaduto/);
});
test("Rendering mobile per gestore e giocatore, nomi come testo e controlli riservati",()=>{
  const {c,score}=match();
  score(3,1);
  opt(c,host);
  c.profiles[0].name="<script>";
  const html=(u,panel)=>{
    const sport=data(c,u);
    const h={u,c:{...c,sport},icon:()=>"",esc:x=>String(x).replaceAll("<","&lt;"),...after};
    renderSport(h);
    if(panel)h.sportUI.panel=panel;
    return renderSport(h);
  };
  assert.match(html(owner),/Registro presenze/);
  assert.match(html(owner,"policy"),/Modifica il preavviso/);
  assert.match(html(host),/1016/);
  assert.ok(!html(host).includes("<script>"));
  assert.match(html(host,"personal"),/Affidabilità/);
  assert.ok(!html(host,"policy").includes("Modifica il preavviso"));
  assert.match(html(anon),/Accedi/);
});
