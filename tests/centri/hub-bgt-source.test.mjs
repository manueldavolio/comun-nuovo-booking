import test from "node:test";
import assert from "node:assert/strict";
import {loadBgtFixtures} from "../../lib/portale/bgt-source.mjs";

const range={from:"2027-01-02",until:"2027-02-28"};
const match={id:"888",mode:7,home:"Est",away:"Ovest",field:"Comun Nuovo",time:"20:00",date:"2027-01-04",duration:60,teamsPending:false};
const row={...match,calendarId:"winter",competition:"Winter Cup",status:"scheduled"};
const feed={version:1,complete:true,...range,fixtures:[row]};
const read=fetcher=>loadBgtFixtures({...range,fetcher});
test("BGT · feed dedicato, stato esplicito, unicità per calendario, solo campi pubblici",async()=>{
  const results=await read(async (url,options)=>{
    assert.equal(url,"https://www.bergamotornei.org/api/bgt/calendario-tap?from=2027-01-02&until=2027-02-28");
    assert.equal(options.credentials,"omit");
    assert.equal(options.redirect,"error");
    assert.equal(options.cache,"no-store");
    return Response.json({...feed,fixtures:[{...row,phone:"SECRET",status:"cancelled"},{...row,calendarId:"league",status:"postponed"}]});
  });
  assert.equal(results.source,"feed");
  assert.deepEqual(results.fixtures.map(x=>x.status),["cancelled","postponed"]);
  assert.doesNotMatch(JSON.stringify(results),/SECRET/);
});
test("BGT · un errore, dati parziali o duplicati non provocano ripiego o svuotamento",async()=>{
  for(const res of [new Response("",{status:503}),new Response("<html/>"),
    ...[{complete:false},{version:2},{from:"2027-01-01"},{fixtures:[row,row]},
      ...[{date:"2027-02-31"},{date:"2028-03-01"},{duration:121},{duration:0},{mode:11},{status:"other"},{time:"24:59"},{field:""}]
        .map(delta=>({fixtures:[{...row,...delta}]}))].map(change=>Response.json({...feed,...change}))]){
    let count=0;
    await assert.rejects(read(()=>{count++;return res}));
    assert.equal(count,1);
  }
  await assert.rejects(loadBgtFixtures({from:"2027-02-30",until:"2027-02-28",fetcher:()=>assert.fail()}));
});
const sports="var m={matches:[{id:`1`,mode:5,home:`ASD A`,away:`B`,field:`Comun Nuovo`,sourceField:`Comun Nuovo - sintetico`,status:`scheduled`,teamsPending:!1,played:!1,group:`Coppa`,dateIso:`2027-02-10`,kickoff:`21:00`},{id:`2`,mode:7,home:`C`,away:`D`,field:`Presezzo`,sourceField:`Presezzo - C7`,status:`scheduled`,dateIso:`2026-12-03`,kickoff:`21:00`}],resultsSync:{total:2}};";
function fallback({asset=sports,override={},revision="r1",page='<link href="/_next/static/chunks/sports-test.js">'}={}){
  return async url=>{
    const {origin,pathname,search}=new URL(url);
    assert.equal(origin,"https://www.bergamotornei.org");
    if(pathname==="/api/bgt/calendario-tap")return new Response(null,{status:404});
    if(pathname==="/calendari")return new Response(page);
    if(pathname==="/_next/static/chunks/sports-test.js")return new Response(asset);
    if(pathname==="/api/calendars")return Response.json(search?
      {calendar:{id:"winter",revision,title:"Winter Cup",fixtures:[match]}}:
      {items:[{id:"winter",revision:"r1",status:"published",count:1},{id:"gone",status:"withdrawn"}]});
    if(pathname==="/api/operations/public")return Response.json({games:[{...match,status:"scheduled"}],official:[],live:[],conflicts:[],
      moves:["2027-01-05","2027-01-04"].map(at=>({at,gameId:"2",date:"2027-02-03",time:"20:30",field:at==="2027-01-05"?"Palaponte":"Presezzo"})),
      profiles:[{name:"SECRET"}],...override});
    assert.fail("Unexpected route "+pathname);
  };
}
test("BGT · ripiego dopo 404, calendari pubblicati e ultima variazione prima del filtro date",async()=>{
  const {source,fixtures}=await read(fallback());
  assert.equal(source,"public");
  assert.deepEqual(fixtures.map(x=>[x.id,x.date,x.time,x.field,x.sourceField,x.durationEstimated]),[
    ["888","2027-01-04","20:00","Comun Nuovo","",false],
    ["2","2027-02-03","20:30","Palaponte","",true],
    ["1","2027-02-10","21:00","Comun Nuovo","Comun Nuovo - sintetico",true]]);
  assert.doesNotMatch(JSON.stringify(fixtures),/SECRET/);
});
test("BGT · stati della fonte, conflitti, rinvii e annullamenti sono distinti",async()=>{
  const {fixtures}=await read(fallback({override:{games:[{...match,status:"postponed"}],conflicts:[{gameId:"1"}],official:[{game:{id:"2",mode:7}}]}}));
  assert.deepEqual(fixtures.map(x=>x.status),["postponed","final","unknown"]);
  assert.equal((await read(fallback({override:{games:[{...match,status:"cancelled"}]}}))).fixtures[0].status,"cancelled");
});
test("BGT · nessuna esecuzione di codice, sorgente esterna, revisione mista o elenco troncato",async()=>{
  for(const options of [
    {asset:sports.replace("total:2","total:4")},{asset:sports.replace("!1","arbitraryCode()")},
    {asset:sports.replace("ASD A","$"+"{unsafeExpression}")},{revision:"r2"},
    {page:'<link href="https://invalid.invalid/_next/static/chunks/sports-test.js">'}
  ])await assert.rejects(read(fallback(options)));
});
