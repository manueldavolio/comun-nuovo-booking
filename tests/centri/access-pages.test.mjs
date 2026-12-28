import {test} from "node:test";
import assert from "node:assert/strict";
import {postgresStore} from "../../lib/centri/postgres.mjs";
import {withPush} from "../../lib/portale/webpush.mjs";
import {assigned,venueAccess} from "../../lib/portale/venues.mjs";

const columns="id,market:data->market,demo:data->demo,readOnly:data->readOnly,members:data->members,operators:data->operators";
const venues=n=>Array.from({length:n},(_,i)=>({
  id:"tp-venue-00000000-0000-4000-8000-"+String(i).padStart(12,"0"),members:[],operators:[]
}));
// PostgREST conta le righe filtrate prima del limite e può restituire meno di 100 risultati.
function fixture(rows,{cap=100,count=n=>n,portal=true,failAt}={}){
  const calls=[];
  const client={from(table){
    assert.equal(table,"ca_venues");
    const call={};
    return {
      select(fields,opts){Object.assign(call,{fields,opts});return this},
      order(key,opts){assert.equal(key,"id");assert.equal(opts.ascending,true);return this},
      limit(n){assert.equal(n,100);return this},
      gt(key,value){assert.equal(key,"id");call.cursor=value;return this},
      then(resolve){
        calls.push(call);
        const remaining=rows.filter(v=>!call.cursor||v.id>call.cursor);
        resolve({data:structuredClone(remaining.slice(0,cap)),count:count(remaining.length),
          error:calls.length===failAt?{message:"errore simulato"}:null});
      }
    };
  }};
  const store=withPush(client,postgresStore(client,portal),()=>assert.fail("Nessuna notifica in lettura"));
  return {store,calls};
}

test("Accessi · proiezione ridotta con conteggio esatto a ogni pagina, anche tramite withPush",async()=>{
  for(const [size,cap,pages] of [[0,100,1],[1,100,1],[100,100,1],[101,100,2],[6,2,3],[7,2,4]]){
    const rows=venues(size),{store,calls}=fixture(rows,{cap});
    assert.deepEqual(await store.accessEntries(),rows);
    assert.equal(calls.length,pages);
    for(const [i,call] of calls.entries()){
      assert.equal(call.fields,columns);
      assert.deepEqual(call.opts,{count:"exact"});
      assert.equal(call.cursor,rows[i*cap-1]?.id);
    }
  }
});

test("Accessi · cursore fino a pagina vuota se il conteggio manca o è incoerente",async()=>{
  const rows=venues(4);
  for(const count of [()=>null,()=>undefined,n=>String(n),n=>n-.5,()=>0,()=>4]){
    const {store,calls}=fixture(rows,{cap:2,count});
    assert.deepEqual(await store.accessEntries(),rows);
    assert.equal(calls.length,3);
  }
  const {store}=fixture(rows,{cap:2,failAt:2});
  await assert.rejects(store.accessEntries(),/Archivio centri/);
});

test("Accessi · ruoli e inviti sull’ultima pagina vengono rivalutati anche dopo la revoca",async()=>{
  const account={id:"prova",email:"prova@example.invalid"},now="2027-01-03T08:00:00Z";
  const rows=venues(101),last=rows.at(-1),{store}=fixture(rows);
  const read=async()=>venueAccess(await store.accessEntries(),account,now);
  rows[0].operators=[{userId:account.id,email:account.email}];
  for(const [i,key] of ["market","demo","readOnly"].entries())
    Object.assign(rows[i+1],{[key]:true,members:[{id:account.id,role:"owner"}]});
  const direct={managed:true,operatorOnly:true,operatorCenter:rows[0].id};
  assert.deepEqual(await read(),direct);
  for(const role of ["manager","staff","owner"]){
    last.members=[{id:account.id,role}];
    const entries=await store.accessEntries();
    assert.equal(assigned(entries.at(-1),account),role);
    assert.deepEqual(venueAccess(entries,account,now),{managed:true});
  }
  last.members=[];
  last.operators=[{email:account.email,inviteUntil:"2027-02-01T10:00:00Z"}];
  assert.deepEqual(await read(),{managed:true,operatorOnly:true});
  last.operators=[];
  assert.deepEqual(await read(),direct);
  rows[0].operators=[];
  assert.deepEqual(await read(),{managed:false});
});

test("Accessi · l’adattatore non portale conserva la paginazione precedente",async()=>{
  const rows=venues(2),{store,calls}=fixture(rows,{portal:false});
  assert.equal(store.accessEntries,undefined);
  assert.deepEqual(await store.ids(),rows.map(row=>row.id));
  assert.equal(calls.length,2);
  assert.ok(calls.every(call=>call.opts===undefined));
});
