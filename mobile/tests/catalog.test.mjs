import test from 'node:test';
import assert from 'node:assert/strict';
import {addDays,bookingUrl,dayLabel,fetchCatalog,links,parseCatalog,readFavorites,requestUrl,search,shareText} from '../catalog.mjs';

const date='2027-01-03';
const selection={date,minutes:60};
const slot={sport:'Calcio a 5 & 7',start:'17:30',end:'18:30',total:3525};
const field={id:'pal',name:'Campo A',sports:[slot.sport],indoor:true,options:[slot]};
const venue={id:'comun-nuovo',name:'Centro di prova',city:'Forlì',address:'Via Roma',fields:[field]};
const fixture={today:'2027-01-02',date,minutes:60,venues:[venue]};
const choice={venue,field,slot,...selection};

test('Prenotazione e condivisione mantengono le scelte senza trasmettere prezzi o credenziali',()=>{
  const link='https://tapandplay.it/area?vista=book&da=portale&center=comun-nuovo&campo=pal&sport=Calcio%20a%205%20%26%207&data=2027-01-03&ora=17%3A30&durata=60';
  assert.equal(bookingUrl(choice),link);
  const msg=shareText(choice);
  assert.ok(msg.endsWith(link));
  assert.match(msg,/35,25/);
  assert.equal(bookingUrl({...choice,minutes:90,slot:{...slot,end:'19:00'}}).endsWith('durata=90'),true);
  assert.throws(()=>bookingUrl({...choice,field:{...field,id:'test&center=privato'}}));
  for(const url of Object.values(links))assert.equal(new URL(url).origin,'https://tapandplay.it');
});

test('Il catalogo scarta anteprime private, demo anche senza flag, campi nascosti e dati estranei',()=>{
  const demo='tp-venue-d3e00000-0000-4000-8000-000000000001';
  const publicVenue='tp-venue-88443322-0000-4000-b000-ff1122334455';
  const venues=[{...venue,id:demo},{...venue,listed:false},{...venue,readOnly:true},{...venue,demo:true},
    {...venue,application:{status:'pending'}},{...venue,id:'hservizi'},
    {...venue,id:publicVenue,phone:'segreto',fields:[{...field,public:false,id:'segreto'},{...field,options:[slot,{...slot,end:'18:00'},{...slot,total:-2}]}]}];
  const result=parseCatalog({...fixture,venues},selection);
  assert.equal(result.venues.length,1);
  assert.equal(result.venues[0].id,publicVenue);
  assert.deepEqual(result.venues[0].fields,[field]);
  assert.doesNotMatch(JSON.stringify(result),/segreto/);
  assert.deepEqual(readFavorites(JSON.stringify([demo,'invalid',publicVenue,publicVenue])),[publicVenue]);
  assert.deepEqual(readFavorites('invalid'),[]);
  assert.throws(()=>bookingUrl({...choice,venue:{...venue,id:demo}}));
});

test('Ricerca combinata per città, sport, ora e preferiti senza mutare i risultati',()=>{
  const {venues}=parseCatalog(fixture,selection);
  assert.equal(search(venues,{query:'forli campo',after:'17:00'}).length,1);
  assert.equal(search(venues,{sport:'Tennis'}).length,0);
  assert.equal(search(venues,{after:'18:00'}).length,0);
  assert.equal(search(venues,{favorites:[]}).length,0);
  assert.equal(search(venues,{favorites:['comun-nuovo']})[0].groups[0].options[0].total,3525);
  assert.equal(venues[0].groups,undefined);
});

test('Date civili e controlli durata e risposta',()=>{
  assert.equal(addDays('2027-03-28',1),'2027-03-29');
  assert.match(dayLabel('2027-03-28'),/domenica 28 marzo/);
  assert.equal(requestUrl(null,60),'https://tapandplay.it/api/portale?minutes=60');
  assert.throws(()=>requestUrl('2027-02-29',60));
  assert.throws(()=>requestUrl(date,30));
  assert.throws(()=>parseCatalog({...fixture,minutes:90},selection));
  assert.throws(()=>parseCatalog({...fixture,date:'2027-01-04'},selection));
  assert.throws(()=>parseCatalog({...fixture,today:'2027-01-05'},selection));
});

test('Una sola chiamata pubblica, senza sessione né cache e con annullamento',async t=>{
  const signal=new AbortController().signal;
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old});
  let calls=0;
  globalThis.fetch=async (url,options)=>{
    calls++;
    assert.equal(url,'https://tapandplay.it/api/portale?minutes=60&date=2027-01-03');
    assert.equal(options.credentials,'omit');
    assert.equal(options.cache,'no-store');
    assert.equal(options.signal,signal);
    assert.deepEqual(options.headers,{Accept:'application/json'});
    return {ok:true,json:async()=>fixture};
  };
  assert.deepEqual(await fetchCatalog(selection,signal),parseCatalog(fixture,selection));
  assert.equal(calls,1);
  globalThis.fetch=async()=>({ok:false});
  await assert.rejects(fetchCatalog(selection,signal),/non disponibile/);
});
