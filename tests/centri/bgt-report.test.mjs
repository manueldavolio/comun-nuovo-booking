import test from "node:test";
import assert from "node:assert/strict";
import {context,center} from "../../lib/centri/hub.mjs";
import {clubEndpoint,emptyClub} from "../../lib/portale/club.mjs";
import {pruneClub} from "../../lib/portale/club-privacy.mjs";
import {portalAction} from "../../lib/portale/multi.mjs";
import {openTapLink} from "../../public/centri/tap-link.mjs";

const day="2026-12-27",centerId="comun-nuovo";
const slot={resourceId:"pal",sport:"Calcetto",date:"2027-01-08",start:"19:00",end:"20:00"};
const account=name=>({id:"tp-"+name,name,role:"player",email:name+"@example.invalid"});
const a=account("Alice"),b=account("Bruno"),owner=account("Owner");
const visit={type:"studio.bgtVisit",source:"bgt",centerId,...slot};

function setup(t){
  const before=process.env.TAP_SECURITY_SECRET;
  process.env.TAP_SECURITY_SECRET="test-".repeat(10);
  t.after(()=>{if(before===undefined)delete process.env.TAP_SECURITY_SECRET;else process.env.TAP_SECURITY_SECRET=before});
  const clock=context(new Date(day+"T14:00:00Z"));
  const c=center(owner,{name:"Sport",city:"Comun Nuovo",address:"Test"},clock);
  Object.assign(c,{id:centerId,listed:true,resources:[
    {id:"pal",name:"Palazzetto",active:true,rates:{Calcetto:6000},sports:["Calcetto"]},
    {id:"off",name:"Non pubblico",public:false,active:true,rates:{Calcetto:5000},sports:["Calcetto"]}
  ]});
  let row={data:c,revision:1,id:centerId};
  const store={
    async all(){return [structuredClone(row.data)]},
    async load(id){return id===centerId?structuredClone(row):null},
    async save(data,rev){
      if(row.revision!==rev)return false;
      row={id:centerId,revision:rev+1,data:structuredClone(data)};return true;
    }
  };
  let club={data:emptyClub(),revision:1};
  const client={
    from(name){assert.equal(name,"tp_club");return {select(){return this},eq(){return this},async single(){return {data:structuredClone(club)}}}},
    async rpc(name,{p_revision,p_checks,p_data}){
      assert.equal(name,"tp_save_club");assert.deepEqual(p_checks,{[centerId]:row.revision});
      if(p_revision!==club.revision)return {data:false};
      club={data:structuredClone(p_data),revision:p_revision+1};return {data:true};
    }
  };
  const still=()=>row.data;
  const call=async(user,input,strong=false)=>{
    const res=await clubEndpoint(client,store,user,input,{clock,enabled:true,strong,notify(){throw Error("Non inviare notifiche")}});
    assert.equal(res.status,200);
    return res.json();
  };
  const reports=async(user=owner,strong=true)=>(await call(user,{type:"club.view"},strong)).data.studio.reports;
  const proof=async(user=a,update={})=>(await call(user,{...visit,...update})).proof;
  const play=async(user,action,ws="play",ok=200)=>{
    const result=await portalAction(store,user,{centerId,revision:row.revision,workspace:ws,action},{clock});
    const body=await result.json();assert.equal(result.status,ok,body.error);return body;
  };
  const book=(user,key,other={},status=200)=>play(user,{type:"book",...slot,phone:"+39 0001112222",expectedTotal:6000,bgtProof:key,...other},"play",status);
  return {clock,still,db:()=>club.data,reports,proof,book,play};
}

test("BGT · solo il link autenticato a uno spazio disponibile invia il segnale di origine",()=>{
  const marked=[],offers=[];
  const h={single:true,tap:true,u:a,tab:"book",today:day,time:"15:00",
    c:{id:centerId,resources:[{id:"pal",active:true,sports:["Calcetto"]}]},
    toast(){},slots:()=>["19:00"],bookOffer:r=>offers.push(r),bgtVisit:r=>marked.push(r)};
  const link={vista:"book",da:"portale",data:slot.date,ora:slot.start,durata:"60",campo:"pal",sport:slot.sport,center:centerId};
  const open=(props={})=>openTapLink(h,new URLSearchParams({...link,...props}),{});
  open();open({fonte:"bgt"});open({fonte:"bgt",ora:"20:00"});open({fonte:"bgt",center:"altro"});
  assert.deepEqual(marked,[slot]);
  assert.equal(offers.length,3);
});

test("BGT · deduplica quotidiana e concorrenza, niente gestori, orari non validi o dati di contatto",async t=>{
  const {proof,db,still,clock}=setup(t);
  const old=structuredClone(still());
  for(const user of [owner,{...a,role:"admin"}])assert.equal(await proof(user),null);
  for(const patch of [{centerId:"altro"},{source:"altro"},{resourceId:"off"},{sport:"Tennis"},{date:"2027-01-18"},{end:"22:00"}])
    assert.equal(await proof(a,patch),null);
  assert.deepEqual(db().studio,{});
  const results=await Promise.all([proof(a),proof(b),proof(a)]);
  assert.ok(results.every(Boolean));
  assert.equal(db().studio.bgtVisits[0].count,2);
  assert.equal(db().studio.bgtVisits[0].seen.length,2);
  assert.equal(JSON.stringify(db().studio).includes(a.id),false);
  assert.equal(JSON.stringify(db().studio).includes(b.email),false);
  assert.deepEqual(still(),old);
  Object.assign(clock,context(new Date("2026-12-28T10:00:00Z")));
  assert.ok(pruneClub(db(),clock.today));
  assert.deepEqual(db().studio.bgtVisits,[{centerId,date:day,count:2}]);
  await proof(a);assert.equal(db().studio.bgtVisits[1].count,1);
  pruneClub(db(),"2027-01-26");assert.equal(db().studio.bgtVisits.length,1);
});

test("BGT · prenotazione confermata, incasso distinto dal totale e retrocessione dopo disdetta",async t=>{
  const {proof,db,still,reports,book,play}=setup(t);
  const key=await proof();
  await book(a,key,{expectedTotal:99},409);
  assert.deepEqual(still().bookings,[]);
  const saved=await book(a,key);
  const r=still().bookings[0];
  assert.deepEqual(still().bgtSources,[{date:day,id:r.id}]);
  assert.equal(JSON.stringify(saved).includes("bgtSources"),false);
  const ownerView=await play(owner,{type:"get"},"manage");
  assert.equal(JSON.stringify(ownerView).includes("bgtSources"),false);
  assert.equal(JSON.stringify(r).includes("bgt"),false);
  assert.deepEqual(await reports(owner,false),[]);
  assert.deepEqual(await reports(a),[]);
  db().studio.bgtVisits.push({date:day,count:100,centerId:"altro"});
  const [detail]=await reports();
  assert.deepEqual(detail.bgt[1],{days:30,from:"2026-11-28",bookings:1,visits:1,newClients:1,total:6000,received:0,minutes:60});
  assert.equal(JSON.stringify(detail.bgt).includes(a.id),false);
  r.paid=1500;
  assert.equal((await reports())[0].bgt[0].received,1500);
  for(const change of [{status:"cancelled"},{refundedAt:day},{noShowAt:day},{paused:true}]){
    Object.assign(r,change);
    assert.equal((await reports())[0].bgt[0].bookings,0);
    for(const k of Object.keys(change))delete r[k];
    r.status="confirmed";
  }
});

test("BGT · solo la stessa selezione entro 45 minuti, senza bloccare acquisti da altri canali",async t=>{
  for(const kind of ["expired","different","user","invalid","plain"]){
    const {clock,proof,book,still,reports}=setup(t);
    const key=await proof();
    if(kind==="expired")clock.now=new Date(Date.parse(clock.now)+46*60000).toISOString();
    if(kind==="invalid")key.tag="copia";
    await book(kind==="user"?b:a,kind==="plain"?null:key,kind==="different"?{start:"18:00",end:"19:00"}:{});
    assert.equal(still().bookings.length,1);
    assert.equal(still().bgtSources,undefined);
    assert.equal((await reports())[0].bgt[1].bookings,0);
  }
});

test("BGT · cliente già noto e periodo in base alla visita, senza attribuzione retroattiva",async t=>{
  const {clock,proof,book,reports}=setup(t);
  await book(a,null,{start:"18:00",end:"19:00"});
  clock.now=new Date(Date.parse(clock.now)+10000).toISOString();
  await book(a,await proof(a));
  Object.assign(clock,context(new Date("2027-01-05T10:00:00Z")));
  const [week,month]=(await reports())[0].bgt;
  assert.equal(week.bookings,0);assert.equal(week.visits,0);
  assert.equal(month.bookings,1);assert.equal(month.newClients,0);
  assert.equal(month.total,6000);
});
