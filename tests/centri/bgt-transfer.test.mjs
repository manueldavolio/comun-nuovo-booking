import test from 'node:test';
import assert from 'node:assert/strict';
import {bgtCard} from '../../public/centri/network.mjs';

test('La scheda di prova non contiene identificativi di account o recapiti',()=>{
  const card={centerId:"comun-identita",itemId:"e1",phone:"12345",notes:"privato",venue:"Centro",city:"Bergamo",price:0,start:"11:00",end:"12:00",title:"Incontro",date:"2099-12-10",type:"training"};
  const trial=bgtCard(card,false);
  assert.equal(trial.centerId,"demo");assert.equal(trial.itemId,"demo");
  assert.ok(!('notes' in trial||'phone' in trial));
  assert.throws(()=>bgtCard(card,true));
  const live={...card,centerId:"operativo-"+crypto.randomUUID(),itemId:crypto.randomUUID()};
  assert.equal(bgtCard(live,true).itemId,live.itemId);
  assert.throws(()=>bgtCard({...live,price:null},true));
});

