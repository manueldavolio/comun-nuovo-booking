import test from 'node:test';
import assert from 'node:assert/strict';
import {center,context} from '../../lib/centri/hub.mjs';
import {portfolio} from '../../lib/portale/portfolio.mjs';
import {occupancy} from '../../public/centri/occupancy.mjs';

const clock=context(new Date('2027-01-08T11:00:00Z'));
const owner={id:'gestore-privato',name:'Persona riservata',email:'riservato@example.invalid'};
const tomorrow='2027-01-09',closed='2027-01-10';
const second='tp-venue-70554f76-0ecd-48ba-b614-770e577af069';
const demo='tp-venue-d3e00000-0000-4000-8000-00000000a001';
const slot=(id,change={})=>({
  id,resourceId:'pal',userId:'giocatore-privato',date:clock.today,start:'10:00',end:'11:00',sport:'Calcetto',
  name:'Cliente riservato',phone:'3000000001',note:'Nota privata',shares:[{id:'segreto'}],
  total:6000,paid:1500,status:'confirmed',...change
});
const check=(b,userId)=>({bookingId:b.id,userId,ownerId:b.userId,sport:b.sport,date:b.date,start:b.start,end:b.end,
  resourceId:b.resourceId,checkedAt:clock.now,code:'segreto'});
function fixture(){
  const c=center(owner,{name:'Centro sportivo',city:'Bergamo'},clock);
  const field={id:'pal',name:'Palestra',active:true,indoor:true,sports:['Calcetto'],rates:{Calcetto:6000},access:'segreto'};
  Object.assign(c,{id:'comun-nuovo',listed:true,publicMinutes:[60,90],
    resources:[field,{...field,id:'private',name:'Riservato',public:false},{...field,id:'off',name:'Riservato',active:false}],
    closures:[{from:closed,until:closed,reason:'Nota privata'}],entrance:{pin:'779355',sealed:'segreto'}});
  c.bookings=[
    slot('closed',{date:closed}),slot('next',{date:tomorrow,start:'09:00',end:'10:30',total:9000,paid:9000}),
    slot('hidden',{resourceId:'private'}),slot('disabled',{resourceId:'off'}),slot('paused',{paused:true}),
    slot('absent',{start:'11:00',end:'12:00',noShowAt:clock.now}),
    slot('cancelled',{status:'cancelled',start:'09:00',end:'10:00'}),slot('checked'),
    slot('block',{status:'block',start:'14:00',end:'15:00'}),
    slot('cleared',{status:'cancelled',beforeCancel:'block'}),slot('later',{date:'2027-01-15'})
  ];
  const byId=id=>c.bookings.find(b=>b.id===id);
  c.visits=[check(byId('checked'),'primo'),check(byId('checked'),'secondo'),check(byId('absent'),'terzo'),
    {...check(byId('next'),'quarto'),start:'14:00'},check(byId('closed'),'quinto')];
  return c;
}
function storeOf(...centers){
  return {
    all:async()=>centers,
    load:async id=>({data:centers.find(c=>c.id===id)}),
    save:async()=>assert.fail('Il riepilogo è di sola lettura')
  };
}
async function read(c,input={}){
  const res=await portfolio(storeOf(c),owner,input,clock);
  assert.equal(res.status,200);
  return (await res.json()).sites[0];
}

test('Agenda del periodo ordinata e senza contatti, minuti e saldi giornalieri corrispondenti al riepilogo',async()=>{
  const c=fixture(),before=structuredClone(c);
  const site=await read(c);
  assert.deepEqual(c,before);
  assert.deepEqual(site.courts,[{name:'Palestra',indoor:true,sports:['Calcetto']}]);
  assert.deepEqual(site.schedule.map(b=>b.id),['cancelled','checked','absent','next','closed']);
  assert.deepEqual(site.schedule[1],{id:'checked',date:clock.today,start:'10:00',end:'11:00',field:'Palestra',sport:'Calcetto',
    total:6000,paid:1500,due:4500,status:'confirmed',checkedIn:true,noShow:false,closed:false});
  assert.equal(site.schedule[0].status,'cancelled');
  assert.equal(site.schedule[2].noShow,true);
  assert.equal(site.schedule[2].checkedIn,false);
  assert.equal(site.schedule[3].checkedIn,false);
  assert.equal(site.schedule[4].closed,true);
  assert.equal(site.review,1);
  assert.equal(site.cancelled,1);
  assert.deepEqual(site.daily[0],{date:clock.today,count:2,total:12000,paid:3000,due:9000,minutes:120,closed:false});
  assert.deepEqual(site.daily[1],{date:tomorrow,count:1,total:9000,paid:9000,due:0,minutes:90,closed:false});
  assert.deepEqual(site.daily[2],{date:closed,count:0,total:0,paid:0,due:0,minutes:0,closed:true});
  for(const key of ['count','total','paid','due'])assert.equal(site.daily.reduce((sum,d)=>sum+d[key],0),site[key]);
  const occ=occupancy({...c,resources:[c.resources[0]]},site.daily.map(d=>d.date),c.bookings.filter(b=>!b.paused));
  for(const key of Object.keys(occ))assert.equal(site[key],occ[key]);
  assert.equal(site.daily.reduce((sum,d)=>sum+d.minutes,0),site.occupiedMinutes);
  assert.deepEqual(site.services,{orders:0,served:0,foodTotal:0,menu:0,offers:0,checkins:1,expected:2});
  assert.doesNotMatch(JSON.stringify(site),/riservat|privat|segreto|779355|3000000001|giocatore|@|Cliente|primo|secondo|access|phone|userId/i);
  assert.deepEqual((await read(c,{date:tomorrow,days:1})).schedule.map(b=>b.id),['next']);
  assert.equal((await read(c,{days:30})).schedule.at(-1).id,'later');
});

test('Il ristoro esclude tavoli senza prodotti, assenze e annullamenti. Sconti ricalcolati e promozioni effettive',async()=>{
  const c=fixture();
  const meal={date:clock.today,subtotal:1200,total:1200,items:[{name:'Riservato',qty:1,price:1200}],name:'Cliente riservato',phone:'3000000001'};
  c.food={enabled:true,menu:[{name:'Riservato',active:true},{name:'Sospeso',active:false}],reservations:[
    {...meal,status:'reserved',bookingId:'checked',rate:25,desk:true},
    {...meal,status:'seated',date:tomorrow},{...meal,status:'served',total:950},
    {...meal,status:'absent'},{...meal,status:'cancelled'},{...meal,status:'reserved',items:[],subtotal:0,total:0},
    {...meal,status:'served',date:'2027-01-15'}
  ]};
  const promotion={type:'offer',date:tomorrow,start:'16:00',end:'17:00',status:'live',capacity:1,price:1900,
    resourceId:'pal',sport:'Calcetto',entries:[],games:[],description:'Riservato'};
  c.studio=[promotion,{...promotion,status:'draft'},{...promotion,date:closed},{...promotion,resourceId:'private'},
    {...promotion,start:'09:00',end:'10:00'},{...promotion,date:'2027-01-01'}];
  c.settings.discounts=['pal','off','private'].map(resourceId=>({resourceId,start:'09:00',end:'22:00',price:3000,hours:3}));
  const before=structuredClone(c);
  const site=await read(c);
  assert.deepEqual(c,before);
  assert.deepEqual(site.services,{orders:2,served:1,foodTotal:3050,menu:1,offers:2,checkins:1,expected:2});
  assert.doesNotMatch(JSON.stringify(site),/Riservato|3000000001|Sospeso/i);
  assert.equal((await read(c,{days:1})).services.foodTotal,1850);
});

test('Ruolo verificato di nuovo dopo la lettura, esclusione delle demo e separazione delle sedi',async()=>{
  const a=fixture(),b={...fixture(),id:second,name:'Altro centro',application:{status:'approved'},bookings:[]};
  const demoVenue={...a,id:demo,listed:false,application:{status:'practice'}};
  const store=storeOf(a,b,demoVenue);
  const readAll=async user=>portfolio(store,user,{},clock);
  for(const who of [{id:'estraneo'},{...owner,desk:true},null])assert.equal((await readAll(who)).status,403);
  const data=await (await readAll({...owner,role:'admin'})).json();
  assert.equal(data.sites.length,2);
  assert.equal(data.sites[0].schedule.length,0);
  assert.equal(data.sites[1].schedule.length,5);
  assert.doesNotMatch(JSON.stringify(data),/d3e00000/);
  const revoked={...storeOf(a),load:async()=>({data:{...a,members:[]}})};
  assert.equal((await portfolio(revoked,owner,{},clock)).status,403);
  assert.equal((await portfolio(store,owner,{},clock,true)).status,403);
  assert.equal((await portfolio(storeOf({...demoVenue,listed:true}),{...owner,role:'admin'},{},clock,true)).status,403);
});
