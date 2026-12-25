import {bookAction,closureOn,onlineSlot,publicField,quote} from "./book.mjs";

const studioKinds = ["offer","bar","training","event","tournament"];
const studioStaff = u => ["owner","manager","staff"].includes(u.role);
const studioFuture = (i,x) => i.date>x.today || i.date===x.today && i.start>x.time;
const studioBusy = (c,i,x) => [...(c.bookings||[]), ...(c.waitlist||[]).filter(w=>w.status==="offered"&&w.expiresAt>x.now&&onlineSlot(c,w))]
  .some(b=>b.resourceId===i.resourceId&&b.status!=="cancelled"&&b.date===i.date&&b.start<i.end&&b.end>i.start);
function studioCheck(ok,text){if(!ok)throw new Error(text)}
function studioText(v,n,required=false){
  studioCheck(typeof v==="string"&&v.trim().length<=n&&(!required||v.trim()),"Controlla i testi inseriti");
  return v.trim();
}
function studioNote(c,x,userId,text){
  (c.notifications??=[]).push({id:x.id(),userId,kind:"studio",phone:"",text,at:x.now});
}
function studioNotify(c,x,i,what){
  for(const entry of i.entries) if(entry.userId)studioNote(c,x,entry.userId,i.title+" · "+what);
}
function studioGrid(i,x){
  const ring=i.entries.map(e=>e.id), games=[];
  if(ring.length%2)ring.push(null);
  for(let round=1;round<ring.length;round++){
    for(let n=0;n<ring.length/2;n++){
      const left=ring[n],right=ring[ring.length-1-n];
      if(!left||!right)continue;
      const [home,away]=round%2?[left,right]:[right,left];
      games.push({id:x.id(),round,home,away,a:null,b:null});
    }
    ring.splice(1,0,ring.pop());
  }
  return games;
}
function studioStandings(i){
  const table=new Map(i.entries.map(e=>[e.id,{name:e.name,played:0,points:0,for:0,against:0}]));
  for(const g of i.games){
    if(g.a==null||g.b==null)continue;
    const h=table.get(g.home),a=table.get(g.away);
    h.played++;a.played++;
    h.for+=g.a;a.for+=g.b;h.against+=g.b;a.against+=g.a;
    h.points+=g.a>g.b?3:g.a===g.b?1:0;
    a.points+=g.a<g.b?3:g.a===g.b?1:0;
  }
  return [...table.values()].sort((a,b)=>b.points-a.points||(b.for-b.against)-(a.for-a.against)||b.for-a.for||a.name.localeCompare(b.name,"it"));
}
function studioField(c,i){return c.resources.find(r=>r.active!==false&&r.id===i.resourceId&&r.sports.includes(i.sport))}
export function studioPublic(c,i){
  return i.type==="offer"?onlineSlot(c,i):!i.resourceId||publicField(c,i.resourceId);
}
function studioLinked(c,i){
  return c.bookings.find(b=>b.id===i.blockId&&b.studioId===i.id&&b.status==="block"&&b.resourceId===i.resourceId&&b.date===i.date&&b.start===i.start&&b.end===i.end);
}
export function studioView(c,u,ctx){
  const staff=studioStaff(u);
  return {studio:(c.studio||[]).filter(i=>staff||i.status==="live").map(i=>{
    const {id,title,description,type,date,start,end,resourceId,sport,capacity,status}=i;
    const count=i.entries.length,tournament=type==="tournament";
    const restricted=!studioPublic(c,i),paused=restricted||!!closureOn(c,date);
    const mine=!!u.id&&i.entries.some(e=>e.userId===u.id);
    if(!staff&&(restricted||paused&&!mine))return null;
    const field=studioField(c,i),linked=i.blockId&&studioLinked(c,i);
    const available=!paused&&status==="live"&&studioFuture(i,ctx)&&!i.games.length&&count<capacity&&
      (!i.blockId||!!linked)&&(type!=="offer"||!!field&&!studioBusy(c,i,ctx));
    // La tariffa last minute può diventare più conveniente dopo la pubblicazione.
    // Al gestore serve il prezzo impostato per poter modificare l'offerta.
    const price=!staff&&available&&type==="offer"&&c.settings
      ? quote(c,{id:"",role:"player"},i,ctx).base
      : i.price;
    return {id,title,description,type,date,start,end,resourceId,sport,price,capacity,status,count,available,
      mine,paused,restricted,field:field?.name||"",
      ...(staff?{blockId:i.blockId||"",reserve:!!i.reserve,lostBlock:!!i.blockId&&!linked,entries:i.entries.map(({id,name,contact})=>({id,name,contact}))}:
        tournament?{entries:i.entries.map(({id,name})=>({id,name}))}:{}),
      ...(tournament?{games:i.games,standings:studioStandings(i)}:{})};
  }).filter(Boolean).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start))};
}
function studioSave(c,u,a,x,old){
  const type=a.category;
  studioCheck(studioKinds.includes(type),"Seleziona un tipo di iniziativa");
  const i={id:old?.id||x.id(),title:studioText(a.title,65,true),description:studioText(a.description||"",460),
    date:studioText(a.date,10),start:studioText(a.start,5),end:studioText(a.end,5),
    type,price:a.price,capacity:type==="offer"?1:a.capacity,resourceId:"",sport:"",status:a.status,
    entries:old?.entries||[],games:old?.games||[],blockId:old?.blockId||"",createdAt:old?.createdAt||x.now};
  const day=Date.parse(i.date+"T00:00:00Z");
  studioCheck(Number.isFinite(day)&&new Date(day).toISOString().slice(0,10)===i.date&&i.date>=x.today,"Controlla la data");
  studioCheck([i.start,i.end].every(v=>/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(v))&&i.start>= "09:00"&&i.end<="23:00"&&i.start<i.end,"Scegli un intervallo tra le 09:00 e le 23:00, a passi di mezz’ora");
  studioCheck(["live","draft"].includes(i.status)&&(!old||old.status==="draft"||old.status===i.status),"Stato non valido");
  studioCheck(i.status==="draft"||studioFuture(i,x),"Scegli un orario futuro");
  studioCheck(i.status==="draft"||!closureOn(c,i.date),"Centro chiuso in questa data");
  studioCheck(Number.isSafeInteger(i.price)&&i.price>=0&&i.price<=1000000,"Prezzo non valido");
  const max=type==="tournament"?24:500;
  studioCheck(Number.isSafeInteger(i.capacity)&&i.capacity<=max&&i.capacity>=(type==="tournament"?2:1)&&i.capacity>=i.entries.length,"Capienza non valida, massimo "+max);
  const reserve=a.reserve===true&&type!=="offer";
  if(type==="offer"||reserve||a.resourceId){
    i.resourceId=a.resourceId;i.sport=a.sport;
    const r=studioField(c,i);
    studioCheck(r,"Controlla campo e sport");
    studioCheck(i.status==="draft"||studioPublic(c,i),"Campo o durata non disponibili per la pubblicazione online");
    if(type==="offer"){
      const minutes=v=>+v.slice(0,2)*60+ +v.slice(-2),duration=minutes(i.end)-minutes(i.start);
      studioCheck([60,90,120,150,180,240,300,360,420,480,540,600].includes(duration),"Durata non prenotabile, scegli ad esempio 60 o 90 minuti");
      studioCheck(i.price<=Math.round(r.rates[i.sport]*duration/60),"L’offerta supera il prezzo standard del campo");
      if(i.status==="live"){
        studioCheck(!studioBusy(c,i,x),"Il campo è occupato in questa fascia");
        studioCheck(!c.studio.some(o=>o.id!==i.id&&o.status==="live"&&o.type==="offer"&&o.resourceId===i.resourceId&&o.sport===i.sport&&o.date===i.date&&o.start===i.start&&o.end===i.end),"È già presente un’offerta per questa fascia");
      }
    }
  }
  i.reserve=reserve;
  const fixed=["type","resourceId","sport","date","start","end","price"];
  studioCheck(!old?.entries.length||fixed.every(k=>old[k]===i[k]),"Con iscrizioni presenti puoi modificare solo i testi e la capienza");
  if(i.blockId)studioCheck(reserve&&fixed.slice(0,-1).every(k=>old[k]===i[k])&&studioLinked(c,i),"Il blocco è collegato al calendario. Per cambiare fascia chiudi l’iniziativa e creane una nuova");
  if(reserve&&i.status==="live"&&!i.blockId){
    const block=bookAction(c,u,{type:"block",resourceId:i.resourceId,date:i.date,start:i.start,end:i.end,note:i.title},x);
    i.blockId=block.id;
    c.bookings.find(b=>b.id===block.id).studioId=i.id;
  }
  if(old){delete old.sample;Object.assign(old,i);studioNotify(c,x,i,"Il centro ha aggiornato i dettagli dell’iniziativa")}
  else c.studio.push(i);
  return {id:i.id};
}
export function studioAction(c,u,a,ctx){
  studioCheck(u.id,"Accedi per continuare");
  const staff=studioStaff(u);
  const items=c.studio??=[];
  const i=items.find(i=>i.id===a.id);
  if(a.type==="studio.save"){
    studioCheck(staff,"Operazione riservata allo staff");
    studioCheck(!a.id||i,"Iniziativa non trovata");
    return studioSave(c,u,a,ctx,i);
  }
  studioCheck(i&&(staff||i.status==="live"),"Iniziativa non trovata");
  const tournament=i.type==="tournament";
  if(a.type==="studio.join"){
    studioCheck(studioPublic(c,i),"Iniziativa non disponibile");
    studioCheck(!closureOn(c,i.date),"Centro chiuso in questa data");
    const manual=staff&&a.manual===true;
    studioCheck(i.status==="live"&&studioFuture(i,ctx)&&i.type!=="offer"&&!i.games.length&&(!i.blockId||studioLinked(c,i)),"Iscrizioni chiuse");
    studioCheck(manual||!i.entries.some(e=>e.userId===u.id),"Risulti già iscritto");
    studioCheck(i.entries.length<i.capacity,"Posti esauriti");
    const contact=studioText(manual?a.contact:u.name||"Partecipante",100,true);
    const name=tournament?studioText(a.name,45,true):contact;
    studioCheck(!tournament||!i.entries.some(e=>e.name.toLowerCase()===name.toLowerCase()),"Questa squadra è già iscritta");
    i.entries.push({id:ctx.id(),userId:manual?"":u.id,name,contact,at:ctx.now});
    studioNote(c,ctx,"staff",i.title+" · Nuova iscrizione di "+name);
    if(!manual)studioNote(c,ctx,u.id,i.title+" · Iscrizione confermata per il "+i.date+" alle "+i.start);
  }else if(a.type==="studio.leave"){
    const index=i.entries.findIndex(e=>staff&&a.entryId?e.id===a.entryId:e.userId===u.id);
    studioCheck(index>=0&&studioFuture(i,ctx)&&!i.games.length&&i.status==="live","Non puoi rimuovere questa iscrizione");
    const [e]=i.entries.splice(index,1);
    if(e.userId)studioNote(c,ctx,e.userId,i.title+" · Iscrizione annullata");
    studioNote(c,ctx,"staff",i.title+" · Iscrizione ritirata da "+e.name);
  }else{
    studioCheck(staff,"Operazione riservata allo staff");
    if(a.type==="studio.close"){
      studioCheck(i.status!=="closed","Iniziativa già chiusa");
      if(i.blockId&&studioLinked(c,i)&&studioFuture(i,ctx))bookAction(c,u,{type:"cancel",id:i.blockId,reason:"Chiusura iniziativa"},ctx);
      i.status="closed";studioNotify(c,ctx,i,"Iniziativa chiusa dal centro");
    }else if(a.type==="studio.draw"){
      studioCheck(studioPublic(c,i),"Iniziativa non disponibile");
      studioCheck(!closureOn(c,i.date),"Centro chiuso in questa data");
      studioCheck(tournament&&i.status==="live"&&i.entries.length>=2&&!i.games.length,"Servono almeno due squadre e nessun girone già creato");
      i.games=studioGrid(i,ctx);
      studioNotify(c,ctx,i,"Girone pubblicato, consulta le partite in bacheca");
    }else if(a.type==="studio.score"){
      const game=i.games.find(g=>g.id===a.gameId);
      studioCheck(tournament&&i.status==="live"&&game,"Partita non trovata");
      studioCheck([a.a,a.b].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=999),"Punteggio non valido");
      game.a=a.a;game.b=a.b;
    }else throw new Error("Operazione non riconosciuta");
  }
  return {id:i.id};
}

export function seedStudio(c,u,ctx){
  if(c.studio!=null||!c.demo)return;
  c.studio=[];
  const day=n=>new Date(Date.parse(ctx.today)+n*86400000).toISOString().slice(0,10);
  const add=(type,title,description,offset,start,end,capacity,price,extra={})=>{
    const row={id:ctx.id(),type,title,description,date:day(offset),start,end,capacity,price,resourceId:"",sport:"",
      sample:true,status:"live",createdAt:ctx.now,blockId:"",entries:[],games:[],...extra};
    c.studio.push(row);return row;
  };
  const r=c.resources.find(r=>r.active!==false&&r.public!==false&&r.sports.includes("Calcetto"));
  if(r)add("offer","Un’ora per la tua squadra","Il campo è libero. Chiama gli amici e dividete la quota.",2,"16:00","17:00",1,Math.min(3500,r.rates.Calcetto),{resourceId:r.id,sport:"Calcetto"});
  add("bar","Pizza dopo la partita","Pizza a scelta e bibita al bar del centro. Mostra la tua iscrizione alla cassa.",3,"20:00","22:00",30,950);
  const cup=add("tournament","Coppa delle squadre","Calcetto a cinque, girone unico. Iscrivi la tua squadra e segui i risultati in bacheca.",12,"14:00","20:00",8,7500);
  cup.entries=["Fuoriclasse","Atletico Green","Real Ponte"].map(name=>({id:ctx.id(),name,contact:"Iscrizione dimostrativa",userId:"",at:ctx.now}));
}
