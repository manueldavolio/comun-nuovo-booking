import test from 'node:test';
import assert from 'node:assert/strict';
import {comunNuovo,exitGuest,guestIdentity} from '../../lib/centri/comun-nuovo.mjs';
import {center,context} from '../../lib/centri/hub.mjs';

const origin="https://sport.example.test";
const fixture={type:"book",name:"Anna Test",phone:"+39 000 1111111",customerEmail:"anna@example.invalid",date:"2027-01-02",start:"18:00",end:"19:00",resourceId:"pal",sport:"Calcetto"};
function server(){
 const clock=context(new Date('2026-12-25T10:00:00Z'));
 const c=center({id:"cn-gestore",name:"Centro",email:""},{name:"Comun Nuovo",city:"Comun Nuovo"},clock);
 c.id='comun-nuovo';c.listed=true;c.publicMinutes=[60,90];
 c.resources=[{id:"pal",name:"Palazzetto",rates:{Calcetto:6000},sports:["Calcetto"],active:true}];
 c.closures=[{id:"x",from:"2026-12-25",until:"2027-01-01",reason:"Chiusura"}];
 const db=new Map([[c.id,{revision:1,data:c}]]),sent=[];
 const store={all:async()=>[structuredClone(c)],load:async id=>structuredClone(db.get(id)),has:async id=>db.has(id),
   init:async items=>{for(const t of items)db.set(t.id,{revision:1,data:t})},
   save:async (t,version)=>{if(db.get(t.id)?.revision!==version)return false;db.set(t.id,{revision:version+1,data:structuredClone(t)});return true}};
 async function post(action,cookie,extra={}){
  const req=new Request(origin+"/api/centri",{method:"POST",headers:{"content-type":"application/json",origin:extra.origin||origin},
    body:JSON.stringify({action,revision:extra.rev??db.get(c.id).revision,centerId:extra.id??c.id})});
  req.cookies={get:key=>({value:key==="admin_auth"?extra.admin:cookie})};
  const r=await comunNuovo(req,{clock,production:extra.production!==false,staff:extra.staff,authorize:async token=>token==="ok",store,afterBooking:async b=>sent.push(b)});
  return {status:r.status,...await r.json(),cookie:r.headers.get("set-cookie")?.split(";")[0].split("=")[1],headers:r.headers};
 }
 return {post,db,sent};
}

test("Sessioni ospite separate da gestore, domini esterni e condivisioni",async()=>{
 const {post}=server();
 const a=await post({type:"list"}),b=await post({type:"list"});
 assert.equal(a.status,200);assert.notEqual(a.auth.id,b.auth.id);
 assert.notEqual(a.auth.id,a.cookie);assert.match(a.headers.get("set-cookie"),/Secure; HttpOnly; SameSite=Lax/);
 assert.equal(guestIdentity("cn-gestore"),null);
 assert.equal((await post({type:"get"},a.cookie,{staff:true})).status,401);
 assert.equal((await post({type:"get"},a.cookie,{staff:true,admin:"ok"})).u.role,'owner');
 assert.equal((await post({type:"get"},a.cookie,{admin:"ok"})).u.role,'player');
 assert.equal((await post({type:"list"},null,{origin:"https://other.example.test"})).status,403);
 assert.equal((await post({type:"get"},a.cookie,{id:"ca-alerts-cn-gestore"})).status,403);
 for(const type of ["invite","newCenter","net.feed","checkout","accept"])assert.equal((await post({type},a.cookie)).status,403);
 assert.match(exitGuest(new Request(origin,{headers:{origin}})).headers.get('set-cookie'),/Max-Age=0/);
});

test("Prenota al bar, conferma una volta, impedisce conflitti e protegge i dati durante una partita aperta",async()=>{
 const {post,db,sent}=server();
 const a=await post({type:"list"}),b=await post({type:"list"});
 assert.equal((await post(fixture,a.cookie,{production:false})).status,403);
 assert.equal((await post({...fixture,date:"2027-01-01"},a.cookie)).status,400);
 assert.equal((await post({...fixture,customerEmail:""},a.cookie)).status,400);
 const saved=await post({...fixture,userId:"cn-gestore",total:1},a.cookie);
 assert.equal(saved.status,200);assert.equal(saved.online,false);
 assert.equal(saved.result.total,6000);assert.equal(sent[0].customerEmail,fixture.customerEmail);
 assert.equal((await post(fixture,b.cookie,{rev:1})).status,409);
 assert.equal((await post(fixture,b.cookie)).status,400);
 assert.equal(sent.length,1);assert.equal(db.get('comun-nuovo').data.bookings.length,1);
 const id=saved.result.id;
 const publicData=await post({type:"get"},b.cookie);
 assert.doesNotMatch(JSON.stringify(publicData),/Anna Test|1111111|anna@example/);
 assert.equal(publicData.center.bookings[0].id,undefined);
 assert.equal((await post({type:"cancel",id},b.cookie)).status,400);
 const open=await post({type:"game.open",bookingId:id,capacity:1},a.cookie);
 assert.equal(open.status,200);
 const join=await post({type:"game.join",id:open.result.id,name:"Luigi"},b.cookie);
 assert.equal(join.status,200);assert.equal(join.center.games[0].remaining,0);
 assert.equal((await post({type:"cancel",id},a.cookie)).status,200);
 assert.equal((await post({type:"get"},b.cookie)).center.games.length,0);
});
