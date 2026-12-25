import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {mkdtemp,readFile,rm,stat,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {dailyBackup,readBackup} from "../../lib/portale/backup.mjs";

const dayMs=86400000,t0=Date.parse("2027-01-01T04:00:00Z");
const venue=id=>({id,revision:42,data:{id,bookings:[{name:"Cliente fittizio"}]}});
const other="tp-venue-9a7f0206-c3c7-41a2-87b8-82cc96b4df01";

function mock(){
  const env={TAP_BACKUP_KEY:randomBytes(32).toString("base64url"),TAP_BACKUP_READ_WRITE_TOKEN:"fake"};
  const rows=[venue("comun-nuovo"),venue(other),venue("tp-venue-test"),venue("ca-alerts-tp-test")];
  const runs=[],files=new Map(),puts=[],deletions=[];
  const client={from(table){
    assert.ok(["ca_venues","tp_backup_runs"].includes(table));
    const filters=[];
    let op,values;
    return {
      select(){return this},order(){return this},or(){return this},abortSignal(){return this},
      insert(v){op="insert";values=v;return this},
      update(v){op="update";values=v;return this},
      delete(){op="delete";return this},
      range(a,b){this.from=a;this.to=b;return this},
      eq(key,v){filters.push(row=>row[key]===v);return this},
      lt(key,v){filters.push(row=>row[key]<v);return this},
      async maybeSingle(){const {data}=await this;return {data:data[0]??null}},
      then(done){
        if(table==="ca_venues"){
          done({count:rows.length,data:structuredClone(rows.slice(this.from,Math.min(this.to+1,this.from+2)))});
          return;
        }
        const found=runs.filter(row=>filters.every(f=>f(row)));
        if(op==="insert"){
          if(runs.some(r=>r.day===values.day))return done({error:{code:"23505"}});
          runs.push(values);
        }
        if(op==="update")for(const row of found)Object.assign(row,values);
        if(op==="delete")for(const row of found)runs.splice(runs.indexOf(row),1);
        done({data:structuredClone(found)});
      }
    };
  }};
  const blob={
    async put(pathname,bytes,opts){
      puts.push(opts);
      assert.equal(opts.access,"private");
      assert.equal(opts.token,"fake");
      assert.equal(opts.allowOverwrite,false);
      assert.equal(opts.ttlDays,14);
      assert.ok(!files.has(pathname));
      files.set(pathname,{pathname,bytes,uploadedAt:new Date(this.time),etag:"expected"});
      return {pathname};
    },
    async get(pathname,opts){
      assert.equal(opts.access,"private");
      assert.equal(opts.useCache,false);
      const entry=files.get(pathname);
      if(!entry)return null;
      const bytes=Buffer.from(entry.bytes);
      if(this.damaged)bytes[bytes.length-1]^=1;
      return {statusCode:200,stream:new Response(bytes).body,blob:{pathname,size:bytes.length}};
    },
    async list({prefix}){return {blobs:[...files.values()].filter(x=>x.pathname.startsWith(prefix)),hasMore:false}},
    async del(pathname,{ifMatch}){
      assert.equal(ifMatch,"expected");
      deletions.push(pathname);files.delete(pathname);
    }
  };
  const run=(now=t0)=>{blob.time=now;return dailyBackup(client,{env,blob,now})};
  return {run,env,rows,runs,files,blob,puts,deletions};
}

test("Copia esterna privata, verifica alla lettura e un solo invio giornaliero anche in concorrenza",async()=>{
  const {run,files,runs,puts,env,rows}=mock();
  const result=await Promise.all([run(),run(),run()]);
  assert.equal(result.filter(x=>x.status==="verified").length,1);
  assert.equal(files.size,1);
  const bytes=[...files.values()][0].bytes;
  assert.ok(!bytes.includes("Cliente fittizio"));
  const archive=await readBackup(bytes,env.TAP_BACKUP_KEY);
  assert.deepEqual(archive.rows,rows.slice(0,2));
  assert.equal(runs[0].centres,2);
  assert.equal(runs[0].bookings,2);
  assert.equal(runs[0].bytes,bytes.length);
  assert.equal((await run(t0+300000)).status,"skipped");
  assert.equal(puts.length,1);
  await assert.rejects(readBackup(bytes,randomBytes(32).toString("base64url")),/non verificabile/);
  const damaged=Buffer.from(bytes);
  damaged[damaged.length-1]^=1;
  await assert.rejects(readBackup(damaged,env.TAP_BACKUP_KEY),/non verificabile/);
});

test("Rilettura fallita, ripresa senza sovrascrittura e limite di quattro tentativi",async()=>{
  const {run,blob,runs,puts}=mock();
  blob.damaged=true;
  assert.equal((await run()).status,"failed");
  assert.equal((await run(t0+60000)).status,"skipped");
  blob.damaged=false;
  assert.equal((await run(t0+300000)).status,"verified");
  assert.equal(puts.length,1);
  assert.equal(runs[0].attempts,2);
  blob.damaged=true;
  for(const minute of [0,5,35,215])assert.equal((await run(t0+dayMs+minute*60000)).status,"failed");
  assert.equal((await run(t0+dayMs+500*60000)).status,"skipped");
  assert.equal(runs[1].attempts,4);
  assert.equal(puts.length,2);
});

test("Rotazione a 14 giorni limitata ai propri oggetti e solo dopo verifica",async()=>{
  const {run,deletions,files,blob}=mock();
  assert.equal((await run()).status,"verified");
  const original=[...files.keys()][0];
  const unrelated=original.slice(0,-37)+"0".repeat(32)+".tpbk";
  files.set(unrelated,{...files.get(original),pathname:unrelated});
  await run(t0+dayMs);
  await run(t0+13*dayMs);
  assert.deepEqual(deletions,[]);
  blob.damaged=true;
  await run(t0+14*dayMs);
  assert.deepEqual(deletions,[]);
  blob.damaged=false;
  assert.equal((await run(t0+14*dayMs+300000)).status,"verified");
  assert.deepEqual(deletions,[original]);
  assert.ok(files.has(unrelated));
});

test("Nessuna copia con configurazione assente, sessione di anteprima o calendario incompleto",async()=>{
  const {run,env,rows,puts,runs}=mock();
  env.VERCEL_ENV="preview";
  assert.equal((await run()).status,"skipped");
  env.VERCEL_ENV="production";
  delete env.TAP_BACKUP_READ_WRITE_TOKEN;
  assert.equal((await run()).status,"unconfigured");
  assert.equal(runs.length,0);
  env.BLOB_READ_WRITE_TOKEN="fake";
  rows.shift();
  assert.equal((await run()).status,"failed");
  assert.equal(puts.length,0);
});
test("Lettore offline senza rete, senza stampa del contenuto e senza sovrascritture",async()=>{
  const {run,files,env}=mock();
  await run();
  const dir=await mkdtemp(join(tmpdir(),"tap-backup-test-"));
  try{
    const src=join(dir,"test.tpbk"),out=join(dir,"test.json");
    await writeFile(src,[...files.values()][0].bytes);
    const script=fileURLToPath(new URL("../../scripts/tap-backup-restore.mjs",import.meta.url));
    const execute=(...args)=>spawnSync(process.execPath,[script,src,...args],{env:{TAP_BACKUP_KEY:env.TAP_BACKUP_KEY},encoding:"utf8"});
    assert.equal(execute().status,0);
    const res=execute("--output",out);
    assert.equal(res.status,0);
    assert.doesNotMatch(res.stdout+res.stderr,/Cliente fittizio/);
    assert.equal((await stat(out)).mode&0o777,0o600);
    assert.equal(JSON.parse(await readFile(out,"utf8")).rows.length,2);
    assert.equal(execute("--output",out).status,1);
  }finally{await rm(dir,{recursive:true,force:true})}
});
