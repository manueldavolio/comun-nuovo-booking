/**
 * node tests/centri/carico.mjs
 * Prova in memoria, senza rete, database o trasporto HTTP.
 * Ogni lettura clona l'archivio. Il confronto della revisione è atomico in save.
 */
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {pathToFileURL} from "node:url";
import {platform} from "../../lib/centri/api.mjs";
import {center,context} from "../../lib/centri/hub.mjs";

const dayMs=86400000;
export const slot={type:"book",resourceId:"campo-0",date:"2027-01-15",start:"19:00",end:"20:00",
  sport:"Calcetto",name:"Partecipante sintetico",phone:"+39000000000"};
const time=n=>String(n).padStart(2,"0")+":00";
const price=i=>4000+i*100;
export const owner=i=>({id:"owner-"+i,name:"Responsabile "+i,email:"gestore"+i+"@example.invalid"});
const player=(i,n)=>({id:"user-"+i+"-"+n,name:"Giocatore "+n});
const secret=i=>"RISERVATO_CENTRO_"+i+"_";

function dataset(i,history,clock){
  const c=center(owner(i),{name:"Centro sintetico "+i,city:"Bergamo"},clock);
  c.id="centro-"+i;
  c.listed=true;
  c.resources=Array.from({length:5},(_,k)=>({
    id:"campo-"+k,name:"Campo "+k,active:true,indoor:true,sports:["Calcetto"],rates:{Calcetto:price(i)}
  }));
  // Identificativi di campo e codici storici condivisi intenzionalmente tra i centri.
  for(let n=0;n<history;n++){
    const date=new Date(Date.parse(clock.today)-(1+Math.floor(n/50))*dayMs).toISOString().slice(0,10);
    const id="archivio-"+n;
    c.bookings.push({id,date,resourceId:"campo-"+n%5,start:time(10+Math.floor(n/5)%10),end:time(11+Math.floor(n/5)%10),
      status:"confirmed",name:secret(i)+n,userId:"archivio-utente-"+n%100,sport:"Calcetto",phone:"+39000000000",
      total:price(i),paid:0,parts:1,shares:[{id:"quota-"+n,index:1,amount:price(i),paid:0}],
      remindedAt:date+"T08:00:00Z",createdAt:date+"T06:00:00Z",extras:{},note:""});
  }
  return c;
}

export function simulation(count=2,history=12){
  const clock=context(new Date("2027-01-12T10:00:00Z"));
  const records=Array.from({length:count},(_,i)=>({data:dataset(i,history,clock),revision:1}));
  const byId=new Map(records.map(rec=>[rec.data.id,rec]));
  let attempts=0;
  const store={
    async all(){return records.map(rec=>structuredClone(rec.data))},
    async load(id){return structuredClone(byId.get(id))},
    async save(c,revision){
      attempts++;
      const rec=byId.get(c.id);
      if(!rec||revision!==rec.revision)return false;
      rec.data=structuredClone(c);
      rec.revision++;
      return true;
    }
  };
  async function send(i,user,action={type:"get"},revision=records[i].revision){
    const t=performance.now();
    const req=new Request("https://test.invalid/api/centri",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({action,centerId:records[i].data.id,revision})});
    const reply=await platform(req,store,user,{clock});
    const body=await reply.json();
    return {status:reply.status,body,ms:performance.now()-t};
  }
  return {clock,records,send,attempts:()=>attempts};
}

function report(rows,start){
  const elapsed=performance.now()-start;
  const durations=rows.map(r=>r.ms).sort((a,b)=>a-b);
  const pct=p=>Math.round(durations[Math.ceil(rows.length*p)-1]);
  return {richieste:rows.length,durataMs:Math.round(elapsed),richiesteSecondo:+(rows.length*1000/elapsed).toFixed(1),p50Ms:pct(.50),p95Ms:pct(.95)};
}

export async function loadTest({centers=6,history=1000,parallel=10,rounds=5}={}){
  const {records,send,attempts}=simulation(centers,history);
  const reads=[];
  const started=performance.now();
  // Letture concorrenti per centro, sia dal banco sia dal portale giocatori.
  for(let n=0;n<rounds;n++){
    const batch=await Promise.all(records.flatMap((_,i)=>Array.from({length:parallel},async(_,j)=>{
      const user=j===0?owner(i):player(i,j);
      const r=await send(i,user);
      assert.equal(r.status,200);
      const {center:c,u}=r.body;
      assert.equal(c.id,"centro-"+i);
      assert.equal(u.role,j===0?"owner":"player");
      assert.equal(c.bookings.length,j===0?history:0);
      if(j===0)assert.ok(c.bookings.every(b=>b.name.startsWith(secret(i))));
      else assert.ok(!JSON.stringify(c).includes("RISERVATO_CENTRO_"));
      return {ms:r.ms};
    })));
    reads.push(...batch);
  }
  const letture=report(reads,started);
  const t=performance.now();
  const writes=await Promise.all(records.flatMap((_,i)=>Array.from({length:parallel},async(_,j)=>{
    const r=await send(i,player(i,j),slot,1);
    return {...r,i,j};
  })));
  const contesa=report(writes,t);
  assert.equal(attempts(),centers*parallel,"tutti i concorrenti devono arrivare al confronto atomico della stessa revisione");
  let confirmed=0;
  for(const [i,record] of records.entries()){
    const results=writes.filter(r=>r.i===i);
    const winners=results.filter(r=>r.status===200);
    assert.equal(winners.length,1);
    assert.equal(results.filter(r=>r.status===409).length,parallel-1);
    assert.equal(record.revision,2);
    const saved=record.data.bookings.filter(b=>b.date===slot.date&&b.resourceId===slot.resourceId);
    assert.equal(saved.length,1);
    assert.equal(saved[0].userId,player(i,winners[0].j).id);
    assert.equal(saved[0].total,price(i));
    assert.equal(record.data.notifications.length,1);
    confirmed+=saved.length;
  }
  return {centri:centers,storicoPerCentro:history,concorrentiPerCentro:parallel,letture,
    contesa:{...contesa,confermate:confirmed,conflitti:writes.filter(r=>r.status===409).length,doppiePrenotazioni:confirmed-centers}};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  console.log(JSON.stringify(await loadTest(),null,2));
}
