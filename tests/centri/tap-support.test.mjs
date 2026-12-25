import test from "node:test";
import assert from "node:assert/strict";
import {support} from "../../lib/portale/support.mjs";
const student={id:"tp-11111111-2222-3333-4444-555555555555",role:"player"};
const other={id:"tp-99999999-2222-3333-4444-555555555555",role:"owner"};
const admin={id:"tp-77777777-2222-3333-4444-555555555555",role:"admin"};
const id="98765432-1122-3344-5566-123456789012";
function fixture(){
  let row,casework;
  const store={
    async mine(uid){return row?.uid===uid?[row]:[]},
    async queue(){return row?[row]:[]},
    async create(uid,kind,body){if(row)return null;return row={id,uid,kind,body,state:"open"}},
    async evidence(){return {toConfirm:casework?.removed&&!casework.outcome?[{request_id:id}]:[],closed:[]}},
    async confirm(key,outcome){
      if(!casework?.removed||casework.outcome||key!==id)return null;
      casework.outcome=outcome;
      return {outcome,request_id:key};
    },
    async update(key,uid,from,change,scope,actor){
      if(scope==="other"&&row?.kind==="delete"||scope==="delete"&&(row?.kind!=="delete"||row.uid===actor))return null;
      if(row?.id!==key||uid&&uid!==row.uid||row.state!==from)return null;
      if(scope==="delete")casework={removed:false};
      return row={...row,...change};
    }
  };
  const send=(user,input)=>support(store,user,input);
  send.remove=()=>{casework.removed=true;row=null};
  return send;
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

test("Cancellazione con verifica, riscontro preventivo ed esito solo dopo rimozione dell’identità",async()=>{
  const send=fixture();
  const ask={type:"create",kind:"delete",body:"Esempio riservato",confirm:true};
  await send(student,ask);
  const review={type:"prepare",id,from:"open",reply:"Richiesta presa in carico",checked:true,notified:true};
  assert.equal((await send(admin,{...review,type:"review"})).status,409);
  assert.equal((await send(admin,{...review,type:"resolved"})).status,409);
  assert.equal((await send(admin,{...review,notified:false})).status,400);
  assert.equal((await send(admin,{...review,reply:""})).status,400);
  assert.equal((await send(admin,{...review,checked:false})).status,400);
  assert.equal((await send(other,review)).status,403);
  assert.equal((await send(admin,review)).status,200);
  assert.equal((await (await send(student,{type:"list"})).json()).mine[0].reply,review.reply);
  const confirm={type:"confirmErasure",id,checked:true,notified:true,outcome:"restricted"};
  assert.equal((await send(admin,confirm)).status,409);
  send.remove();
  const evidence=(await (await send(admin,{type:"list"})).json()).evidence;
  assert.deepEqual(evidence.toConfirm,[{request_id:id}]);
  assert.equal((await send(admin,{...confirm,outcome:"altro"})).status,400);
  assert.equal((await send(admin,{...confirm,notified:false})).status,400);
  assert.equal((await send(admin,{...confirm,checked:false})).status,400);
  assert.equal((await send(other,confirm)).status,403);
  assert.equal((await send(admin,confirm)).status,200);
  assert.equal((await send(admin,confirm)).status,409);
});
test("Diniego esplicito, motivato e riservato alla direzione",async()=>{
  const send=fixture();
  await send(student,{type:"create",kind:"delete",body:"",confirm:true});
  const refuse={type:"refuse",id,from:"open",reply:"Motivo documentato",checked:true};
  assert.equal((await send(admin,{...refuse,reply:""})).status,400);
  assert.equal((await send(other,refuse)).status,403);
  assert.equal((await send(admin,refuse)).status,200);
  const own=await (await send(student,{type:"list"})).json();
  assert.equal(own.mine[0].state,"resolved");
  assert.equal(own.mine[0].reply,refuse.reply);
  assert.equal(own.evidence,undefined);
});
