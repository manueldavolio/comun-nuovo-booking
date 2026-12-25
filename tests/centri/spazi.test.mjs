import test from "node:test";
import assert from "node:assert/strict";
import {spaziView,spaziAction} from "../../lib/centri/spazi.mjs";
import {renderSpazi} from "../../public/centri/spazi.mjs";

const owner={id:"prova",name:"Direzione",role:"owner"},staff={id:"bancone",role:"staff"};
const user={id:"giocatore",role:"player"},other={id:"altro",role:"player"};
const ctx={today:"2027-01-10",time:"16:00",now:"2027-01-10T15:00:00Z",id:()=>crypto.randomUUID()};
function sample(){
  const c={members:[owner,staff],audit:[],bookings:[{id:"prima",total:5000}],payments:[],
    resources:[{id:"sala",name:"Sala blu",active:true,sports:["Evento"],rates:{Evento:5000}},
      {id:"privato",name:"Riservato",public:false,sports:["Staff"]}]};
  const go=(u,type,opts={},clock=ctx)=>spaziAction(c,u,{...opts,type:"spazi."+type},clock);
  const issue=opts=>go(owner,"issue",{title:"Una lezione di prova",until:"2027-02-01",...opts});
  const save={resourceId:"sala",category:"sala",capacity:32,equipment:"Proiettore, Sedie, Proiettore",accessible:true};
  const view=u=>spaziView(c,u,ctx).spazi;
  return {c,go,issue,save,view};
}
test("Una scheda pubblica è gestita dal responsabile del centro e scompare se il campo diventa privato",()=>{
  const {c,go,save,view}=sample();
  for(const u of [staff,user,{...user,role:"owner"}])assert.throws(()=>go(u,"save",save));
  for(const invalid of [{resourceId:"privato"},{capacity:0},{capacity:1.5},{category:"inventato"}])assert.throws(()=>go(owner,"save",{...save,...invalid}));
  go(owner,"save",save);
  assert.deepEqual(view(user).profiles[0].equipment,["Proiettore","Sedie"]);
  go(owner,"save",{...save,capacity:34});
  assert.equal(view(user).profiles.length,1);assert.equal(view(user).profiles[0].capacity,34);
  assert.equal(c.resources[0].rates.Evento,5000);
  c.resources[0].public=false;assert.equal(view(user).profiles.length,0);
});
test("Codice casuale, unico, associabile a un solo profilo. Nessun movimento sugli incassi o sull’agenda",()=>{
  const {c,go,issue,view}=sample();
  const {id,code}=issue();
  assert.match(code,/^[0-9A-F]{32}$/);
  assert.notEqual(issue().code,code);
  assert.ok(!JSON.stringify(view(user)).includes(code));
  assert.ok(!JSON.stringify(view(staff)).includes(code));
  assert.throws(()=>go(staff,"issue",{title:"X",until:ctx.today}));
  assert.throws(()=>go({id:"ospite-abc",role:"player"},"claim",{code}));
  go(user,"claim",{code:code.toLowerCase().match(/.{4}/g).join("-")});
  assert.throws(()=>go(other,"claim",{code}));
  assert.equal(view(user).mine[0].code,code);assert.deepEqual(view(other).mine,[]);
  assert.ok(!JSON.stringify(view(owner)).includes(code));
  assert.throws(()=>go(owner,"revoke",{id,confirm:true}));
  assert.throws(()=>go(user,"redeem",{id,code,confirm:true}));
  assert.throws(()=>go(staff,"redeem",{id,code}));
  assert.equal(go(staff,"check",{code}).title,"Una lezione di prova");
  go(staff,"redeem",{id,code,confirm:true});
  assert.throws(()=>go(staff,"redeem",{id,code,confirm:true}));
  assert.equal(view(user).mine[0].state,"used");
  assert.ok(!JSON.stringify(view(user)).includes(code));
  assert.ok(!JSON.stringify(c.audit).includes(code));
  assert.deepEqual(c.payments,[]);assert.deepEqual(c.bookings,[{id:"prima",total:5000}]);
});
test("La scadenza è inclusiva. Centro chiuso, codice revocato e uso presso altra sede sono bloccati",()=>{
  const {c,go,issue}=sample();
  assert.throws(()=>issue({until:"2027-02-29"}));
  assert.throws(()=>issue({until:"2027-01-09"}));
  const {code,id}=issue({until:ctx.today});
  assert.throws(()=>sample().go(staff,"check",{code}));
  assert.throws(()=>go(staff,"check",{code},{...ctx,today:"2027-01-11"}));
  c.closures=[{from:ctx.today,until:ctx.today}];
  assert.throws(()=>go(staff,"redeem",{id,code,confirm:true}));
  c.closures=[];go(owner,"revoke",{id,confirm:true});
  assert.throws(()=>go(staff,"check",{code}));
  const fresh=issue({until:ctx.today});
  assert.equal(go(staff,"redeem",{...fresh,confirm:true}).id,fresh.id);
});
test("Filtri spazi, maschere omaggi e separazione dei ruoli",()=>{
  const {c,view}=sample();
  const ui=u=>renderSpazi({c:{...c,spazi:view(u)},today:ctx.today,esc:String});
  assert.match(ui(user),/Aggiungi codice/);assert.match(ui(user),/Accesso senza gradini/);
  assert.doesNotMatch(ui(user),/Verifica codice|Crea omaggio|Riservato/);
  assert.match(ui(staff),/Verifica codice/);assert.doesNotMatch(ui(staff),/Crea omaggio/);
  assert.match(ui(owner),/Crea omaggio/);
});
