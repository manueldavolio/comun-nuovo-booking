import {test} from 'node:test';
import assert from 'node:assert/strict';
import {network,marketId} from '../../lib/centri/network.mjs';
import {platform} from '../../lib/centri/api.mjs';
import {center,context} from '../../lib/centri/hub.mjs';
import {studioAction} from '../../lib/centri/studio.mjs';
import {quote,bookAction} from '../../lib/centri/book.mjs';

const person=id=>({id,name:'Utente '+id,email:id+'@example.test'});
const [director,owner,manager,staff,second,supplier,visitor]=
  ['rete','capo','gestore','bar','parco','azienda','utente'].map(person);
const admin={networkAdmins:[director.id]};
const pitch={type:'net.pitch',title:'Materiale di primo intervento',category:'Sanitario',
  company:'Fornitore A',description:'Kit completo',unit:'kit',until:'2027-01-30',price:799,min:10};
const approval={type:'net.approve',received:true,fee:25000,bps:525,reference:'SP-125'};
const meeting={type:'net.event',date:'2026-12-31',time:'19:30',title:'Formazione dei gestori',
  description:'Quattro incontri bimestrali',place:'Sala corsi',capacity:3,price:2000,count:4};
const field={resourceId:'pal',sport:'Calcetto',date:'2027-01-04',start:'19:30',end:'21:00'};
const promoted={type:'studio.save',category:'offer',...field,title:'Ultima disponibilità',description:'Quota di squadra',price:3500,status:'live'};
const anon={id:''};

// Doppio locale del contratto D1 / Supabase. Ogni lettura deserializza una copia
// separata, UPDATE confronta la revisione e un INSERT duplicato non sovrascrive.
function setup(){
  let serial=0;
  const ctx={...context(new Date('2026-12-25T09:00:00Z')),id:()=>'id-'+(++serial)};
  const records=new Map();
  const store={
    async all(){return Array.from(records.values(),r=>structuredClone(r.data))},
    async load(id){return structuredClone(records.get(id))},
    async has(id){return records.has(id)},
    async init(items){
      if(items.some(x=>records.has(x.id)))throw new Error('Doppia inizializzazione');
      for(const x of items)records.set(x.id,{data:structuredClone(x),revision:1});
    },
    async save(x,revision){
      if(records.get(x.id)?.revision!==revision)return false;
      records.set(x.id,{data:structuredClone(x),revision:revision+1});
      return true;
    }
  };
  function venue(id,auth){
    const c=center(auth,{name:'Centro '+id,city:'Bergamo'},ctx);
    c.id=id;c.listed=true;
    c.resources=[{id:'pal',name:'Palazzetto',active:true,indoor:true,
      rates:{Calcetto:6000,Pallavolo:5500},sports:['Calcetto','Pallavolo']}];
    records.set(id,{data:c,revision:1});return c;
  }
  const a=venue('a',owner),b=venue('b',second);
  a.members.push({...manager,role:'manager'},{...staff,role:'staff'});
  const call=(auth,id,action,options=admin,clock=ctx)=>{
    const key=options.demo?marketId+'-'+auth.id:marketId;
    return network(store,auth,id,{version:records.get(key)?.revision||0,...action},clock,options);
  };
  const api=async(auth,id,action,options={})=>{
    const req=new Request('https://centri.test/api/centri',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({centerId:id,action})});
    const response=await platform(req,store,auth,{...admin,clock:ctx,...options});
    assert.match(response.headers.get('cache-control'),/no-store/);
    return {status:response.status,body:await response.json()};
  };
  const get=(auth=director,id='')=>call(auth,id,{type:'net.get'});
  const direct=action=>call(director,'',action);
  const feed=(clock=ctx)=>call(anon,'',{type:'net.feed'},admin,clock).then(r=>r.items);
  const submit=async(data=pitch)=>{
    assert.deepEqual(await call(supplier,'',data),{submitted:true});
    return (await get()).offers[0].id;
  };
  const approve=async(data=pitch)=>{
    const id=await submit(data);
    await direct({...approval,id});return id;
  };
  const join=(actor,venue,id,qty,extra={})=>call(actor,venue,{type:'net.join',id,qty,...extra});
  const propose=async(c=a,input=promoted)=>{
    const member=c.members[0];
    const {id}=studioAction(c,member,input,ctx);
    const result=await call(member,c.id,{type:'net.propose',id});
    return result.pins.find(p=>p.itemId===id);
  };
  const pin=(p,status='live')=>direct({type:'net.pin',id:p.id,status});
  return {a,b,ctx,records,store,call,api,get,direct,feed,submit,approve,join,propose,pin};
}

test('Accesso pubblico limitato alla bacheca, privilegi verificati per singolo centro',async()=>{
  const {api,call,a,get,records}=setup();
  assert.deepEqual(await api(null,'',{type:'net.feed'}),{status:200,body:{items:[]}});
  for(const type of ['net.mine','net.pitch','net.get','net.approve','net.event','net.join']){
    assert.equal((await api(null,'a',{type})).status,401);
  }
  assert.equal((await api(visitor,'a',{type:'net.get',director:true,networkAdmins:[visitor.id]})).status,400);
  assert.equal((await get()).director,true);
  for(const user of [owner,manager,staff]){
    assert.equal((await get(user,'a')).director,false);
    await assert.rejects(get(user,'b'));
    await assert.rejects(call(user,'a',{...meeting,director:true,role:'owner'}));
  }
  assert.equal(records.has(marketId),false);
  a.members=a.members.filter(m=>m.id!==manager.id);
  await assert.rejects(get(manager,'a'));
});

test('Il registro di prova è separato per account e non altera la rete di produzione',async()=>{
  const {api,get,records}=setup();
  const demo=(user,action={type:'net.get'})=>api(user,'comun-'+user.id,action,{demo:true});
  assert.equal((await api(null,'',{type:'net.feed'},{demo:true})).status,401);
  const x=await demo(owner),y=await demo(second);
  assert.equal(x.status,200);assert.equal(x.body.director,true);
  assert.ok(x.body.offers.length&&x.body.offers.every(row=>row.example));
  assert.equal(x.body.sessions.length,4);assert.equal(y.body.revision,1);
  assert.notEqual(x.body.offers[0].id,y.body.offers[0].id);
  const action={type:'net.close',id:x.body.offers[0].id,version:x.body.revision};
  assert.equal((await demo(owner,action)).status,200);
  assert.equal((await demo(second,action)).status,400);
  assert.equal((await demo(second)).body.revision,1);
  assert.equal(records.get(marketId+'-'+owner.id).revision,2);
  assert.equal(records.has(marketId),false);
  assert.deepEqual((await get(owner,'a')).offers,[]);
  assert.equal((await get(owner,'a')).director,false);
  assert.equal((await api(owner,marketId+'-'+owner.id,{type:'get'})).status,404);
});

test('Proposte aziendali private, scadenze valide e tetto di otto in attesa per fornitore',async()=>{
  const {call,get,submit,records}=setup();
  for(const patch of [{category:'Fake'},{company:' '},{min:0},{price:-1},{price:0.99},
    {until:'2026-12-24'},{until:'2027-02-29'},{description:'a'.repeat(701)}]){
    await assert.rejects(call(supplier,'',{...pitch,...patch}));
  }
  assert.equal(records.has(marketId),false);
  for(let i=0;i<8;i++)await submit({...pitch,title:'Kit '+i});
  await assert.rejects(call(supplier,'',pitch),/otto/);
  assert.equal((await call(supplier,'',{type:'net.mine'})).offers.length,8);
  assert.equal((await get(owner,'a')).offers.length,0);
  assert.deepEqual(await call(visitor,'',{type:'net.mine'}),{offers:[]});
  assert.equal((await get()).offers[0].contact,supplier.email);
  assert.deepEqual(await call(visitor,'',pitch),{submitted:true});
});

test('Sponsorizzazione incassata, impegno per centro, ordine a consuntivo e commissione arrotondata',async()=>{
  const {get,call,direct,submit,join}=setup();
  const id=await submit();
  for(const patch of [{received:false},{received:'true'},{fee:0},{bps:-1},{bps:10001},{reference:''}])
    await assert.rejects(direct({...approval,id,...patch}));
  for(const user of [owner,supplier,staff])await assert.rejects(call(user,'a',{...approval,id}));
  await assert.rejects(join(owner,'a',id,2));
  const live=await direct({...approval,id});
  assert.equal(live.offers[0].status,'live');
  assert.equal(live.offers[0].fee,approval.fee);
  await assert.rejects(direct({...approval,id}));
  await assert.rejects(join(staff,'a',id,2));
  await assert.rejects(join(owner,'b',id,2));
  await assert.rejects(join(visitor,'a',id,2));
  for(const qty of [-1,0.5,'1',100001])await assert.rejects(join(owner,'a',id,qty));
  await join(manager,'a',id,7,{centerId:'b',contact:'impostore'});
  await join(owner,'a',id,6);
  await join(second,'b',id,5);
  const view=await get(owner,'a'),o=view.offers[0];
  assert.equal(o.centers,2);assert.equal(o.quantity,11);assert.equal(o.mine,6);
  for(const key of ['joins','contact','owner','bps','fee','reference'])assert.equal(Object.hasOwn(o,key),false);
  assert.deepEqual(view.logs,[]);
  assert.equal((await get(second,'b')).offers[0].mine,5);
  const order={type:'net.order',id,centerId:'a',volume:9999,reference:'F-102',commission:1};
  await assert.rejects(call(owner,'a',order));
  await assert.rejects(direct({...order,centerId:'fake'}));
  await assert.rejects(direct({...order,volume:0}));
  await assert.rejects(direct({...order,reference:''}));
  const settled=await direct(order),j=settled.offers[0].joins.find(x=>x.centerId==='a');
  assert.equal(j.volume,9999);assert.equal(j.commission,525);assert.equal(j.settled,true);
  assert.equal(j.contact,owner.email);assert.equal(j.reference,'F-102');
  assert.equal(settled.logs[0].event,'net.order');
  await assert.rejects(direct(order));
  await assert.rejects(join(manager,'a',id,0));
  const mine=await call(supplier,'',{type:'net.mine'});
  assert.deepEqual(mine.offers,[{title:pitch.title,until:pitch.until,status:'live',quantity:11}]);
  await assert.rejects(call(owner,'a',{type:'net.close',id}));
  const closed=await direct({type:'net.close',id});
  assert.equal(closed.offers[0].status,'closed');assert.equal(closed.offers[0].joins.length,2);
  assert.deepEqual((await get(owner,'a')).offers,[]);
  await assert.rejects(join(second,'b',id,8));
  assert.equal((await call(supplier,'',{type:'net.mine'})).offers[0].status,'closed');
});

test('Preventivo collettivo a prezzo aperto e scadenza inclusiva',async()=>{
  const {approve,join,get,call,ctx}=setup();
  const id=await approve({...pitch,price:0,unit:'centri',category:'Luce e gas',until:ctx.today});
  const first=(await join(owner,'a',id,1)).offers[0];
  assert.equal(first.price,0);assert.equal(first.centers,1);
  assert.equal((await join(manager,'a',id,0)).offers[0].quantity,0);
  const tomorrow=context(new Date('2026-12-26T09:00:00Z'));
  assert.deepEqual((await call(owner,'a',{type:'net.get'},admin,tomorrow)).offers,[]);
  await assert.rejects(call(owner,'a',{type:'net.join',id,qty:2},admin,tomorrow));
  assert.equal((await get()).offers[0].id,id);
});

test('Concorrenza ottimistica, una sola scrittura accettata e nessun aggiornamento perso',async()=>{
  const {get,join,approve,records}=setup();
  const id=await approve(),version=(await get()).revision;
  const results=await Promise.allSettled([join(owner,'a',id,5,{version}),join(second,'b',id,2,{version})]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  const rejected=results.findIndex(x=>x.status==='rejected');
  assert.match(results[rejected].reason.message,/operatore|cambiata/i);
  assert.equal(records.get(marketId).revision,version+1);
  assert.equal((await get()).offers[0].centers,1);
  await assert.rejects(join(manager,'a',id,7,{version}),/cambiata/);
  await (rejected===0?join(owner,'a',id,5):join(second,'b',id,2));
  assert.equal((await get()).offers[0].quantity,7);
});


test('Serate ogni due mesi: fine mese, capienza, ritiro e annullamento della singola data',async()=>{
  const {call,direct,get,join,records}=setup();
  for(const patch of [{date:'2026-12-24'},{date:'2026-12-25',time:'10:00'},{time:'25:00'},{count:7},{count:0},{capacity:0}])
    await assert.rejects(direct({...meeting,...patch}));
  assert.equal(records.has(marketId),false);
  const sessions=(await direct(meeting)).sessions;
  assert.deepEqual(sessions.map(s=>s.date),['2026-12-31','2027-02-28','2027-04-30','2027-06-30']);
  assert.equal(new Set(sessions.map(s=>s.id)).size,4);
  await assert.rejects(direct(meeting),/già inserito/);
  const id=sessions[0].id;
  await join(staff,'a',id,2);
  await join(second,'b',id,1);
  await assert.rejects(join(second,'b',id,2),/insufficienti/);
  await assert.rejects(join(visitor,'a',id,1));
  assert.equal((await get(owner,'a')).sessions[0].quantity,3);
  assert.equal((await get(owner,'a')).sessions[0].mine,2);
  assert.equal((await get(second,'b')).sessions[0].mine,1);
  assert.equal((await get(owner,'a')).sessions[0].joins,undefined);
  await join(staff,'a',id,0);
  assert.equal((await join(second,'b',id,3)).sessions[0].mine,3);
  await assert.rejects(call(owner,'a',{type:'net.stop',id}));
  const stopped=await direct({type:'net.stop',id});
  assert.equal(stopped.sessions[0].cancelled,true);
  assert.equal(stopped.sessions[0].joins.length,1);
  assert.equal((await get(owner,'a')).sessions.length,3);
  await assert.rejects(join(owner,'a',id,1),/chiuse/);
  const started=context(new Date('2027-02-28T18:30:00Z'));
  await assert.rejects(call(owner,'a',{type:'net.join',id:sessions[1].id,qty:1},admin,started));
  assert.equal((await call(owner,'a',{type:'net.get'},admin,started)).sessions.length,2);
});

test('Il ciclo di incontri resta atomico se una delle date intermedie esiste già',async()=>{
  const {direct,get}=setup();
  const first=await direct({...meeting,count:1,date:'2027-04-30'});
  await assert.rejects(direct(meeting),/già inserito/);
  assert.deepEqual(await get(),first);
});

test('Proposte BGT: solo iniziative attive di centri visibili, approvazione direzione, ritiro e riproposta',async()=>{
  const {a,ctx,pin,feed,call,get}=setup();
  const create=row=>studioAction(a,a.members[0],{...promoted,...row},ctx).id;
  for(const id of [create({status:'draft'}),create({category:'bar',resourceId:'',capacity:8}),'inesistente']){
    await assert.rejects(call(owner,'a',{type:'net.propose',id}));
  }
  a.listed=false;
  const id=create({status:'live'}),action={type:'net.propose',id};
  await assert.rejects(call(owner,'a',action),/visibile/);
  a.listed=true;
  await assert.rejects(call(second,'a',action));
  await assert.rejects(call(owner,'b',action));
  const pending=(await call(manager,'a',action)).pins[0];
  assert.equal(pending.centerId,'a');assert.equal(pending.status,'pending');
  assert.deepEqual(await feed(),[]);
  assert.deepEqual((await get(second,'b')).pins,[]);
  for(const user of [owner,manager,staff]){
    await assert.rejects(call(user,'a',{type:'net.pin',id:pending.id,status:'live'}));
  }
  await assert.rejects(pin(pending,'pending'));
  await pin(pending);
  assert.equal((await feed())[0].itemId,id);
  const withdraw={type:'net.pin',id:pending.id,status:'closed'};
  await assert.rejects(call(second,'b',withdraw));
  await call(owner,'a',withdraw);
  assert.deepEqual(await feed(),[]);
  assert.equal((await get()).pins[0].status,'closed');
  const again=await call(manager,'a',action);
  assert.equal(again.pins.length,1);assert.notEqual(again.pins[0].id,pending.id);
  await assert.rejects(pin(pending));
  await pin(again.pins[0]);assert.equal((await feed()).length,1);
  studioAction(a,a.members[0],{type:'studio.close',id},ctx);
  assert.deepEqual(await feed(),[]);
});

test('BGT: prezzo del campo per intervallo esatto, nessun dato riservato e stop immediato alla prenotazione',async()=>{
  const {a,ctx,propose,pin,feed}=setup();
  const p=await propose();
  await pin(p);
  const [card]=await feed();
  assert.deepEqual(card,{centerId:a.id,venue:a.name,city:a.city,itemId:p.itemId,title:promoted.title,
    description:promoted.description,type:'offer',price:3500,...field});
  const player={...visitor,role:'player'};
  const price=quote(a,player,{...card,total:1},ctx);
  assert.equal(price.standard,9000);assert.equal(price.total,3500);assert.equal(price.discount,5500);
  assert.equal(quote(a,player,{...card,end:'20:30'},ctx).total,6000);
  assert.equal(quote(a,player,{...card,sport:'Pallavolo'},ctx).total,8250);
  const booked=bookAction(a,player,{type:'book',...field,price:0,total:0,phone:'3330001111'},ctx);
  assert.equal(booked.total,3500);
  assert.deepEqual(await feed(),[]);
  await assert.rejects(pin(p));
  bookAction(a,a.members[0],{type:'cancel',id:booked.id,reason:'prova'},ctx);
  assert.equal((await feed()).length,1);
  studioAction(a,a.members[0],{type:'studio.close',id:p.itemId},ctx);
  assert.equal(quote(a,player,card,ctx).total,9000);
  assert.deepEqual(await feed(),[]);
});

test('BGT ricontrolla campo, confini delle fasce, lista d’attesa, testi e visibilità anche dopo approvazione',async()=>{
  const {a,ctx,propose,pin,feed,records}=setup();
  const p=await propose(),source=a.studio[0];
  const adjacent={...field,start:'18:30',end:'19:30',status:'confirmed'};
  a.bookings.push({...field,start:'20:30',end:'21:30',status:'block'});
  await assert.rejects(pin(p));
  a.bookings=[adjacent,{...adjacent,start:'21:00',end:'22:00'}];
  await pin(p);assert.equal((await feed()).length,1);
  a.waitlist=[{...field,status:'offered',expiresAt:'2026-12-25T09:10:00.000Z',userId:visitor.id}];
  assert.deepEqual(await feed(),[]);
  a.waitlist[0].expiresAt=ctx.now;
  assert.equal((await feed()).length,1);
  for(const [object,key,value] of [
    [a,'listed',false],[a,'city','Nuova città'],[a.resources[0],'active',false],
    [a.resources[0],'sports',['Pallavolo']],[source,'price',2000],[source,'title','Diverso'],[source,'description','Nuove condizioni'],
    [source,'status','closed']
  ]){
    const old=object[key];object[key]=value;
    assert.deepEqual(await feed(),[],key);
    await assert.rejects(pin(p));object[key]=old;
  }
  assert.equal((await feed()).length,1);
  assert.deepEqual(await feed(context(new Date('2027-01-04T18:30:00Z'))),[]);
  records.delete(a.id);assert.deepEqual(await feed(),[]);
});

test('BGT: ordine cronologico, posti esauriti, ritiro iscritto e perdita del blocco riservato',async()=>{
  const {a,b,ctx,propose,pin,feed}=setup();
  const late=await propose(b),early=await propose(a,{...promoted,category:'training',date:'2027-01-03',capacity:1,reserve:true});
  await pin(late);await pin(early);
  assert.deepEqual((await feed()).map(x=>x.centerId),['a','b']);
  const player={...visitor,role:'player'};
  studioAction(a,player,{type:'studio.join',id:early.itemId},ctx);
  assert.deepEqual((await feed()).map(x=>x.centerId),['b']);
  await assert.rejects(pin(early));
  studioAction(a,player,{type:'studio.leave',id:early.itemId},ctx);
  assert.equal((await feed()).length,2);
  a.bookings.find(x=>x.studioId===early.itemId).status='cancelled';
  assert.deepEqual((await feed()).map(x=>x.centerId),['b']);
});

test('BGT non mostra tornei dopo il sorteggio e non diffonde informazioni sui partecipanti',async()=>{
  const {a,ctx,propose,pin,feed}=setup();
  const p=await propose(a,{...promoted,category:'tournament',capacity:8});
  const id=p.itemId;
  await pin(p);
  for(const user of [supplier,visitor])studioAction(a,{...user,role:'player'},{type:'studio.join',id,name:'Squadra '+user.id},ctx);
  const [row]=await feed();
  assert.equal(row.itemId,id);assert.equal(row.entries,undefined);
  assert.ok(!JSON.stringify(row).includes(visitor.name));
  studioAction(a,a.members[0],{type:'studio.draw',id},ctx);
  assert.deepEqual(await feed(),[]);
  await assert.rejects(pin(p));
});

test('Lo spazio BGT demo include solo esempi del proprio account, assenti dal canale reale',async()=>{
  const {api,records}=setup();
  const id='comun-'+owner.id,option={demo:true};
  const get=await api(owner,id,{type:'get'},option);
  assert.equal(get.status,200);
  const source=get.body.center.studio.find(x=>x.type==='offer');
  assert.equal(get.body.center.listed,false);
  const first=await api(owner,id,{type:'net.get'},option);
  const prop=await api(owner,id,{type:'net.propose',id:source.id,version:first.body.revision},option);
  const approved=await api(owner,id,{type:'net.pin',status:'live',id:prop.body.pins[0].id,version:prop.body.revision},option);
  assert.equal(approved.status,200);
  const feed={type:'net.feed'};
  assert.equal((await api(owner,id,feed,option)).body.items.length,1);
  assert.deepEqual((await api(second,id,feed,option)).body.items,[]);
  assert.deepEqual((await api(null,id,feed)).body.items,[]);
  records.get(id).data.members=[];
  assert.deepEqual((await api(owner,id,feed,option)).body.items,[]);
});

test('Collisione al primo inserimento: nessuna falsa conferma e secondo invio consentito',async()=>{
  const data=[{...pitch,title:'A'},{...pitch,title:'B'}];
  // La verifica usa il modulo direttamente per sincronizzare le prime due
  // letture prima degli INSERT, senza dipendere dai tempi del parser HTTP.
  const x=setup();
  const results=await Promise.allSettled(data.map(item=>x.call(supplier,'',item)));
  const retry=results.findIndex(r=>r.status==='rejected');
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await x.get()).offers.length,1);
  const sent=await x.api(supplier,'',data[retry]);
  assert.equal(sent.status,200);assert.deepEqual(sent.body,{submitted:true});
  assert.deepEqual((await x.get()).offers.map(o=>o.title).sort(),['A','B']);
});

test('Il registro della rete non compare tra i centri e non accetta letture dal calendario',async()=>{
  const {api,approve}=setup();
  await approve();
  for(const user of [null,director,visitor,staff,supplier]){
    const catalog=await api(user,'',{type:'list'});
    assert.equal(catalog.status,200);
    assert.deepEqual(catalog.body.centers.map(c=>c.id).sort(),['a','b']);
    const request=await api(user,marketId,{type:'get'});
    assert.equal(request.status,404);
    assert.ok(!JSON.stringify(request.body).includes(supplier.email));
  }
  const metrics=await api(owner,'',{type:'overview'});
  assert.deepEqual(metrics.body.items.map(x=>x.id),['a']);
});

test('Una proposta scaduta non viene pubblicata, ma resta archiviabile dalla direzione',async()=>{
  const {submit,call,ctx,get,direct}=setup();
  const id=await submit({...pitch,until:ctx.today});
  const tomorrow=context(new Date('2026-12-26T09:00:00Z'));
  await assert.rejects(call(director,'',{...approval,id},admin,tomorrow));
  await direct({type:'net.close',id});
  await assert.rejects(direct({...approval,id}));
  assert.equal((await get()).offers[0].status,'closed');
  assert.deepEqual((await get(owner,'a')).offers,[]);
  assert.deepEqual((await get()).logs.map(x=>x.event),['net.close','net.pitch']);
});

test('Archivio incompatibile: errore esplicito senza riscrittura del record',async()=>{
  const {records,feed,call}=setup();
  const existing={revision:17,data:{id:marketId,name:'Dati preesistenti'}};
  records.set(marketId,structuredClone(existing));
  await assert.rejects(feed(),/Archivio rete/);
  await assert.rejects(call(supplier,'',pitch),/Archivio rete/);
  assert.deepEqual(records.get(marketId),existing);
});
