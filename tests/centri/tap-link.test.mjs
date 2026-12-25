import test from "node:test";
import assert from "node:assert/strict";
import {openTapLink} from "../../public/centri/tap-link.mjs";
const book={da:"portale",vista:"book",data:"2027-01-03",ora:"19:30",campo:"blu",sport:"Calcetto",durata:"90"};
const games={da:"portale",vista:"games",partita:"amici"};
function sample(tab="book"){
  const offers=[],messages=[],cards=[],slots=[];
  const h={single:true,staff:false,isStaff:false,guest:true,u:{id:"ospite-1",role:"player"},tab,today:"2027-01-02",time:"20:00",
    c:{resources:[{id:"blu",active:true,sports:["Calcetto"]}],games:[{id:"amici",remaining:1,date:"2027-01-03",start:"19:30"}]},
    toast:s=>messages.push(s),bookOffer:i=>offers.push(i),slots:q=>{slots.push(q);return ["19:30","22:00"]}};
  const root={querySelectorAll:s=>{
    assert.equal(s,"article[data-game-id]");
    return ["altri","amici"].map(gameId=>({dataset:{gameId},scrollIntoView:()=>cards.push(gameId)}));
  }};
  const run=params=>openTapLink(h,new URLSearchParams(params),root);
  return {h,offers,messages,cards,slots,run};
}
test("Tap&Play apre solo il riepilogo per 60 e 90 minuti e ignora prezzi e dati personali nel link",()=>{
  const {offers,run,slots}=sample();
  run({...book,total:1,phone:"123",name:"utente",end:"23:00"});
  run({...book,ora:"22:00",durata:"60"});
  assert.deepEqual(slots[0],{resourceId:"blu",date:book.data,minutes:90});
  assert.deepEqual(offers,["21:00","23:00"].map((end,i)=>({date:book.data,start:i?"22:00":"19:30",end,sport:book.sport,resourceId:"blu",available:true})));
});
test("Solo ospiti del centro e solo per la vista richiesta, senza interferire con rientri o condivisioni",()=>{
  for(const change of [{staff:true},{guest:false},{isStaff:true},{single:false},{u:{role:"manager",id:"m"}},{u:null},{tab:"games"}]){
    const {h,run,offers,slots}=sample();Object.assign(h,change);run(book);
    assert.deepEqual([offers,slots],[[],[]]);
  }
  const {run,offers}=sample();
  for(const patch of [{da:"altro"},{paid:"1"},{provaOrario:"1"},{quota:"quota"},{code:"abc"}])run({...book,...patch});
  for(const key of Object.keys(book)){const params=new URLSearchParams(book);params.append(key,book[key]);run(params)}
  assert.equal(offers.length,0);
});
test("Turni passati, incompatibili, occupati o non pubblici non aprono la prenotazione",()=>{
  const {h,run,offers,slots,messages}=sample();
  for(const patch of [{data:"2027-02-29"},{data:"2027-01-02"},{data:"2028-01-03"},{ora:"08:00"},{ora:"19:15"},
    {ora:"22:00"},{durata:"060"},{durata:"120"},{sport:"Tennis"},{campo:"altro"}])run({...book,...patch});
  h.c.publicMinutes=[60];run(book);delete h.c.publicMinutes;
  const r=h.c.resources[0];r.active=false;run(book);r.active=true;r.public=false;run(book);r.public=true;
  assert.equal(slots.length,0);
  run({...book,ora:"20:30"});
  assert.match(messages.at(-1),/libero/);
  assert.equal(offers.length,0);
});
test("La partita viene evidenziata solo se aperta e futura, senza iscrizione automatica",()=>{
  const {h,run,cards,offers,messages}=sample("games");
  run(games);
  const g=h.c.games[0];
  for(const patch of [{closed:true},{paused:true},{remaining:0},{date:h.today},{id:"assente"}]){
    h.c.games=[{...g,...patch}];run(games);
  }
  assert.deepEqual(cards,["amici"]);assert.equal(offers.length,0);assert.equal(messages.length,5);
});
test("Il giocatore autenticato su Tap&Play ritrova il turno selezionato al rientro",()=>{
  const {h,run,offers}=sample();
  Object.assign(h,{tap:true,guest:false,u:{role:"player",id:"tp-prova"}});
  run(book);
  assert.equal(offers.length,1);
  assert.equal(offers[0].start,book.ora);
});
