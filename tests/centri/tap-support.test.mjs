import test from "node:test";
import assert from "node:assert/strict";
import {support} from "../../lib/portale/support.mjs";
const student={id:"tp-11111111-2222-3333-4444-555555555555",role:"player"};
const other={id:"tp-99999999-2222-3333-4444-555555555555",role:"owner"};
const admin={id:"tp-77777777-2222-3333-4444-555555555555",role:"admin"};
const id="98765432-1122-3344-5566-123456789012";
function fixture(){
  let row;
  const store={
    async mine(uid){return row?.uid===uid?[row]:[]},
    async queue(){return row?[row]:[]},
    async create(uid,kind,body){if(row)return null;return row={id,uid,kind,body,state:"open"}},
    async update(key,uid,from,change){
      if(row?.id!==key||uid&&uid!==row.uid||row.state!==from)return null;
      return row={...row,...change};
    }
  };
  return (user,input)=>support(store,user,input);
}
test("Richiesta di cancellazione esplicita e ritirabile solo dall’interessato, senza modifica dei dati",async()=>{
  const send=fixture();
  const ask={type:"create",kind:"delete",body:"",uid:other.id,role:"admin"};
  assert.equal((await send(student,ask)).status,400);
  const ok={...ask,confirm:true};
  assert.equal((await send({...admin,desk:true},ok)).status,403);
  const result=await send(student,ok);
  assert.equal(result.status,201);
  assert.equal((await result.json()).item.uid,student.id.slice(3));
  assert.equal((await send(student,ok)).status,409);
  const withdraw={type:"withdraw",from:"open",id};
  assert.equal((await send(other,withdraw)).status,409);
  assert.equal((await send(admin,withdraw)).status,409);
  assert.equal((await (await send(student,withdraw)).json()).item.state,"withdrawn");
});
test("Assistenza privata, visibile solo alla direzione e al richiedente, con risposta e controllo dello stato",async()=>{
  const send=fixture(),list={type:"list",role:"admin"};
  for(const body of [" ","a".repeat(1001),{},null])
    assert.equal((await send(student,{type:"create",kind:"help",body})).status,400);
  await send(student,{type:"create",kind:"privacy",body:"Richiesta riservata"});
  assert.deepEqual(await (await send(other,list)).json(),{mine:[]});
  assert.equal((await (await send(admin,list)).json()).queue.length,1);
  const review={type:"review",id,from:"open",role:"admin"};
  assert.equal((await send(other,review)).status,403);
  assert.equal((await send(admin,review)).status,200);
  assert.equal((await send(admin,review)).status,409);
  const finish={type:"resolved",from:"review",id};
  assert.equal((await send(admin,finish)).status,400);
  assert.equal((await send(admin,{...finish,reply:"Fatto."})).status,200);
  assert.equal((await (await send(student,list)).json()).mine[0].reply,"Fatto.");
});
