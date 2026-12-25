import test from "node:test";
import assert from "node:assert/strict";
import {clubExport,eraseClub,pruneClub} from "../../lib/portale/club-privacy.mjs";
import {leagueView} from "../../lib/portale/club-league.mjs";

function setup(){
  const at="2026-12-25T13:02:00Z";
  const people=Array.from({length:4},(_,i)=>({id:"profile-"+i,uid:"tp-account-"+i,alias:"Alias "+i,code:"private-"+i,
    city:"Bergamo",since:"2026-10-10",joinedAt:"2026-10-10T12:15:00Z",referrer:i===1?"profile-0":null}));
  const [a,b,c,d]=people.map(p=>p.id);
  const slot={date:"2026-12-25",sport:"Calcetto",start:"11:00",end:"12:00",resourceId:"pal",centerId:"centro",bookingId:"booking1"};
  const centers=[{id:"centro",name:"Comun Nuovo",resources:[{id:"pal",sports:["Calcetto"]}],bookings:[{...slot,id:"booking1",status:"confirmed",userId:people[0].uid,total:6000}]}];
  const db={
    people,
    notifications:[{pid:a,text:"Presenza confermata",at},{pid:b,text:"Privata",at}],
    events:[{pid:a,label:"Allenamento",date:slot.date,at},{pid:c,label:"Prova",date:slot.date,at}],
    claims:[{pid:a,cost:1,label:"Premio",at,code:"private-gift",sources:["game-abc"]},{pid:d,cost:2,label:"Premio",at,sources:["friend-profile-0","event-c"]}],
    rewards:[{id:"gift",active:true}],
    studio:{prefs:[{playerId:a,followUp:true,push:true,since:at},{playerId:c}]},
    stasera:{requests:[{pid:a,alerts:true,push:true,pushSince:at},{pid:b}],groups:[{host:c,players:[c,a,b]},{host:a,players:[a,b]}],
      calls:[{host:a},{host:c,guest:a,invited:[c,a,d],sentAt:[1,2,3],dismissed:[a,d]}]},
    attendance:[{...slot,id:"abc",players:[a,b,c],recordedBy:people[0].uid,recordedAt:at}],
    league:{teams:[{id:"A",captain:a,roster:[a,b],name:"Leoni",sport:slot.sport,badge:3,code:"private-team"},
      {id:"B",captain:c,roster:[c,d],name:"Orobici",sport:slot.sport,badge:2}],
      games:[{...slot,id:"game1",home:"A",away:"B",accepted:true,reports:[[1,0],[1,0]],score:[1,0]},
        {...slot,id:"game2",home:"A",away:"B",accepted:false,score:null,reports:[null,null]}],
      ballots:[{...slot,by:a,picks:[b,null,c,null]},{...slot,by:c,picks:[a,b,null,a]}]}
  };
  return {db,centers,me:people[0],account:{id:people[0].uid},clock:{today:slot.date,now:at,time:"14:02"},
    season:{start:"2026-09-01",end:"2027-08-31"}};
}
test("Dati Club · export personale con preferenze, nessun invito, UID, recapito o voto altrui",()=>{
  const ctx=setup(),snapshot=structuredClone(ctx.db);
  const archive=clubExport(ctx);
  assert.equal(archive.profilo.alias,"Alias 0");
  assert.equal(archive.presenze.length,1);
  assert.equal(archive.premi.length,1);
  assert.equal(archive.disponibilita[0].push,true);
  assert.equal(archive.preferenze[0].richiamo,true);
  assert.equal(archive.puntiDisponibili,2);
  assert.deepEqual(archive.pagelleInviate[0].categorie,["Migliore in campo","Gol più bello"]);
  assert.doesNotMatch(JSON.stringify(archive),/profile-|tp-account|booking1|private-|Alias [123]|Privata|6000/);
  assert.deepEqual(ctx.db,snapshot);
  for(const other of [{account:{id:"tp-account-3",role:"admin"}},{me:null},{account:{...ctx.account,desk:true}}]){
    assert.throws(()=>clubExport({...ctx,...other}));
    assert.throws(()=>eraseClub({...ctx,...other},{confirm:true}));
  }
});
test("Dati Club · revoca esplicita solo del proprio profilo, presenze altrui, risultati e calendario intatti",()=>{
  const ctx=setup(),db=ctx.db,calendar=structuredClone(ctx.centers);
  const snapshot=structuredClone(db);
  assert.throws(()=>eraseClub(ctx,{confirm:"true"}));
  assert.deepEqual(db,snapshot);
  eraseClub(ctx,{confirm:true,pid:"profile-3",uid:"tp-account-3"});
  assert.doesNotMatch(JSON.stringify(db),/profile-0|tp-account-0|Alias 0|private-0|private-team|private-gift/);
  assert.equal(db.people.length,3);
  assert.equal(db.people[0].referrer,null);
  assert.deepEqual(ctx.centers,calendar);
  assert.deepEqual(db.attendance[0].players,["profile-1","profile-2"]);
  assert.equal(db.rewards.length,1);
  assert.equal(db.claims[0].pid,"profile-3");
  assert.deepEqual(db.claims[0].sources,["event-c"]);
  assert.equal(db.events[0].pid,"profile-2");
  assert.equal(db.notifications[0].text,"Privata");
  assert.equal(db.studio.prefs[0].playerId,"profile-2");
  assert.equal(db.stasera.groups.length,1);
  assert.deepEqual(db.stasera.groups[0].players,["profile-2","profile-1"]);
  assert.deepEqual(db.stasera.calls[0].sentAt,[1,3]);
  assert.deepEqual(db.league.ballots[0].picks,[null,"profile-1",null,null]);
  assert.equal(db.league.games.length,1);
  const other=leagueView({...ctx,me:db.people[1],account:{id:db.people[1].uid}});
  assert.equal(other.tables[0].rows[0].name,"Squadra ritirata");
  assert.equal(other.tables[0].rows[0].points,3);
  assert.throws(()=>clubExport(ctx));
  assert.throws(()=>eraseClub(ctx,{confirm:true}));
});
test("Dati Club · rotazione giorni e stagioni civili italiane, nessun rinnovo del punto di invito",()=>{
  const {db}=setup(),today="2027-09-01";
  db.notifications=[{at:"2027-08-01T21:59:59Z"},{at:"2027-08-01T22:00:00Z"}];
  db.league.ballots=[{date:"2027-08-01"},{date:"2027-08-02"}];
  db.stasera.requests=[{date:"2027-08-31"},{date:today}];
  db.stasera.groups=[{date:"2027-08-17"},{date:"2027-08-18"}];
  db.stasera.calls=structuredClone(db.stasera.groups);
  db.attendance.push({date:"2026-08-31",players:["profile-1"]});
  db.claims.push({at:"2026-08-31T21:59:59Z"});
  db.events.push({at:"2026-08-31T22:00:00Z"});
  const before=structuredClone(db);
  assert.throws(()=>pruneClub(db,"2027-02-31"));
  assert.deepEqual(db,before);
  assert.equal(pruneClub(db,today),true);
  assert.equal(db.people[1].referrer,null);
  assert.equal(db.attendance.length,1);
  assert.equal(db.events.length,3);
  assert.equal(db.claims.length,2);
  assert.equal(db.notifications.length,1);
  assert.deepEqual(db.stasera.requests,[{date:today}]);
  assert.deepEqual(db.stasera.groups,[{date:"2027-08-18"}]);
  assert.deepEqual(db.stasera.calls,db.stasera.groups);
  assert.deepEqual(db.league.ballots,[{date:"2027-08-02"}]);
  assert.equal(pruneClub(db,today),false);
  assert.equal(pruneClub(db,"2028-09-01"),true);
  assert.equal(db.attendance.length,0);
  assert.equal(db.league.games.length,0);
  assert.equal(db.league.teams.length,2);
});
