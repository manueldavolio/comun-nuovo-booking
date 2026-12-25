import {createCipheriv,createDecipheriv,createHmac,randomBytes} from "node:crypto";
import {gzip,gunzip} from "node:zlib";
import {promisify} from "node:util";

const compress=promisify(gzip),decompress=promisify(gunzip);
const marker=Buffer.from("TP-CALENDAR-V1\n");
const prefix="tapandplay/calendar/v1/";
const dayMs=86400000,limit=128*1024*1024,keep=14;
const iso=t=>new Date(t).toISOString();
const dayOf=t=>iso(t).slice(0,10);
const venue=id=>typeof id==="string"&&(id==="comun-nuovo"||/^tp-venue-[a-f0-9-]{36}$/.test(id));
function requireValue(ok){
  if(!ok)throw Error("Copia non verificabile");
}
function keyBytes(encoded){
  requireValue(typeof encoded==="string"&&/^[A-Za-z0-9_-]{43}$/.test(encoded));
  const key=Buffer.from(encoded,"base64url");
  requireValue(key.length===32&&key.toString("base64url")===encoded);
  return key;
}
function pathname(key,day){
  // Recognize only our own objects when pruning a shared store.
  const owner=createHmac("sha256",key).update("tapandplay/calendar/v1/name/"+day).digest("hex").slice(0,32);
  return prefix+day+"-"+owner+".tpbk";
}
function summary(archive){
  requireValue(archive?.version===1&&typeof archive.createdAt==="string"&&iso(archive.createdAt)===archive.createdAt);
  requireValue(Array.isArray(archive.rows));
  const ids=new Set();
  let bookings=0;
  for(const {id,data,revision} of archive.rows){
    requireValue(venue(id)&&!ids.has(id)&&Number.isSafeInteger(revision)&&revision>=0);
    requireValue(data?.id===id&&!data.demo&&!data.market&&Array.isArray(data.bookings));
    ids.add(id);
    bookings+=data.bookings.length;
  }
  requireValue(ids.has("comun-nuovo"));
  return {centres:ids.size,bookings};
}

async function protect(archive,key){
  summary(archive);
  const bytes=Buffer.from(JSON.stringify(archive));
  requireValue(bytes.length<=limit);
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,iv);
  cipher.setAAD(marker);
  const compressed=await compress(bytes);
  const body=Buffer.concat([cipher.update(compressed),cipher.final()]);
  return Buffer.concat([marker,iv,cipher.getAuthTag(),body]);
}

// The offline restoration tool calls this same reader. Never deserialize before authentication.
export async function readBackup(source,encoded){
  try{
    const key=keyBytes(encoded),offset=marker.length;
    requireValue(Buffer.isBuffer(source)&&source.length>offset+28&&source.length<=limit+1024*1024);
    requireValue(source.subarray(0,offset).equals(marker));
    const decipher=createDecipheriv("aes-256-gcm",key,source.subarray(offset,offset+12));
    decipher.setAAD(marker);
    decipher.setAuthTag(source.subarray(offset+12,offset+28));
    const compressed=Buffer.concat([decipher.update(source.subarray(offset+28)),decipher.final()]);
    const data=await decompress(compressed,{maxOutputLength:limit});
    const archive=JSON.parse(data.toString("utf8"));
    summary(archive);
    return archive;
  }catch{throw Error("Copia non verificabile")}
}

function checked({data,error}){
  requireValue(!error);
  return data;
}
async function claim(runs,now){
  const day=dayOf(now);
  const old=checked(await runs().select("attempts,status,lease_until").eq("day",day).maybeSingle());
  if(old?.status==="verified")return {status:"skipped"};
  if(old&&(Date.parse(old.lease_until)>now||old.attempts>=4)){
    return {status:old.status==="running"&&Date.parse(old.lease_until)>now?"running":"skipped"};
  }
  const next={status:"running",lease_until:iso(now+240000),attempts:(old?.attempts||0)+1};
  if(!old){
    const insert=await runs().insert({day,...next});
    if(insert.error?.code==="23505")return {status:"running"};
    checked(insert);
  }else{
    const rows=checked(await runs().update(next).eq("day",day).eq("attempts",old.attempts)
      .eq("status",old.status).eq("lease_until",old.lease_until).select("day"));
    if(rows.length!==1)return {status:"running"};
  }
  return {attempts:next.attempts};
}

async function capture(client,now,signal){
  const rows=[];
  let count;
  // Resolve only the live calendar documents, without reading user or notification tables.
  for(;;){
    const result=await client.from("ca_venues").select("id,revision,data",{count:"exact"})
      .or("id.eq.comun-nuovo,id.like.tp-venue-*").order("id").range(rows.length,rows.length+24).abortSignal(signal);
    const page=checked(result);
    count??=result.count;
    requireValue(Number.isSafeInteger(count)&&count===result.count&&page.length&&rows.length+page.length<=count);
    rows.push(...page);
    if(rows.length===count)break;
  }
  return {version:1,createdAt:iso(now),rows:rows.filter(r=>venue(r.id)&&!r.data?.demo&&!r.data?.market)
    .map(({id,revision,data})=>({id,revision,data}))};
}
async function download(blob,path,options){
  const item=await blob.get(path,{...options,access:"private",useCache:false});
  if(item===null)return null;
  requireValue(item?.statusCode===200&&item.blob?.pathname===path&&item.stream);
  const maxBytes=limit+1024*1024;
  requireValue(item.blob.size>=0&&item.blob.size<=maxBytes);
  const chunks=[];
  let size=0;
  for await (const chunk of item.stream){
    size+=chunk.byteLength;
    requireValue(size<=(item.blob.size||maxBytes));
    chunks.push(chunk);
  }
  requireValue(size>0&&(!item.blob.size||size===item.blob.size));
  return Buffer.concat(chunks,size);
}
async function prune(blob,key,options,now){
  const cutoff=now-keep*dayMs;
  let cursor;
  do{
    const page=await blob.list({...options,prefix,cursor,limit:100});
    for(const entry of page.blobs){
      const day=entry.pathname.slice(prefix.length,prefix.length+10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||entry.pathname!==pathname(key,day))continue;
      if(!(Date.parse(day)<=cutoff&&new Date(entry.uploadedAt).getTime()<=cutoff))continue;
      requireValue(entry.etag);
      await blob.del(entry.pathname,{...options,ifMatch:entry.etag});
    }
    requireValue(!page.hasMore||(page.cursor&&page.cursor!==cursor));
    cursor=page.hasMore?page.cursor:null;
  }while(cursor);
}

// Called from the production-only authenticated reminder cron. A failed transfer
// is retried up to three times. One immutable object name per UTC date means that
// retries can also validate an upload that already succeeded before a timeout.
export async function dailyBackup(client,{env=process.env,now=new Date(),blob}={}){
  const token=env.TAP_BACKUP_READ_WRITE_TOKEN||env.BLOB_READ_WRITE_TOKEN;
  const encoded=env.TAP_BACKUP_KEY;
  const time=new Date(now).getTime(),day=dayOf(time);
  if(env.VERCEL_ENV&&env.VERCEL_ENV!=="production")return {status:"skipped",day};
  if(!token||!encoded)return {status:"unconfigured",day};
  const runs=()=>client.from("tp_backup_runs");
  let attempts;
  const finish=change=>runs().update(change).eq("day",day).eq("attempts",attempts).eq("status","running").select("day");
  try{
    const lock=await claim(runs,time);
    if(lock.status)return {...lock,day};
    attempts=lock.attempts;
    const key=keyBytes(encoded),path=pathname(key,day);
    const storage=blob||await import("@vercel/blob");
    const options={token,abortSignal:AbortSignal.timeout(35000)};
    let bytes=attempts>1?await download(storage,path,options):null;
    let snapshot;
    if(!bytes){
      snapshot=await capture(client,time,options.abortSignal);
      const packed=await protect(snapshot,key);
      const uploaded=await storage.put(path,packed,{...options,access:"private",allowOverwrite:false,
        addRandomSuffix:false,contentType:"application/octet-stream",cacheControlMaxAge:60,ttlDays:keep});
      requireValue(uploaded?.pathname===path);
      bytes=await download(storage,path,options);
      requireValue(bytes?.equals(packed));
    }
    const restored=await readBackup(bytes,encoded);
    requireValue(dayOf(restored.createdAt)===day);
    if(snapshot)requireValue(JSON.stringify(restored)===JSON.stringify(snapshot));
    const metrics={...summary(restored),bytes:bytes.length};
    // Keep an independent store-side expiry even if the daily cron stops.
    await prune(storage,key,options,time);
    checked(await runs().delete().lt("day",dayOf(time-keep*dayMs)));
    const done=checked(await finish({status:"verified",completed_at:iso(time),...metrics}));
    requireValue(done.length===1);
    return {status:"verified",day,...metrics};
  }catch{
    if(attempts){
      try{await finish({status:"failed",lease_until:iso(time+[4,29,179,1440][attempts-1]*60000)})}catch{}
    }
    return {status:"failed",day};
  }
}
