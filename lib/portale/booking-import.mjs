import {reply} from "../centri/api.mjs";
import {closureOn} from "../centri/book.mjs";
import {scheduled} from "../../public/centri/schedule.mjs";
import {assigned} from "./venues.mjs";

const fold=v=>String(v||"").trim().toLowerCase().replace(/\s+/g," ");
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
function requireValue(ok,why){if(!ok)throw new Error(why)}
function text(value,n,label){
  const v=value??"";
  requireValue(typeof v==="string"&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v),"Controlla "+label+".");
  return v.trim();
}
function rowFor(c,row,clock){
  const {date,start,end,resourceId,sport}=row;
  const r=c.resources.find(r=>r.id===resourceId&&r.active);
  requireValue(r,"Associa un campo attivo del centro.");
  requireValue(typeof sport==="string"&&r.sports.includes(sport),"Scegli uno sport disponibile sul campo.");
  requireValue(typeof date==="string"&&/^(19|20)\d{2}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date,"Data non valida.");
  requireValue(typeof start==="string"&&typeof end==="string"&&time.test(start)&&(time.test(end)||end==="24:00")&&start<end,"Verifica l’orario di inizio e fine.");
  const source=row.source==="playtomic"?"playtomic":"csv";
  const externalId=text(row.externalId,180,"il codice esterno");
  const name=text(row.name,100,"il nominativo")||"Prenotazione importata";
  const phone=text(row.phone,30,"il telefono");
  requireValue(!phone||/^\+?[\d ()-]+$/.test(phone)&&/^\d{6,15}$/.test(phone.replace(/\D/g,"")),"Telefono non valido.");
  const total=row.total??Math.round(r.rates[sport]*(minutes(end)-minutes(start))/60);
  requireValue(Number.isSafeInteger(total)&&total>=0&&total<=10000000,"Prezzo non valido.");
  const paymentStatus=text(row.paymentStatus,40,"lo stato di pagamento");
  const prior=externalId&&c.bookings.find(b=>b.csv?.source===source&&b.csv.externalId===externalId);
  const same=b=>b.date===date&&b.start===start&&b.end===end&&b.resourceId===resourceId&&fold(b.name)===fold(name)&&b.sport===sport;
  if(prior){
    requireValue(same(prior)&&prior.status==="confirmed"&&prior.total===total&&prior.csv.paymentStatus===paymentStatus&&prior.phone===phone,"Lo stesso codice risulta già registrato con dati diversi. Verifica in agenda.");
    return null;
  }
  const matching=c.bookings.find(b=>same(b)&&b.status==="confirmed");
  if(matching){
    requireValue(matching.total===total&&(matching.phone||"")===phone&&
      (matching.csv?.paymentStatus||"")===paymentStatus&&(matching.csv?.externalId||"")===externalId,
      "Prenotazione esistente con dati diversi. Controlla in agenda.");
    return null;
  }
  requireValue(!c.bookings.some(b=>same(b)&&b.status==="cancelled"),"Prenotazione già disdetta in agenda. Verifica lo storico.");
  if(date>=clock.today){
    requireValue(!closureOn(c,date),"Centro chiuso in questa data.");
    requireValue(scheduled(c,date,start,end),"Prenotazione fuori orario. Controlla gli orari del centro.");
  }
  const overlaps=b=>b.date===date&&b.resourceId===resourceId&&b.start<end&&b.end>start;
  requireValue(!c.bookings.some(b=>b.status!=="cancelled"&&overlaps(b)),"Campo già occupato in questa fascia.");
  requireValue(!c.waitlist.some(w=>w.status==="offered"&&w.expiresAt>clock.now&&overlaps(w)),"Fascia riservata alla lista d’attesa.");
  const note=(source==="playtomic"?"Importata da Playtomic":"Importata da CSV")+(paymentStatus?" · Pagamento originale "+paymentStatus:"");
  // Imported reservations cannot generate a receipt, link to a player by name or
  // send reminders. Preserve the source payment label for staff reconciliation.
  return {id:clock.id(),resourceId,date,start,end,sport,name,phone,total,paid:0,status:"confirmed",
    parts:1,shares:[],userId:null,note,custom:true,extras:{},whatsapp:false,createdAt:clock.now,
    originTable:"bookings",csv:{externalId,source,paymentStatus}};
}

export async function bookingImport(store,account,input,clock){
  const {action,centerId,revision}=input;
  const fail=(error,code=400)=>reply({error},code);
  const applying=action.type==="bookingApply";
  const rows=action.rows;
  if(!Array.isArray(rows)||!rows.length||rows.length>150)return fail("Invia da 1 a 150 righe per blocco.");
  const record=await store.load(centerId),c=record?.data;
  if(account.desk||!["admin","owner","manager"].includes(assigned(c,account)))return fail("Accesso riservato ai responsabili del centro.",403);
  const stale=()=>fail("Agenda modificata. Ripeti l’anteprima del file prima di importare.",409);
  if(revision!==record.revision)return stale();
  const work={...c,bookings:c.bookings.slice()};
  const result={count:0,rows:[]},lines=new Set();
  for(const row of rows){
    if(!Number.isSafeInteger(row?.line)||row.line<1||lines.has(row.line))return fail("Numero di riga assente o ripetuto.");
    const line=row.line;
    lines.add(line);
    if(row.canceled===true){
      if(applying)return fail("Una riga annullata non può essere inserita.");
      result.rows.push({line,status:"canceled"});continue;
    }
    try{
      requireValue(row.canceled==null||row.canceled===false,"Controlla lo stato di annullamento.");
      const booking=rowFor(work,row,clock);
      if(!booking){
        if(applying)return fail("Riga "+line+" già presente. Ripeti l’anteprima.");
        result.rows.push({line,status:"same",reason:"Prenotazione già presente."});
      }else{
        work.bookings.push(booking);
        result.rows.push({line,status:"add",total:booking.total});
        result.count++;
      }
    }catch(error){
      const reason=error.name==="Error"?error.message:"Controlla i valori.";
      if(applying)return fail("Riga "+line+" · "+reason);
      result.rows.push({line,status:"conflict",reason});
    }
  }
  if(!applying)return reply({revision,result});
  work.audit=[{id:clock.id(),at:clock.now,actor:account.name||"Direzione",actorId:account.id,
    action:"Importazione CSV",detail:result.count+" prenotazioni aggiunte"},...c.audit];
  if(!await store.save(work,revision))return stale();
  return reply({revision:revision+1,result,added:work.bookings.slice(c.bookings.length)});
}
