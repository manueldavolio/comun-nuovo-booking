// Public fixture reader for the server. Rome civil dates/times, inclusive range.
// A missing match is NOT a cancellation. A failed/incomplete feed must not be used
// as an empty replacement. No credentials, writes, dynamic hosts or result cache.
const origin="https://www.bergamotornei.org";
const day=s=>typeof s==="string"&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const clock=s=>typeof s==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
const validId=s=>typeof s==="string"&&/^[\w.-]{1,80}$/.test(s);
const statuses=new Set(["scheduled","cancelled","postponed","live","final","unknown"]);
const ensure=ok=>{if(!ok)throw new Error("Il calendario BGT è incompleto o non verificabile. Riprova più tardi.")};
function label(s,empty=false){
  ensure(typeof s==="string"&&s.length<=200&&!/[\x00-\x1f\x7f]/.test(s)&&(empty||s.trim()));
  return s.trim();
}
function fixture(x){
  const {id,calendarId,mode,date,time,duration,status,teamsPending}=x;
  ensure(validId(id)&&validId(calendarId)&&[5,7].includes(mode)&&day(date)&&statuses.has(status)&&
    (clock(time)||time===""&&status!=="scheduled")&&typeof teamsPending==="boolean"&&
    Number.isInteger(duration)&&duration>=30&&duration<=120);
  const optional=teamsPending||status!=="scheduled";
  return {id,calendarId,mode,date,time,duration,status,teamsPending,competition:label(x.competition),
    home:label(x.home,optional),away:label(x.away,optional),field:label(x.field,status!=="scheduled"),
    sourceField:label(x.sourceField??"",true),durationEstimated:x.durationEstimated===true};
}
function ordered(rows){
  const seen=new Set(),fixtures=[];
  ensure(Array.isArray(rows)&&rows.length<=10000);
  for(const item of rows){
    const row=fixture(item),key=[row.calendarId,row.mode,row.id].join("/");
    ensure(!seen.has(key));
    seen.add(key);fixtures.push(row);
  }
  return fixtures.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)||a.id.localeCompare(b.id));
}

async function body(res,limit){
  ensure(res.ok&&res.body&&Number(res.headers.get("content-length")||0)<=limit);
  const reader=res.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  let text="",bytes=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)return text+decoder.decode();
      bytes+=value.byteLength;ensure(bytes<=limit);
      text+=decoder.decode(value,{stream:true});
    }
  }finally{await reader.cancel().catch(()=>{})}
}

// /calendari serves the current league as a flat literal array. Recognize only
// scalars, never evaluate the bundle. Reject unexpected syntax on format changes.
function readLeague(source){
  const start=/\bmatches\s*:\s*\[/.exec(source);
  ensure(start);
  let p=start.index+start[0].length;
  const rows=[];
  const key=/\s*(\w+)\s*:\s*/y;
  const scalar=/(?:`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*"|!0|!1|true|false|null|\d+)/y;
  const next=rx=>{rx.lastIndex=p;const m=rx.exec(source);ensure(m);p=rx.lastIndex;return m};
  const comma=/\s*,\s*/y,end=/\s*}/y,close=/\s*\]/y;
  for(;;){
    ensure(rows.length<10000);
    next(/\s*{\s*/y);
    const row=Object.create(null);
    for(let n=0;;n++){
      const name=next(key)[1];
      ensure(n<50&&name.length<64&&!Object.hasOwn(row,name));
      const val=next(scalar)[0];
      ensure(val.length<8192&&!val.includes("$"+"{"));
      row[name]=val==="!0"?true:val==="!1"?false:val[0]==="`"?
        JSON.parse('"'+val.slice(1,-1).replace(/\\`/g,"`").replaceAll('"','\\"')+'"'):JSON.parse(val);
      end.lastIndex=p;
      if(end.test(source)){p=end.lastIndex;break}
      next(comma);
    }
    rows.push(row);
    close.lastIndex=p;
    if(close.test(source))break;
    next(comma);
  }
  const total=/\btotal\s*:\s*(\d+)/.exec(source.slice(p));
  ensure(total&&Number(total[1])===rows.length);
  return rows;
}

async function publicCalendars(get,json,from,until){
  const league=async()=>{
    const page=await body(await get("/calendari"),750000);
    const path=/["'](\/_next\/static\/chunks\/sports-[\w-]{4,80}\.js)["']/.exec(page)?.[1];
    ensure(path);
    return readLeague(await body(await get(path),6000000));
  };
  const publications=async()=>{
    const {items}=await json("/api/calendars");
    ensure(Array.isArray(items)&&items.length<=24);
    const calendars=[];
    for(const entry of items){
      if(entry.status==="withdrawn")continue;
      ensure(entry.status==="published"&&validId(entry.id)&&validId(entry.revision));
      const {calendar:c}=await json("/api/calendars?id="+entry.id);
      ensure(c?.id===entry.id&&c.revision===entry.revision&&Array.isArray(c.fixtures)&&c.fixtures.length===entry.count);
      calendars.push(c);
    }
    return calendars;
  };
  const [leagues,calendars,ops]=await Promise.all([league(),publications(),json("/api/operations/public")]);
  for(const k of ["games","moves","conflicts","official","live"])ensure(Array.isArray(ops[k]));
  const moves=new Map(),conflicts=new Set(ops.conflicts.map(c=>c.gameId));
  for(const m of ops.moves){
    ensure(validId(m.gameId)&&day(m.date)&&clock(m.time)&&typeof m.at==="string");
    if(!moves.has(m.gameId)||m.at>moves.get(m.gameId).at)moves.set(m.gameId,m);
  }
  const key=x=>x.mode+"/"+x.id;
  const games=new Map(ops.games.map(x=>[key(x),x]));
  const live=new Map(ops.live.map(x=>[x.mode+"/"+x.gameId,x.status]));
  const official=new Set(ops.official.map(x=>key(x.game)));
  const result=[];
  function append(x,cal){
    if(x.mode===11)return;
    const k=key(x),g=cal?games.get(k):null,m=moves.get(x.id);
    const date=m?.date??g?.date??(cal?x.date:x.dateIso);
    let status=g?.status??x.status??(cal?"scheduled":"unknown");
    if(!date&&["unconfirmed","unknown","postponed","cancelled"].includes(status))return;
    ensure(day(date));
    if(date<from||date>until)return;
    const time=m?.time??g?.time??(cal?x.time:x.kickoff)??"",field=m?.field??g?.field??x.field??"";
    if(official.has(k))status="final";
    else if(live.has(k))status=live.get(k)==="closed"?"final":"live";
    if(!statuses.has(status)||conflicts.has(x.id))status="unknown";
    if(status==="scheduled"&&(!clock(time)||!field))status="unknown";
    const title=(/coppa|cup/i.test(x.group)?"Coppa":"Campionato")+" BGT C"+x.mode;
    result.push({id:x.id,mode:x.mode,home:x.home,away:x.away,date,time,field,status,
      sourceField:m||field!==x.field?"":x.sourceField??"",calendarId:cal?.id??"league",
      competition:cal?.title??title,teamsPending:x.teamsPending??false,
      // Roma, C5/C7. The public league display omits durations; BGT's default
      // is 60 minutes. Consumers must flag this estimate for verification.
      duration:cal?g?.duration??x.duration:60,durationEstimated:!cal});
  }
  for(const row of leagues)append(row,null);
  for(const c of calendars)for(const row of c.fixtures)append(row,c);
  return ordered(result);
}

export async function loadBgtFixtures({from,until,fetcher=globalThis.fetch,signal}={}){
  ensure(typeof window==="undefined"&&day(from)&&day(until)&&from<=until);
  const cancel=new AbortController(),timeout=AbortSignal.timeout(14500);
  const stop=AbortSignal.any([cancel.signal,timeout,...(signal?[signal]:[])]);
  const get=path=>fetcher(origin+path,{cache:"no-store",credentials:"omit",redirect:"error",signal:stop});
  const parse=async res=>{
    ensure(/^application\/json\b/i.test(res.headers.get("content-type")||""));
    return JSON.parse(await body(res,6000000));
  };
  try{
    const res=await get("/api/bgt/calendario-tap?from="+from+"&until="+until);
    if(res.status===404){
      await res.body?.cancel();
      const fixtures=await publicCalendars(get,async path=>parse(await get(path)),from,until);
      return {from,until,source:"public",fixtures};
    }
    const data=await parse(res);
    ensure(data?.version===1&&data.complete===true&&data.from===from&&data.until===until);
    const fixtures=ordered(data.fixtures);
    ensure(fixtures.every(x=>x.date>=from&&x.date<=until));
    return {from,until,source:"feed",fixtures};
  }finally{cancel.abort()}
}

