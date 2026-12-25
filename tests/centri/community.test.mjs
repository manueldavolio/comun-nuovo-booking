import test from "node:test";
import assert from "node:assert/strict";
import {communityAction,communityView} from "../../lib/centri/community.mjs";
import {sportAction} from "../../lib/centri/sport.mjs";
import {renderCommunity} from "../../public/centri/community.mjs";

function setup(){
  let seq=0;
  const ctx={today:"2027-01-03",time:"16:00",now:"2027-01-03T15:00:00.000Z",id:()=>"id-"+(++seq)};
  const slot={date:ctx.today,start:"19:00",end:"20:00",sport:"Padel",resourceId:"a"};
  const host={id:"secret-host",role:"player",name:"Nome segreto",email:"name@private.test"};
  const mate={id:"secret-mate",role:"player"};
  const owner={id:"secret-owner",role:"owner"};
  const unknown={id:"other",role:"player"};
  const c={id:"cn",name:"Centro",members:[owner],resources:[{id:"a",active:true}],audit:[],profiles:[],
    bookings:[{id:"booking",...slot,userId:host.id,status:"confirmed"}],
    games:[{id:"g",...slot,bookingId:"booking",hostId:host.id,players:[{uid:mate.id,name:"Stella"}]}],
    teams:[{id:"t",name:"Orsi",roster:[{uid:host.id,name:"Fra"},{uid:mate.id,name:"Ale"}]}],matches:[]};
  const run=(u,action,data={})=>communityAction(c,u,{...data,type:"community."+action},ctx);
  const view=u=>communityView(c,u,ctx).community;
  const finish=()=>Object.assign(ctx,{time:"20:00",now:"2027-01-03T19:00:00.000Z"});
  const mark=(state="present",key="booking")=>sportAction(c,owner,{type:"sport.attendance",bookingId:"booking",state,key},ctx);
  return {c,host,mate,owner,unknown,ctx,run,view,finish,mark};
}

test("Solo chi fa parte della partita o della squadra legge le chat. La revoca è immediata",()=>{
  const {c,host,mate,owner,unknown,run,view,finish}=setup();
  const a=run(host,"send",{room:"game-g",text:"Arrivo in anticipo"});
  run(mate,"send",{room:"team-t",text:"Porto le racchette"});
  assert.equal(view(mate).rooms[0].messages[0].alias,"Organizzatore");
  assert.equal(view(host).rooms[1].messages[0].alias,"Ale");
  assert.doesNotMatch(JSON.stringify(view(mate)),/segreto|secret-|private\.test/);
  for(const user of [{},unknown,owner,{id:"ospite-123"}]){
    assert.deepEqual(view(user).rooms,[]);
    assert.throws(()=>run(user,"send",{room:"team-t",text:"Ciao!"}));
    assert.throws(()=>run(user,"report",{id:a.id,reason:"Motivo"}));
    assert.throws(()=>run(user,"remove",a));
  }
  c.teams[0].roster.pop();
  assert.equal(view(mate).rooms.length,1);
  c.games[0].players=[];
  assert.equal(view(mate).rooms.length,0);
  assert.throws(()=>run(mate,"send",{room:"game-g",text:"Ancora qui"}));
  c.bookings[0].start="18:00";
  assert.equal(view(host).rooms.length,1);
  c.bookings[0].start="19:00";
  finish();
  assert.equal(view(host).rooms.length,1);
});

test("Le partite di squadra richiedono adesione esplicita e prenotazione valida",()=>{
  const {c,mate,view,run}=setup();
  c.games=[];
  const player={uid:mate.id,name:"Dani",answer:"pending"};
  c.matches=[{id:"m",bookingId:"booking",players:[player]}];
  const send=()=>run(mate,"send",{room:"match-m",text:"Ci sono"});
  assert.throws(send);
  player.answer="yes";
  const {id}=send();
  assert.equal(view(mate).rooms[0].messages[0].id,id);
  run(mate,"remove",{id});
  assert.equal(view(mate).rooms[0].messages.length,0);
  c.closures=[{from:"2027-01-01",until:"2027-01-03"}];
  assert.throws(send);
  c.closures=[];
  c.resources[0].public=false;
  assert.throws(send);
  c.resources[0].public=true;
  c.bookings[0].status="cancelled";
  assert.throws(send);
});

test("Una sola recensione dopo una presenza verificata. Assenza o disdetta revocano il titolo",()=>{
  const {c,host,mate,owner,view,run,mark,finish}=setup();
  const review=(stars=5,user=host)=>run(user,"review",{text:"Campo curato",stars});
  assert.throws(()=>review());
  finish();
  assert.throws(()=>review());
  mark();
  assert.throws(()=>review(5,mate));
  for(const stars of [0,5.1,6,"4"])assert.throws(()=>review(stars));
  review();
  review(4);
  const publicView=view({});
  assert.equal(publicView.count,1);
  assert.equal(publicView.average,4);
  assert.doesNotMatch(JSON.stringify(publicView),/segreto|secret-|booking|private\.test/);
  mark("absent");
  assert.equal(view({}).count,0);
  mark();
  assert.equal(view({}).count,1);
  c.bookings[0].status="cancelled";
  assert.equal(view({}).count,0);
  c.bookings[0].status="confirmed";
  c.members.push({...host,role:"manager"});
  assert.throws(()=>review());
  assert.equal(view(owner).count,0);
});

test("Una partita con risultato abilita solo i giocatori confermati, escluse le assenze",()=>{
  const {c,mate,unknown,view,mark,finish}=setup();
  c.games=[];
  c.matches=[{id:"m",bookingId:"booking",players:[{id:"p",uid:mate.id,answer:"yes"},{id:"q",uid:unknown.id,answer:"pending"}]}];
  finish();
  assert.equal(view(mate).canReview,false);
  c.matches[0].score={home:1,away:2};
  assert.equal(view(mate).canReview,true);
  assert.equal(view(unknown).canReview,false);
  mark("absent","p");
  assert.equal(view(mate).canReview,false);
});

test("Segnalazioni riservate alla direzione, oscuramento e sospensione per 24 ore",()=>{
  const {c,host,mate,unknown,owner,ctx,view,run}=setup();
  const {id}=run(host,"send",{room:"team-t",text:"Testo da verificare"});
  run(host,"send",{room:"team-t",text:"Riservato al gruppo"});
  const report=()=>run(mate,"report",{id,reason:"Spam"});
  report();
  assert.throws(report);
  const forged={...unknown,role:"owner"};
  for(const user of [host,mate,unknown,forged]){
    assert.equal(view(user).reports,undefined);
    assert.throws(()=>run(user,"moderate",{id,decision:"hide"}));
  }
  assert.equal(view(owner).reports.length,1);
  assert.doesNotMatch(JSON.stringify(view(owner)),/Riservato|secret-host|secret-mate/);
  assert.throws(()=>run(owner,"moderate",{id,decision:"invalid"}));
  run(owner,"moderate",{id,decision:"mute"});
  assert.deepEqual(view(owner).reports,[]);
  assert.doesNotMatch(JSON.stringify(c.community),/Testo da verificare/);
  const send=()=>run(host,"send",{room:"team-t",text:"Messaggio"});
  assert.throws(send);
  ctx.now="2027-01-04T15:00:00.000Z";
  send();
  assert.equal(view(host).mutedUntil,undefined);
});

test("Recensioni moderate, segnalazioni risolte una volta sola e rimovibili dall’autore",()=>{
  const {host,mate,unknown,owner,view,run,mark,finish}=setup();
  finish();mark();
  const review=()=>run(host,"review",{stars:3,text:"C’è da migliorare"});
  const {id}=review();
  run(mate,"report",{id,reason:"Possibile spam"});
  run(unknown,"report",{id,reason:"Controllare"});
  assert.throws(review);
  assert.equal(view(owner).reports[0].reasons.length,2);
  run(owner,"moderate",{id,decision:"keep"});
  assert.throws(()=>run(owner,"moderate",{id,decision:"hide"}));
  assert.equal(view(mate).count,1);
  run(host,"remove",{id});
  assert.equal(view(mate).count,0);
  const next=review();
  run(mate,"report",{...next,reason:"Spam"});
  run(owner,"moderate",{...next,decision:"hide"});
  assert.equal(view(mate).count,0);
  assert.throws(review);
});

test("Invito riutilizzabile per amici diversi, conferma esplicita, statistiche aggregate senza vantaggi economici",()=>{
  const {c,host,mate,unknown,run,view,mark,finish}=setup();
  const {code}=run(mate,"invite");
  assert.match(code,/^[A-F0-9]{12}$/);
  assert.deepEqual(run(mate,"invite"),{code});
  assert.throws(()=>run(mate,"accept",{code}));
  assert.throws(()=>run({id:"ospite-xyz"},"accept",{code}));
  assert.throws(()=>setup().run(host,"accept",{code}));
  run(host,"accept",{code:code.toLowerCase()});
  run(unknown,"accept",{code});
  assert.equal(view(mate).invited,2);
  assert.equal(view(mate).played,0);
  assert.equal(view(host).accepted,true);
  assert.throws(()=>run(host,"accept",{code}));
  assert.throws(()=>run(mate,"accept",run(host,"invite")));
  finish();mark();
  assert.equal(view(mate).played,1);
  assert.doesNotMatch(JSON.stringify(view(host)),new RegExp(code));
  mark("absent");
  assert.equal(view(mate).played,0);
  assert.equal(c.points,undefined);
  assert.equal(c.payments,undefined);
});

test("Limiti di invio, bozze non pubblicate e markup non eseguibile",()=>{
  const {c,host,mate,run,view}=setup();
  const send=text=>run(host,"send",{text,room:"team-t"});
  for(const text of [" ","a\n","x".repeat(501),{},null])assert.throws(()=>send(text));
  c.games=[];
  c.teams[0].name="<input onfocus=alert(1)>";
  send("<script>alert(1)</script>");
  const h={u:mate,c:{...c,community:view(mate)},icon:()=>"",esc:x=>String(x).replaceAll("<","&lt;")};
  const html=renderCommunity(h);
  assert.doesNotMatch(html,/<script>|<input onfocus=/);
  assert.match(html,/&lt;script>/);
  assert.match(html,/Segnala/);
  for(let i=0;i<11;i++)send("Prova");
  assert.throws(()=>send("Altro"),/Troppi messaggi/);
});

test("Portale di prova. Prenotazione, invito, iscrizione, chat, moderazione, presenza e recensione tra tre account",async()=>{
  const {laboratorio}=await import("../../lib/portale/prova.mjs");
  const {context}=await import("../../lib/centri/hub.mjs");
  let time="2027-01-03T15:00:00Z";
  const values=new Map();
  const lab=laboratorio({getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},()=>context(new Date(time)));
  const {centerId,date}=await lab.esempio();
  let revision;
  async function call(who,type="get",data={}){
    lab.cambia(who);
    const res=await lab.esegui({centerId,revision,action:{...data,type}});
    const body=await res.json();
    assert.equal(res.status,200,body.error);
    revision=body.revision;
    return body;
  }
  const resourceId=(await call("alex")).center.resources[0].id;
  const {code}=(await call("sam","community.invite")).result;
  await call("alex","community.accept",{code});
  const bookingId=(await call("alex","book",{resourceId,phone:"00000000",date,start:"20:00",end:"21:00",sport:"Calcetto"})).result.id;
  const {id}=(await call("alex","game.open",{bookingId,capacity:1})).result;
  const joined=await call("sam","game.join",{id,name:"Sam"});
  const room=joined.center.community.rooms[0].id;
  const message=(await call("alex","community.send",{room,text:"Ci vediamo al campo"})).result;
  assert.equal((await call("sam")).center.community.rooms[0].messages[0].id,message.id);
  await call("sam","community.report",{id:message.id,reason:"Verifica"});
  const {center} = await call("gestore");
  assert.deepEqual(center.community.rooms,[]);
  assert.equal(center.community.reports[0].id,message.id);
  await call("gestore","community.moderate",{id:message.id,decision:"keep"});
  time=date+"T20:01:00Z";
  await call("gestore","sport.attendance",{bookingId,key:"booking",state:"present"});
  await call("alex","community.review",{stars:4,text:"Spogliatoi puliti"});
  const final=(await call("sam")).center.community;
  assert.equal(final.played,1);
  assert.equal(final.average,4);
  assert.deepEqual(final.rooms,[]);
});
