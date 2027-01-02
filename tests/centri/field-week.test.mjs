import test from 'node:test';
import assert from 'node:assert/strict';
import {center,context,execute,view} from '../../lib/centri/hub.mjs';
import {quote,slots,onlineSlot} from '../../lib/centri/book.mjs';
import {dayWindows,scheduled,normalizeFieldWeek} from '../../public/centri/schedule.mjs';
import * as client from '../../public/centri/quotes.mjs';
import {occupancy} from '../../public/centri/occupancy.mjs';
import {readCatalog} from '../../lib/portale/catalog.mjs';
import {bookingImport} from '../../lib/portale/booking-import.mjs';

const ctx=context(new Date('2027-01-03T08:30:00Z'));
const owner={id:'o',role:'owner',name:'Titolare'},player={id:'p',role:'player',name:'Utente'};
const slot={resourceId:'pal',date:'2027-01-04',sport:'Calcetto',start:'17:30',end:'19:00'};
const band=(start,end,price)=>({start,end,rates:{Calcetto:price}});
const week=(monday=[band('10:00','18:00',4000),band('18:00','21:00',7000)])=>[monday,[],null,null,null,null,null];
function fixture(){
  const c=center(owner,{name:'Prova',city:'Bergamo'},ctx);
  c.id='comun-nuovo';c.listed=true;
  c.resources=['pal','altro'].map(id=>({id,name:id,active:true,indoor:true,sports:['Calcetto','Tennis'],rates:{Calcetto:6000,Tennis:1500}}));
  const set=(weekly,who=owner)=>execute(c,who,{type:'settings',resources:[{...c.resources[0],weekly},c.resources[1]],settings:c.settings},ctx);
  const store={load:async()=>({data:c,revision:1}),all:async()=>[c]};
  return {c,set,store};
}

test('Disponibilità per campo, intersezione col centro, pause, ripristino e capacità',()=>{
  const {c,set}=fixture();
  const original=slots(c,player,slot,ctx);
  const bands=[band('07:00','12:00',4000),band('17:00','24:00',5000)];
  set(week(bands));
  assert.deepEqual(dayWindows(c,slot.date,'pal'),[{start:'09:00',end:'12:00'},{start:'17:00',end:'23:00'}]);
  assert.equal(onlineSlot(c,{...slot,start:'11:30',end:'12:30'}),false);
  assert.equal(scheduled(c,slot.date,'11:30','17:30','pal'),false);
  assert.equal(scheduled(c,slot.date,'11:30','17:30','altro'),true);
  assert.deepEqual(slots(c,player,{...slot,date:'2027-01-05'},ctx),[]);
  assert.deepEqual(slots(c,owner,{...slot,date:'2027-01-05'},ctx),[]);
  assert.deepEqual(slots(c,player,{...slot,date:'2027-01-06'},ctx),original);
  assert.equal(occupancy(c,[slot.date,'2027-01-05'],[]).availableMinutes,(9+14+14)*60);
  assert.throws(()=>execute(c,owner,{type:'block',note:'Manutenzione',...slot,start:'12:00',end:'13:00'},ctx),/campo/);
  set(undefined);
  assert.deepEqual(c.resources[0].weekly,week(bands));
  set(null);
  assert.equal(c.resources[0].weekly,undefined);
  assert.deepEqual(slots(c,player,slot,ctx),original);
});

test('Prezzo proporzionale per sport e anteprima coerente con offerta, catalogo e prenotazione',async()=>{
  const {c,set,store}=fixture();
  set(week());
  assert.equal(quote(c,player,slot,ctx).standard,9000);
  assert.equal(quote(c,owner,{...slot,sport:'Tennis'},ctx).standard,2250);
  c.settings.discounts=[{resourceId:'pal',start:'17:00',end:'20:00',price:5000,hours:48}];
  const price=quote(c,player,slot,ctx);
  assert.equal(price.total,7000);
  const visible=view(c,player,ctx);
  assert.deepEqual(client.quote(visible,player,slot,ctx),price);
  assert.deepEqual(client.slots(visible,player,slot,ctx),slots(c,player,slot,ctx));
  const catalog=await readCatalog(store,slot.date,90,ctx);
  const field=catalog.venues[0].fields[0];
  assert.equal(field.options.find(a=>a.start===slot.start&&a.sport===slot.sport).total,price.total);
  assert.ok(field.options.every(a=>a.start>='10:00'&&a.end<='21:00'));
  const {id}=execute(c,player,{type:'book',...slot,name:'Utente',phone:'3000000001',parts:1,total:1},ctx);
  const saved=c.bookings.find(b=>b.id===id);
  assert.equal(saved.total,price.total);
  assert.throws(()=>set(week([])),/Impegno già presente/);
  assert.deepEqual(c.resources[0].weekly,week());
  set(week([band('10:00','21:00',3000)]));
  assert.equal(saved.total,price.total);
  assert.equal(quote(c,player,slot,ctx).total,4500);
});

test('Regole non valide e dati del campo riservato esclusi dal catalogo e dal profilo giocatore',async()=>{
  const {c,set,store}=fixture();
  assert.throws(()=>set(week(),{...player,role:'owner'}),/autorizzata/);
  for(const first of [
    [band('12:00','17:00',2000),band('16:30','18:00',2500)],
    [band('12:15','13:30',2000)], [band('13:00','12:00',2000)],
    [band('12:00','13:00',-1)], [band('12:00','13:00',22.5)],
    [{start:'12:00',end:'13:00',rates:{Golf:1000}}]
  ])assert.throws(()=>set(week(first)),/Lunedì/);
  assert.throws(()=>normalizeFieldWeek([],['Calcetto']),/sette/);
  assert.equal(c.resources[0].weekly,undefined);
  c.resources[0].public=false;
  set(week([band('10:00','20:00',314159)]));
  assert.doesNotMatch(JSON.stringify(view(c,player,ctx)),/314159|"pal"/);
  assert.doesNotMatch(JSON.stringify(await readCatalog(store,slot.date,90,ctx)),/314159|"pal"/);
  assert.deepEqual(slots(c,player,slot,ctx),[]);
  assert.ok(slots(c,owner,slot,ctx).length);
  c.listed=false;
  assert.deepEqual((await readCatalog(store,slot.date,90,ctx)).venues,[]);
});

test('Anteprima CSV calcola la tariffa e rifiuta gli orari fuori dalle fasce',async()=>{
  const {c,set,store}=fixture();
  set(week());
  const rows=[{...slot,line:1},{...slot,date:'2027-01-05',line:2}];
  const response=await bookingImport(store,owner,{centerId:c.id,revision:1,action:{type:'bookingPreview',rows}},ctx);
  const {result}=await response.json();
  assert.equal(result.rows[0].total,9000);
  assert.equal(result.rows[1].status,'conflict');
  assert.equal(c.bookings.length,0);
});
