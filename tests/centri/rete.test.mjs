import {test} from "node:test";
import assert from "node:assert/strict";
import {approved,identity,local,moderation,portalRequest,previewStore} from "../../lib/portale/rete.mjs";
import {context} from "../../lib/centri/hub.mjs";

const origin="https://portale.invalid";
const clock=context(new Date("2027-01-08T11:00:00Z"));
const owner={id:"tp-owner",name:"Direzione di prova",email:"owner@example.invalid"};
const player={id:"tp-player",name:"Giocatore",email:"player@example.invalid"};
const venue={name:"Centro Test",city:"Bergamo",address:"Via di prova 1"};
const field={name:"Tendone",indoor:true,rates:[{sport:"Calcetto",price:5500}]};
const registration=(listed=true)=>({type:"newCenter",...venue,portal:{fields:[field],listed}});
const branding={type:"branding",...venue,color:"#123456",listed:true};
const request=(input,headers={})=>new Request(origin+"/api/portale",{
  method:"POST",headers:{origin,"content-type":"application/json",...headers},
  body:typeof input==="string"?input:JSON.stringify(input)
});
const unwrap=async response=>({status:response.status,...await response.json()});
function setup(){
  const records=new Map();
  const store={
    async all(){return Array.from(records.values(),r=>structuredClone(r.data))},
    async ids(){return [...records.keys()]},
    async has(id){return records.has(id)},
    async load(id){return structuredClone(records.get(id))},
    async init(items){
      for(const data of items){
        assert.ok(!records.has(data.id));
        records.set(data.id,{data:structuredClone(data),revision:1});
      }
    },
    async save(data,rev){
      if(records.get(data.id)?.revision!==rev)return false;
      records.set(data.id,{data:structuredClone(data),revision:rev+1});
      return true;
    }
  };
  const run=async(auth,action,id,revision=records.get(id)?.revision)=>
    unwrap(await portalRequest(request({action,centerId:id,revision}),store,auth,clock));
  const decide=async(input,allowed=true)=>unwrap(await moderation(store,input,allowed,clock));
  const register=async(listed=true)=>{
    const created=await run(owner,registration(listed));
    assert.equal(created.status,200);
    return created.result.id;
  };
  return {store,records,run,decide,register};
}

test("Account confermato dal servizio, senza fidarsi di ruoli o nomi inviati dal browser",async()=>{
  const user={id:"example",email:"Player@Example.Invalid",email_confirmed_at:clock.now,
    user_metadata:{name:"  Giulia  ",role:"owner"}};
  let calls=0;
  const client={auth:{async getUser(token){
    calls++;
    assert.equal(token,"example");
    return {data:{user}};
  }}};
  for(const header of [null,"Basic example","Bearer ","Bearer "+("a".repeat(12001))]){
    assert.equal(await identity(header,client),null);
  }
  assert.equal(calls,0);
  assert.deepEqual(await identity("Bearer example",client),{id:"tp-example",email:"player@example.invalid",name:"Giulia"});
  for(const patch of [{is_anonymous:true},{email_confirmed_at:null},{email:""},{id:""}]){
    assert.equal(await identity("Bearer example",{auth:{getUser:async()=>({data:{user:{...user,...patch}}})}}),null);
  }
  assert.equal(await identity("Bearer example",{auth:{getUser:async()=>({data:{user},error:{}})}}),null);
});

test("L’anteprima usa solo l’archivio dedicato e richiede origine locale e accesso",async()=>{
  let source;
  const db=previewStore({from(table){
    source=table;
    return {select:()=>({eq:()=>({maybeSingle:async()=>({data:null})})})};
  }});
  assert.equal(await db.has("test"),false);
  assert.equal(source,"tp_preview_venues");
  const {store,run,records}=setup();
  const body={action:registration()};
  assert.equal(local(request(body)),true);
  for(const headers of [{origin:"https://altro.invalid"},{"sec-fetch-site":"cross-site"},{"content-type":"text/plain"}]){
    assert.equal((await portalRequest(request(body,headers),store,owner,clock)).status,403);
  }
  assert.equal((await run(null,registration())).status,401);
  assert.equal((await portalRequest(request("{"),store,owner,clock)).status,400);
  assert.equal((await portalRequest(request(" ".repeat(160001)),store,owner,clock)).status,413);
  for(const type of ["checkout","sendSocial","bgt.hours"])assert.equal((await run(owner,{type})).status,403);
  assert.equal((await run(owner,{type:"newCenter",...venue})).status,400);
  assert.equal(records.size,0);
});

test("Nuovo centro privato fino alla verifica. Solo la direzione può consultare e decidere",async()=>{
  const {run,decide,register,records}=setup();
  const id=await register();
  const first=records.get(id);
  assert.equal(approved(first.data),false);
  assert.equal(first.data.application.status,"pending");
  assert.equal(first.data.application.requested,true);
  assert.equal((await run(owner,{type:"get"},id)).u.role,"owner");
  assert.equal((await run(player,{type:"get"},id)).status,404);
  assert.deepEqual((await run(player,{type:"list"})).centers,[]);
  assert.equal((await decide({type:"list"},false)).status,403);
  assert.equal((await decide({type:"approved",id,revision:1},false)).status,403);
  const {items}=await decide({type:"list"});
  assert.equal(items.length,1);
  assert.equal(items[0].contact,owner.email);
  assert.equal(items[0].fields[0].name,"Tendone");
  assert.equal(items[0].bookings,undefined);
  assert.equal((await run(owner,branding,id)).center.listed,false);
  assert.equal((await decide({type:"approved",id,revision:1})).status,409);
  assert.equal((await decide({type:"approved",id,revision:2})).status,200);
  assert.equal(approved(records.get(id).data),true);
  assert.equal(records.get(id).data.audit[0].action,"Verifica centro");
  assert.equal(records.get(id).data.audit[0].detail,"approved");
  const list=await run(player,{type:"list"});
  assert.deepEqual(list.centers.map(c=>c.id),[id]);
  const publicView=await run(player,{type:"get"},id);
  assert.equal(publicView.u.role,"player");
  assert.equal(publicView.center.application,undefined);
  assert.ok(!JSON.stringify(publicView).includes(owner.email));
  const action={type:"book",resourceId:publicView.center.resources[0].id,sport:"Calcetto",phone:"+39000000000",
    date:"2027-01-15",start:"20:00",end:"21:00"};
  const reserved=await run(player,action,id);
  assert.equal(reserved.status,200);
  assert.equal(reserved.result.total,5500);
  assert.equal(reserved.online,false);
  assert.equal((await run(owner,{...branding,name:"Nuova denominazione"},id)).center.listed,false);
  assert.equal(records.get(id).data.application.status,"pending");
  assert.equal((await run(player,{type:"get"},id)).status,404);
});

test("L’approvazione non pubblica un centro che ha scelto di rimanere privato",async()=>{
  const {register,records,run,decide}=setup();
  const id=await register(false);
  assert.equal((await decide({type:"approved",id,revision:1})).status,200);
  assert.equal(records.get(id).data.application.status,"approved");
  assert.equal(approved(records.get(id).data),false);
  assert.equal((await run(player,{type:"get"},id)).status,404);
  assert.equal((await run(owner,branding,id)).center.listed,true);
  assert.equal((await run(player,{type:"get"},id)).status,200);
});

test("Rifiuto motivato, ripresentazione, sospensione e conflitto fra due decisioni",async()=>{
  const {register,records,run,decide}=setup();
  const id=await register();
  assert.equal((await decide({type:"rejected",id,revision:1})).status,400);
  assert.equal((await decide({type:"rejected",id,revision:1,reason:"Verifica indirizzo"})).status,200);
  assert.equal(records.get(id).data.application.status,"rejected");
  assert.equal((await run(owner,{type:"get"},id)).center.application.reason,"Verifica indirizzo");
  assert.equal((await run(owner,branding,id)).center.listed,false);
  assert.equal(records.get(id).data.application.status,"pending");
  const choices=await Promise.all([decide({type:"approved",id,revision:3}),decide({type:"approved",id,revision:3})]);
  assert.deepEqual(choices.map(x=>x.status).sort(),[200,409]);
  assert.equal((await decide({type:"suspended",id,revision:4,reason:"Richiesta revisione"})).status,200);
  assert.equal((await run(owner,branding,id)).center.listed,false);
  assert.equal((await run(player,{type:"get"},id)).status,404);
  assert.equal(records.get(id).data.application.status,"suspended");
});
test("Un centro senza campi pubblici attivi non è approvabile",async()=>{
  const {register,records,decide}=setup();
  const id=await register();
  records.get(id).data.resources[0].public=false;
  assert.equal((await decide({type:"approved",id,revision:1})).status,400);
  assert.equal((await decide({type:"approved",id:"missing",revision:1})).status,404);
  assert.equal((await decide({type:"unknown",id,revision:1})).status,400);
  assert.equal(records.get(id).revision,1);
});

test("Un vecchio flag di pubblicazione senza approvazione non apre né il catalogo né la ricerca",async()=>{
  const {register,records,run}=setup();
  const id=await register();
  records.get(id).data.listed=true;
  const search={type:"search",sport:"Calcetto",date:"2027-01-15",start:"20:00",minutes:60};
  for(const status of ["pending","suspended",undefined]){
    records.get(id).data.application.status=status;
    assert.deepEqual((await run(player,{type:"list"})).centers,[]);
    assert.deepEqual((await run(player,search)).items,[]);
    assert.equal((await run(player,{type:"get"},id)).status,404);
  }
  records.get(id).data.application.status="approved";
  assert.equal((await run(player,{type:"list"})).centers.length,1);
  assert.equal((await run(player,search)).items.length,1);
});
