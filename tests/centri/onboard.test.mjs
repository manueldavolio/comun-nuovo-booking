import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCourt,parseServices,onboard} from '../../public/centri/onboard.mjs';
import {configure} from '../../lib/centri/onboard.mjs';

const ctx={id:()=>crypto.randomUUID()};
const center=()=>({name:'Club',resources:[],color:'#123ABC',listed:false,members:[{id:'owner'}]});
const edit=(c,value)=>Object.assign(c,value);
const field={name:'Tendone',prompt:'Al coperto, calcetto 55 €/ora e tennis 20 €/ora'};
test('Descrizione italiana con più sport e prezzi orari',()=>{
  assert.deepEqual(parseCourt(field.prompt),{indoor:true,rates:[{sport:'Calcetto',price:5500},{sport:'Tennis',price:2000}]});
  assert.deepEqual(parseCourt('Campo scoperto, 18,50 euro per tennis e 55 euro per calcio a 5'),{
    indoor:false,rates:[{sport:'Tennis',price:1850},{sport:'Calcetto',price:5500}]});
  assert.deepEqual(parseCourt('Beach volley gratis, outdoor').rates,[{sport:'Beach volley',price:0}]);
  assert.deepEqual(parseServices('Riscaldamento 5 €, video 30 €, arbitro 25 €, pizza 8 €, bibita 3 €, premio 5 €'),
    {heating:500,video:3000,referee:2500,pizza:800,drink:300,reward:500});
});
test('Nessuna tariffa implicita per casi ambigui o importi non orari',()=>{
  for(const prompt of ['Campo 1 per tennis','Padel 55 o 65, tennis','Tennis 18€ a persona','Calcetto 60, sabato 50',
    'Padel e tennis 35€','Tennis -15€','Pallavolo 20,001','Tennis 30 euro per 90 minuti','Pallavolo']){
    const rows=parseCourt(prompt).rates;
    assert.ok(rows.length&&rows.every(r=>r.price===null),prompt);
  }
  assert.equal(parseCourt('Padel indoor e outdoor, 30€/ora').indoor,null);
  assert.throws(()=>configure(center(),{portal:{fields:[{name:'T',prompt:'Indoor tennis e padel 30'}]}},ctx,edit));
});
test('Nuova sede privata con identificativi generati, servizi e sport personalizzati',()=>{
  const data={portal:{fields:[{...field,id:'private'}, {name:'Sala',indoor:true,rates:[{sport:'Dodgeball',price:2550}]}],
    servicesPrompt:'Riscaldamento 5,50 € e arbitro 15 €',services:{referee:1800},members:[]}};
  const c=configure(center(),data,ctx,edit);
  assert.equal(c.listed,false);
  assert.equal(c.members.length,1);
  assert.notEqual(c.resources[0].id,'private');
  assert.equal(c.resources[0].rates.Tennis,2000);
  assert.equal(c.resources[1].rates.Dodgeball,2550);
  assert.equal(c.settings.heating,550);
  assert.equal(c.settings.referee,1800);
  assert.equal(c.settings.video,0);
  assert.throws(()=>configure(c,data,ctx,edit));
});
test('Conferma manuale prevalente, controllo valori e pubblicazione solo esplicita',()=>{
  const fields=[{...field,rates:[{sport:'Tennis',price:1700}],indoor:false}];
  const c=configure(center(),{portal:{fields,color:'#004466',listed:true}},ctx,edit);
  assert.equal(c.listed,true);
  assert.deepEqual(c.resources[0].rates,{Tennis:1700});
  assert.equal(c.resources[0].indoor,false);
  for(const bad of [{listed:'false'},{color:'red'},{fields:[]},{fields:[field,field]},
    {services:{pizza:-1}},{fields:[{...field,rates:[{sport:'__proto__',price:0}]}]},
    {fields:[{...field,rates:[{sport:'Tennis',price:0.1}]}]}]){
    assert.throws(()=>configure(center(),{portal:{fields,...bad}},ctx,edit));
  }
  const legacy=center();
  assert.equal(configure(legacy,{},ctx,edit),legacy);
});
test('La procedura apre il profilo senza inviare o pubblicare dati',()=>{
  let html='';
  const form={closest:()=>({}),querySelector:()=>null,querySelectorAll:()=>[]};
  onboard({modal:(_,body)=>{html=body;return form},esc:String,icon:()=>''},assert.fail);
  assert.match(html,/Quanti campi/);
  assert.doesNotMatch(html,/checked/);
});
test('La procedura crea le risorse reali del portale e un menu disattivato',async()=>{
  const {center,view,actor}=await import('../../lib/centri/hub.mjs');
  const auth={id:'u',email:'u@example.test',name:'Cliente'};
  const c=center(auth,{name:'Club',city:'Bergamo',address:'Via esempio 1',portal:{fields:[field]}},ctx);
  const own=view(c,actor(c,auth),{...ctx,today:'2026-10-01',time:'10:00',now:'2026-10-01T08:00:00Z'});
  assert.equal(own.resources[0].rates.Calcetto,5500);
  assert.equal(own.food.enabled,false);
  assert.equal(own.members[0].role,'owner');
  assert.equal(own.listed,false);
});
