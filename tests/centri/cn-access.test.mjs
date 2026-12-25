import test from 'node:test';
import assert from 'node:assert/strict';
import {actor,card,center,context,execute,view} from '../../lib/centri/hub.mjs';
import {bookAction,quote,slots} from '../../lib/centri/book.mjs';
import {search} from '../../lib/centri/search.mjs';
import {startCheckout} from '../../lib/centri/stripe.mjs';
import {deliver} from '../../lib/centri/outbox.mjs';
import {renderBook,resetBooking} from '../../public/centri/player.mjs';
import {suggestions} from '../../public/centri/suggestions.mjs';
import {gameButton} from '../../public/centri/games.mjs';

const ctx=context(new Date('2027-01-03T08:30:00Z'));
const owner={id:'owner',name:'Gestore',email:'centro@example.test',role:'owner'};
const client={id:'client',name:'Cliente',role:'player'};
const next={id:'second',name:'Ospite',role:'player'};
const slot={date:'2027-01-09',start:'17:00',end:'18:00',resourceId:'pal',sport:'Calcetto',phone:'3000000000'};
const internal={...slot,resourceId:'interno'};
const long={...slot,end:'19:00'};
const ui={ctx,today:ctx.today,time:ctx.time,centers:[],icon:()=>'',esc:String,eur:String,date:String};
function setup(){
  const c=center(owner,{name:'Comun Nuovo',city:'Comun Nuovo'},ctx);
  c.listed=true;
  c.publicMinutes=[60,90];
  c.resources=[
    {id:'pal',name:'Palazzetto',active:true,indoor:true,sports:['Calcetto'],rates:{Calcetto:5500}},
    {id:'interno',name:'Riservato',public:false,active:true,indoor:true,sports:['Calcetto','Privato'],rates:{Calcetto:3600,Privato:4000}}
  ];
  c.settings.discounts=[{resourceId:'interno',price:3000,start:'09:00',end:'23:00',hours:4}];
  const go=(u,type,data={})=>execute(c,u,{type,...data},ctx);
  const read=u=>view(c,actor(c,u),ctx);
  return {c,go,read};
}

test('I campi interni e le loro prenotazioni restano visibili solo allo staff dopo il salvataggio delle tariffe',async()=>{
  const {c,go,read}=setup();
  const booking=go(owner,'book',{...internal,userId:client.id,whatsapp:true});
  go(owner,'series',{...internal,userId:client.id,date:'2027-01-12',until:'2027-01-26'});
  const resources=c.resources.map(({public:visibility,...r})=>r);
  go(owner,'settings',{resources,settings:c.settings});
  assert.equal(c.resources[1].public,false);
  assert.deepEqual(card(c,client).sports,['Calcetto']);
  for(const u of [client,next,{}]){
    const visible=read(u);
    assert.deepEqual(visible.resources.map(r=>r.id),['pal']);
    assert.deepEqual(visible.publicMinutes,[60,90]);
    assert.deepEqual(visible.bookings,[]);
    assert.deepEqual(visible.series,[]);
    assert.deepEqual(visible.settings.discounts,[]);
    assert.doesNotMatch(JSON.stringify(visible),/Riservato|interno|Privato/);
  }
  assert.equal(read(owner).bookings.length,4);
  assert.equal(read(owner).resources.length,2);
  assert.ok(slots(c,owner,{...internal,minutes:120},ctx).includes('19:00'));
  const code=c.bookings[0].shares[0].id;
  assert.throws(()=>go(client,'share',{code}),/Quota non trovata/);
  assert.throws(()=>go(client,'cancel',{id:booking.id}),/non trovata/);
  await assert.rejects(startCheckout(c,client,{code},ctx,{}),/quota non disponibile/);
  const env={CENTRI_CHANNELS_JSON:JSON.stringify({[c.id]:{wa:{version:'v22.0',phoneId:'1234',token:'mock',templates:{confirmation:'prenotazione'}}}})};
  let calls=0;
  await deliver(c,ctx,{env,fetcher:async()=>{calls++;return Response.json({})}});
  assert.equal(calls,0);
});

test('Il server rifiuta prenotazioni, abbonamenti, preventivi e liste di attesa non disponibili online',()=>{
  const {c,go}=setup();
  for(const item of [internal,long]){
    const minutes=item===long?120:60;
    assert.deepEqual(slots(c,client,{...item,minutes},ctx),[]);
    assert.throws(()=>quote(c,client,{...item,minutes:60},ctx),/non disponibile/);
    for(const action of ['book','seriesPreview','series']){
      assert.throws(()=>go(client,action,{...item,minutes:60}),/non disponibile/);
      assert.throws(()=>go(owner,action,{...item,asPlayer:true}),/non disponibile/);
    }
    go(owner,'book',item);
    assert.throws(()=>go(client,'wait',item),/non disponibile/);
  }
  assert.equal(c.waitlist.length,0);
  assert.equal(c.bookings.length,2);
  assert.deepEqual(slots(c,client,{...slot,minutes:60},ctx).filter(t=>t>='17:00'&&t<'19:00'),[]);
  go(client,'book',{...slot,start:'19:00',end:'20:30'});
  go(client,'book',{...slot,start:'20:30',end:'21:30'});
  assert.equal(c.bookings.length,4);
});

test('La ricerca applica le regole della singola sede anche se i riepiloghi non contengono le durate',async()=>{
  const {c}=setup(),other=setup().c;
  other.name='Altra sede';
  delete other.publicMinutes;
  other.resources[1].public=true;
  const store={
    async all(){return [c,other].map(({publicMinutes,...data})=>data)},
    async load(id){return {data:id===c.id?c:other}}
  };
  const lookup=minutes=>search(store,owner,{...slot,minutes},ctx);
  const short=await lookup(90);
  assert.deepEqual(short.filter(item=>item.id===c.id).map(item=>item.resourceId),['pal']);
  const extended=await lookup(120);
  assert.equal(extended.length,2);
  assert.ok(extended.every(item=>item.id===other.id));
  assert.equal(bookAction(other,client,{...long,type:'book'},ctx).total,11000);
});

test('Il portale offre 60 e 90 minuti e omette i campi riservati anche nel percorso cliente di un gestore',()=>{
  const {c,read}=setup();
  resetBooking();
  const h={...ui,c:read(owner),u:owner,player:actor(c,owner,true),isStaff:true};
  const page=renderBook(h);
  assert.match(page,/Palazzetto/);
  assert.doesNotMatch(page,/Riservato|Privato|interno/);
  assert.deepEqual([...page.matchAll(/<option value="(\d+)"/g)].map(m=>Number(m[1])),[60,90]);
  assert.deepEqual(suggestions(h,slot.date,10,120,'sera'),[]);
  const offers=suggestions(h,slot.date,10,90,'sera');
  assert.ok(offers.length&&offers.every(item=>item.resourceId==='pal'));
  delete c.publicMinutes;
  assert.match(renderBook({...h,c:read(client)}),/<option value="600"/);
  resetBooking();
});

test('Un vincolo aggiunto sospende le offerte di una lista già attiva senza cancellare i dati',()=>{
  const {c,go,read}=setup();
  for(const item of [internal,long]){
    delete c.publicMinutes;
    c.resources[1].public=true;
    const {id}=go(owner,'book',item);
    go(client,'wait',item);
    go(owner,'cancel',{id});
  }
  assert.equal(c.waitlist.filter(w=>w.status==='offered').length,2);
  c.resources[1].public=false;
  c.publicMinutes=[60,90];
  assert.deepEqual(read(client).waitlist,[]);
  assert.deepEqual(read(next).bookings,[]);
  assert.deepEqual(read(client).notifications,[]);
  bookAction(c,{role:'system'},{type:'tick'},ctx);
  assert.ok(c.waitlist.every(w=>w.status==='waiting'));
  assert.ok(slots(c,next,{...slot,minutes:90},ctx).includes(slot.start));
});

test('Nessuna partita o promozione pubblica su un campo interno, nemmeno tramite identificativi già noti',()=>{
  const {c,go,read}=setup();
  const offer={type:'studio.save',title:'Prova',category:'offer',price:2000,status:'live'};
  for(const item of [internal,long])assert.throws(()=>go(owner,'studio.save',{...offer,...item}),/non disponibili/);
  const {id}=go(owner,'book',{...internal,userId:client.id});
  const open=()=>go(client,'game.open',{bookingId:id,capacity:1});
  assert.throws(open,/non è disponibile/);
  assert.equal(gameButton({...ui,c,u:client},c.bookings[0]),'');
  go(client,'team.profile',{name:client.name,role:'Giocatore',level:3,sport:'Calcetto'});
  const teamId=go(client,'team.create',{name:'Rossi',sport:'Calcetto',level:3}).id;
  assert.throws(()=>go(client,'team.match',{bookingId:id,teamId,capacity:5}),/non disponibile/);
  c.resources[1].public=true;
  const game=open();
  go(owner,'studio.save',{...offer,...internal,start:'19:00',end:'20:00'});
  assert.equal(read(next).games.length,1);
  assert.equal(read(next).studio.length,1);
  c.resources[1].public=false;
  assert.deepEqual(read(client).games,[]);
  assert.deepEqual(read(next).games,[]);
  assert.deepEqual(read(next).studio,[]);
  assert.equal(read(owner).studio[0].available,false);
  assert.throws(()=>go(next,'game.join',{id:game.id,name:'Luca'}),/sospese/);
});
