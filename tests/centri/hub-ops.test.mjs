import test from "node:test";
import assert from "node:assert/strict";
import {center,context} from "../../lib/centri/hub.mjs";
import {bookAction} from "../../lib/centri/book.mjs";
import {postgresStore} from "../../lib/centri/postgres.mjs";
import {directory,portalAction} from "../../lib/portale/multi.mjs";
import {practiceRequest,practiceStore} from "../../lib/portale/practice.mjs";
import {published} from "../../lib/portale/venues.mjs";

const clock=context(new Date("2027-01-02T09:30:00Z")),date="2027-01-08";
const claims={aal:"aal2",session_id:"demo-session"};
const uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const profile=(n,role="player")=>({id:"tp-"+uuid(n),name:"Test "+n,email:"test"+n+"@example.invalid",role});
const admin=profile(1,"admin"),owner=profile(2),manager=profile(3),staff=profile(4),operator=profile(5),other=profile(6);
const venue=(n,demo=false)=>"tp-venue-"+uuid(n).replace(/^00000000/,demo?"d3e00000":"00000000");
const modules=["season","staff","town","fields","pass","maintenance","rain","demand"];
const localModules=["fields","town"];
const book={type:"book",resourceId:"pal",name:"Gruppo prova",phone:"0000000000",sport:"Basket",start:"17:00",end:"18:00",date};
const sale={op:"issue",reference:"CAS-2027",society:"Polisportiva prova",minutes:180,price:12000,method:"cash",received:true,until:date,confirmed:true};
const clone=structuredClone;

function site(n,practice){
  const c=center(owner,{name:"Centro "+n,city:"Prova"},clock);
  Object.assign(c,{id:venue(n,practice),demo:practice,listed:!practice,application:{status:practice?"practice":"approved"},
    networkName:"Rete test",publicMinutes:[60,90],
    members:practice?[]:[{...owner,role:"owner"},{...manager,role:"manager"},{...staff,role:"staff"}],
    operators:practice?[]:[{userId:operator.id,email:operator.email}],
    resources:[{id:"pal",name:"Palazzetto",active:true,indoor:true,sports:["Basket"],rates:{Basket:4500}}]});
  bookAction(c,{...staff,role:"manager"},book,clock);
  c.notifications=[];
  return c;
}

// Use the application's actual store adapters. Replace only the SQL transport.
// The list projection is intentionally narrower than a venue loaded by id.
function fixture(practice){
  const sites=[1,2,3,4,5,6].map(n=>site(n,practice));
  if(!practice){
    sites[2].members=sites[2].members.filter(m=>m.id!==manager.id);
    sites[3].members[0]={...other,role:"owner"};
    sites[4].listed=false;
    sites[5].application.status="pending";
  }else{
    sites[4].listed=true;
    sites[5].demo=false;
  }
  sites[3].bookings[0].name="ESTRANEO";
  const [a,b,d,outside,hidden,pending]=sites.map(c=>c.id);
  const rows=new Map(sites.map(c=>[c.id,{id:c.id,data:clone(c),baseline:clone(c),revision:1}]));
  const calls={tables:[],pairs:[],fail:false};
  const db={
    from(table){
      calls.tables.push(table);
      assert.equal(table,practice?"tp_practice_venues":"ca_venues");
      const filters={};
      let update,columns;
      return {
        eq(k,v){filters[k]=v;return this},
        select(cols){
          if(!update){columns=cols;return this}
          assert.equal(cols,"revision");
          const row=rows.get(filters.id);
          if(!row||row.revision!==filters.revision)return {data:[]};
          Object.assign(row,update);
          return {data:[{revision:row.revision}]};
        },
        order(){
          const data=[...rows.values()].map(({id,data})=>Object.fromEntries(columns.split(",").map(col=>{
            const key=col.split(":")[0];
            return [key,key==="id"?id:clone(data[key])];
          })));
          const result={data,count:data.length};
          return practice?result:{limit:()=>result};
        },
        maybeSingle(){return {data:clone(rows.get(filters.id)||null)}},
        update(patch){update=clone(patch);return this}
      };
    },
    rpc(name,args){
      if(name==="tp_save_guarded"){
        assert.equal(args.p_demo,practice);
        const site=args.p_item;
        if(!Object.entries(args.p_expected).every(([key,v])=>rows.get(key)?.revision===v))return {data:false};
        const row=rows.get(site.id);
        Object.assign(row,{data:clone(site),revision:row.revision+1});
        return {data:true};
      }
      assert.equal(name,"tp_save_pair");
      assert.equal(args.p_demo,practice);
      const changes=[["first","first_revision"],["second","second_revision"]].map(([value,rev])=>{
        const site=args["p_"+value];
        return {id:site.id,row:rows.get(site.id),rev:args["p_"+rev],data:clone(site)};
      });
      assert.notEqual(changes[0].id,changes[1].id);
      calls.pairs.push(changes.map(item=>item.id));
      if(calls.fail||changes.some(x=>x.row?.revision!==x.rev))return {data:false};
      for(const {row,data,rev} of changes)Object.assign(row,{data,revision:rev+1});
      return {data:true};
    }
  };
  const store=practice?practiceStore(db):postgresStore(db,true);
  const run=(params={},account=practice?admin:manager,session=claims)=>{
    const input={id:a,type:"ops",module:"pass",op:"load",practice,date,...params};
    return practice?practiceRequest(store,account,"directory",input,session,clock):directory(store,account,input,{clock});
  };
  return {a,b,d,outside,hidden,pending,rows,calls,run,store};
}
async function check(promise,status=200){
  const response=await promise;
  const body=await response.json();
  assert.equal(response.status,status,JSON.stringify(body).slice(0,350));
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  if(status!==200)assert.deepEqual(Object.keys(body),["error"]);
  return body;
}

test("Operazioni · autorizzazione effettiva nella sede, anche quando si dichiara la modalità prova",async()=>{
  const {a,d,pending,run,rows}=fixture(false);
  const before=clone(rows);
  for(const module of modules){
    for(const user of [null,staff,operator,other,{...other,role:"manager",managed:true},{...admin,desk:true}]){
      await check(run({module,practice:true},user),403);
    }
    await check(run({module,id:d}),403);
    await check(run({module,id:pending},admin),403);
    await check(run({module,id:venue(1,true)},admin),403);
    const result=await check(run({module}));
    assert.equal(result.saved,false);
    assert.ok(Object.hasOwn(result.revisions,a));
    assert.ok(!JSON.stringify(result).includes("ESTRANEO"));
  }
  for(const module of ["constructor","__proto__","toString",null,["pass"]])await check(run({module}),403);
  for(const date of ["2027-02-29","2027-13-05","2029-01-01",null])await check(run({date}),400);
  assert.deepEqual(rows,before);
});

test("Operazioni · prova riservata alla direzione con secondo fattore e sessione attiva",async()=>{
  const {run,calls,rows,hidden,pending,outside}=fixture(true);
  for(const module of modules){
    for(const [user,session] of [[null,claims],[manager,claims],[{...admin,desk:true},claims],[admin,{aal:"aal2"}],
      [admin,{...claims,aal:"aal1"}],[admin,null]]){
      await check(run({module},user,session),403);
    }
    await check(run({module,id:venue(1,false)}),403);
  }
  assert.equal(calls.tables.length,0);
  const before=clone(rows);
  for(const id of [hidden,pending,outside])await check(run({id}),403);
  assert.deepEqual(rows,before);
});

test("Operazioni · revoca tra elenco e apertura della seconda agenda",async()=>{
  const {a,b,rows,store,run,calls}=fixture(false);
  const initial=await check(run());
  const issued=await check(run({...sale,revisions:initial.revisions}));
  const details=await check(run());
  const chosen=details.bookings.find(item=>item.siteId===b);
  assert.ok(chosen);
  const list=store.all;
  store.all=async()=>{
    const entries=await list();
    const host=rows.get(b);
    host.data.members=host.data.members.filter(m=>m.id!==manager.id);
    host.revision++;
    store.all=list;
    return entries;
  };
  const changed=await check(run());
  assert.deepEqual(changed.hosts.map(x=>x.id),[a]);
  assert.ok(!JSON.stringify(changed).includes(b));
  const before=clone(rows);
  await check(run({op:"redeem",issuerId:a,passId:issued.passId,siteId:b,bookingId:chosen.id,authorized:true,confirmed:true,
    expectedLeft:180,expectedMinutes:60,expectedTotal:4500,expectedAllocation:4000,revisions:details.revisions}),400);
  await check(run({...sale,reference:"N-2",revisions:details.revisions}),409);
  assert.equal(calls.pairs.length,0);
  assert.deepEqual(rows,before);
});

for(const practice of [false,true]){
  const mode=practice?"prova privata":"sedi approvate";
  test("Operazioni · rete e proiezioni autorizzate in "+mode,async()=>{
    const {a,b,d,rows,run}=fixture(practice);
    const before=clone(rows);
    for(const module of modules){
      const response=await check(run({module}));
      const ids=localModules.includes(module)?[a]:practice?[a,b,d]:[a,b];
      assert.deepEqual(Object.keys(response.revisions).sort(),ids);
      assert.equal(response.saved,false);
      assert.doesNotMatch(JSON.stringify(response),/ESTRANEO|example.invalid|0000000000"/);
    }
    if(!practice){
      for(const role of [admin,owner]){
        const report=await check(run({},role));
        assert.deepEqual(report.hosts.map(x=>x.id).sort(),[a,b,d]);
      }
      rows.get(b).data.members.push({...other,role:"owner"});
      assert.deepEqual((await check(run({},admin))).hosts.map(x=>x.id).sort(),[a,d]);
      rows.get(b).data.members.pop();
    }
    assert.deepEqual(rows,before);
  });

  test("Operazioni · campi e prolungamenti solo nella sede selezionata in "+mode,async()=>{
    const {a,b,rows,run,store}=fixture(practice);
    const before=clone(rows);
    const module="fields";
    const view=await check(run({module}));
    const preview=await check(run({module,op:"previewExtra",field:"pal",start:"20:00",sport:"Basket"}));
    assert.equal(preview.offered,true);
    assert.equal(preview.saved,false);
    const split={module,op:"split",whole:"pal",percent:60,confirmed:true};
    await check(run(split),409);
    await check(run({...split,revisions:{...view.revisions,[b]:1}}),409);
    await check(run({...split,id:b,revisions:view.revisions}),409);
    assert.deepEqual(rows,before);
    const applied=await check(run({...split,revisions:view.revisions}));
    assert.deepEqual(applied.revisions,{[a]:2});
    const toggle={module,op:"toggleExtra",enabled:true,confirmed:true};
    await check(run({...toggle,revisions:view.revisions}),409);
    await check(run({...toggle,revisions:applied.revisions}));
    const latest=await check(run({module}));
    assert.equal(latest.enabled,true);
    assert.equal(latest.groups[0].parts.length,2);
    assert.equal(latest.groups[0].whole,"pal");
    const saved=rows.get(a).data;
    assert.equal(saved.audit[0].action,"Spazi");
    const player=(action,at=clock)=>{
      const input={workspace:"play",centerId:a,action,revision:rows.get(a).revision};
      return practice?practiceRequest(store,admin,"area",input,claims,at):portalAction(store,other,input,{clock:at});
    };
    const part={...book,resourceId:latest.groups[0].parts[0].id,expectedTotal:2700};
    await check(player(part),400);
    const booked=await check(player({...part,start:"20:00",end:"21:00"}));
    const later=context(new Date(date+"T19:50:00Z"));
    const agenda=await check(player({type:"get"},later));
    const current=agenda.center.bookings.find(item=>item.id===booked.result.id);
    assert.equal(current.extend30.price,1350);
    await check(player({type:"extend30",id:booked.result.id,expectedEnd:"21:30",expectedPrice:1350,
      expectedTotal:4050,confirmed:true},later));
    const extended=rows.get(a).data.bookings.find(item=>item.id===booked.result.id);
    assert.equal(extended.end,"21:30");
    assert.equal(extended.total,4050);
    assert.equal(published(rows.get(a).data),!practice);
    assert.deepEqual(rows.get(b),before.get(b));
    assert.equal(published(saved),!practice);
  });

  test("Operazioni · disponibilità dei tecnici e dei turni in "+mode,async()=>{
    const {b,run,rows}=fixture(practice);
    const maintenance=await check(run({module:"maintenance"}));
    const task={module:"maintenance",op:"plan",field:"pal",start:"19:00",when:date,minutes:60,
      technician:"Squadra Prova",task:maintenance.tasks[0],confirmed:true};
    const plan=await check(run({...task,revisions:maintenance.revisions}));
    assert.equal(plan.saved,true);
    const before=clone(rows);
    await check(run({...task,id:b,revisions:plan.revisions,technician:"squadra prova"}),400);
    assert.deepEqual(rows,before);
    const shift={module:"staff",op:"add",alias:"Gestione Blu",shiftDate:date,start:"14:00",end:"16:00",role:"Presidio",travel:30};
    const assigned=await check(run({...shift,revisions:plan.revisions}));
    const second={...shift,id:b,revisions:assigned.revisions,end:"17:30"};
    await check(run({...second,start:"16:15"}),400);
    await check(run({...second,start:"16:30"}));
    const schedule=await check(run({module:"staff"}));
    assert.equal(schedule.shifts.length,2);
    assert.ok(schedule.shifts.every(s=>!s.warning));
  });

  test("Operazioni · trasferimento pioggia e controllo del ripristino in "+mode,async()=>{
    const {a,b,rows,run}=fixture(practice);
    const src=rows.get(a).data;
    src.resources[0].indoor=false;
    src.bookings[0].phone="";
    const module="rain";
    const proposal=await check(run({module}));
    const [original]=proposal.bookings;
    const option=original.options.find(x=>x.siteId===b&&!x.reason);
    assert.ok(option);
    const transfer={module,op:"move",original,option,accepted:true,confirmed:true,revisions:proposal.revisions};
    await check(run({...transfer,accepted:false}),400);
    const result=await check(run(transfer));
    assert.equal(rows.get(a).data.bookings.length,0);
    assert.equal(rows.get(b).data.bookings.length,2);
    const response=await check(run({id:b,module}));
    const [history]=response.history;
    assert.equal(history.reversible,practice);
    const reverse={module,id:b,op:"reverse",moveId:history.id,confirmed:true,revisions:result.revisions};
    if(practice){
      for(const id of [a,b])await check(run({type:"practice.reset",id,revision:rows.get(id).revision,confirm:true}),409);
      await check(run(reverse));
      assert.equal(rows.get(a).data.bookings[0].id,original.id);
      assert.equal(rows.get(b).data.bookings.length,1);
    }else await check(run(reverse),400);
  });

  test("Operazioni · carnet, aggiornamento atomico e controllo dei due saldi in "+mode,async()=>{
    const {a,b,outside,rows,run,calls}=fixture(practice);
    const initial=await check(run());
    const issued=await check(run({...sale,revisions:initial.revisions}));
    const booking=rows.get(b).data.bookings[0];
    const redeem={id:b,op:"redeem",issuerId:a,passId:issued.passId,siteId:b,bookingId:booking.id,authorized:true,confirmed:true,
      expectedLeft:180,expectedMinutes:60,expectedTotal:4500,expectedAllocation:4000,revisions:issued.revisions};
    const before=clone(rows);
    await check(run({...redeem,siteId:outside,bookingId:rows.get(outside).data.bookings[0].id}),400);
    await check(run({...redeem,revisions:initial.revisions}),409);
    assert.equal(calls.pairs.length,0);
    calls.fail=true;
    await check(run(redeem),409);
    assert.deepEqual(rows,before);
    calls.fail=false;
    const attempts=await Promise.all([run(redeem),run(redeem)]);
    assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
    assert.deepEqual(calls.pairs.at(-1),[a,b]);
    assert.equal(rows.get(a).revision,3);
    assert.equal(rows.get(b).revision,2);
    const source=rows.get(a).data,target=rows.get(b).data;
    assert.equal(source.payments.length,1);
    assert.equal(source.payments[0].amount,sale.price);
    assert.equal(!!source.payments[0].simulated,practice);
    assert.equal(target.payments.length,0);
    assert.equal(target.bookings[0].paid,4500);
    for(const c of [source,target]){
      assert.equal(c.audit[0].action,"Carnet");
      assert.deepEqual(c.notifications,[]);
      if(practice){
        assert.equal(c.listed,false);
        assert.equal(c.demo,true);
        assert.equal(c.entrance.enabled,false);
        assert.deepEqual(c.members,[]);
        assert.doesNotMatch(JSON.stringify(c),new RegExp(admin.id+"|"+admin.email));
        await check(run({type:"practice.reset",id:c.id,revision:rows.get(c.id).revision,confirm:true}),409);
      }
    }
    const report=await check(run({id:b}));
    assert.equal(report.passes[0].left,120);
    assert.equal(report.hosts.find(h=>h.id===b).allocated,4000);
    const useId=report.passes[0].uses[0].id;
    const reverse={...redeem,op:"reverse",reason:"Cambio turno",useId,revisions:report.revisions};
    await check(run(reverse));
    assert.equal(rows.get(b).data.bookings[0].paid,0);
    assert.equal((await check(run())).passes[0].left,180);
    if(practice){
      for(const id of [a,b])await check(run({type:"practice.reset",id,revision:rows.get(id).revision,confirm:true}));
      assert.equal((await check(run())).passes.length,0);
    }
  });
}

test("Operazioni · due emissioni contemporanee su sedi diverse con lo stesso codice non sono entrambe valide",async()=>{
  for(const practice of [false,true]){
    const {a,b,run}=fixture(practice);
    const {revisions}=await check(run());
    const attempts=await Promise.all([run({...sale,id:a,revisions}),run({...sale,id:b,revisions})]);
    assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
    assert.equal((await check(run())).passes.length,1);
  }
});
