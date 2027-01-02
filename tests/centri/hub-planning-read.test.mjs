import test from "node:test";
import assert from "node:assert/strict";
import {readPlanning} from "../../app/area/planning-read.mjs";

const head=["N. Gara","Data","Inizio","Fine","Casa","Ospiti","Campo","Sport"];
const one=["CSI-101","01/02/2027","18:00","19:00","Falchi Blu","Leoni Verdi","Palacalcetto","Calcetto"];
const title=[["Calendario CSI"],["Brembate di Sopra - febbraio 2027"],head];
test("Planning · riconosce tabella CSI multipagina e non elimina i duplicati prima del controllo",()=>{
  const data=readPlanning([...title,one,one,["Pagina 1 di 2"],...title,one,["Pagina 2 di 2"]]);
  assert.deepEqual(data.headers,head);
  assert.equal(data.headerLine,3);
  assert.equal(data.columns.home,4);
  assert.equal(data.columns.away,5);
  assert.equal(data.columns.coach,-1);
  assert.deepEqual(data.rows.map(r=>r.line),[4,5,10]);
  for(const r of data.rows){
    assert.equal(r.name,"Falchi Blu - Leoni Verdi");
    assert.equal(r.kind,"csi");
    assert.equal(r.sport,"Calcetto");
    assert.equal(r.field,"Palacalcetto");
    assert.equal(r.externalId,"CSI-101");
    assert.equal(r.start,"18:00");
    assert.equal(r.end,"19:00");
    assert.equal(r.date,"2027-02-01");
    assert.ok(!r.warning);
  }
});
test("Planning · identifica corsi e colonne personalizzate senza promuovere a lezione pubblica",()=>{
  const input=[["Corso","Data","Inizio","Fine","Campo","Sport","Istruttore","Posti","Prezzo"],
    ["Primi calci","5/2/27","16:00","17:00","Palacalcetto","Calcetto","Mister Blu",12,"€10,00"]];
  const [r]=readPlanning(input).rows;
  assert.equal(r.kind,"course");
  assert.equal(r.name,"Primi calci");
  assert.equal(r.capacity,"12");
  assert.equal(r.coach,"Mister Blu");
  assert.equal(r.price,"10.00");
  assert.equal(r.date,"2027-02-05");
  const [custom]=readPlanning(input,{columns:{name:"6",coach:-1,price:-1}}).rows;
  assert.equal(custom.name,"Mister Blu");
  assert.equal(custom.coach,"");
  assert.equal(custom.price,"");
});
test("Planning · colonne di un modello misto, ora unita alla data e durata in minuti",()=>{
  const grid=[["Tipo","Codice gara","Data e ora","Durata (min)","Squadra di casa","Squadra ospite","Nome corso","Campo","Sport","Prezzo (€)","Istruttore","Posti","Settimane","Fino al"],
    ["Corso","","09/02/27 8:00","60","","","Yoga","Palestra","Yoga","€ 8,00","Nico","5","3","23/02/27"],
    ["CSI","A-001","2027-03-15T20:45","01:30","Blu","Bianchi","","Palazzetto","Calcio a 5","50"]];
  const [course,match]=readPlanning(grid).rows;
  assert.equal(course.kind,"course");
  assert.equal(course.start,"08:00");
  assert.equal(course.end,"09:00");
  assert.equal(course.weeks,"3");
  assert.equal(course.until,"2027-02-23");
  assert.equal(course.price,"8.00");
  assert.equal(match.name,"Blu - Bianchi");
  assert.equal(match.kind,"csi");
  assert.equal(match.end,"22:15");
  assert.equal(match.price,"50");
});
test("Planning · righe PDF testuali, date italiane e prezzi in euro, senza orari inventati",()=>{
  const grid=[["Calendario CSI"],["09/02/2027 18:00 Falchi Blu - Leoni Verdi"],["10/02/2027 20:15 Real Stella - Aquile"],
    ["Gara n. 315 · sabato 13 febbraio 2027 ore 15.30 – 16.30 Verdi - Gialli Palazzetto € 35,50"],
    ["12 feb. 2027 dalle 8 alle 10 Corso di danza Palestra"]];
  const rows=readPlanning(grid).rows;
  assert.equal(rows.length,4);
  assert.equal(rows[0].name,"Falchi Blu - Leoni Verdi");
  assert.equal(rows[0].start,"18:00");
  assert.equal(rows[0].end,"");
  assert.match(rows[0].warning,/durata/);
  assert.equal(rows[1].start,"20:15");
  assert.equal(rows[2].externalId,"315");
  assert.equal(rows[2].date,"2027-02-13");
  assert.equal(rows[2].start,"15:30");
  assert.equal(rows[2].end,"16:30");
  assert.equal(rows[2].field,"Palazzetto");
  assert.equal(rows[2].price,"35.50");
  assert.equal(rows[3].kind,"course");
  assert.equal(rows[3].end,"10:00");
});
test("Planning · conserva righe incomplete, ambigue, rinviate e non in calendario",()=>{
  const sheet=[["Nome","Data","Orario","Durata","Stato","Prezzo"],
    ["Polisportiva","31/02/2027","18:00","90","rinviata","venti"],
    ["Team","2027-02-14","08:15–09:45","30","programmata","1.000,00"],
    ["Corso","mercoledì","08:61","","",""],["Solo nome"]];
  const [bad,double,week,partial]=readPlanning(sheet).rows;
  assert.equal(bad.date,"");
  assert.equal(bad.canceled,true);
  assert.equal(bad.price,"venti");
  assert.match(bad.warning,/Prezzo/);
  assert.match(double.warning,/discordanti/);
  assert.equal(double.price,"1000.00");
  assert.equal(week.start,"");
  assert.equal(week.date,"");
  assert.equal(partial.name,"Solo nome");
  assert.match(partial.warning,/data/);
});
test("Planning · griglia manuale senza titolo, orari alle ore intere e mezzanotte",()=>{
  const data=readPlanning([["Gruppo 1","04-03-2027",22,"00:00","Campo 3"]],{columns:{name:0,date:1,start:2,end:3,field:4},kind:"course"});
  assert.equal(data.headerLine,0);
  assert.equal(data.rows[0].line,1);
  assert.equal(data.rows[0].name,"Gruppo 1");
  assert.equal(data.rows[0].start,"22:00");
  assert.equal(data.rows[0].end,"24:00");
});
test("Planning · non esegue formule e limita gli input anomali",()=>{
  const raw="=SOMMA(1+2)";
  assert.equal(readPlanning([["Data","Orario","Nome"],["10/2/27","9:00-10:00",raw]]).rows[0].name,raw);
  assert.throws(()=>readPlanning([["A".repeat(9000)]]));
  assert.throws(()=>readPlanning([Array(1000).fill("")]));
  assert.throws(()=>readPlanning({}));
  assert.deepEqual(readPlanning([[]]).rows,[]);
});
test("Planning · testo libero con giorno accentato, fascia e disciplina nel titolo",()=>{
  const {rows}=readPlanning([["Calendario CSI 2026/27"],["Lunedì 08/02/2027 17.30 - 18.30 Corso di tennis Palestra"],
    ["Palazzetto","10/02/2027","19:00","20:00","Blu - Gialli","Calcetto"]]);
  assert.equal(rows.length,2);
  assert.equal(rows[0].name,"Corso di tennis");
  assert.equal(rows[0].sport,"tennis");
  assert.equal(rows[0].kind,"course");
  assert.equal(rows[1].name,"Blu - Gialli");
  assert.equal(rows[1].field,"Palazzetto");
});
test("Planning · data distinta dal giorno della settimana e durata espressa in ore",()=>{
  const {rows}=readPlanning([["Giorno","Data","Ora inizio","Durata (ore)","Squadra"],["lunedì","08/02/2027","20:15","1,5","ASD"]]);
  assert.equal(rows[0].date,"2027-02-08");
  assert.equal(rows[0].end,"21:45");
});
test("Planning · distingue le date con orario dal periodo di ricorrenza",()=>{
  const {rows}=readPlanning([["Nome corso","Data inizio","Data fine","Settimane"],
    ["Yoga","8/2/27 18:30","8/2/27 19:45",""],
    ["Danza","08/02/2027 18:30 - 19:30","22/02/2027","3"],
    ["Danza","08/02/2027 18:30 - 19:30","22/02/2027","4"]]);
  assert.equal(rows[0].start,"18:30");
  assert.equal(rows[0].end,"19:45");
  assert.equal(rows[0].until,"");
  assert.equal(rows[1].until,"2027-02-22");
  assert.ok(!rows[1].warning);
  assert.match(rows[2].warning,/settimane/);
});

import {drafts,homeTeams,expand,fillRows} from "../../app/area/planning-model.mjs";
const venue={fields:[{id:"f",name:"Palacalcetto",sports:["Calcetto"]}],coaches:[]};
test("Planning · la selezione in casa esclude trasferte, corsi e rinvii e resta sul dispositivo",()=>{
  const parsed=readPlanning([head,one,[...one.slice(0,4),"Leoni Verdi","Falchi Blu",...one.slice(6)],
    [...one.slice(0,4),"FALCHI BLU",...one.slice(5)],[...one,"rinviata"]]);
  const rows=drafts(parsed,venue,{});
  const teams=homeTeams([...rows,{...rows[0],line:81,kind:"course"}]);
  assert.deepEqual(teams.map(t=>[t.name,...t.lines]),[["Falchi Blu",2,4],["Leoni Verdi",3]]);
  const {entries}=expand(rows.map(r=>({...r,include:teams[0].lines.has(r.line)})));
  assert.equal(entries.length,2);
  assert.ok(entries.every(e=>!("home" in e||"raw" in e||"page" in e)));
});
test("Planning · corso settimanale con cambio d’ora, durata comune e conferma delle scansioni",()=>{
  const parsed=readPlanning([["Corso","Data","Inizio","Fino al","Campo"],["Yoga","23/03/2027","18:15","06/04/2027","Palacalcetto"]]);
  const rows=fillRows(drafts(parsed,venue,{ocr:true}),venue,{duration:"45",price:""});
  assert.equal(rows[0].review,true);
  const {entries}=expand(rows);
  assert.deepEqual(entries.map(e=>e.date),["2027-03-23","2027-03-30","2027-04-06"]);
  assert.ok(entries.every(e=>e.start==="18:15"&&e.end==="19:00"&&e.kind==="course"&&!("price" in e)));
});
test("Planning · limiti sulle ripetizioni, identificativi e prezzi con virgola",()=>{
  const row=drafts(readPlanning([head,one]),venue,{})[0];
  const entry={...row,weeks:"2",price:"12,50"};
  const {entries}=expand([entry]);
  assert.equal(entries[0].total,1250);
  assert.notEqual(entries[0].externalId,entries[1].externalId);
  assert.throws(()=>expand([{...entry,date:"2027-02-31"}]),/primo giorno/);
  assert.throws(()=>expand([{...entry,weeks:"53"}]),/52/);
  assert.throws(()=>expand(Array(101).fill(entry)),/200/);
  assert.equal(expand(Array(100).fill(entry)).entries.length,200);
});
