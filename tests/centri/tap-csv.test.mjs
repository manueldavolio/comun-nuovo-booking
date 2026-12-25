import test from "node:test";
import assert from "node:assert/strict";
import {parseBookingCsv,csvGroups,bookingRows,batches,euroCents} from "../../public/centri/booking-csv.mjs";
import {readFixtures,renderImport} from "../../public/centri/import.mjs";

const fields=[{id:"f1",name:"Campo Uno",active:true,sports:["Padel","Tennis"]},{id:"f2",name:"Campo Due",active:true,sports:["Calcetto"]}];
const build=source=>{
  const data=parseBookingCsv(source);
  const {groups}=csvGroups(data,fields);
  return bookingRows(data,groups,fields);
};
const play="booking_id,resource_id,resource_name,sport_id,booking_start_date,booking_end_date,duration,price,payment_status,is_canceled,status,duration (minuti ),participant_name_1";
const sample="demo-1,old-field,Campo Uno,PADEL,2024-06-08T15:05,2024-06-08T16:05,,32 EUR,PAID,false,CONFIRMED,60,Cliente prova";

test("Playtomic riconosce le prenotazioni annullate senza associare campi",()=>{
  const text=[play,...Array.from({length:4},()=>sample.replace("PAID,false,CONFIRMED","VOID,true,CANCELED"))].join("\r\n");
  const data=parseBookingCsv("\uFEFF"+text);
  const {groups,canceledCount}=csvGroups(data,[]);
  assert.equal(data.playtomic,true);
  assert.equal(canceledCount,4);
  assert.equal(groups.size,0);
  assert.ok(bookingRows(data,groups,[]).every(r=>r.status==="canceled"&&!r.row));
});

test("data e ora storiche al minuto, pagamento solo informativo",()=>{
  const [entry]=build(play+"\n"+sample);
  assert.equal(entry.status,"ready");
  assert.deepEqual(entry.row,{line:2,source:"playtomic",resourceId:"f1",sport:"Padel",name:"Cliente prova",phone:"",date:"2024-06-08",start:"15:05",end:"16:05",total:3200,externalId:"demo-1",paymentStatus:"PAID",canceled:false});
  const [voided]=build(play+"\n"+sample.replace("PAID","VOID"));
  assert.equal(voided.status,"ready");
  assert.match(voided.warning,/Verifica/);
});

test("CSV italiano con virgolette, testo su due righe, centesimi e chiusura a mezzanotte",()=>{
  const [a,b]=build('sep=;\r\ncampo;data;ora;durata;nome;telefono;prezzo;stato\r\nCampo Due;8/06/2027;22:30;01:30;"Club; ""Test""\r\nOspite";+390000;"€ 31,50";confermata\r\nCampo Due;9/06/2027;9:00;60;;;;annullata');
  assert.equal(a.row.sport,"Calcetto");
  assert.equal(a.row.name,'Club; "Test" Ospite');
  assert.equal(a.row.phone,"+390000");
  assert.equal(a.row.end,"24:00");
  assert.equal(a.row.total,3150);
  assert.equal(b.line,5);
  assert.equal(b.status,"canceled");
  assert.equal(euroCents("1.234,56 EUR"),123456);
  assert.equal(euroCents("0"),0);
  assert.throws(()=>euroCents("32 USD"));
});

test("colonne arbitrarie e sport riassegnabili su file TSV",()=>{
  const data=parseBookingCsv("sala\tquando\ttermine\nSala A\t2025-01-01T22:00Z\t2025-01-01T23:00Z");
  Object.assign(data.mapping,{field:0,start:1,end:2});
  const {groups}=csvGroups(data,fields);
  assert.equal(bookingRows(data,groups,fields)[0].status,"invalid");
  Object.assign([...groups.values()][0],{resourceId:"f1",targetSport:"Tennis"});
  const [a]=bookingRows(data,groups,fields);
  assert.equal(a.status,"ready");
  assert.equal(a.row.start,"23:00");
  assert.equal(a.row.end,"24:00");
  assert.equal(a.row.name,"Prenotazione importata");
  assert.equal(a.row.total,null);
  assert.equal(a.row.source,"csv");
});

test("errori di data, durata, stato o struttura non producono prenotazioni",()=>{
  const rows=build("campo,data,inizio,fine,durata,stato\nCampo Due,30/02/2027,13:00,14:00,60,\nCampo Due,01/03/2027,13:00,14:00,90,\nCampo Due,01/03/2027,13:00,14:00,60,in verifica\nCampo Due,01/03/2027,13:00,14:00,60\nCampo Due,01/03/2027,13:00,24:01,,");
  assert.ok(rows.every(r=>r.status==="invalid"&&r.reason&&!r.row));
  assert.throws(()=>parseBookingCsv('nome;data\n"test;'));
  assert.throws(()=>parseBookingCsv("campo,data"));
});

test("esclude sovrapposizioni e duplicati prima della divisione in lotti",()=>{
  const rows=build("id;campo;data;inizio;durata\nA;Campo Due;01/01/2027;10:00;90\nB;Campo Due;01/01/2027;11:00;60\nC;Campo Due;01/01/2027;12:00;30\nC;Campo Due;01/01/2027;12:00;30\nD;Campo Due;01/01/2027;13:00;60\nD;Campo Due;02/01/2027;13:00;60");
  assert.deepEqual(rows.map(r=>r.status),["conflict","conflict","ready","same","conflict","conflict"]);
  const big=Array.from({length:302},(_,line)=>({line,name:"prenotazione"}));
  assert.deepEqual(batches(big).map(batch=>batch.length),[150,150,2]);
  assert.equal(batches([{name:"à".repeat(40000)},{name:"à".repeat(40000)}]).length,2);
});

test("il caricamento BGT resta separato, l’importazione CSV è riservata ai responsabili Tap&Play",()=>{
  const h={u:{id:"usr",role:"owner"},c:{id:"demo",name:"Centro demo",resources:fields},today:"2027-01-01",esc:String};
  assert.match(renderImport(h),/Calendario gare BGT/);
  assert.match(renderImport({...h,tap:true}),/Importa prenotazioni/);
  assert.doesNotMatch(renderImport({...h,tap:true,u:{role:"staff"}}),/Importa prenotazioni/);
  assert.equal(readFixtures("id;name;resourceId;date;start;end;sport;total\nG;Gara;Campo Uno;2027-06-01;11:00;12:00;Tennis;1500",h.c)[0].total,1500);
});

test("lo stesso ID confermato e annullato esclude l’intero gruppo, in qualsiasi ordine",()=>{
  const canceled=sample.replace("PAID,false,CONFIRMED","VOID,true,CANCELED");
  for(const data of [[sample,canceled],[canceled,sample],[sample,sample,canceled]]){
    const rows=build([play,...data].join("\n"));
    assert.ok(rows.every(r=>r.status==="conflict"));
  }
});

test("dà priorità a data di inizio e prezzo totale",()=>{
  for(const title of ["start_date","data inizio"]){
    const [item]=build("campo;booking_date;"+title+";start_time;end_time;prezzo;prezzo totale\nCampo Due;02/01/2027;20/01/2027;15:00;16:00;10;40");
    assert.equal(item.row.date,"2027-01-20");
    assert.equal(item.row.start,"15:00");
    assert.equal(item.row.total,4000);
  }
});

test("un importo uguale non nasconde differenze di telefono o rimborsi senza ID",()=>{
  const first="campo,data,ora,durata,nome,prezzo,telefono,pagamento\nCampo Due,02/01/2027,15:00,60,Cliente,32,001,PAID";
  for(const end of ["002,PAID","001,REFUNDED","002,REFUNDED"]){
    const rows=build(first+"\nCampo Due,02/01/2027,15:00,60,Cliente,32,"+end);
    assert.deepEqual(rows.map(r=>r.status),["conflict","conflict"]);
  }
});

test("un simbolo di stato non riconosciuto è un errore",()=>{
  for(const column of ["stato","is_canceled"]){
    const [item]=build("campo,data,ora,durata,"+column+"\nCampo Due,02/01/2027,15:00,60,❌");
    assert.equal(item.status,"invalid");
  }
});
