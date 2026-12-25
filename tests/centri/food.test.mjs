import {test} from 'node:test';
import assert from 'node:assert/strict';
import {foodAction,foodView,seedFood} from '../../lib/centri/food.mjs';
import {renderFood} from '../../public/centri/food.mjs';

const guest={id:'a',name:'Cliente',role:'player'},other={...guest,id:'b'},staff={id:'s',role:'staff'},manager={id:'m',role:'owner'};
let next=1;
const ctx={today:'2026-12-25',time:'10:00',now:'2026-12-25T09:00:00Z',id:()=>String(next++)};
const table={type:'food.reserve',date:ctx.today,start:'18:00',guests:2,name:'Cliente',phone:'00000000',items:[{id:'m0',qty:2}]};
function setup(){
  const c={bookings:[{id:'game',userId:guest.id,status:'confirmed',date:ctx.today,start:'16:00',end:'17:00'}],notifications:[]};
  seedFood(c,ctx);
  const act=(u,a)=>foodAction(c,u,a,ctx);
  return {c,act,read:u=>foodView(c,u,ctx).food};
}
test('Tavoli privati, prezzo autoritativo e sconto vincolato a partita valida',()=>{
  const {c,act,read}=setup();
  const linked={...table,bookingId:'game',total:1,rate:100};
  assert.throws(()=>act(other,{...linked,desk:true}));
  assert.throws(()=>act(guest,{...linked,date:'2026-12-26'}));
  const result=act(guest,linked);
  assert.equal(result.total,1440);
  assert.throws(()=>act(guest,linked));
  assert.equal(read(other).reservations.length,0);
  assert.equal(read(staff).reservations.length,1);
  assert.equal(JSON.stringify(read({})).includes('00000000'),false);
  c.bookings[0].status='cancelled';
  assert.equal(read(guest).reservations[0].total,1600);
  const change={type:'food.status',id:result.id,status:'cancelled'};
  assert.throws(()=>act(other,change));
  act(guest,change);
  assert.equal(read(guest).occupancy.length,0);
});
test('Capienza per intervallo, turni adiacenti, orari e riduzioni di posti',()=>{
  const {c,act}=setup();
  c.food.capacity=4;
  act(guest,table);
  act(other,{...table,start:'19:30'});
  act(other,{...table,start:'19:00'});
  assert.throws(()=>act(guest,{...table,start:'19:00',guests:1}));
  assert.throws(()=>act(guest,{...table,start:'22:30'}));
  assert.throws(()=>act(guest,{...table,start:'14:15'}));
  assert.throws(()=>act(guest,{...table,date:'2026-02-31'}));
  const config={...c.food,type:'food.settings',capacity:3};
  assert.throws(()=>act(manager,config));
  assert.throws(()=>act(staff,{...config,capacity:10}));
  act(manager,{...config,capacity:10});
  assert.equal(c.food.capacity,10);
});
test('Menu sospeso, prezzi storici e transizioni della cassa ristorante',()=>{
  const {c,act,read}=setup();
  const {id}=act(guest,table);
  const item={...c.food.menu[0],type:'food.item',price:1200,active:false};
  assert.throws(()=>act(staff,item));
  act(manager,item);
  assert.throws(()=>act(guest,table));
  assert.equal(read(guest).reservations[0].total,1600);
  assert.equal(read(guest).menu.some(i=>i.id==='m0'),false);
  const seated={id,type:'food.status',status:'seated'};
  const paid={...seated,status:'served',total:1600,method:'cash'};
  assert.throws(()=>act(staff,paid));
  assert.throws(()=>act(guest,seated));
  act(staff,seated);
  assert.throws(()=>act(staff,{...paid,total:100}));
  act(staff,paid);
  assert.throws(()=>act(staff,paid));
  assert.equal(read(staff).reservations[0].method,'cash');
});
test('Compatibilità demo e rendering tavolo collegato',()=>{
  const {c,read}=setup();
  delete c.food;
  assert.equal(read(guest).enabled,false);
  c.demo=true;
  const h={tab:'food',c:{...c,food:read(guest)},u:guest,today:ctx.today,time:ctx.time,foodBookingId:'game',
    icon:()=>'',esc:s=>s,eur:String,date:String};
  assert.match(renderFood(h),/Sconto partita/);
  assert.equal(h.meal.start,'17:00');
  assert.match(renderFood({...h,tab:'kitchen',u:manager,isStaff:true}),/Servizio/);
});
test('Comanda modificabile dallo staff con prezzi salvati e sconto',()=>{
  const {c,act,read}=setup();
  const {id}=act(guest,{...table,bookingId:'game'});
  const order={id,type:'food.order',items:[...table.items,{id:'m1',qty:1,price:0}]};
  act(manager,{...c.food.menu[0],type:'food.item',price:1200});
  assert.throws(()=>act(guest,order));
  assert.equal(act(staff,order).total,2295);
  assert.equal(read(guest).reservations[0].subtotal,2550);
  act(staff,{type:'food.status',id,status:'cancelled'});
  assert.throws(()=>act(staff,order));
});
