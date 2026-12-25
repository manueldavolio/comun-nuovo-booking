import test from "node:test";
import assert from "node:assert/strict";
import {staseraAction,staseraView,pruneStasera} from "../../lib/centri/stasera.mjs";
import {gameAction,gamesView} from "../../lib/centri/games.mjs";
import {staseraResults,renderStasera} from "../../public/centri/stasera.mjs";

function setup(){
  let seq=0;
  const ctx={id:()=>"id-"+(++seq),today:"2027-01-03",time:"11:00",now:"2027-01-03T10:00:00Z"};
  const host={id:"private-host",role:"player"},p={id:"private-candidate",email:"secret@test.invalid"},q={id:"private-q"},owner={id:"owner",role:"owner"};
  const b={id:"b",sport:"Calcetto",resourceId:"pal",start:"21:00",end:"22:00",date:ctx.today,userId:host.id,status:"confirmed"};
  const c={id:"arena",name:"Arena",city:"Bergamo",members:[owner],resources:[{id:"pal",active:true,sports:["Calcetto"]}],bookings:[b],notifications:[],closures:[]};
  const go=(u,type,x={})=>staseraAction(c,u,{...x,type:"stasera."+type},ctx);
  const view=u=>staseraView(c,u,ctx).stasera;
  const game=gameAction(c,host,{type:"game.open",level:"Intermedio",capacity:1,bookingId:b.id},ctx).id;
  const draft={sport:b.sport,start:"20:00",end:"23:00",date:b.date,role:"Portiere",level:"Intermedio",name:"Teo",consent:true};
  const offer=(u,x={})=>go(u,"offer",{...draft,...x}).id;
  const invite=id=>go(host,"invite",{id:game,offerId:id}).id;
  const render=u=>renderStasera({c:{...c,stasera:view(u),...gamesView(c,u,ctx)},u,today:ctx.today,esc:String,icon:()=>"",date:String});
  return {c,b,p,q,host,owner,game,offer,invite,go,view,ctx,render};
}
test("L’offerta per ruolo è volontaria, temporanea e riservata ai soli organizzatori compatibili",()=>{
  const {p,q,host,owner,view,offer,go,game,c,ctx}=setup();
  for(const data of [{consent:false},{name:"Teo@privato.it"},{role:"Altro"},{sport:"Tennis"},{date:"2027-02-31"},{end:"10:00"},{start:"2:00"}])assert.throws(()=>offer(p,data));
  assert.throws(()=>offer({id:"ospite-test"}));
  const offerId=offer(p);
  assert.throws(()=>offer(p));
  assert.throws(()=>go(q,"withdraw",{id:offerId}));
  const h=view(host).requests[0];
  assert.equal(h.candidates[0].name,"Teo");
  assert.doesNotMatch(JSON.stringify(h),/private-candidate|secret@test/);
  for(const u of [q,owner,{},null])assert.doesNotMatch(JSON.stringify(view(u)),/Teo|private-candidate/);
  assert.throws(()=>go(q,"roles",{id:game,roles:["Attaccante"]}));
  go(host,"roles",{id:game,roles:["Attaccante"]});
  assert.equal(view(host).requests[0].candidates.length,0);
  assert.equal(view(p).requests[0].matched,false);
  ctx.time="23:00";pruneStasera(c,ctx);
  assert.equal(c.stasera,undefined);
});
test("Una proposta non prenota. Solo il destinatario accetta e occupa il posto, le quote restano invariate",()=>{
  const {p,q,host,view,offer,go,invite,c,b,render}=setup();
  const original=structuredClone(b),id=offer(p);
  const invitation=invite(id);
  assert.throws(()=>invite(id));
  assert.equal(view(p).invites.length,1);
  assert.equal(view(q).invites.length,0);
  assert.equal(c.games[0].players.length,0);
  assert.equal(c.notifications[0].kind,"stasera");
  assert.match(render(p),/Accetta e iscriviti/);
  assert.throws(()=>go(q,"accept",{id:invitation}));
  go(p,"accept",{id:invitation});
  assert.equal(c.games[0].players[0].name,"Teo");
  assert.throws(()=>go(p,"accept",{id:invitation}));
  assert.deepEqual(b,original);
  assert.equal(view(host).requests.length,0);
  go(p,"withdraw",{id});assert.equal(c.games[0].players.length,1);
});
test("Ritiro, rifiuto, chiusura del centro e posto già assegnato impediscono iscrizioni indebite",()=>{
  for(const situation of ["withdraw","decline","closed","filled","ended"]){
    const {p,q,invite,offer,c,ctx,go,view,game}=setup();
    const id=offer(p),inv=invite(id);
    if(situation==="withdraw")go(p,"withdraw",{id});
    if(situation==="decline"){go(p,"decline",{id:inv});assert.throws(()=>invite(id))}
    if(situation==="closed")c.closures.push({from:ctx.today,until:ctx.today});
    if(situation==="filled")gameAction(c,q,{type:"game.join",id:game,name:"Leo"},ctx);
    if(situation==="ended"){ctx.time="21:00";pruneStasera(c,ctx)}
    assert.throws(()=>go(p,"accept",{id:inv}));
    assert.equal(view(p).invites.length,0);
  }
});
test("Ruolo, orari, livello e impegni già presi filtrano le disponibilità",()=>{
  for(const data of [{role:"Difensore"},{level:"Principiante"},{start:"21:15"},{end:"21:30"},{date:"2027-01-04"},{busy:true}]){
    const {host,p,c,b,view,game,offer,invite,go}=setup();
    go(host,"roles",{id:game,roles:["Portiere"]});
    if(data.busy)c.bookings.push({...b,id:"altra",userId:p.id});
    const id=offer(p,data);
    assert.equal(view(host).requests[0].candidates.length,0);
    assert.throws(()=>invite(id));
  }
});
test("Le coordinate sono del centro. Distanza in linea d’aria calcolata in locale e altri filtri",()=>{
  const {p,owner,go,view}=setup();
  const point={lat:45,lng:9};
  assert.throws(()=>go({...p,role:"owner"},"point",point));
  assert.throws(()=>go(owner,"point",{...point,lat:99}));
  go(owner,"point",point);assert.deepEqual(view(p).point,point);
  const game={sport:"Calcetto",start:"21:00",end:"22:00",date:"2027-01-04",city:"Bergamo",level:"Intermedio",wanted:["Portiere"],remaining:1};
  const f={city:"Bergamo",role:"Portiere",km:"5",level:"Intermedio",sport:"Calcetto",start:"20:00",end:"23:00",date:game.date};
  const near={...game,point:{lat:45.01,lng:9}};
  const set=[game,near,{...near,point:{lat:45.5,lng:9}},{...near,mine:true},{...near,closed:true},{...near,level:"Avanzato"},{...near,sport:"Padel"},{...near,wanted:["Difensore"]}];
  const found=staseraResults(set,f,point);
  assert.equal(found.length,1);assert.ok(found[0].distance>1&&found[0].distance<1.2);
  assert.equal(staseraResults(set,{...f,km:""},null).length,3);
  assert.equal(staseraResults(set,{...f,start:"21:30"},point).length,0);
  go(owner,"point",{clear:true});assert.equal(view(p).point,null);
});
