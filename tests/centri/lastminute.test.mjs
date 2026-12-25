import {test} from 'node:test';
import assert from 'node:assert/strict';
import {center,actor,context,execute,view} from '../../lib/centri/tapplay.mjs';
import {quote,bookAction} from '../../lib/centri/book.mjs';
import {lastminuteAlerts,lastminuteAction,lastminuteView} from '../../lib/centri/lastminute.mjs';
import {collectAlerts} from '../../lib/centri/alerts.mjs';
import {readCatalog} from '../../lib/portale/catalog.mjs';
import {quote as browserQuote} from '../../public/centri/quotes.mjs';
import {renderLastminute} from '../../public/centri/lastminute.mjs';
const date="2027-01-08";
const at=(t,d=date)=>context(new Date(d+"T"+t+"Z"));
const owner={id:"gest",name:"Direzione"},user={id:"utente",name:"Giocatore"};
function sample(){
  const ctx=at("16:00");
  const c=center(owner,{name:"Centro",city:"Bergamo",portal:{listed:true,fields:[
    {name:"Blu",indoor:true,rates:[{sport:"Calcetto",price:6000},{sport:"Tennis",price:2200}]},
    {name:"Verde",indoor:false,rates:[{sport:"Calcetto",price:5000}]}
  ]}},ctx);
  const common={resourceId:c.resources[0].id,sport:"Calcetto"};
  const rule={type:"lastminute.save",...common,start:"16:00",end:"23:00",mode:"price",
    tiers:[{hours:6,value:5000},{hours:3,value:4000},{hours:1,value:3000}]};
  const slot={...common,date,start:"20:00",end:"21:00"};
  const player=actor(c,user);
  const save=(opts={})=>execute(c,owner,{...rule,...opts},at("08:00"));
  return {c,ctx,player,slot,rule,save};
}

test("Soglie a 6, 3 e 1 ora, confini esatti, chiusura dell'offerta e isolamento di campo e sport",()=>{
  const {c,save,ctx,player,slot}=sample();save();
  for(const [t,expected] of [["12:59:59.999",6000],["13:00",5000],["16:00",4000],["18:00",3000],["19:00",6000]]){
    const x=at(t);
    const q=quote(c,player,slot,x);
    assert.equal(q.total,expected);
    assert.deepEqual(browserQuote(view(c,player,x),player,slot,x),q);
  }
  assert.equal(quote(c,player,{...slot,resourceId:c.resources[1].id},ctx).total,5000);
  assert.equal(quote(c,player,{...slot,sport:"Tennis"},ctx).total,2200);
  assert.equal(quote(c,player,{...slot,date:"2027-01-09"},ctx).total,6000);
  assert.equal(quote(c,player,{...slot,start:"15:30",end:"17:30"},at("14:00")).total,12000);
});

test("Preventivo, catalogo, browser e conferma concordano. Debiti preesistenti e pagamenti invariati",async()=>{
  const {c,save,ctx,player,slot}=sample();
  const {id}=save({mode:"percent",tiers:[{hours:6,value:10},{hours:3,value:30},{hours:1,value:50}]});
  const longer={...slot,end:"21:30"};
  const catalog=await readCatalog({load:async()=>({data:c})},date,90,ctx,[c.id]);
  const options=catalog.venues[0].fields[0].options;
  assert.equal(options.find(o=>o.sport===slot.sport&&o.start===slot.start).total,6300);
  assert.equal(browserQuote(view(c,player,ctx),player,longer,ctx).total,6300);
  const result=execute(c,user,{type:"book",...longer,phone:"00000000",total:1},ctx);
  assert.equal(result.total,6300);
  assert.ok(!lastminuteView(c,player,ctx).lastminute.deals.some(d=>d.start===slot.start));
  execute(c,owner,{type:"lastminute.toggle",id,active:false},ctx);
  assert.equal(quote(c,player,longer,ctx).total,9000);
  execute(c,owner,{type:"lastminute.toggle",id,active:true},ctx);
  execute(c,owner,{type:"lastminute.remove",id},ctx);
  assert.equal(c.bookings[0].total,6300);assert.deepEqual(c.payments,[]);
});

test("La promo più conveniente prevale senza sommare sconti. Extra a listino",()=>{
  const {c,save,ctx,player,slot}=sample();save();c.settings.pizza=800;
  c.settings.discounts=[{resourceId:slot.resourceId,hours:3,price:4200,start:"09:00",end:"23:00"}];
  execute(c,owner,{type:"studio.save",category:"offer",title:"Torneo",status:"live",price:4400,...slot},ctx);
  assert.equal(quote(c,player,slot,ctx).total,4000);
  assert.deepEqual(browserQuote(view(c,player,ctx),player,slot,ctx),quote(c,player,slot,ctx));
  c.studio[0].price=3600;
  assert.equal(quote(c,player,{...slot,extras:{pizza:2}},ctx).total,5200);
  assert.ok(!lastminuteView(c,player,ctx).lastminute.deals.some(d=>d.start===slot.start&&d.end===slot.end));
});

test("Ora italiana e finestra delle date di gioco anche col passaggio all’ora legale e solare",()=>{
  const {c,save,player,slot}=sample();save({days:[7],from:"2027-03-28",until:"2027-10-31"});
  for(const [day,time,expected] of [["2027-03-28","15:00",4000],["2027-10-31","15:00",5000],
    ["2027-03-21","15:00",6000],["2027-11-07","15:00",6000],["2027-10-30","15:00",6000]]){
    assert.equal(quote(c,player,{...slot,date:day},at(time,day)).total,expected);
  }
});

test("Regole riservate ai responsabili della sede con controllo delle soglie e delle sovrapposizioni",()=>{
  const {c,save,ctx,rule,player}=sample();
  assert.throws(()=>execute(c,user,rule,ctx));
  assert.throws(()=>lastminuteAction(c,{...player,role:"owner"},rule,ctx));
  for(const invalid of [{mode:"euro"},{days:[]},{end:"16:30"},{from:"2027-02-29"},{until:"2026-01-01"},
    {tiers:[{hours:2,value:6000}]},{tiers:[{hours:3,value:0}]},{tiers:[{hours:3,value:3000},{hours:1,value:4000}]},
    {mode:"percent",tiers:[{hours:3,value:100}]},{tiers:[{hours:25,value:5000}]},{tiers:[{hours:2,value:5000},{hours:2,value:4500}]}]){
    assert.throws(()=>save(invalid));
  }
  const {id}=save({days:[5]});assert.throws(()=>save({days:[5,6]}));
  save({days:[6]});save({days:[5],id,start:"17:00"});
  assert.equal(c.lastminute.rules.length,2);
  c.resources[0].public=false;
  assert.deepEqual(lastminuteView(c,player,ctx).lastminute.rules,[]);
  assert.equal(lastminuteAlerts(c,ctx).length,0);
});

test("Consenso, comune, sport, chiusura e lista d’attesa proteggono gli avvisi di ribasso",async()=>{
  const {c,save,ctx,slot,player}=sample();
  save({start:slot.start,end:slot.end});
  const store={all:async()=>[c]};
  const read=(opts={})=>collectAlerts(store,user,{cities:["Bergamo"],sport:"calcetto",lastminute:true,since:{lastminute:at("10:00").now},...opts},ctx);
  assert.equal((await read()).length,1);
  assert.equal((await read({lastminute:false})).length,0);
  assert.equal((await read({cities:["Brescia"]})).length,0);
  assert.equal((await read({sport:"Tennis"})).length,0);
  c.closures=[{from:date,until:date}];assert.equal((await read()).length,0);c.closures=[];
  const booking=bookAction(c,player,{...slot,type:"book",phone:"00000000"},ctx);
  assert.equal((await read()).length,0);
  c.bookings.find(b=>b.id===booking.id).status="cancelled";
  c.waitlist.push({...slot,id:"wait",userId:"altro",status:"waiting"});
  assert.equal((await read()).length,0);
  assert.equal(c.waitlist[0].status,"waiting");
});
test("Comandi di gestione esclusi per i giocatori",()=>{
  const {c,ctx,save,player}=sample();save();
  const html=u=>renderLastminute({u,c:view(c,u,ctx),esc:String,eur:String,icon:()=>"",today:ctx.today});
  assert.match(html(actor(c,owner)),/Nuova regola/);
  assert.doesNotMatch(html(player),/Nuova regola/);
  assert.match(html(player),/data-lm-slot=/);
});
