import {loadBgtFixtures} from "./bgt-source.mjs";
import {bookAction,closureOn,slotOverlap} from "../centri/book.mjs";
import {scheduled} from "../../public/centri/schedule.mjs";
import {assigned,localClub,published} from "./venues.mjs";
import {practiceSites} from "./ops-network.mjs";

const [brembate,presezzo,ponte]=practiceSites;
const staff={role:"manager",id:"tap-bgt",name:"Bergamo Tornei"};
const normalize=s=>String(s??"").trim().replace(/\s+/g," ").replace(/[–—]/g,"-").toLowerCase();
const same=(a,b)=>normalize(a)===normalize(b);
const key=f=>[f.calendarId,f.mode,f.id].join("/");
const sport=mode=>mode===5?"Calcetto":"Calcio a 7";
const end=f=>{
  const n=Number(f.time.slice(0,2))*60+Number(f.time.slice(3))+f.duration;
  return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
};
// These are server-controlled identities. A field in Brembate is not a field in Brembate di Sopra.
const sites=new Map([
 [localClub,["Comun Nuovo Centro Sportivo","Comun Nuovo - via Azzurri 2006","Comun Nuovo"]],
 [brembate,["Brembate Sopra Centro sportivo","Brembate Sopra Centro sportivo - calcio a 5","Brembate Sopra - via Locatelli 36"]],
 [presezzo,["Presezzo Centro sportivo","Presezzo - via Olimpia 3"]],
 [ponte,["Ponte San Pietro - PalaPonte","Ponte San Pietro"]]
]);
const rules=[
 [localClub,5,"2dde6968-69ff-4efc-853e-9a58eb25e6ce","Palazzetto","Comun Nuovo Centro Sportivo - Palazzetto - via Azzurri 2006","Comun Nuovo"],
 [brembate,5,"e258bf7e-b39a-4d12-84c0-2be57f426364","Palacalcetto","Brembate Sopra Centro sportivo - calcio a 5","Brembate Sopra - via Locatelli 36"],
 [brembate,7,"2be60abd-a3e2-4bca-94a4-e61f14ab2ba0","Sintetico a 7","Brembate Sopra Centro sportivo - Sintetico a 7","Brembate Sopra - via Locatelli 36"],
 [presezzo,7,"b07549ce-b397-462b-be5a-a7e3787370ef","Sintetico a 7","Presezzo Centro sportivo - Sintetico Calcio a 7","Presezzo - via Olimpia 3"],
 [ponte,5,"b5641e0f-5919-4330-9a62-f804bb024e1c","Palestra polivalente","Ponte San Pietro - PalaPonte - Palazzetto","Ponte San Pietro - PalaPonte"]
];
// Exact names only. The manager must first add and open a compatible calendar
// and then explicitly associate it. Never synthesize availability from BGT.
const optional=[
  {id:"cn7",site:localClub,mode:7,indoor:false,origin:"Comun Nuovo Centro Sportivo - calcio a 7"},
  {id:"cn5",site:localClub,mode:5,indoor:false,origin:"Comun Nuovo Centro Sportivo - Sintetico calcio a 5"},
  {id:"pre5",site:presezzo,mode:5,indoor:true,origin:"Presezzo Centro sportivo - Palazzetto calcio a 5"}
];
function choices(c){
  return optional.filter(link=>link.site===c.id).map(link=>{
    const ref=c.bgtCalendar?.bindings?.[link.id];
    const resources=c.resources.filter(r=>r.active&&r.public!==false&&r.indoor===link.indoor&&r.sports?.includes(sport(link.mode))&&
      !rules.some(rule=>rule[2]===r.id)).map(({id,name})=>({id,name}));
    return {...link,resources,current:resources.find(r=>r.id===ref?.id&&r.name===ref.name)?.id||"",exists:!!ref};
  });
}
function fieldFor(c,f){
  const mapping=choices(c).find(x=>x.current&&x.mode===f.mode&&same(x.origin,f.sourceField));
  if(mapping)return c.resources.find(r=>r.id===mapping.current);
  const rule=rules.find(([site,mode,,,origin,venue])=>site===c.id&&mode===f.mode&&(
    f.sourceField?same(origin,f.sourceField):same(venue,f.field)&&(site===ponte||/^Winter Cup\b/i.test(f.competition))));
  if(!rule)return;
  return c.resources.find(r=>r.id===rule[2]&&same(r.name,rule[3])&&r.active&&r.public!==false&&r.sports?.includes(sport(f.mode)));
}
const nowOrPast=(f,clock)=>f.date+(f.time||f.start)<=clock.today+clock.time;
const sameSlot=(b,s)=>["resourceId","date","start","end"].every(k=>b[k]===s[k]);
const pair=f=>f.home+" - "+f.away;
function named(b,f){
  return [pair(f),"Winter Cup C"+f.mode+" · "+pair(f),"BGT · "+pair(f)].some(n=>same(n,b.name));
}
function safe(c,b,clock){
  return b.status==="confirmed"&&!b.bgtSync.manual&&!nowOrPast(b,clock)&&!b.paid&&!b.total&&!b.userId&&!b.phone&&
    !b.whatsapp&&!b.seriesId&&!b.networkRedemption&&!b.courseId&&!b.noShowAt&&!b.extension30&&!b.paused&&
    !b.noShow&&!b.deletedAt&&!b.hold&&!b.refunded&&!b.refundedAt&&!b.refund&&
    !!b.bgtSync.fixture&&b.sport===sport(b.bgtSync.fixture.mode)&&
    !c.games?.some(g=>g.bookingId===b.id&&!g.cancelled)&&!c.matches?.some(m=>m.bookingId===b.id)&&
    !c.food?.reservations?.some(r=>r.bookingId===b.id&&["reserved","seated"].includes(r.status))&&
    !Object.values(b.extras||{}).some(Boolean)&&![c.visits,c.payments,c.checkouts].some(list=>list?.some(v=>v.bookingId===b.id))&&
    b.name===b.bgtSync.name&&b.note===b.bgtSync.note&&sameSlot(b,b.bgtSync);
}
const isBusy=(c,slot,omit)=>c.bookings.find(b=>b!==omit&&b.status!=="cancelled"&&slotOverlap(c,b,slot));
const signature=f=>JSON.stringify([key(f),f.date,f.time,f.duration,f.field,f.sourceField,f.status,f.home,f.away]);
function edit(c,action,f,clock,previous){
  // Use the ordinary booking rules on a private copy. Do not advance notification
  // queues, waiting lists or accounting as a side effect of a league update.
  const scratch={...c,bookings:c.bookings.slice(),waitlist:structuredClone(c.waitlist||[]),notifications:[]};
  const index=previous?c.bookings.indexOf(previous):-1;
  if(index>=0)scratch.bookings[index]=structuredClone(previous);
  const {id}=bookAction(scratch,staff,action,clock);
  const b=scratch.bookings.find(x=>x.id===id);
  if(action.type!=="cancel"){b.name=action.name;b.note=action.note}
  b.bgtSync={key:key(f),manual:false,signature:signature(f),name:b.name,note:b.note,resourceId:b.resourceId,date:b.date,
    start:b.start,end:b.end,updatedAt:clock.now,fixture:f};
  if(index>=0)c.bookings[index]=b;else c.bookings.push(b);
  return b;
}
export function planBgt(c,feed,clock){
  const fixtures=feed.fixtures,results=[],changes=[],agenda={...c,bookings:c.bookings.slice()};
  const known=new Map(),duplicate=new Set();
  for(const b of c.bookings)if(b.bgtSync){
    if(known.has(b.bgtSync.key))duplicate.add(b.bgtSync.key);
    known.set(b.bgtSync.key,b);
  }
  const matched={...c.bgtCalendar?.matches};
  const accepted=new Set();
  function inspect(f){
    const ref=key(f),previous=known.get(ref),recognized=sites.get(c.id)?.some(v=>same(v,f.field));
    if(!recognized&&!previous&&!matched[ref])return;
    const field=recognized&&fieldFor(c,f);
    const row={key:ref,date:f.date,start:f.time,end:f.time?end(f):"",title:pair(f),mode:f.mode,
      competition:f.competition,field:field?.name||f.sourceField||f.field};
    function result(state,reason,b){
      results.push({...row,state,reason,...(b?{bookingId:b.id,localDate:b.date,localTime:b.start,localEnd:b.end}:{})});
    }
    function apply(action,kind){
      try{
        const b=edit(agenda,action,f,clock,previous);
        changes.push({key:ref,kind,bookingId:b.id});
        result("free",kind,b);
      }catch{result("review","Vincolo in agenda. Controlla la prenotazione.",previous)}
    }
    if(f.status!=="cancelled"&&nowOrPast(f,clock)){
      const local=previous||(matched[ref]&&c.bookings.find(b=>b.id===matched[ref].id));
      if(local?.status==="confirmed"&&!nowOrPast(local,clock))
        result("review","L’orario su BGT è già trascorso. Conservata la prenotazione futura.",local);
      return;
    }
    if(duplicate.has(ref))return result("review","Più voci per la stessa gara. Controlla l’agenda.",previous);
    if(previous&&previous.status==="cancelled"&&!previous.bgtSync.manual&&f.status==="cancelled")return;
    if(previous&&!safe(c,previous,clock))return result("review","Gestita a mano o già utilizzata. Nessuna modifica automatica.",previous);
    if(f.status==="cancelled"){
      if(previous)return apply({type:"cancel",id:previous.id,reason:"Gara annullata nel calendario BGT"},"Libera per annullamento");
      if(matched[ref])return result("review","Annullata su BGT. Verifica la voce registrata a mano.",c.bookings.find(b=>b.id===matched[ref].id));
      return;
    }
    if(f.teamsPending||f.status!=="scheduled"||!f.time||f.durationEstimated)return result("review","Stato, orario o durata da confermare.",previous);
    if(!field)return result("field",previous?"Campo variato. La prenotazione precedente è conservata.":"Nessuna corrispondenza certa con un campo attivo.",previous);
    const slot={date:f.date,start:f.time,end:row.end,resourceId:field.id};
    if(closureOn(c,f.date)||!scheduled(c,f.date,slot.start,slot.end,slot.resourceId))
      return result("review","Chiusura o fascia fuori orario.",previous);
    if(previous&&previous.bgtSync.signature===signature(f)&&sameSlot(previous,slot))return result("present","Collegata a BGT",previous);
    const busy=isBusy(agenda,slot,previous);
    if(!previous&&busy&&!busy.bgtSync&&busy.status==="confirmed"&&!busy.paused&&sameSlot(busy,slot)&&named(busy,f)&&!accepted.has(busy.id)){
      accepted.add(busy.id);matched[ref]={id:busy.id,date:busy.date};
      return result("present","Già in agenda",busy);
    }
    if(busy)return result("busy",previous?"Nuovo orario occupato. Conservata la gara precedente.":"Campo occupato. Controlla le squadre e l’orario.",busy);
    if(!previous&&(matched[ref]||agenda.bookings.some(b=>b.date>=clock.today&&(b.bgtSync?same(pair(b.bgtSync.fixture||{}),pair(f))&&b.bgtSync.fixture?.mode===f.mode:named(b,f)&&b.resourceId===field.id))))
      return result("review","Possibile spostamento o disdetta manuale. Da riconciliare.",c.bookings.find(b=>b.id===matched[ref]?.id));
    if(c.id===localClub&&!f.sourceField)return result("field","La gara indica solo il centro. Specifica il campo su BGT.",previous);
    if((c.waitlist||[]).some(w=>(w.status==="waiting"||w.status==="offered"&&w.expiresAt>clock.now)&&slotOverlap(c,w,slot)))
      return result("busy","Lista d’attesa o proposta in corso.");
    const label=("BGT · "+pair(f)).slice(0,100);
    apply({...slot,type:previous?"move":"book",id:previous?.id,name:label,sport:sport(f.mode),
      total:0,note:(f.competition+" · "+pair(f)+" · Importo da concordare").slice(0,500)},previous?"Aggiorna gara":"Inserisci gara");
  }
  for(const f of fixtures)inspect(f);
  const refs=new Set(fixtures.map(key));
  for(const [ref,b] of known)if(!refs.has(ref)&&b.status==="confirmed"&&b.date>=feed.from&&b.date<=feed.until&&!nowOrPast(b,clock)){
    results.push({key:ref,title:b.name,date:b.date,start:b.start,end:b.end,field:c.resources.find(r=>r.id===b.resourceId)?.name,
      mode:b.bgtSync.fixture?.mode,competition:"BGT",bookingId:b.id,state:"review",reason:"Gara assente dalla fonte. Orario conservato."});
  }
  for(const [ref,m] of Object.entries(matched))if(m.date<clock.today)delete matched[ref];
  const stats={present:0,free:0,busy:0,field:0,review:0};
  for(const r of results)stats[r.state]++;
  return {results,stats,changes,agenda,matched};
}
const active=(c,practice)=>practice?practiceSites.includes(c.id)&&c.listed===false:c.id===localClub&&published(c);
async function read(clock,loader){
  const from=clock.today,until=new Date(Date.parse(from)+240*86400000).toISOString().slice(0,10);
  try{return await loader({from,until})}catch{throw Error("Calendario BGT non raggiungibile. Le prenotazioni restano invariate.")}
}
function update(c,plan,clock,feed){
  if(plan.changes.length>150||plan.changes.filter(x=>x.kind.includes("annullamento")).length>5)
    throw Error("Troppe variazioni simultanee. Controlla il calendario di origine.");
  return {...c,bookings:plan.agenda.bookings,bgtCalendar:{...c.bgtCalendar,checked:clock.now,source:feed.source,
    matches:plan.matched,changes:plan.changes.length}};
}
export async function bgt({c,practice,clock,input,save,account},loader=loadBgtFixtures){
  const supported=active(c,practice),enabled=supported&&!practice&&c.bgtCalendar?.paused!==true;
  if(!supported&&input.op==="load")return {supported:false};
  if(!supported||!["load","sync","pause","enable","bind"].includes(input.op))throw Error("Sede non collegata al calendario BGT.");
  const control=["owner","admin"].includes(assigned(c,account));
  if(input.op!=="load"&&(!control||input.confirmed!==true))throw Error("Conferma richiesta alla direzione.");
  if(input.op==="bind"){
    const option=choices(c).find(x=>x.id===input.binding);
    const field=option?.resources.find(r=>r.id===input.field);
    if(!option||(!field&&input.field!==""))throw Error("Scegli un campo compatibile della sede.");
    const bindings={...c.bgtCalendar?.bindings};
    if(field)bindings[option.id]=field;else delete bindings[option.id];
    await save({...c,bgtCalendar:{...c.bgtCalendar,bindings}});
    return {ok:true};
  }
  if(["pause","enable"].includes(input.op)){
    if(practice)throw Error("Sincronizzazione automatica esclusa dalla demo.");
    await save({...c,bgtCalendar:{...c.bgtCalendar,paused:input.op==="pause"}});
    return {ok:true};
  }
  const feed=await read(clock,loader);
  const plan=planBgt(c,feed,clock);
  if(input.op==="sync"){
    if(feed.source!=="feed")throw Error("Solo anteprima. Attendi il calendario ufficiale.");
    if(JSON.stringify(input.expected)!==JSON.stringify(plan.changes.map(x=>[x.key,x.kind]))||
      input.preview!==JSON.stringify(plan.results.filter(x=>x.state==="free").map(x=>[x.key,x.date,x.start,x.end,x.title,x.field])))
      throw Error("Le gare sono cambiate. Aggiorna il confronto prima di applicare.");
    await save(update(c,plan,clock,feed));
    return {ok:true,count:plan.changes.length};
  }
  return {enabled,supported,control,bindings:control?choices(c):[],source:feed.source,from:feed.from,until:feed.until,checked:c.bgtCalendar?.checked,
    stats:plan.stats,rows:plan.results,expected:plan.changes.map(x=>[x.key,x.kind]),
    preview:JSON.stringify(plan.results.filter(x=>x.state==="free").map(x=>[x.key,x.date,x.start,x.end,x.title,x.field]))};
}
// Cron is deliberately limited to the configured public venue. No practice adapter.
export async function syncAll(store,clock,loader=loadBgtFixtures){
  const row=await store.load(localClub),c=row?.data;
  if(!c||!active(c,false)||c.bgtCalendar?.paused)return {disabled:true};
  const feed=await read(clock,loader);
  if(feed.source!=="feed"||!feed.fixtures.length)return {skipped:true};
  const plan=planBgt(c,feed,clock),count=plan.changes.length;
  const matches=c.bgtCalendar?.matches;
  if(!count&&matches&&Object.keys(matches).length===Object.keys(plan.matched).length&&
    Object.entries(plan.matched).every(([k,m])=>matches[k]?.id===m.id&&matches[k]?.date===m.date)&&
    Date.parse(clock.now)-Date.parse(c.bgtCalendar?.checked)<86400000)return {count};
  const next=update(c,plan,clock,feed);
  if(count)next.audit=[{actor:"Bergamo Tornei",actorId:staff.id,id:clock.id(),at:clock.now,
    action:"Calendario BGT",detail:count+" variazioni automatiche"},...(c.audit||[])].slice(0,1000);
  if(!await store.save(next,row.revision))throw Error("Agenda cambiata. Riprova al prossimo ciclo.");
  return {count};
}
