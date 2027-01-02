import test from "node:test";
import assert from "node:assert/strict";
import {center,context,execute,view} from "../../lib/centri/hub.mjs";
import {slots,fieldsConflict,extraTime} from "../../lib/centri/book.mjs";
import {bookingImport} from "../../lib/portale/booking-import.mjs";
import {portalAction} from "../../lib/portale/multi.mjs";
import {fields} from "../../lib/portale/ops-fields.mjs";
import {slots as clientSlots} from "../../public/centri/quotes.mjs";
import {readCatalog} from "../../lib/portale/catalog.mjs";
import {extraTimeNotice} from "../../public/centri/player.mjs";
const owner={id:"mgr",name:"Direzione",role:"owner",email:"owner@example.invalid"};
const user={id:"p",role:"player",name:"Prova",email:"p@example.invalid"};
const date="2027-01-08",start="19:00",end="20:00";
const clock=context(new Date(date+"T10:00:00Z")),later=context(new Date(date+"T18:50:00Z"));
const slot={date,start,end,sport:"Calcetto",name:"Prova",phone:"0000000000"};
const action=(resourceId,more={})=>({...slot,type:"book",resourceId,...more});
const query=(resourceId)=>({date,resourceId,minutes:60});
function fixture(){
  const c=center(owner,{name:"Sport",city:"Bergamo"},clock);
  Object.assign(c,{id:"comun-nuovo",listed:true,publicMinutes:[60,90],
    resources:["whole","a","b","secret"].map(id=>({id,name:id,active:true,indoor:true,public:id!=="secret",sports:["Calcetto"],rates:{Calcetto:6000}}))});
  const run=(op,payload={})=>fields({c,input:{op,date,confirmed:true,...payload},clock,save:async next=>Object.assign(c,next)});
  const link=()=>run("link",{whole:"whole",parts:["a","b"]});
  return {c,run,link};
}

test("Campi · parti disgiunte, blocco incrociato, griglia e catalogo coerenti",async()=>{
  const {c,link}=fixture();
  await link();
  assert.ok(fieldsConflict(c,"whole","a")&&fieldsConflict(c,"b","whole")&&!fieldsConflict(c,"a","b"));
  execute(c,user,action("a"),clock);
  const api=await readCatalog({all:async()=>[c],load:async()=>({data:c})},date,60,clock);
  for(const [id,free] of [["whole",false],["a",false],["b",true]]){
    assert.equal(slots(c,user,query(id),clock).includes(start),free);
    for(const actor of [owner,user])assert.equal(clientSlots(view(c,actor,clock),actor,query(id),clock).includes(start),free);
    assert.equal(api.venues[0].fields.find(f=>f.id===id).options.some(r=>r.start===start),free);
  }
  execute(c,user,action("b"),clock);
  assert.throws(()=>execute(c,owner,action("whole"),clock),/occupato/);
  assert.throws(()=>execute(c,owner,action("whole",{type:"block",note:"Lavori"}),clock),/occupato/);
  assert.equal(execute(c,owner,action("whole",{type:"seriesPreview"}),clock).count,0);
  assert.throws(()=>execute(c,owner,action("whole",{type:"move",id:c.bookings[0].id}),clock),/occupato/);
  const result=await bookingImport({load:async()=>({data:c,revision:1})},owner,
    {centerId:c.id,revision:1,action:{type:"bookingPreview",rows:[action("whole",{line:1})]}},clock);
  assert.equal((await result.json()).result.rows[0].status,"conflict");
});

test("Campi · un vincolo con un campo riservato proietta solo l’indisponibilità",async()=>{
  const {c,run}=fixture();
  await run("link",{whole:"whole",parts:["secret","b"]});
  execute(c,owner,action("secret",{type:"block",note:"Lavori riservati"}),clock);
  const v=view(c,user,clock);
  assert.doesNotMatch(JSON.stringify(v),/secret|Lavori riservati/);
  assert.ok(!clientSlots(v,user,query("whole"),clock).includes(start));
  assert.ok(clientSlots(v,user,query("b"),clock).includes(start));
});
test("Campi · controlli in configurazione e assegnazione della lista d’attesa",async()=>{
  const {c,link,run}=fixture();
  execute(c,owner,action("a"),clock);
  const {id}=execute(c,owner,action("whole"),clock);
  await assert.rejects(link(),/Conflitto/);
  assert.equal(c.fieldGroups,undefined);
  execute(c,owner,{type:"cancel",id},clock);
  await link();
  await assert.rejects(run("link",{whole:"secret",parts:["a","b"]}));
  assert.throws(()=>execute(c,owner,{type:"restore",id},clock),/occupato/);
  execute(c,user,action("whole",{type:"wait"}),clock);
  execute(c,owner,{type:"cancel",id:c.bookings[0].id},clock);
  assert.equal(c.waitlist[0].status,"offered");
  assert.ok(!slots(c,user,query("a"),clock).includes(start));
  assert.ok(slots(c,user,query("whole"),clock).includes(start));
  assert.throws(()=>execute(c,user,action("b"),clock),/occupato/);
});
test("Campi · creazione metà, tariffe per fascia e scollegamento senza cancellare la storia",async()=>{
  const {c,run}=fixture();
  c.resources[0].weekly=[null,null,null,null,[{start:"18:00",end:"22:00",rates:{Calcetto:8000}}],null,null];
  await run("split",{whole:"whole",percent:60});
  assert.equal(c.resources.length,6);
  assert.equal(c.resources[4].rates.Calcetto,3600);
  const b=execute(c,user,action(c.resources[4].id),clock);
  assert.equal(b.total,4800);
  await assert.rejects(run("unlink",{whole:"whole"}),/impegni/);
  execute(c,user,{type:"cancel",id:b.id},clock);
  await run("unlink",{whole:"whole"});
  assert.ok(!c.resources[4].active&&!c.resources[5].active);
  assert.equal(c.bookings[0].status,"cancelled");
});
const confirm=(id,params={})=>({type:"extend30",id,expectedEnd:"20:30",expectedPrice:3000,expectedTotal:9000,confirmed:true,...params});
test("Mezz’ora · opt-in, finestra, prezzo, consenso, saldo e assenza di invii",async()=>{
  const {c,run}=fixture();
  const {id}=execute(c,user,action("whole",{whatsapp:true}),clock);
  const booking=c.bookings[0],notifications=structuredClone(c.notifications);
  assert.equal(extraTime(c,user,booking,later),null);
  await run("toggleExtra",{enabled:true});
  assert.equal(extraTime(c,user,booking,context(new Date(date+"T18:49:59Z"))),null);
  assert.equal(extraTime(c,user,booking,context(new Date(date+"T19:00:00Z"))),null);
  const payload=view(c,user,later);
  assert.equal(payload.bookings[0].extend30.price,3000);
  assert.match(extraTimeNotice({c:payload,u:user,tap:true,icon:()=>"",esc:x=>x,eur:x=>x}),/Altri 30 minuti/);
  assert.throws(()=>execute(c,{...user,id:"other"},confirm(id),later));
  for (const change of [{confirmed:false},{expectedEnd:"20:00"},{expectedPrice:1},{expectedTotal:3000}])
    assert.throws(()=>execute(c,user,confirm(id,change),later));
  execute(c,owner,{type:"pay",method:"cash",amount:6000,id},clock);
  assert.equal(c.points.p,1);
  execute(c,user,confirm(id),later);
  assert.equal(booking.end,"20:30");
  assert.equal(booking.total,9000);
  assert.equal(booking.paid,6000);
  assert.equal(booking.shares[0].amount,9000);
  assert.deepEqual(c.notifications,notifications);
  assert.throws(()=>execute(c,user,confirm(id),later));
  execute(c,owner,{type:"pay",method:"cash",amount:3000,id},later);
  assert.equal(c.points.p,1);
});

test("Mezz’ora · nessuna proposta in conflitto con chiusure, blocchi, prenotazioni protette e pagamenti",async()=>{
  const {c,link,run}=fixture();
  await link();await run("toggleExtra",{enabled:true});
  execute(c,user,action("a"),clock);
  const b=c.bookings[0];
  const inactive=[{noShowAt:later.now},{courseId:"course"},{networkRedemption:{}},{bgtSync:{}},{originTable:"bookings"},{paused:true}];
  for(const bad of inactive)assert.equal(extraTime(c,user,{...b,...bad},later),null);
  for(const invalid of [{closures:[{from:date,until:date}]},{publicMinutes:[60]},{payments:[{bookingId:b.id,amount:-100}]},{checkouts:[{status:"open",bookingId:b.id}]},
    {waitlist:[{resourceId:"whole",date,start:end,end:"21:00",status:"offered",expiresAt:date+"T19:00:00Z"}]}])
    assert.equal(extraTime({...c,...invalid},user,b,later),null);
  execute(c,owner,action("b",{start:end,end:"21:00"}),clock);
  assert.ok(extraTime(c,user,b,later));
  execute(c,owner,{type:"cancel",id:c.bookings[1].id},clock);
  execute(c,owner,action("whole",{start:end,end:"21:00"}),clock);
  assert.throws(()=>execute(c,user,confirm(b.id),later),/non più disponibile/);
});

test("Mezz’ora · anteprima isolata, disponibilità e concorrenza sulla revisione corrente",async()=>{
  const {c,run}=fixture();
  const before=structuredClone(c);
  const sample=await run("previewExtra",{field:"whole",sport:"Calcetto",start});
  assert.ok(sample.offered);
  assert.equal(sample.price,3000);
  assert.deepEqual(c,before);
  await run("toggleExtra",{enabled:true});
  const {id}=execute(c,user,action("whole"),clock);
  let row={data:c,revision:1};
  const store={load:async()=>structuredClone(row),save:async(data,revision)=>{
    if(row.revision!==revision)return false;
    row={data,revision:revision+1};return true;
  }};
  let sends=0;
  const accept=()=>portalAction(store,user,{centerId:c.id,revision:1,workspace:"play",action:confirm(id)},
    {clock:later,afterBooking:()=>sends++});
  const attempts=await Promise.all([accept(),accept()]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  assert.equal(row.data.bookings[0].total,9000);
  assert.equal(sends,0);
});

test("Campi · priorità delle modifiche manuali BGT e protezione carnet multicentro",()=>{
  const {c}=fixture();
  const {id}=execute(c,owner,action("whole"),clock);
  const b=c.bookings[0];
  b.networkRedemption={passId:"p"};
  assert.throws(()=>execute(c,owner,{type:"cancel",id},clock),/carnet/);
  assert.throws(()=>execute(c,owner,action("b",{type:"move",id}),clock),/carnet/);
  delete b.networkRedemption;
  b.bgtSync={ref:"demo"};
  execute(c,owner,action("b",{type:"move",id}),clock);
  assert.equal(b.bgtSync.manual,true);
  b.bgtSync.manual=false;
  execute(c,owner,{type:"cancel",id},clock);
  assert.equal(b.bgtSync.manual,true);
});
