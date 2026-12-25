import {test} from "node:test";
import assert from "node:assert/strict";
import {centersEndpoint,cronEndpoint,postgresStore,processCenter,stripeEndpoint} from "../../lib/centri/postgres.mjs";
import {context, center} from "../../lib/centri/hub.mjs";
import {bookAction} from "../../lib/centri/book.mjs";

function setup() {
  const env={CENTRI_SUPABASE_URL:"https://database.invalid", CENTRI_SUPABASE_SERVICE_ROLE_KEY:"test",
    CENTRI_CRON_SECRET:"local-cron-example"};
  const ctx=context(new Date("2027-01-03T08:30:00Z"));
  const user={id:"me",email:"staff@example.test",name:"Staff"};
  const c=center(user,{city:"Comune",name:"Centro"},ctx);
  c.resources=[{id:"s",name:"Campo",sports:["Calcetto"],rates:{Calcetto:5500},active:true}];
  c.listed=true;
  const rows=new Map();
  const client={
    auth:{async getUser(token){
      return {data:{user:token==="verified"?{...user,email_confirmed_at:ctx.now,user_metadata:{name:"Staff"}}:
        token==="other"?{id:"you",email:"other@example.test",email_confirmed_at:ctx.now,user_metadata:{role:"owner"}}:null}};
    }},
    from(table){
      assert.equal(table,"ca_venues");
      let filtered=[...rows.values()], change=null, columns="";
      return {
        select(v){ columns=v; return this; },
        eq(k,v){ filtered=filtered.filter(r=>r[k]===v);return this; },
        gt(k,v){ filtered=filtered.filter(r=>r[k]>v);return this; },
        order(){filtered.sort((a,b)=>a.id<b.id?-1:1);return this;},
        limit(n){filtered=filtered.slice(0,n);return this;},
        async insert(items){for(const r of items) rows.set(r.id,structuredClone(r));return {data:null}},
        async maybeSingle(){return {data:structuredClone(filtered[0]??null)}},
        update(changes){change=changes;return this;},
        then(ok) {
          if(change) for(const row of filtered)Object.assign(row,structuredClone(change));
          ok({data:structuredClone(filtered.map(r=>columns.includes("name:data")?r.data:r))});
        }
      };
    }
  };
  const inject=()=>client;
  const call=async(action,token,revision)=>{
    const req=new Request("https://example.test/api/centri",{method:"POST",
      headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},
      body:JSON.stringify({action,centerId:c.id,revision})});
    return centersEndpoint(req,null,{env,inject});
  };
  return {env,ctx,user,c,rows,store:postgresStore(client),call,inject};
}

test("Fail closed se mancano le chiavi e autenticazione obbligatoria sul cron",async()=>{
  const {env,inject}=setup();
  const req=new Request("https://example.test");
  for (const result of [await centersEndpoint(req,null,{env:{}}),await cronEndpoint(req,{env:{}}),await stripeEndpoint(req,{env:{}})]) {
    assert.equal(result.status,503);
    assert.ok((await result.json()).unconfigured);
  }
  assert.equal((await cronEndpoint(req,{env,inject})).status,401);
  assert.equal((await stripeEndpoint(req,{env,inject})).status,400);
  const started=await cronEndpoint(new Request(req,{headers:{authorization:"Bearer "+env.CENTRI_CRON_SECRET}}),{env,inject});
  assert.equal(started.status,200);
});

test("Ogni salvataggio condiziona la revisione e l'identificativo del centro",async()=>{
  const {c,store}=setup();
  await store.init([c,{...c,id:"other"}]);
  assert.equal((await store.all()).length,2);
  assert.equal(await store.save({...c,city:"Aggiornato"},1),true);
  assert.equal(await store.save({...c,city:"Vecchia copia"},1),false);
  assert.equal((await store.load(c.id)).data.city,"Aggiornato");
  assert.notEqual((await store.load("other")).data.city,"Aggiornato");
  assert.equal(await store.load(null),null);
});

test("Nessuna identità dal corpo o dai metadati. I centri privati restano riservati",async()=>{
  const {c,store,call}=setup();
  await store.init([c,{...c,id:"private",listed:false}]);
  assert.equal((await call({type:"get"},"unverified")).status,401);
  assert.equal((await (await call({type:"list"})).json()).centers.length,1);
  assert.equal((await (await call({type:"list"},"verified")).json()).centers.length,2);
  const anon=await (await call({type:"get"})).json();
  assert.equal(anon.u.role,"player");
  assert.deepEqual(anon.center.members,[]);
  const other=await (await call({type:"get",role:"owner",id:"me"},"other")).json();
  assert.equal(other.u.role,"player");
  assert.equal((await call({type:"block",name:"Privato",resourceId:"s",date:"2028-01-10",start:"13:00",end:"14:00"},"other",1)).status,400);
  assert.equal((await call({type:"close"},"verified",0)).status,409);
});

test("L'invio è prenotato con CAS e una nuova scrittura durante il recapito rimane intatta",async()=>{
  const {c,user,ctx,env,store}=setup();
  env.CENTRI_CHANNELS_JSON=JSON.stringify({[c.id]:{wa:{token:"dummy",phoneId:"23",version:"v22.0",templates:{confirmation:"conferma"}}}});
  bookAction(c,{...user,role:"player"},{type:"book",resourceId:"s",sport:"Calcetto",phone:"+39 300 000 0000",whatsapp:true,
    start:"18:00",end:"19:00",date:"2027-01-09"},ctx);
  await store.init([c]);
  let sent=0;
  const fetcher=async()=>{
    sent++;
    const concurrent=await store.load(c.id);
    assert.ok(concurrent.data.notifications[0].dispatch);
    concurrent.data.address="Via Aggiornata";
    await store.save(concurrent.data,concurrent.revision);
    assert.deepEqual(await processCenter(store,c.id,ctx,{env,fetcher}),{});
    return Response.json({messages:[{id:"receipt"}]});
  };
  assert.equal((await processCenter(store,c.id,ctx,{env,fetcher})).accepted,1);
  await processCenter(store,c.id,ctx,{env,fetcher});
  assert.equal(sent,1);
  const saved=(await store.load(c.id)).data;
  assert.equal(saved.address,"Via Aggiornata");
  assert.equal(saved.notifications[0].delivery,"accepted");
  assert.equal(saved.notifications[0].providerId,"receipt");
  assert.equal(saved.notifications[0].dispatch,undefined);
});

test("Connettore social vincolato a centro, ruolo e revisione. Nessun dato del cliente nel payload",async()=>{
  const {c,env,store,inject,call}=setup();
  const inputs=[];
  const fetcher=async(url,opt)=>{inputs.push({url,opt});return Response.json({ok:true})};
  env.CENTRI_SOCIAL_CHANNELS_JSON=JSON.stringify({[c.id]:{url:"https://channel.invalid/share",token:"private-test"}});
  c.studio=[{id:"promo",title:"Pubblicità",status:"live",type:"training",date:"2090-02-01",start:"19:30",end:"20:30",capacity:12,entries:[],games:[]}];
  await store.init([c]);
  const raw={type:"sendSocial",caption:"Vieni ad allenarti",item:"promo",
    file:"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScLMLAAAAABJRU5ErkJggg==",
    url:"https://ignored.invalid"};
  const request=(data,token,rev=1)=>centersEndpoint(new Request("https://example.test/api/centri",{
    method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+token},
    body:JSON.stringify({centerId:c.id,action:data,revision:rev})
  }),null,{env,inject,fetcher});
  assert.equal((await request(raw,"other")).status,403);
  assert.equal((await request(raw,"verified",0)).status,409);
  assert.equal((await request({...raw,file:"data:text/plain;base64,QQ=="},"verified")).status,400);
  assert.equal((await request({...raw,item:"other"},"verified")).status,400);
  assert.equal(inputs.length,0);
  assert.equal((await request(raw,"verified")).status,200);
  assert.equal(inputs.length,1);const {url,opt}=inputs[0];
  assert.equal(url,"https://channel.invalid/share");assert.equal(opt.redirect,"error");
  assert.deepEqual(JSON.parse(opt.body),{centerId:c.id,itemId:"promo",file:raw.file,caption:raw.caption,revision:1});
  assert.ok(opt.headers["Idempotency-Key"]);
  const page=await (await call({type:"get"},"verified")).text();
  assert.ok(!page.includes('private-test'));assert.ok(!page.includes('channel.invalid'));
  assert.equal(JSON.parse(page).channel,true);
  assert.equal((await (await call({type:"get"},"other")).json()).channel,false);
  env.CENTRI_SOCIAL_CHANNELS_JSON='{}';
  assert.equal((await request(raw,"verified")).status,403);
  assert.equal(inputs.length,1);
});
