import test from 'node:test';
import assert from 'node:assert/strict';
import {publicHours} from '../../lib/centri/hours.mjs';
import {platform} from '../../lib/centri/api.mjs';
import {renderHours,bindHours,stopHours} from '../../public/centri/hours.mjs';
import {renderNetwork} from '../../public/centri/network.mjs';
const date='2027-01-07', request={type:'bgt.hours',date,field:'palazzetto'};
const clock={today:date,time:'11:00'};
const account={id:'privato',name:'Staff'};
const call=(action,fetcher,identity=account)=>platform(new Request('https://example.test/api/centri',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,centerId:'identificativo-privato'})
}),null,identity,{clock,demo:true,hoursFetcher:fetcher});

test('Gli orari BGT non leggono né scrivono l’archivio privato o di prova. In uscita solo campo e data.',async()=>{
  for(const field of ['palazzetto','tendone']){
    const result=await call({...request,field,notes:'riservato'},async(url,params)=>{
      const resourceId=field==='palazzetto'?'2dde6968-69ff-4efc-853e-9a58eb25e6ce':'63e4d3bb-b89e-4714-b446-0cc927020553';
      assert.equal(url.href,'https://prenotazionicomunnuovo.vercel.app/api/availability?resourceId='+resourceId+'&date='+date+'&minutes=60');
      assert.equal(params.method,'GET');assert.equal(params.body,undefined);
      assert.equal(params.credentials,'omit');assert.equal(params.redirect,'error');
      assert.equal(params.headers,undefined);assert.equal(params.cache,'no-store');
      return Response.json({slots:['22:00–23:00','11:30–12:30','09:00–10:00','11:00–12:00','11:30–12:30','23:00–00:00'].map(t=>({startISO:date+'T'+t.slice(0,5)+':00+01:00',endISO:(t.endsWith('00:00')?'2027-01-08':date)+'T'+t.slice(-5)+':00+01:00'})),staff:'riservato'});
    });
    assert.equal(result.status,200);
    assert.deepEqual(await result.json(),{date,field,checked:'11:00',slots:['11:30–12:30','22:00–23:00']});
  }
});
test('Niente richieste esterne per date o campi errati e utenti anonimi',async()=>{
  for(const bad of [{field:'altro'},{date:'2027-02-29'},{date:'2027-01-06'},{date:'2027-01-09?x=3'}]){
    assert.equal((await call({...request,...bad},assert.fail)).status,400);
  }
  assert.equal((await call(request,assert.fail,null)).status,401);
});
test('Un errore non equivale a campo occupato e i turni durano esattamente un’ora',async()=>{
  for(const slots of [null,{},['12:00–13:30'],['22:30–23:30'],['20:00–21:00','libero']]){
    assert.equal((await call(request,async()=>Response.json({slots}))).status,503);
  }
  assert.equal((await call(request,async()=>{throw Error('offline')})).status,503);
  const empty=await publicHours(request,clock,async()=>Response.json({slots:[]}));
  assert.deepEqual(empty.slots,[]);
});
test('Disponibilità del centro e offerte dimostrative sono distinte e hanno destinazioni esplicite',()=>{
  const h={demo:true,isolated:true,icon:()=>'',esc:String,tab:'bgt',today:date};
  assert.match(renderHours(h),/09:00–23:00/);
  assert.match(renderNetwork(h),/Orari reali[\s\S]*Offerte di prova/);
  assert.match(renderHours(h),/https:\/\/prenotazionicomunnuovo.vercel.app\/prenota/);
  assert.match(renderHours(h),/https:\/\/www.bergamotornei.org\/spazi-liberi/);
  assert.doesNotMatch(renderNetwork({...h,isolated:false,demo:false}),/Offerte di prova/);
});
test('Il cambio di campo ignora risposte vecchie e non mantiene orari dopo un errore',async t=>{
  const field={value:'palazzetto'},dateBox={value:date,checkValidity:()=>true},results={},btn={};
  const box={isConnected:true,querySelector:key=>({'#nt-field':field,'#nt-date':dateBox,'#nt-available':results,'#nt-refresh':btn})[key]};
  globalThis.document={querySelector:()=>box,addEventListener(){},removeEventListener(){}};
  t.after(()=>{stopHours();delete globalThis.document});
  let release;
  const h={date:String,esc:String,network:({field})=>field==='palazzetto'?new Promise(r=>{release=r}):Promise.resolve({field,date,slots:['19:00–20:00'],checked:'10:00'})};
  bindHours(h);
  field.value='tendone';await field.onchange();
  release({date,field:'palazzetto',slots:['20:00–21:00'],checked:'10:00'});
  await Promise.resolve();
  assert.match(results.innerHTML,/19:00–20:00/);assert.doesNotMatch(results.innerHTML,/20:00–21:00/);
  h.network=async()=>{throw Error('Rete non disponibile')};
  await btn.onclick();assert.match(results.textContent,/Orari non verificabili/);
});
