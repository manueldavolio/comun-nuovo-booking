import test from "node:test";
import assert from "node:assert/strict";
import {analisiAction,analisiView} from "../../lib/centri/analisi.mjs";
import {renderAnalisi} from "../../public/centri/analisi.mjs";
const ctx={today:"2027-01-08",time:"13:00",now:"2027-01-08T12:00:00Z",id:()=>crypto.randomUUID()};
const owner={id:"test",name:"Direzione",role:"owner"};
function sample(){
  const c={id:"c",members:[owner],settings:{},resources:[{id:"a",active:true,name:"Campo blu",sports:["Calcetto"],rates:{Calcetto:6000}},
    {id:"b",active:true,public:false,name:"Riservato",sports:["Calcetto"],rates:{Calcetto:4000}}],
    payments:[{date:"2027-01-03",amount:4300},{date:"2027-01-08",amount:2700},{date:"2026-12-30",amount:5600}],
    closures:[],waitlist:[],bookings:[],audit:[],points:{}};
  const action=a=>analisiAction(c,owner,a,ctx);
  const ask=(text,params)=>action({type:"analisi.ask",text,params});
  return {c,ask,action};
}
test("Dati mensili accessibili solo ai responsabili della sede",()=>{
  const {c,ask}=sample();
  const before=structuredClone(c);
  assert.equal(ask("Quanto ho incassato questo mese?").total,7000);
  assert.equal(ask("Quanto ho incassato a dicembre?").total,5600);
  assert.equal(ask("Incassi mese scorso").month,"2026-12");
  assert.deepEqual(c,before);
  for(const u of [{...owner,id:"foreign"},{...owner,role:"player"},{...owner,role:"staff"}]){
    assert.deepEqual(analisiView(c,u,ctx),{});
    assert.throws(()=>analisiAction(c,u,{type:"analisi.ask",text:"Incassi"},ctx),/riservata/);
  }
  assert.match(renderAnalisi({c:{...analisiView(c,owner,ctx)},icon:()=>"",esc:String,eur:String}),/7000/);
});
test("La capacità conta solo aperture reali, senza raddoppiare inizi sovrapposti o includere buchi di mezz’ora",()=>{
  const {c,ask}=sample();
  c.closures=[{from:"2027-01-08",until:"2027-01-08"},{from:"2027-01-10",until:"2027-01-21"}];
  c.bookings=[{resourceId:"a",status:"block",date:"2027-01-09",start:"09:30",end:"20:00"}];
  const result=ask("Quali ore rimangono vuote?");
  assert.equal(result.fields,1);assert.equal(result.closed,13);
  assert.equal(result.minutes,180);assert.equal(result.bands[0].minutes,0);
  c.waitlist.push({id:"w",resourceId:"a",date:"2027-01-09",start:"20:00",end:"21:00",status:"waiting"});
  assert.equal(ask("Orari liberi").minutes,120);
  assert.equal(c.waitlist[0].status,"waiting");
});
test("Inattività da 30 giorni per clienti collegati. Le prenotazioni future e le omonimie sono rispettate",()=>{
  const {c,ask}=sample();
  c.bookings=["2026-12-09","2026-11-15","2026-12-14","2026-11-07","2027-01-12"].map((date,i)=>({
    date,userId:["one","two","two","three","three"][i],status:"confirmed",name:"Luca",phone:"non condividere"}));
  c.bookings.push({date:"2026-11-01",status:"confirmed",name:"Luca"});
  const result=ask("Chi non prenota da 30 giorni?");
  assert.equal(result.count,1);assert.equal(result.items[0].days,30);
  assert.equal(result.unlinked,1);assert.doesNotMatch(JSON.stringify(result),/condividere/);
});
test("Simulazione con ipotesi modificabili e nessun incasso creato",()=>{
  const {c,ask}=sample();
  const result=ask("Simula pickleball",{courts:2,hours:5,days:20,usage:50,cost:3,rate:20,monthly:200,investment:4500});
  assert.equal(result.booked,100);assert.equal(result.margin,150000);assert.equal(result.payback,3);
  assert.equal(ask("Simula",{usage:0}).payback,null);
  assert.throws(()=>ask("Simula",{hours:50}));
  assert.throws(()=>ask("Scrivi a tutti"));
  assert.equal(c.payments.length,3);
});
test("La promo resta bozza finché non viene confermata e ricontrollata",()=>{
  const {c,ask,action}=sample();
  const text="Prepara una promo sabato pomeriggio";
  const {draft}=ask(text);
  assert.equal(draft.date,"2027-01-09");assert.equal(draft.start,"14:00");assert.equal(draft.price,4800);
  const command={type:"analisi.publish",text,draft,confirm:true};
  assert.throws(()=>action({...command,confirm:false}));
  assert.throws(()=>action({...command,draft:{...draft,price:1}}));
  c.bookings.push({...draft,status:"confirmed"});
  assert.throws(()=>action(command),/cambiati/);
  c.bookings=[];
  assert.equal(c.studio,undefined);
  action(command);
  assert.equal(c.studio.length,1);assert.equal(c.studio[0].status,"live");
  assert.equal(c.studio[0].price,4800);assert.equal(c.bookings.length,0);
  assert.throws(()=>action(command));
  c.closures.push({from:draft.date,until:draft.date});assert.equal(ask(text).draft,undefined);
});
