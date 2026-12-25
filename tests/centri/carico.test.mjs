import {test} from "node:test";
import assert from "node:assert/strict";
import {context} from "../../lib/centri/hub.mjs";
import {loadTest,simulation,slot,owner} from "./carico.mjs";

const player={id:"cliente",name:"Un cliente"};
test("Dieci richieste per campo con la stessa revisione, una sola conferma per centro",async()=>{
  const result=await loadTest({centers:3,history:40,parallel:10,rounds:2});
  assert.equal(result.letture.richieste,60);
  assert.equal(result.contesa.confermate,3);
  assert.equal(result.contesa.conflitti,27);
  assert.equal(result.contesa.doppiePrenotazioni,0);
});
test("Il gestore di un altro centro non può leggere né modificare le presenze o la politica di disdetta",async()=>{
  const {send,records}=simulation();
  const mark={type:"sport.attendance",bookingId:"archivio-0",key:"booking",state:"absent"};
  const policy={type:"sport.policy",hours:24};
  assert.equal((await send(0,owner(0),mark)).status,200);
  assert.equal((await send(0,owner(0),policy)).status,200);
  const old=structuredClone(records);
  for(const user of [owner(1),player]){
    const r=await send(0,user);
    assert.equal(r.body.u.role,"player");
    assert.equal(r.body.center.sport.manage,false);
    assert.equal(r.body.center.sport.attendance,undefined);
    assert.equal(r.body.center.sport.totals,undefined);
    assert.equal(r.body.center.sport.cancelHours,24);
    assert.deepEqual(r.body.center.audit,[]);
    for(const action of [mark,policy]){
      assert.equal((await send(0,user,{...action,role:"owner",userId:owner(0).id})).status,400);
    }
  }
  assert.equal((await send(0,owner(0),{...mark,asPlayer:true})).status,400);
  const other=await send(1,owner(1));
  assert.equal(other.body.center.sport.attendance.length,0);
  assert.equal(other.body.center.sport.cancelHours,0);
  assert.deepEqual(records,old);
});
test("Il controllo server applica il termine dopo il salvataggio, con deroga solo per il centro",async()=>{
  const {send,clock,records}=simulation();
  await send(0,owner(0),{type:"sport.policy",hours:12});
  const first=await send(0,player,slot);
  const second=await send(1,player,slot);
  const id=first.body.result.id;
  assert.equal(first.body.center.sport.deadlines[0].blocked,false);
  Object.assign(clock,context(new Date("2027-01-15T12:00:00Z")));
  const late=await send(0,player);
  assert.equal(late.body.center.sport.deadlines[0].blocked,true);
  assert.equal((await send(0,player,{type:"cancel",id,role:"owner"})).status,400);
  assert.equal(records[0].data.bookings.at(-1).status,"confirmed");
  assert.equal((await send(1,player,{type:"cancel",id:second.body.result.id})).status,200);
  assert.equal((await send(0,owner(0),{type:"cancel",id})).status,200);
});
test("Dopo il conflitto si rilegge l’agenda. Nessun doppione con revisione aggiornata",async()=>{
  const {send,records}=simulation();
  const [a,b]=await Promise.all([send(0,player,slot),send(0,{id:"secondo"},slot)]);
  assert.deepEqual([a.status,b.status].sort(),[200,409]);
  const fresh=await send(0,player);
  const retry=await send(0,player,slot,fresh.body.revision);
  assert.equal(retry.status,400);
  assert.equal(records[0].data.bookings.filter(b=>b.date===slot.date).length,1);
  assert.equal(records[1].revision,1);
});
