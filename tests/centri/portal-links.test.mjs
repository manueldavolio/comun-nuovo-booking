import test from 'node:test';
import assert from 'node:assert/strict';
import {bindBook,openPortalLink,renderBook,resetBooking} from '../../public/centri/player.mjs';
import {renderGames} from '../../public/centri/games.mjs';

const link={vista:'book',da:'portale',campo:'pal',sport:'Calcetto',data:'2027-01-21',ora:'10:30',durata:'90'};
const game={id:'open-1',sport:'Calcetto',field:'Palazzetto',date:link.data,start:'18:00',end:'19:00',remaining:1,count:0,capacity:1};

function page(t,tab='book'){
  resetBooking();
  const c={name:'Centro',city:'Comun Nuovo',address:'Via Azzurri 2006',settings:{},points:{},publicMinutes:[60,90],
    resources:[
      {id:'pal',name:'Palazzetto',active:true,sports:['Tennis','Calcetto'],rates:{Tennis:2200,Calcetto:6000}},
      {id:'priv',name:'Riservato',active:true,public:false,sports:['Calcetto'],rates:{Calcetto:4000}},
      {id:'off',name:'Inattivo',active:false,sports:['Calcetto'],rates:{Calcetto:4000}}
    ],games:[{...game}],bookings:[],waitlist:[],closures:[]};
  const u={id:'guest',role:'player'},ctx={today:'2027-01-03',time:'10:00',now:'2027-01-03T09:00:00Z'};
  const dialogs=[],messages=[],scrolls=[],buttons={};
  let html;
  const root={
    querySelector:q=>({scrollIntoView:()=>scrolls.push(q)}),
    querySelectorAll:q=>{
      if(q==='article[data-game-id]')return [...html.matchAll(/data-game-id="([^"]+)"/g)].map(([,gameId])=>
        ({dataset:{gameId},scrollIntoView:()=>scrolls.push(gameId)}));
      if(q!=='#continue,#mobile-continue'&&q!=='#recurring')return [];
      return q.split(',').map(key=>buttons[key]={dataset:{}});
    }
  };
  globalThis.document=root;
  t.after(()=>{delete globalThis.document;resetBooking()});
  const h={single:true,staff:false,tab,c,u,player:u,centers:[c],ctx,...ctx,esc:String,icon:()=>'',date:String,eur:String,
    render(){html=tab==='book'?renderBook(h):renderGames(h);if(tab==='book')bindBook(h)},
    run(){assert.fail('Nessuna operazione automatica')},login(){assert.fail('Nessun accesso automatico')},
    modal(...args){dialogs.push(args);return {querySelector:()=>({})}},toast:text=>messages.push(text)};
  function enter(params){
    resetBooking();h.render();
    openPortalLink(h,new URLSearchParams(params),root);
    assert.equal(dialogs.length,0);
    return html;
  }
  return {h,c,dialogs,messages,scrolls,buttons,enter,get html(){return html}};
}

test('Il portale preseleziona giorno, sport, durata e ora anche al mattino. Il prezzo deriva dal centro',t=>{
  const p=page(t);
  const original=structuredClone(p.c);
  const html=p.enter({...link,total:'1',prezzo:'1',userId:'admin'});
  assert.match(html,/data-day="2027-01-21" aria-pressed="true"/);
  assert.match(html,/data-sport="Calcetto" aria-pressed="true"/);
  assert.match(html,/option value="90" selected/);
  assert.match(html,/data-pick="10:30" data-field="pal" aria-pressed="true"/);
  assert.match(html,/10:30 – 12:00 · 90 min/);
  assert.match(html,/Calcetto · Palazzetto/);
  assert.match(html,/Prenota · 9000/);
  assert.doesNotMatch(html,/booking-box|Riservato|Inattivo|Anteprima/);
  assert.deepEqual(p.scrolls,['.recap']);
  assert.deepEqual(p.c,original);
  p.c.bookings.push({resourceId:'pal',date:link.data,start:'11:00',end:'12:00',status:'block'});
  p.h.render();
  assert.doesNotMatch(p.html,/mobile-continue/);
  assert.equal(p.scrolls.length,1);
});

test('Orario occupato, già trascorso, riservato in lista o centro chiuso lasciano visibili le alternative',t=>{
  const p=page(t);
  const slot={resourceId:'pal',date:link.data,start:'11:00',end:'12:00'};
  p.c.bookings=[{...slot,status:'confirmed'}];
  assert.doesNotMatch(p.enter(link),/mobile-continue/);
  assert.match(p.html,/data-day="2027-01-21" aria-pressed="true"/);
  p.c.bookings=[];
  p.c.waitlist=[{...slot,userId:'altro',status:'offered',expiresAt:'2027-01-03T09:05:00Z'}];
  assert.doesNotMatch(p.enter(link),/mobile-continue/);
  assert.doesNotMatch(p.enter({...link,data:p.h.today,ora:'09:30'}),/mobile-continue/);
  p.c.closures=[{from:link.data,until:link.data,reason:'Chiusura'}];
  assert.match(p.enter(link),/Centro chiuso/);
  assert.equal(p.messages.length,4);
  assert.ok(p.messages.every(text=>text.includes('non è più disponibile')));
});

test('Campi riservati o inattivi, sport, date, durate e orari non validi non entrano nel riepilogo',t=>{
  const p=page(t);
  for(const entry of [{campo:'priv'},{campo:'off'},{campo:'inesistente'},{sport:'Padel'},{sport:'<img onerror=alert(1)>'},
    {data:'2026-12-31'},{data:'2027-02-29'},{data:'2027-15-01'},{data:'2028-01-04'},{data:'2027-01-01T10:00'},
    {durata:'9e1'},{durata:'120'},{ora:'10:15'},{ora:'22:00'},{ora:'<script>'}]){
    assert.doesNotMatch(p.enter({...link,...entry}),/mobile-continue|<script>|onerror=|Riservato|Inattivo/);
    assert.match(p.messages.pop(),/non è disponibile/);
  }
  assert.doesNotMatch(p.enter([...Object.entries(link),['campo','priv']]),/mobile-continue/);
  assert.deepEqual(p.scrolls,[]);
});

test('I link ordinari, le quote, i rientri dal pagamento, gli altri portali e il gestore restano invariati',t=>{
  const p=page(t);
  for(const extra of [{da:'altro'},{vista:'games'},{paid:'1'},{quota:'x'}])
    assert.doesNotMatch(p.enter({...link,provaOrario:'1',...extra}),/mobile-continue|Anteprima/);
  p.enter({vista:'book',da:'portale'});
  p.h.staff=true;
  assert.doesNotMatch(p.enter({...link,provaOrario:'1'}),/mobile-continue|Anteprima/);
  p.h.staff=false;p.h.single=false;
  assert.doesNotMatch(p.enter({...link,provaOrario:'1'}),/mobile-continue|Anteprima/);
  assert.deepEqual(p.messages,[]);
  assert.deepEqual(p.scrolls,[]);
});

test('In anteprima i pulsanti desktop, mobile e abbonamento mostrano solo il rimando fisso al centro',t=>{
  const p=page(t);
  assert.match(p.enter({...link,provaOrario:'1',url:'https://example.invalid'}),/Anteprima/);
  p.h.render();
  assert.match(p.html,/Concludi la prova/);
  assert.match(p.html,/Fine prova · 9000/);
  assert.match(p.html,/href="\/gioca">Torna al portale/);
  assert.doesNotMatch(p.html,/Prenota ·/);
  for(const key of ['#continue','#mobile-continue','#recurring']){
    p.buttons[key].onclick();
    const [title,body,submit]=p.dialogs.pop();
    assert.match(title,/Anteprima/);
    assert.match(body,/Nessun campo è stato prenotato/);
    assert.match(body,/seleziona di nuovo/);
    assert.deepEqual([...body.matchAll(/href="([^"]+)"/g)].map(m=>m[1]),['https://prenotazionicomunnuovo.vercel.app/centri/apri?vista=book']);
    assert.equal(submit,undefined);
  }
  assert.doesNotMatch(p.enter(link),/Anteprima/);
  p.buttons['#continue'].onclick();
  assert.equal(p.dialogs[0][0],'Completa la prenotazione');
  assert.equal(typeof p.dialogs[0][2],'function');
});

test('Solo una partita attiva e presente in bacheca riceve lo scorrimento. Nessuna iscrizione automatica',t=>{
  const p=page(t,'games');
  const params={vista:'games',da:'portale',partita:game.id};
  p.enter(params);
  assert.deepEqual(p.scrolls,[game.id]);
  for(const changes of [{closed:true},{paused:true},{remaining:0},{date:'2027-01-02'}]){
    p.c.games=[{...game,...changes,mine:true}];
    p.enter(params);
    assert.match(p.messages.pop(),/partita/);
  }
  p.enter({...params,partita:'"]<script>'});
  assert.match(p.messages.pop(),/partita/);
  assert.deepEqual(p.scrolls,[game.id]);
});
