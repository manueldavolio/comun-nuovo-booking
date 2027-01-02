import {closureOn,slotOverlap} from "../centri/book.mjs";
import {scheduled,fieldPrice} from "../../public/centri/schedule.mjs";
import {startsAt} from "../../public/centri/cancellation.mjs";
import {assigned,managesOperators,practiceId,status} from "./venues.mjs";
import {courseAction} from "./courses.mjs";

const day=86400000;
const time=t=>typeof t==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
const norm=s=>String(s??"").normalize("NFC").trim().toLowerCase().replace(/\s+/g," ");
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const check=(condition,message)=>{if(!condition)throw Error(message)};
const active=r=>r.active&&r.sports?.length;
const sameSlot=(a,b)=>a.date===b.date&&a.start===b.start&&a.end===b.end&&a.resourceId===b.resourceId;
const intersects=(a,b)=>a.date===b.date&&a.start<b.end&&a.end>b.start;
function label(s,max,message){
  check(typeof s==="string"&&s.trim().length<=max&&!/[<>\u0000-\u001f\u007f]/.test(s),message);
  return s.trim();
}

// Only selected, typed cells cross this boundary. Do not copy document text,
// original file names, arbitrary metadata, contact details or paid flags.
function validate(c,row,clock){
  const {kind,date,start,end,resourceId,sport}=row;
  check(["csi","course","lesson"].includes(kind),"Indica se è una gara CSI, un corso interno o una lezione.");
  check(row.canceled!==true&&row.cancelled!==true,"Riga annullata. Escludila dall’importazione.");
  const max=kind==="lesson"?65:kind==="course"?90:100;
  const name=label(row.name,max,"Controlla il titolo. Massimo "+max+" caratteri.");
  check(name,"Inserisci il nome della squadra, della gara o del corso.");
  const externalId=label(row.externalId??"",120,"Controlla il codice della gara o lezione.");
  const r=c.resources.find(r=>r.id===resourceId&&active(r));
  check(r,"Seleziona un campo attivo di questa sede.");
  check(typeof sport==="string"&&r.sports.includes(sport),"Lo sport non è disponibile su questo campo.");
  check(typeof date==="string"&&/^20\d\d-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&
    new Date(date).toISOString().slice(0,10)===date,"Verifica la data.");
  check(time(start)&&(time(end)||end==="24:00")&&start<end,"Controlla inizio e fine nello stesso giorno.");
  check(startsAt({date,start})>Date.parse(clock.now)&&Date.parse(date)-Date.parse(clock.today)<=365*day,
    "Scegli un orario futuro entro 365 giorni.");
  const item={kind,name,date,start,end,resourceId,sport,externalId};
  if(kind==="lesson"){
    const {coachId,capacity,price}=row;
    check(r.public!==false,"Per aprire le iscrizioni serve un campo pubblico.");
    check([start,end].every(t=>/:(00|30)$/.test(t)),"Le lezioni aperte alle iscrizioni iniziano e terminano all’ora o alla mezz’ora.");
    check(c.courses?.coaches?.some(coach=>coach.id===coachId&&!coach.archived),"Scegli un istruttore attivo della sede.");
    check(integer(capacity,1,100),"Indica da 1 a 100 posti per lezione.");
    check(integer(price,0,1000000),"Controlla la quota per partecipante.");
    return {...item,coachId,capacity,price,total:price};
  }
  if(kind==="course")return {...item,total:0};
  const total=row.total??fieldPrice(r,sport,date,start,end);
  check(integer(total,0,10000000),"Controlla il prezzo della prenotazione.");
  return {...item,total};
}

function sameEvent(c,b,x){
  if(!sameSlot(b,x)||b.paused||b.deletedAt)return false;
  if(x.kind==="lesson"){
    const l=c.courses?.lessons?.find(l=>l.id===b.courseId&&l.bookingId===b.id&&!l.cancelledAt);
    return b.status==="block"&&l&&sameSlot(l,x)&&norm(l.title)===norm(x.name)&&l.sport===x.sport&&
      l.coachId===x.coachId&&l.capacity===x.capacity&&l.price===x.price;
  }
  if(x.kind==="course")return b.status==="block"&&!b.courseId&&norm(b.name)===norm("Corso · "+x.name)&&b.sport===x.sport;
  return b.status==="confirmed"&&norm(b.name)===norm(x.name)&&b.sport===x.sport&&b.total===x.total;
}

function availability(c,x,clock){
  const conflict=reason=>({status:"conflict",reason});
  const same={status:"same",reason:"Già presente nel planning o ripetuta nel file."};
  for(const b of c.bookings){
    const tag=b.csv?.source==="planning"&&b.csv.kind===x.kind?b.csv:null;
    const duplicateCode=tag&&x.externalId&&norm(tag.externalId)===norm(x.externalId);
    // Preserve a staff intervention even when the file has no external IDs.
    const original=tag?.original&&sameSlot(tag.original,x)&&norm(tag.original.name)===norm(x.name)&&tag.original.sport===x.sport;
    if(duplicateCode||original){
      if(sameEvent(c,b,x))return same;
      return conflict("Voce già importata, modificata o disdetta. Controlla lo storico della sede.");
    }
    if(!sameSlot(b,x))continue;
    if(sameEvent(c,b,x))return same;
    if(b.status==="cancelled"&&norm(b.name)===norm(x.kind==="csi"?x.name:"Corso · "+x.name))
      return conflict("L’attività è stata disdetta. Controlla lo storico della sede.");
  }
  if(closureOn(c,x.date))return conflict("La sede è chiusa in questa data.");
  if(!scheduled(c,x.date,x.start,x.end,x.resourceId))return conflict("Orario fuori dalle fasce di apertura del campo.");
  if(c.bookings.some(b=>b.status!=="cancelled"&&slotOverlap(c,b,x)))
    return conflict("Campo già occupato nel planning o da un’altra riga del file.");
  if(c.waitlist?.some(w=>slotOverlap(c,w,x)&&(w.status==="waiting"||w.status==="offered"&&w.expiresAt>clock.now)))
    return conflict("È presente una richiesta in lista d’attesa per questa fascia.");
  if(x.kind==="lesson"&&c.courses.lessons.some(l=>!l.cancelledAt&&l.coachId===x.coachId&&intersects(x,l)))
    return conflict("L’istruttore ha già una lezione in questo orario.");
}

function reserve(c,x,account,clock){
  const {resourceId,date,start,end,sport,name,kind,externalId,total}=x;
  const slot={resourceId,date,start,end};
  if(kind==="lesson"){
    // Use the ordinary courses registry and booking block. Publication and
    // enrollment rules remain those of the selected venue, including the demo.
    courseAction(c,{id:account.id,manager:true},{type:"course.create",...slot,sport,title:name,
      coachId:x.coachId,capacity:x.capacity,price:x.price,weeks:1},clock);
  }else{
    // Match the CSV import model. An official match can start at e.g. 20:45,
    // outside the half-hour grid used to create online reservations.
    const course=kind==="course",title=course?"Corso · "+name:name;
    c.bookings.push({...slot,id:clock.id(),name:title,sport,phone:"",whatsapp:false,userId:null,
      total,paid:0,parts:1,shares:[],custom:true,extras:{},reward:0,createdAt:clock.now,
      status:course?"block":"confirmed",note:course?title:"CSI · Importata nel planning",originTable:"bookings"});
  }
  // Existing reminder/notification projections recognize the import marker.
  c.bookings.at(-1).csv={source:"planning",kind,externalId,original:{...slot,name,sport}};
}

export async function planning({c,account,input,practice=false,clock,save}){
  check(c?.id&&input.id===c.id&&account?.id&&!account.desk&&managesOperators(assigned(c,account))&&
    practiceId(c.id)===practice&&(practice?account.role==="admin"&&status(c)==="practice"&&c.listed===false:status(c)==="approved"),
    "Importazione riservata alla direzione della sede.");
  if(input.op==="load")return {id:c.id,venue:c.name,today:clock.today,
    fields:c.resources.filter(active).map(r=>({id:r.id,name:r.name,sports:[...r.sports],indoor:!!r.indoor,public:r.public!==false})),
    coaches:(c.courses?.coaches||[]).filter(a=>!a.archived).map(({id,name})=>({id,name}))};
  const {entries,op}=input,apply=op==="apply";
  check(apply||op==="preview","Operazione non disponibile.");
  check(Array.isArray(entries)&&entries.length>=1&&entries.length<=200,"Seleziona da 1 a 200 righe alla volta.");
  if(apply){
    check(input.confirmed===true,"Controlla l’anteprima e conferma l’inserimento.");
    check(!entries.some(x=>x?.kind==="lesson")||input.publish===true,"Conferma esplicitamente le lezioni aperte alle iscrizioni.");
  }
  const lines=new Set(),results=[];
  // Stage all rows in a single agenda snapshot. courseAction may run the
  // waitlist sweep, so keep its side effects strictly inside this draft.
  const draft={...c,bookings:c.bookings.slice(),waitlist:structuredClone(c.waitlist||[]),notifications:[],
    ...(c.courses?{courses:{...c.courses,lessons:c.courses.lessons.slice()}}:{})};
  for(const row of entries){
    const line=row?.line;
    check(Number.isSafeInteger(line)&&line>0&&!lines.has(line),"Numero di riga mancante o ripetuto.");
    lines.add(line);
    let status;
    try{
      const item=validate(draft,row,clock);
      status=availability(draft,item,clock);
      if(!status){
        if(apply)check(row.expectedTotal===item.total,"Importo cambiato. Ripeti l’anteprima.");
        reserve(draft,item,account,clock);
        status={status:"ready",total:item.total};
      }
    }catch(error){
      status={status:"invalid",reason:error.constructor===Error?error.message:"Verifica i dati della riga."};
    }
    if(apply&&status.status!=="ready")throw Error("Riga "+line+" · "+status.reason);
    results.push({line,...status});
  }
  const count=results.filter(x=>x.status==="ready").length;
  if(apply){
    const next={...c,bookings:draft.bookings,audit:[...(c.audit||[])]};
    if(entries.some(x=>x.kind==="lesson"))next.courses=draft.courses;
    await save(next);
  }
  return {count,rows:results};
}
