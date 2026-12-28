import test from "node:test";
import assert from "node:assert/strict";
import {occupancy} from "../../public/centri/occupancy.mjs";

const monday = "2027-01-04", tuesday = "2027-01-05";
const week = Array.from({length:7},(_,i)=>new Date(Date.parse(monday)+i*86400000).toISOString().slice(0,10));
const field = {id:"a",active:true};
const center = {resources:[field],schedule:Array.from({length:7},()=>[{start:"09:00",end:"12:00"}])};
const booking = (start,end,changes={})=>({resourceId:"a",date:monday,status:"confirmed",start,end,...changes});
const none = {percent:null,occupiedMinutes:0,availableMinutes:0};

test("Una giornata aperta senza partite vale 0%, una senza capacità non ha percentuale",()=>{
  assert.deepEqual(occupancy({resources:[field]},[monday],[]),{percent:0,occupiedMinutes:0,availableMinutes:840});
  assert.deepEqual(occupancy(center,[],[]),none);
  assert.deepEqual(occupancy({...center,resources:[]},[monday],[]),none);
  assert.deepEqual(occupancy(center,["2027-02-29"],[]),none);
  assert.deepEqual(occupancy(center,[monday],[booking("08:00","14:00",{status:"block"})]),none);
});

test("Si contano solo le conferme sui campi attivi, indipendentemente da pagamento e visibilità online",()=>{
  const c = {...center,resources:[field,{id:"b",active:true,public:false},{id:"c",active:false}]};
  const rows = [
    booking("09:00","10:00",{paid:0}),booking("09:00","10:00",{resourceId:"b",paid:5000}),
    booking("10:00","11:00",{status:"cancelled"}),booking("10:00","11:00",{status:"pending"}),
    booking("10:00","11:00",{status:"block",hold:true}),booking("10:00","11:00",{status:"offered"}),
    booking("10:00","11:00",{resourceId:"c"}),booking("10:00","11:00",{resourceId:"deleted"}),
    booking("10:00","11:00",{date:tuesday})
  ];
  assert.deepEqual(occupancy(c,[monday],rows),{percent:33,occupiedMinutes:120,availableMinutes:360});
});

test("Il totale settimanale pondera le ore dei giorni aperti e ignora le date duplicate",()=>{
  const c = {...center,schedule:[[{start:"09:00",end:"10:00"}],...center.schedule.slice(1,6),[]],
    closures:[{from:week[2],until:week[5]}]};
  const rows = week.map(date=>booking("09:00","10:00",{date}));
  assert.deepEqual(occupancy(c,[...week,monday],rows),{percent:50,occupiedMinutes:120,availableMinutes:240});
  assert.deepEqual(occupancy(c,week.slice(2),rows),none);
});

test("Pause, ritagli al minuto, orari fuori apertura e fine giornata a mezzanotte",()=>{
  const c = {...center,schedule:[[{start:"08:00",end:"10:00"},{start:"22:00",end:"24:00"}]]};
  const rows = [
    booking("07:15","08:19"),booking("09:38","22:17"),booking("22:30","24:00"),
    booking("10:10","11:45"),booking("06:00","07:00",{status:"block"}),
    booking("08:19","08:60"),booking("09:30","08:00"),booking("24:00","25:00")
  ];
  assert.deepEqual(occupancy(c,[monday],rows),{percent:62,occupiedMinutes:148,availableMinutes:240});
});

test("Le sovrapposizioni valgono una sola volta e i blocchi prevalgono solo sul campo interessato",()=>{
  const c = {...center,resources:[field,{id:"b",active:true},field]};
  const rows = [
    booking("09:00","10:30"),booking("09:00","10:30"),booking("10:00","11:00"),
    booking("11:00","12:00"),booking("10:00","11:00",{resourceId:"b"}),
    booking("09:45","10:30",{status:"block"}),booking("10:00","10:45",{status:"block"})
  ];
  const expected = {percent:60,occupiedMinutes:180,availableMinutes:300};
  const copy = structuredClone(rows);
  assert.deepEqual(occupancy(c,[monday],rows),expected);
  assert.deepEqual(rows,copy);
  assert.deepEqual(occupancy(c,[monday],copy.reverse()),expected);
});

test("Nella notte del cambio d'ora l'agenda usa solo i minuti civili prenotabili a Roma",()=>{
  const c = {...center,schedule:[[],[],[],[],[],[],[{start:"00:00",end:"05:00"}]]};
  for (const [date,hours] of [["2027-03-28",4],["2027-10-31",5]]) {
    assert.deepEqual(occupancy(c,[date],[booking("00:00","05:00",{date})]),
      {percent:100,occupiedMinutes:hours*60,availableMinutes:hours*60});
  }
});
