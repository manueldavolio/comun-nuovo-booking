import test from "node:test";
import assert from "node:assert/strict";
import {maintenance} from "../../lib/portale/ops-maintenance.mjs";
import {center,context} from "../../lib/centri/hub.mjs";
import {slots} from "../../lib/centri/book.mjs";

const account={id:"chief",name:"Direzione"};
const date="2027-01-08",before="2027-01-07",later="2027-01-09";
const shift={field:"main",minutes:60,when:later,start:"10:00",task:"Controllo superficie",technician:"Team A",confirmed:true};
function sample(){
  let clock=context(new Date("2027-01-08T11:00:00Z")),saved=0;
  let c=center(account,{name:"Test",city:"Bergamo"},clock);
  c.resources=["main","left","right"].map(id=>({id,name:"Campo "+id,sports:["Calcio"],active:true}));
  c.fieldGroups=[{whole:"main",parts:["left","right"]}];
  const other=structuredClone(c);other.id="other";
  const run=(op,payload={})=>maintenance({rows:[{data:c},{data:other}],c,account,clock,practice:true,
    input:{id:c.id,op,date,field:"main",...payload},save:async draft=>{saved++;c=draft}});
  return {run,get c(){return c},other,get saved(){return saved},get clock(){return clock},setTime:s=>{clock=context(new Date(s))}};
}
const booking=(id,field,start="10:00",end="11:00",props={})=>({id,status:"confirmed",date:before,resourceId:field,start,end,name:"SECRET",...props});

test("Manutenzione · conteggio effettivo e previsto per superficie, lezioni e partite sovrapposte",async()=>{
  const s=sample();
  s.c.bookings=[
    booking("a","left"),booking("b","right","10:30","11:30"),booking("c","main","11:30","12:30"),
    booking("x","main","12:30","13:30",{status:"block",courseId:"lesson"}),
    ...[{deletedAt:"now"},{noShow:true},{noShowAt:"now"},{refunded:true},{paused:true},{status:"block"},{status:"cancelled"},{date:"2027-01-03"}]
      .map((props,i)=>booking("z"+i,"main","16:00","17:00",props)),
    booking("x2","main","11:30","12:30",{date}),booking("x3","main","09:00","10:00",{date:later}),
    booking("x4","main","11:30","12:30",{date:"2027-03-03"})];
  s.c.closures=[{from:"2027-01-03",until:"2027-01-03"}];
  s.c.courses={lessons:[{id:"lesson",bookingId:"x",date:before,start:"12:30",end:"13:30",resourceId:"main"}]};
  const snapshot=structuredClone(s.c);
  const loaded=await s.run("load");
  assert.doesNotMatch(JSON.stringify(loaded),/SECRET/);
  assert.deepEqual(s.c,snapshot);
  assert.deepEqual(loaded.fields.map(r=>[r.minutes,r.future]),[[240,90],[210,90],[210,90]]);
  await s.run("set",{hours:5,confirmed:true});
  assert.equal((await s.run("load")).fields[0].due,later);
  await s.run("set",{hours:4,confirmed:true});
  assert.equal((await s.run("load")).fields[0].due,date);
  await s.run("register",shift);
  const next=await s.run("load");
  assert.equal(next.fields[0].minutes,0);
  assert.equal(next.fields[1].minutes,210);
  assert.equal(next.fields[0].future,90);
  assert.equal(next.jobs[0].status,"completed");
  assert.equal(s.saved,3);
});
test("Manutenzione · suggerimenti rispettano orari, mezzi campi, chiusure, lista d’attesa e agenda aggiornata",async()=>{
  const s=sample();
  s.c.bookings=[booking("a","right","12:00","13:00",{date})];
  s.c.waitlist=[{status:"waiting",resourceId:"left",date,start:"14:00",end:"15:00"}];
  s.c.closures=[{from:"2027-01-10",until:"2027-01-11"}];
  const result=await s.run("previewSlots",shift);
  assert.equal(result.days.length,5);
  assert.equal(result.days[0].starts[0],"13:00");
  assert.ok(!result.days[0].starts.includes("14:00"));
  assert.equal(result.days[0].starts.at(-1),"22:00");
  assert.equal(s.saved,0);
  s.c.bookings.push(booking("b","left","09:30","10:30",{date:later}));
  await assert.rejects(s.run("plan",shift),/Fascia/);
  await assert.rejects(s.run("plan",{...shift,when:"2027-01-10"}),/Fascia/);
  await assert.rejects(s.run("plan",{...shift,when:date,start:"10:00"}),/Fascia/);
  assert.equal(s.saved,0);
  await s.run("plan",{...shift,field:"right"});
  assert.equal(s.saved,1);
});
test("Manutenzione · blocco in agenda, conflitto tecnico tra sedi e annullamento mirato",async()=>{
  const s=sample();
  await s.run("plan",shift);
  const j=(await s.run("load")).jobs[0],b=s.c.bookings[0];
  assert.equal(b.status,"block");assert.equal(b.maintenanceId,j.id);assert.equal(b.total,0);
  assert.doesNotMatch(JSON.stringify(b),/Team A/);
  assert.ok(!slots(s.c,{role:"manager"},{resourceId:"left",date:later},s.clock).includes("10:00"));
  const c=s.c;s.other.maintenance=structuredClone(c.maintenance);s.other.bookings=structuredClone(c.bookings);
  await assert.rejects(s.run("complete",{job:j.id,confirmed:true}),/orario/);
  await s.run("cancel",{job:j.id,confirmed:true});
  assert.equal(s.c.bookings[0].status,"cancelled");
  assert.ok(slots(s.c,{role:"manager"},{resourceId:"right",date:later},s.clock).includes("10:00"));
  await assert.rejects(s.run("plan",{...shift,technician:"team a"}),/impegnato/);
  assert.equal(s.other.bookings[0].status,"block");
  assert.equal(s.saved,2);
});
test("Manutenzione · completamento una sola volta e tutela del blocco modificato a mano",async()=>{
  const s=sample();
  s.c.bookings=[booking("a","left")];
  await s.run("plan",shift);
  const j=(await s.run("load")).jobs[0],action={job:j.id,confirmed:true};
  s.setTime("2027-01-09T10:00:00Z");
  await s.run("complete",action);
  assert.equal((await s.run("load")).fields[0].minutes,0);
  await assert.rejects(s.run("complete",action));
  assert.equal(s.saved,2);
  const t=sample();await t.run("plan",shift);
  t.c.bookings[0].start="09:30";
  const task=(await t.run("load")).jobs[0];
  assert.equal(task.review,true);
  await t.run("cancel",{job:task.id,confirmed:true});
  assert.equal(t.c.bookings[0].status,"block");
});
test("Manutenzione · dati non validi, operazioni estranee e salvataggi non confermati",async()=>{
  const s=sample();
  for(const payload of [{field:"bad"},{minutes:19},{start:"24:30"},{when:before},{technician:"<script>"},{confirmed:false},{task:"other"}]){
    await assert.rejects(s.run("plan",{...shift,...payload}));
  }
  for(const hours of [0,1.2,10001,"100"])await assert.rejects(s.run("set",{hours,confirmed:true}));
  await assert.rejects(s.run("other",shift));assert.equal(s.saved,0);
});
