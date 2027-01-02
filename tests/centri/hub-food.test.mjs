import test from 'node:test';
import assert from 'node:assert/strict';
import {center,context} from '../../lib/centri/hub.mjs';
import {foodAction} from '../../lib/centri/food.mjs';
import {practiceRequest} from '../../lib/portale/practice.mjs';
import {published} from '../../lib/portale/venues.mjs';
import {renderFood} from '../../public/centri/food.mjs';
import {renderStudio} from '../../public/centri/studio.mjs';

const clock=context(new Date('2027-01-08T08:30:00Z'));
const date='2027-01-09';
const account={id:'tp-33333333-3333-4333-8333-333333333333',email:'test@example.invalid',role:'admin',name:'Test'};
const claims={aal:'aal2',session_id:'test'};
const ids=['1','2','3'].map(n=>'tp-venue-d3e00000-0000-4000-8000-00000000b00'+n);
function fixture(){
  const rows=new Map(ids.map(id=>{
    const data={...center({id:'owner'},{name:'Centro di prova',city:'Prova'},clock),id,
      demo:true,listed:false,application:{status:'practice'},members:[],operators:[],publicMinutes:[60,90],
      resources:[{id:'campo',name:'Campo A',active:true,sports:['Calcetto'],rates:{Calcetto:5000}}]};
    return [id,{id,data,revision:1}];
  }));
  const db={
    all:async()=>ids.map(id=>({id})),
    load:async id=>structuredClone(rows.get(id)),
    async save(data,revision){
      if(rows.get(data.id).revision!==revision)return false;
      assert.equal(data.demo,true);
      assert.equal(data.listed,false);
      assert.equal(data.application.status,'practice');
      assert.equal(published(data),false);
      assert.deepEqual(data.notifications,[]);
      rows.set(data.id,{id:data.id,revision:revision+1,data:structuredClone(data)});
      return true;
    },
  };
  const action=async (workspace,a={type:'get'},id=ids[0],session=claims,revision=rows.get(id).revision)=>
    practiceRequest(db,account,'area',{workspace,centerId:id,action:a,revision},session,clock);
  return {action,rows};
}
async function ok(request){
  const res=await request;
  const data=await res.json();
  assert.equal(res.status,200,data.error);
  return data;
}
const ui=(data,tab,panel)=>({practice:true,tab,u:data.u,c:data.center,isStaff:data.u.role!=='player',
  today:clock.today,time:clock.time,esc:String,icon:()=>'',date:String,eur:String,hubEntry:{view:tab,panel,date}});
const sample={type:'food.practiceMenu'};
test('Menu su richiesta solo per il responsabile di una sede di prova vuota',async()=>{
  const {action,rows}=fixture();
  const first=await ok(action('manage'));
  assert.equal(first.center.food.enabled,false);
  assert.match(renderFood(ui(first,'kitchen','menu')),/meal-sample/);
  assert.doesNotMatch(renderFood({...ui(first,'kitchen','menu'),practice:false}),/meal-sample/);
  assert.match(renderFood(ui(await ok(action('play')),'food')),/Gestisci menu e sala/);
  assert.equal((await action('play',sample)).ok,false);
  assert.equal((await action('manage',sample,ids[0],{...claims,aal:'aal1'})).status,403);
  const c=structuredClone(rows.get(ids[0]).data);
  assert.throws(()=>foodAction({...c,id:'comun-nuovo'},{role:'owner',id:'a'},sample,clock),/demo privata/);
  assert.throws(()=>foodAction(c,{role:'staff',id:'a'},sample,clock),/responsabili/);
  const active=await ok(action('manage',sample));
  assert.equal(active.result.added,6);
  assert.equal(active.center.food.enabled,true);
  assert.equal(active.center.food.menu.length,6);
  assert.doesNotMatch(renderFood(ui(active,'kitchen','menu')),/meal-sample/);
  assert.equal((await action('manage',sample,ids[0],claims,first.revision)).status,409);
  assert.equal((await action('manage',sample)).ok,false);
  assert.deepEqual(rows.get(ids[0]).data.food.menu,active.center.food.menu);
  for(const id of ids.slice(1))assert.equal(rows.get(id).revision,1);
});
test('Ordine da giocatore, controllo comanda, servizio e saldo simulato nella stessa sede',async()=>{
  const {action}=fixture();
  const initial=await ok(action('manage',sample));
  const dish=initial.center.food.menu[0];
  const edit={...dish,type:'food.item',price:1250};
  assert.equal((await action('play',edit)).ok,false);
  await ok(action('manage',edit));
  const player=await ok(action('play'));
  const html=renderFood(ui(player,'food'));
  assert.ok(html.includes('value="'+date+'"'));
  assert.match(html,/meal-book/);
  const order=await ok(action('play',{type:'food.reserve',name:'Cliente prova',phone:'00000000',date,start:'19:30',guests:2,items:[{id:dish.id,qty:2}]}));
  const id=order.result.id;
  assert.equal(order.result.total,2500);
  const kitchen=await ok(action('manage'));
  assert.match(renderFood(ui(kitchen,'kitchen','ordini')),/2 × Margherita/);
  const modify={type:'food.order',id,items:[{id:dish.id,qty:3}]};
  assert.equal((await action('play',modify)).ok,false);
  await ok(action('manage',modify));
  await ok(action('manage',{type:'food.status',id,status:'seated'}));
  const settled=await ok(action('manage',{type:'food.status',id,status:'served',method:'cash',total:3750}));
  assert.equal(settled.center.food.reservations[0].status,'served');
  assert.equal(settled.center.food.reservations[0].total,3750);
  assert.equal((await ok(action('manage',{type:'get'},ids[1]))).center.food.reservations.length,0);
});
test('Offerte campo e bar visibili nella sola bacheca privata della sede selezionata',async()=>{
  const {action}=fixture();
  for(const id of ids){
    const offer={type:'studio.save',category:'offer',title:'Ora di prova',price:4000,resourceId:'campo',
      sport:'Calcetto',date,start:'17:00',end:'18:00',status:'live'};
    assert.equal((await action('play',offer,id)).ok,false);
    const saved=await ok(action('manage',offer,id));
    assert.equal(saved.center.studio.length,1);
    const board=await ok(action('play',{type:'get'},id));
    assert.equal(board.center.studio[0].available,true);
    assert.match(renderStudio(ui(board,'board')),/Ora di prova/);
    const bar=await ok(action('manage',{...offer,category:'bar',resourceId:'',sport:'',title:'Promo bar',price:500,capacity:10},id));
    assert.equal(bar.center.studio.length,2);
    assert.doesNotMatch(renderStudio(ui(bar,'studio')),/Affilia il tuo torneo|Proponi a BGT/);
    assert.equal((await action('manage',{type:'sendSocial'},id)).status,403);
  }
});
