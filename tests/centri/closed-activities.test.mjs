import test from 'node:test';
import assert from 'node:assert/strict';
import {teamAction,teamView} from '../../lib/centri/team.mjs';
import {gameAction} from '../../lib/centri/games.mjs';
import {studioAction,studioView} from '../../lib/centri/studio.mjs';
import {foodAction,foodView,seedFood} from '../../lib/centri/food.mjs';
import {renderFood} from '../../public/centri/food.mjs';
import {renderStudio} from '../../public/centri/studio.mjs';

const admin={id:'staff',role:'owner',name:'Gestore'};
const host={id:'host',role:'player',name:'Capitano'};
const guest={id:'guest',role:'player',name:'Luca'};
const other={id:'other',role:'player',name:'Marco'};
const holiday={from:'2026-12-25',until:'2027-01-01'};
const ui={esc:String,date:String,eur:String,icon:()=>''};

function setup(){
  let n=0;
  const ctx={today:holiday.from,time:'10:00',now:'2026-12-25T09:00:00Z',id:()=>String(++n)};
  const slot={sport:'Calcetto',status:'confirmed',date:holiday.until,start:'18:00',end:'19:00'};
  const c={id:'cn',name:'Centro',notifications:[],profiles:[],teams:[],matches:[],challenges:[],closures:[],
    resources:['a','b'].map(id=>({id,name:id,active:true,sports:['Calcetto'],rates:{Calcetto:5500}})),
    bookings:[{...slot,id:'one',resourceId:'a',userId:host.id},{...slot,id:'two',resourceId:'b',userId:other.id,start:'18:30',end:'19:30'}]};
  const team=(u,cmd,data)=>teamAction(c,u,{type:'team.'+cmd,...data},ctx);
  const game=(u,cmd,data)=>gameAction(c,u,{type:'game.'+cmd,...data},ctx);
  for(const u of [host,guest,other])team(u,'profile',{name:u.name,sport:'Calcetto',role:'Giocatore',level:3});
  const teamId=team(host,'create',{name:'Rossi',sport:'Calcetto',level:3}).id;
  team(guest,'join',{code:c.teams[0].code});
  const match=()=>team(host,'match',{teamId,bookingId:'one',capacity:5}).id;
  const studio=(u,cmd,data)=>studioAction(c,u,{type:'studio.'+cmd,...data},ctx);
  const food=(u,data)=>foodAction(c,u,{type:'food.reserve',date:holiday.from,start:'18:00',phone:'00000000',guests:2,...data},ctx);
  return {c,ctx,team,game,match,studio,food};
}

test('Squadra e partita aperta non possono condividere il campo né un giocatore a orari sovrapposti',()=>{
  const {c,team,game,match}=setup();
  const first=game(host,'open',{bookingId:'one',capacity:2});
  assert.throws(match,/già organizzata/);
  game(host,'cancel',first);
  const matchId=match();
  const playerId=c.matches[0].players.find(p=>p.uid===guest.id).id;
  const id=game(other,'open',{bookingId:'two',capacity:2}).id;
  game(guest,'join',{id,name:'Luca'});
  game(other,'close',{id});
  const attend=()=>team(guest,'respond',{matchId,playerId,answer:'yes'});
  assert.throws(attend,/già confermato/);
  assert.equal(c.matches[0].players[1].answer,'pending');
  game(guest,'leave',{id});
  attend();
  game(other,'reopen',{id});
  assert.throws(()=>game(guest,'join',{id,name:'Luca'}),/impegno/);
});

test('Chiusura del centro sospende sfide, richieste e adesioni senza perdere le convocazioni',()=>{
  const {c,team,match}=setup();
  c.closures=[holiday];
  assert.throws(match,/Centro chiuso/);
  c.closures=[];
  const matchId=match(),playerId=c.matches[0].players[1].id;
  team(host,'recruit',{matchId,role:'Giocatore'});
  team(host,'challenge',{matchId});
  c.closures=[holiday];
  assert.equal(teamView(c,{}).matches.length,0);
  assert.equal(teamView(c,guest).matches[0].paused,true);
  assert.equal(teamView(c,host).challenges.length,0);
  assert.throws(()=>team(other,'enter',{matchId}),/Centro chiuso/);
  assert.throws(()=>team(guest,'respond',{matchId,playerId,answer:'yes'}),/Centro chiuso/);
  team(guest,'respond',{matchId,playerId,answer:'no'});
  c.closures=[];
  assert.equal(teamView(c,{}).matches[0].need,'Giocatore');
  assert.equal(teamView(c,{}).challenges.length,1);
});

test('Promozioni e tornei sospesi conservano gli iscritti e tornano visibili dopo la riapertura',()=>{
  const {c,ctx,studio}=setup();
  const details={category:'tournament',title:'Coppa',date:holiday.until,start:'18:00',end:'19:00',capacity:4,price:0,status:'live'};
  const {id}=studio(admin,'save',details);
  studio(admin,'save',{...details,category:'offer',start:'20:00',end:'21:00',resourceId:'a',sport:'Calcetto'});
  studio(guest,'join',{id,name:'Rossi'});
  studio(other,'join',{id,name:'Blu'});
  c.closures=[holiday];
  const view=u=>studioView(c,u,ctx).studio;
  assert.equal(view({}).length,0);
  assert.equal(view(guest)[0].mine,true);
  assert.equal(view(guest)[0].available,false);
  assert.equal(view(admin)[0].entries.length,2);
  assert.throws(()=>studio(admin,'save',{...details,category:'bar'}),/Centro chiuso/);
  assert.throws(()=>studio(host,'join',{id,name:'Verdi'}),/Centro chiuso/);
  assert.throws(()=>studio(admin,'join',{id,name:'Gialli',manual:true,contact:'Andrea'}),/Centro chiuso/);
  assert.throws(()=>studio(admin,'draw',{id}),/Centro chiuso/);
  const html=renderStudio({...ui,...ctx,c:{...c,studio:view(admin)},u:admin,isStaff:true,tab:'studio',propose:()=>{}});
  assert.match(html,/Centro chiuso/);
  assert.doesNotMatch(html,/Crea grafica|Proponi a BGT/);
  studio(guest,'leave',{id});
  c.closures=[];
  assert.equal(view({}).filter(i=>i.available).length,2);
  assert.equal(view(other)[0].count,1);
});

test('Tavoli bloccati per clienti e staff alle due estremità della chiusura, prenotazioni conservate',()=>{
  const {c,ctx,food}=setup();
  seedFood(c,ctx);
  const prior=food(guest);
  c.closures=[holiday];
  for(const date of [holiday.from,'2026-12-28',holiday.until]){
    assert.throws(()=>food(other,{date}),/Centro chiuso/);
    assert.throws(()=>food(admin,{date,desk:true}),/Centro chiuso/);
  }
  const f=foodView(c,guest,ctx).food;
  assert.equal(f.reservations[0].id,prior.id);
  assert.equal(f.reservations[0].status,'reserved');
  const html=renderFood({...ui,...ctx,c:{...c,food:f},u:guest,tab:'food'});
  assert.match(html,/Centro chiuso/);
  assert.match(html,/id="meal-book" disabled/);
  food(other,{date:'2027-01-02'});
});
