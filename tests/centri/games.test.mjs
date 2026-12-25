import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bookAction} from '../../lib/centri/book.mjs';
import {actor,center,context,demoCenters} from '../../lib/centri/hub.mjs';
import {gameAction,gamesView,syncGames,seedGames} from '../../lib/centri/games.mjs';
import {renderGames,gameButton} from '../../public/centri/games.mjs';

function setup(){
  const ctx=context(new Date('2027-01-08T11:00:00Z'));
  const admin={id:'admin',name:'Gestore',email:'gestore@example.invalid',role:'owner'};
  const c=center(admin,{name:'Centro Sportivo',city:'Comun Nuovo',portal:{fields:[
    {name:'Palazzetto',prompt:'Coperto, calcetto 55 €, tennis 20 €'},
    {name:'Tendone',prompt:'Coperto, calcetto 55 €'}]}},ctx);
  const slot={date:'2027-01-10',sport:'Calcetto',resourceId:c.resources[0].id,start:'20:00',end:'21:00'};
  const host={id:'host-id',role:'player',name:'Dati privati'};
  const bookingId=bookAction(c,host,{type:'book',...slot,phone:'+39000000000',note:'Privato'},ctx).id;
  const act=(uid,cmd,data={})=>gameAction(c,actor(c,{id:uid}),{type:'game.'+cmd,...data},ctx);
  const open=(capacity=2)=>act(host.id,'open',{bookingId,capacity}).id;
  const see=uid=>gamesView(c,{id:uid},ctx).games;
  const ui=uid=>({u:{id:uid},c:{...c,games:see(uid)},esc:String,icon:()=>'',date:String,...ctx});
  return {c,ctx,admin,slot,host,bookingId,act,open,see,ui};
}
test('Si apre una sola ricerca da una propria prenotazione futura, anche senza squadra',()=>{
  const {c,ctx,act,host,bookingId,open,ui}=setup();
  const booking=c.bookings[0];
  assert.match(gameButton(ui(host.id),booking),/Apri partita/);
  assert.equal(gameButton(ui('esterno'),booking),'');
  for(const uid of ['','esterno','admin'])assert.throws(()=>act(uid,'open',{bookingId,capacity:1}));
  for(const capacity of [0,-1,'1',.5,31])assert.throws(()=>open(capacity));
  assert.throws(()=>act(host.id,'open',{bookingId,capacity:1,level:'<script>'}));
  c.matches.push({id:'squadra',bookingId});
  assert.throws(()=>open(),/squadra/);
  assert.equal(gameButton(ui(host.id),booking),'');
  c.matches=[];
  c.closures=[{from:booking.date,until:booking.date}];
  assert.throws(()=>open(),/disponibile/);
  c.closures=[];
  for(const status of ['block','cancelled']){
    booking.status=status;
    assert.throws(()=>open());
  }
  booking.status='confirmed';
  ctx.today=booking.date;ctx.time=booking.start;
  assert.throws(()=>open());
  ctx.time='19:59';
  open();
  assert.throws(()=>open(),/già/);
  assert.match(gameButton(ui(host.id),booking),/Gestisci/);
  assert.deepEqual(c.profiles,[]);assert.deepEqual(c.teams,[]);
});
test('Una persona, un posto. Capienza, privacy e ritiro non cambiano la prenotazione',()=>{
  const {c,host,act,open,see,ui,bookingId,ctx}=setup();
  const before=structuredClone(c.bookings),id=open();
  const join=(uid,name='Mario')=>act(uid,'join',{id,name});
  assert.throws(()=>join(host.id));
  assert.throws(()=>join(''));
  for(const name of ['','+390000000','a@b.it','<script>','x'.repeat(31)])assert.throws(()=>join('a',name));
  join('player-a','Nicolò D’Alba');
  assert.throws(()=>join('player-a'));
  assert.equal(see('')[0].remaining,1);
  assert.equal(see('player-a')[0].joined,true);
  assert.equal(see(host.id)[0].players[0].name,'Nicolò D’Alba');
  for(const uid of ['','player-a','admin','player-b']){
    const text=JSON.stringify(see(uid));
    for(const secret of ['player-a','host-id','Dati privati','Nicolò',bookingId,'+3900','Privato','shares','players'])assert.ok(!text.includes(secret));
  }
  assert.match(renderGames(ui('player-b')),/Ultimo posto/);
  assert.match(renderGames(ui('')),/Accedi e iscriviti/);
  join('player-b');
  assert.equal(see('other').length,0);
  assert.equal(see(host.id)[0].remaining,0);
  assert.throws(()=>join('extra'),/esauriti/);
  assert.throws(()=>act('other','leave',{id}));
  assert.match(renderGames(ui(host.id)),/Al completo/);
  assert.match(renderGames(ui('player-a')),/Ritira iscrizione/);
  ctx.now='2027-01-08T16:00:00Z';
  act('player-a','leave',{id});
  assert.equal(see('other')[0].openedAt,ctx.now);
  join('extra');
  assert.deepEqual(c.bookings,before);
  assert.ok(c.notifications.some(n=>n.userId===host.id&&n.text.includes('completo')));
  assert.ok(c.notifications.some(n=>n.userId==='player-a'&&n.text.includes('ritirato')));
});
test('Chi organizza può chiudere conservando le adesioni oppure ritirare e avvisare tutti',()=>{
  const {c,host,act,open,see}=setup();
  const id=open();
  act('a','join',{id,name:'Luca'});
  for(const cmd of ['close','cancel','reopen'])assert.throws(()=>act('a',cmd,{id}));
  act(host.id,'close',{id});
  assert.equal(see('a')[0].joined,true);
  assert.equal(see('b').length,0);
  assert.throws(()=>act('b','join',{id,name:'Lara'}));
  act(host.id,'reopen',{id});
  assert.equal(see('b')[0].remaining,1);
  act(host.id,'cancel',{id});
  assert.equal(see('a').length,0);
  assert.ok(c.notifications.some(n=>n.userId==='a'&&n.text.includes('annullata')));
  assert.equal(c.bookings[0].status,'confirmed');
  assert.notEqual(open(),id);
});
test('Durante la chiusura la partita è sospesa e chi è già iscritto può rinunciare',()=>{
  const {c,host,act,open,see}=setup();
  const id=open();
  act('a','join',{id,name:'Luca'});
  c.closures=[{from:'2027-01-09',until:'2027-01-10'}];
  assert.equal(see('')[0],undefined);
  assert.equal(see(host.id)[0].paused,true);
  assert.throws(()=>act('b','join',{id,name:'Lara'}));
  act('a','leave',{id});syncGames(c,context(new Date('2027-01-08T16:00Z')));
  c.closures=[];
  assert.equal(see('other')[0].remaining,2);
});
test('Spostamento e annullamento ritirano la ricerca con un unico avviso, anche in caso di ripristino',()=>{
  for(const change of [{start:'19:30',end:'20:30'},{status:'cancelled'}]){
    const {c,ctx,act,open,see}=setup();
    const id=open();
    act('a','join',{id,name:'Luca'});
    Object.assign(c.bookings[0],change);
    assert.deepEqual(see('a'),[]);
    assert.throws(()=>act('b','join',{id,name:'Lara'}));
    syncGames(c,ctx);syncGames(c,ctx);
    assert.equal(c.notifications.filter(n=>n.userId==='a'&&n.text.includes('ritirata')).length,1);
    Object.assign(c.bookings[0],{status:'confirmed',start:'20:00',end:'21:00'});
    assert.deepEqual(see('a'),[]);
    assert.equal(c.games[0].players.length,0);
  }
});
test('Una partita già iniziata non riceve iscrizioni e a fine turno i nomi vengono rimossi',()=>{
  const {c,ctx,act,open,see}=setup();
  const id=open();
  act('a','join',{id,name:'Luca'});
  ctx.today='2027-01-10';ctx.time='20:00';
  assert.equal(see('a').length,0);
  assert.throws(()=>act('b','join',{id,name:'Lara'}));
  ctx.time='21:00';syncGames(c,ctx);
  assert.equal(c.games[0].players.length,0);
});
test('Una persona non può accettare due impegni nello stesso centro alla stessa ora',()=>{
  const {c,ctx,admin,act,open,slot}=setup();
  const id=open();
  const second=bookAction(c,admin,{...slot,resourceId:c.resources[1].id,type:'book',userId:'other-host',name:'Altro'},ctx);
  const id2=act('other-host','open',{bookingId:second.id,capacity:2}).id;
  assert.throws(()=>act('other-host','join',{id,name:'Marco'}),/impegno/);
  act('a','join',{id,name:'Sara'});
  assert.throws(()=>act('a','join',{id:id2,name:'Sara'}),/impegno/);
  c.matches=[{bookingId:second.id,players:[{uid:'already',answer:'yes'}]}];
  assert.throws(()=>act('already','join',{id,name:'Mario'}),/impegno/);
});
test('Le due prenotazioni di esempio nascono una sola volta nella prova isolata, dopo la chiusura',()=>{
  const ctx=context(new Date('2026-12-25T10:00:00Z'));
  const user={role:'owner',id:'prova',name:'Prova',email:'demo@example.invalid'};
  const [c,other]=demoCenters(user,ctx);
  const real=setup().c;
  c.closures=[{from:'2026-12-25',until:'2027-01-03'}];
  const before=c.bookings.length,notifications=c.notifications.length;
  for(const v of [real,other]){
    const saved=structuredClone(v);seedGames(v,user,ctx);
    assert.deepEqual(v,saved);
  }
  seedGames(c,user,ctx);seedGames(c,user,ctx);
  assert.equal(c.bookings.length,before+2);
  assert.ok(c.bookings.slice(-2).every(b=>b.date>'2027-01-03'&&!b.whatsapp));
  assert.equal(c.notifications.length,notifications);
  const game=gamesView(c,user,ctx).games[0];
  assert.equal(game.remaining,2);assert.equal(game.mine,false);
  gameAction(c,user,{type:'game.join',id:game.id,name:'Enzo'},ctx);
  assert.equal(gamesView(c,user,ctx).games[0].remaining,1);
  gameAction(c,user,{type:'game.open',bookingId:c.bookings.at(-1).id,capacity:1},ctx);
  assert.equal(gamesView(c,user,ctx).games[1].mine,true);
});
