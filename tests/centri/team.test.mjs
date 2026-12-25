import {test} from "node:test";
import assert from "node:assert/strict";
import {teamAction,teamView,seedTeam} from "../../lib/centri/team.mjs";
import {renderTeam} from "../../public/centri/team.mjs";

function setup() {
  const c={id:"cn",name:"Comun Nuovo",teams:[],matches:[],profiles:[],challenges:[],notifications:[],
    resources:[{id:"r",name:"Tendone",active:true,sports:["Calcetto"]}],
    bookings:[{id:"bk",status:"confirmed",sport:"Calcetto",userId:"captain-id",resourceId:"r",date:"2027-01-14",
      start:"19:30",end:"20:30",phone:"secret",total:5500,extras:{}}]};
  let n=0;
  const ctx={today:"2027-01-14",time:"13:00",now:"2027-01-14T12:00:00Z",id:()=>"det-"+(++n)};
  const run=(uid,type,data={})=>teamAction(c,{id:uid},{...data,type:"team."+type},ctx);
  const captain=(type,data)=>run("captain-id",type,data);
  const profile=(uid,options={})=>run(uid,"profile",{name:"Profilo",role:"Giocatore",level:3,sport:"Calcetto",...options});
  const create=(uid,name,level=3)=>run(uid,"create",{name,sport:"Calcetto",level}).id;
  profile("captain-id",{name:"Capitano"});
  const teamId=create("captain-id","Sporting");
  const match=(capacity=5)=>captain("match",{teamId,bookingId:"bk",capacity}).id;
  return {c,ctx,run,captain,profile,teamId,match,create};
}
test("Una rosa è privata. Entrare in squadra non attribuisce poteri da capitano",()=>{
  const {c,run,captain,profile,teamId,match}=setup();
  profile("friend");
  const code=c.teams[0].code;
  run("friend","join",{code});
  const friendView=teamView(c,{id:"friend"}).teams[0];
  assert.equal(friendView.member,true);
  assert.equal(friendView.roster.length,2);
  assert.equal(friendView.code,undefined);
  assert.equal(friendView.captain,false);
  assert.throws(()=>run("friend","add",{teamId,name:"Extra",role:"Giocatore"}));
  assert.throws(()=>run("friend","match",{teamId,bookingId:"bk",capacity:5}));
  const matchId=match();
  const playerId=c.matches[0].players[1].id;
  assert.throws(()=>captain("respond",{matchId,playerId,answer:"yes"}));
  run("friend","respond",{matchId,playerId,answer:"yes"});
  assert.equal(c.matches[0].players[1].answer,"yes");
  captain("remove",{teamId,playerId});
  assert.equal(c.matches[0].players.length,1);
  assert.throws(()=>run("friend","join",{code}));
  assert.deepEqual(teamView(c,{id:"friend"}).teams[0].roster,[]);
});
test("Ricerca portiere, consenso agli avvisi, giorni e posto singolo",()=>{
  const {c,profile,run,captain,match}=setup();
  profile("goalie",{name:"Max",role:"Portiere",available:true,alerts:true,days:[4]});
  profile("other",{role:"Portiere",available:true,alerts:true,days:[1]});
  profile("silent",{role:"Portiere",available:true});
  profile("player",{available:true,alerts:true});
  const matchId=match(2);
  captain("recruit",{matchId,role:"Portiere"});
  assert.deepEqual(c.notifications.map(n=>n.userId),["goalie"]);
  const guest=teamView(c,{id:""});
  for(const key of ["secret","captain-id","Max",c.teams[0].code,"bk"]) assert.equal(JSON.stringify(guest).includes(key),false);
  assert.equal(guest.matches.length,1);
  assert.throws(()=>run("player","enter",{matchId}));
  run("goalie","enter",{matchId});
  assert.throws(()=>run("silent","enter",{matchId}));
  assert.equal(c.matches[0].players.length,2);
  assert.equal(c.matches[0].need,"");
  assert.equal(teamView(c,{id:""}).matches.length,0);
  assert.equal(teamView(c,{id:"goalie"}).teams[0].member,false);
});
test("Sfida di livello compatibile, arbitro e video in coda, risultati verificati e statistiche ricalcolate",()=>{
  const {c,ctx,captain,match,run,profile,create}=setup();
  const matchId=match();
  profile("expert");profile("peer");
  const outside=create("expert","Expert",5);
  const rival=create("peer","Pari",4);
  captain("challenge",{matchId,targetId:rival});
  assert.throws(()=>run("expert","accept",{matchId,teamId:outside}));
  run("peer","accept",{matchId,teamId:rival});
  assert.equal(c.matches[0].awayId,rival);
  assert.throws(()=>run("peer","accept",{matchId,teamId:rival}));
  captain("services",{matchId,video:true,referee:true});
  assert.throws(()=>captain("services",{matchId,video:true}));
  const alerts=c.notifications.filter(n=>n.kind==="bgt");
  assert.equal(alerts.length,1);
  assert.equal(alerts[0].bookingId,"bk");
  const player=c.matches[0].players[0].id;
  const score={matchId,home:2,away:1,mvp:player,goals:{[player]:2}};
  assert.throws(()=>captain("score",score));
  ctx.time="20:30";
  assert.throws(()=>run("peer","score",score));
  assert.throws(()=>captain("score",{...score,home:0}));
  captain("score",score);
  const stats=()=>teamView(c,{id:"captain-id"}).profiles[0].stats;
  assert.deepEqual(stats(),{played:1,wins:1,goals:2,mvp:1});
  captain("score",{...score,away:3,mvp:""});
  assert.deepEqual(stats(),{played:1,wins:0,goals:2,mvp:0});
  assert.equal(teamView(c,{id:"peer"}).profiles[0].stats.wins,1);
});
test("La partita segue il campo spostato e sparisce se la prenotazione è cancellata",()=>{
  const {c,match,captain}=setup();
  const matchId=match();
  assert.throws(()=>match());
  Object.assign(c.bookings[0],{start:"20:00",end:"21:00"});
  assert.equal(teamView(c,{id:"captain-id"}).matches[0].start,"20:00");
  c.bookings[0].status="cancelled";
  assert.throws(()=>captain("recruit",{matchId,role:"Giocatore"}));
  assert.deepEqual(teamView(c,{id:"captain-id"}).matches,[]);
});
test("La demo resta isolata e si renderizza anche da anonimo",()=>{
  const {c,ctx}=setup();
  c.teams=[]; c.profiles=[];
  const captain={id:"captain-id",name:"Mario"};
  seedTeam(c,captain,ctx.today);
  assert.equal(c.bookings.length,1);
  for(const u of [captain,{id:""}]){
    const html=renderTeam({c:{...c,...teamView(c,u)},u,esc:String,...ctx});
    assert.match(html,/Sporting Blu/);
    assert.match(html,/Cerca portiere/);
  }
});
test("Un capitano non può confermare due partite sovrapposte su campi diversi",()=>{
  const {c,teamId,captain,match}=setup();
  c.bookings.push({...c.bookings[0],id:"alt",resourceId:"other"});
  match();
  assert.throws(()=>captain("match",{bookingId:"alt",teamId,capacity:5}),/già confermato/);
  assert.equal(c.matches.length,1);
});
test("Gli avvisi su richiesta funzionano anche senza pubblicare il profilo",()=>{
  const {c,profile,match,captain}=setup();
  profile("hidden",{available:false,alerts:true,role:"Portiere"});
  const matchId=match();
  captain("recruit",{matchId,role:"Portiere"});
  assert.deepEqual(c.notifications.map(n=>n.userId),["hidden"]);
  const visible=teamView(c,{id:"captain-id"}).profiles;
  assert.equal(visible.length,1);
  assert.equal(visible[0].mine,true);
});
