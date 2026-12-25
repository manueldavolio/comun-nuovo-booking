import {test} from 'node:test';
import assert from 'node:assert/strict';
import {center,actor,view,execute,context} from "../../lib/centri/hub.mjs";
import {suggestions} from "../../public/centri/suggestions.mjs";
import {quote} from '../../public/centri/quotes.mjs';
import {quote as server} from '../../lib/centri/book.mjs';
const ctx=context(new Date('2027-01-03T08:30:00Z'));
const owner={id:'a',name:'A',email:'a@example.test'},guest={id:'guest',name:'Visitor'};
const venue=()=>center(owner,{name:'Stadio',city:'Comune',portal:{fields:[{name:'Tendone',prompt:'Coperto, calcetto 55 €, tennis 20 €'}]}},ctx);

test("Profili e partner sono della sede e solo il titolare li pubblica",()=>{
  const c=venue(),b=venue(),user=actor(c,guest);
  const a={type:'partner.save',name:'Esempio',url:'https://example.test',description:'Convenzione locale'};
  assert.throws(()=>execute(c,guest,a,ctx));
  assert.throws(()=>execute(c,owner,{...a,url:'javascript:alert(0)'},ctx));
  assert.throws(()=>execute(c,owner,{...a,url:'https://user:pass@example.test'},ctx));
  const {id}=execute(c,owner,a,ctx);
  execute(c,owner,{...a,id,name:'Nuova voce'},ctx);
  assert.equal(view(c,user,ctx).partners[0].name,'Nuova voce');
  assert.equal(view(b,user,ctx).partners.length,0);
  assert.throws(()=>execute(b,owner,{type:'partner.remove',id},ctx));
  execute(c,owner,{type:'partner.remove',id},ctx);
  assert.equal(view(c,user,ctx).partners.length,0);
  assert.throws(()=>execute(c,guest,{type:'social',facebook:'example'},ctx));
  assert.throws(()=>execute(c,owner,{type:'social',facebook:'https://other.invalid/'},ctx));
  execute(c,owner,{type:'social',instagram:'@example.center'},ctx);
  assert.equal(view(c,user,ctx).socials.instagram,'https://www.instagram.com/example.center');
});

test('Il generatore preferisce il buco fra due partite. Lo sconto resta limitato a campo, data, durata e sport',()=>{
  const c=venue(),date='2027-01-06',resourceId=c.resources[0].id;
  for(const [start,end] of [['18:00','19:00'],['20:00','21:00']]){
    execute(c,owner,{type:'block',date,start,end,resourceId,note:'Allenamento'},ctx);
  }
  const h={c:view(c,actor(c,owner),ctx),ctx};
  const items=suggestions(h,date,20,60,'sera');
  assert.equal(items[0].priority,2);assert.equal(items[0].start,'19:00');
  const win=items.find(i=>i.sport==='Calcetto');
  assert.equal(win.price,4400);
  assert.equal(items.find(i=>i.sport==='Tennis').price,1600);
  assert.ok(items.every(i=>i.start!== '18:30'&&i.end<='23:00'));
  execute(c,owner,{...win,type:'studio.save',category:'offer',status:'live'},ctx);
  const u=actor(c,guest), snap=view(c,u,ctx);
  assert.equal(quote(snap,u,win,ctx).total,4400);
  assert.equal(server(c,u,win,ctx).total,4400);
  assert.equal(server(c,u,{...win,sport:'Tennis'},ctx).total,2000);
  assert.equal(server(c,u,{...win,date:'2027-01-07'},ctx).total,5500);
  assert.equal(server(c,u,{...win,end:'20:30'},ctx).total,8250);
  assert.equal(suggestions({c:snap,ctx},date,30,60,'sera').some(i=>i.start==='19:00'&&i.sport==='Calcetto'),false);
});
