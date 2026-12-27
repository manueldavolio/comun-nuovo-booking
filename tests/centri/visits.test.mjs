import test from "node:test";
import assert from "node:assert/strict";
import {visitView,visitAction} from "../../lib/portale/visits.mjs";
import {scanVisitFrame,visitQR} from "../../lib/portale/visit-qr.mjs";

const player={id:"player"}, other={id:"other"}, staff={id:"op",staff:true}, bar={id:"bar",desk:true};
const clock=(time="17:00")=>({today:"2027-01-03",time,now:"2027-01-03T"+time+":00+01:00"});
const issue={type:"visit.issue",bookingId:42};
const rate={type:"visit.rate",bookingId:42,scores:[5,4,3,2]};
const check=code=>({type:"visit.check",code});
function setup(){
  return {
    id:"comun-nuovo",listed:true,resources:[{id:7,name:"Coperto",sports:["Calcetto"],active:true}],
    bookings:[{id:42,name:"Test cliente",userId:player.id,date:clock().today,start:"18:00",end:"19:00",
      resourceId:7,sport:"Calcetto",status:"confirmed",phone:"1234567"}]
  };
}
function pass(c,u=player){
  visitAction(c,u,issue,clock());
  const code=visitView(c,u,clock()).mine[0].code;
  assert.match(code,/^[A-F0-9]{16}$/);
  return code;
}
test("Letture senza effetti, QR personale e verifica esclusiva al banco",()=>{
  const c=setup();
  assert.equal(visitView(c,player,clock()).mine.length,1);
  assert.equal(c.visits,undefined);
  assert.throws(()=>visitAction(c,other,{...issue,id:player.id,userId:player.id},clock()));
  assert.throws(()=>visitAction(c,player,issue,clock("16:59")));
  const code=pass(c);
  assert.equal(pass(c),code);
  assert.equal(c.visits.length,1);
  for(const u of [bar,other,staff]){
    const view=JSON.stringify(visitView(c,u,clock()));
    assert.ok(!view.includes(code)&&!view.includes("Test cliente")&&!view.includes("1234567"));
  }
  assert.throws(()=>visitAction(c,other,{...check(code),staff:true},clock()));
  assert.throws(()=>visitAction(c,{...player,staff:true},check(code),clock()));
  assert.throws(()=>visitAction(c,bar,check(code),clock("19:00")));
  assert.throws(()=>visitAction(setup(),bar,check(code),clock()));
  visitAction(c,bar,check(code.toLowerCase().match(/.{4}/g).join("-")),clock("17:30"));
  assert.equal(c.visits[0].code,undefined);
  assert.throws(()=>visitAction(c,staff,check(code),clock()));
  assert.throws(()=>visitAction(c,player,issue,clock()));
  assert.equal(visitView(c,staff,clock()).arrivals[0].name,"Test cliente");
  assert.equal(visitView(c,other,clock()).arrivals.length,0);
  assert.equal(visitView(c,player,clock()).mine[0].checkedAt,clock("17:30").now);
});
test("Una valutazione per ingresso dopo la fine, con quattro voti validi",()=>{
  const c=setup(), end=clock("19:00");
  const code=pass(c);
  assert.throws(()=>visitAction(c,player,rate,end));
  visitAction(c,staff,check(code),clock());
  assert.throws(()=>visitAction(c,player,rate,clock("18:59")));
  assert.throws(()=>visitAction(c,other,rate,end));
  assert.equal(visitView(c,player,end).ready.length,1);
  for(const scores of [[5,5],[5,4,"5",1],[0,2,2,2],[5,6,5,5],[2,2.4,1,1],Array(4)])
    assert.throws(()=>visitAction(c,player,{...rate,scores},end));
  visitAction(c,player,rate,end);
  assert.throws(()=>visitAction(c,player,rate,end));
  assert.equal(visitView(c,player,end).ready.length,0);
  const review=visitView(c,other,end);
  assert.equal(review.count,1);
  assert.equal(review.average,3.5);
  assert.deepEqual(review.means,rate.scores);
  assert.equal(JSON.stringify(review).includes("Test cliente"),false);
  c.bookings[0].noShowAt=end.now;
  assert.equal(visitView(c,other,end).count,0);
});
test("Un cambio di campo, orario, stato o titolare rende il QR inutilizzabile",()=>{
  for(const change of [{updatedAt:clock("17:20").now},{start:"18:30"},{resourceId:8},{userId:"changed"},{status:"cancelled"},{noShowAt:clock().now},{refunded:true}]){
    const c=setup();
    const code=pass(c);
    Object.assign(c.bookings[0],change);
    assert.throws(()=>visitAction(c,staff,check(code),clock()));
  }
  const c=setup(), code=pass(c);
  c.resources[0].public=false;
  assert.throws(()=>visitAction(c,staff,check(code),clock()));
  c.resources[0].public=true;
  c.closures=[{from:clock().today,until:clock().today}];
  assert.throws(()=>visitAction(c,staff,check(code),clock()));
});
test("I partecipanti alle partite aperte hanno codici propri e conservano il voto dopo la pulizia della rosa",()=>{
  const c=setup();
  c.games=[{...c.bookings[0],hostId:player.id,bookingId:42,players:[{uid:other.id}]}];
  const code=pass(c,other), hostCode=pass(c);
  assert.notEqual(code,hostCode);
  c.games[0].players=[];
  assert.throws(()=>visitAction(c,staff,check(code),clock()));
  c.games[0].players=[{uid:other.id}];
  for(const value of [code,hostCode])visitAction(c,bar,check(value),clock());
  c.games[0].players=[];
  visitAction(c,other,rate,clock("20:00"));
  visitAction(c,player,{...rate,scores:[1,2,3,4]},clock("20:00"));
  assert.equal(visitView(c,staff,clock("20:00")).average,3);
});
test("Il blocco di una lezione riconosce solo il posto valido dell’iscritto",()=>{
  const c=setup(), b=c.bookings[0];
  const lesson={...b,id:"L",bookingId:b.id,title:"Allenamento",members:[{id:other.id,seatId:"s1"}]};
  Object.assign(b,{courseId:lesson.id,userId:null,status:"block",sport:""});
  c.courses={lessons:[lesson]};
  assert.throws(()=>visitAction(c,player,issue,clock()));
  const code=pass(c,other);
  lesson.members[0].seatId="s2";
  assert.throws(()=>visitAction(c,bar,check(code),clock()));
  const next=pass(c,other);
  visitAction(c,bar,check(next),clock());
  assert.equal(visitView(c,other,clock("19:30")).ready[0].sport,"Allenamento");
  lesson.cancelledAt=clock("17:10").now;
  assert.equal(visitView(c,other,clock("19:30")).ready.length,0);
});
test("In una sede privata i codici e le valutazioni restano disabilitati",()=>{
  const c=setup();
  const code=pass(c);
  c.listed=false;
  assert.deepEqual(visitView(c,player,clock()),{enabled:false});
  assert.throws(()=>visitAction(c,staff,check(code),clock()));
  assert.throws(()=>visitAction(c,player,issue,clock()));
});
test("QR versione 1-L in modalità byte con maschera 0",()=>{
  const matrix=visitQR("0123456789ABCDEF");
  const rows=matrix.map(r=>parseInt(r.map(Number).join(""),2).toString(16)).join(" ");
  assert.equal(rows,"1fcd7f 104c41 17575d 17485d 17495d 104c41 1fd57f 1600 1df7c4 1e0a19 15c79d 53dba b7db9 1ad9 1fd751 10578a 1751b9 174ed8 175bd9 10502a 1fdd7b");
  assert.throws(()=>visitQR("90"));
});
test("Il lettore locale riconosce le rotazioni e ignora fotogrammi vuoti",()=>{
  const width=320,height=320,data=new Uint8ClampedArray(width*height*4);
  const code="BA1C20270102ABCD", cells=visitQR(code);
  assert.equal(scanVisitFrame({width,height,data}),undefined);
  for(const angle of [0,.08,-.13,Math.PI/2,Math.PI]){
    for(let i=0;i<width*height;i++){
      const x=i%width-width/2, y=Math.floor(i/width)-height/2;
      const col=Math.floor((x*Math.cos(angle)-y*Math.sin(angle))/9+10.5);
      const row=Math.floor((y*Math.cos(angle)+x*Math.sin(angle))/9+10.5);
      data.fill(cells[row]?.[col]?44:230,i*4,i*4+4);
    }
    assert.equal(scanVisitFrame({width,height,data}),code);
  }
});
