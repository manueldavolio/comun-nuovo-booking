import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {startsAt} from "../../public/centri/cancellation.mjs";
import {published} from "./venues.mjs";
import {pitch} from "./club-play.mjs";

const modes=["free","qr","pin","automation"];
const notice=[30,60,90,120,180,240], margins=[0,15,30,45,60];
const validPin=value=>typeof value==="string"&&/^\d{4,12}$/.test(value);
const requireInput=(condition,message)=>{if(!condition)throw Error(message)};
const iso=time=>new Date(time).toISOString();
const minute=60000;

// Dedicated server-only key. A missing key never falls back to plaintext.
// Bind every encrypted PIN to its venue, including across agenda restores.
function key(){
  const raw=process.env.TAP_ENTRANCE_KEY;
  if(!/^[A-Za-z0-9_-]{43}$/.test(raw||""))return null;
  const bytes=Buffer.from(raw,"base64url");
  return bytes.length===32&&bytes.toString("base64url")===raw?bytes:null;
}
const aad=id=>Buffer.from("tapandplay/entrance/v1/"+id);
function seal(id,pin,secret){
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",secret,iv);
  cipher.setAAD(aad(id));
  const content=Buffer.concat([cipher.update(pin,"utf8"),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),content]).toString("base64url");
}
function readPin(c){
  const secret=key(),sealed=c.entrance?.sealed;
  if(!secret||typeof sealed!=="string"||sealed.length>54)return null;
  try{
    const bytes=Buffer.from(sealed,"base64url");
    const decipher=createDecipheriv("aes-256-gcm",secret,bytes.subarray(0,12));
    decipher.setAAD(aad(c.id));
    decipher.setAuthTag(bytes.subarray(12,28));
    const value=Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString("utf8");
    return validPin(value)?value:null;
  }catch{return null}
}
function validTiming(p){
  return notice.includes(p.noticeMinutes)&&margins.includes(p.beforeMinutes)&&margins.includes(p.afterMinutes);
}
export function entranceSettings(c){
  const p=c.entrance||{};
  return {mode:modes.includes(p.mode)?p.mode:"qr",noticeMinutes:p.noticeMinutes??120,
    beforeMinutes:p.beforeMinutes??30,afterMinutes:p.afterMinutes??30,
    enabled:p.enabled===true&&p.mode==="pin"&&published(c),
    hasPin:p.mode==="pin"&&!!p.sealed,canSecure:!!key()};
}

export function configureEntrance(c,input,clock,initial=false){
  requireInput(input&&modes.includes(input.mode),"Scegli una modalità di ingresso.");
  const {mode,noticeMinutes=120,beforeMinutes=30,afterMinutes=30,enabled=false,removePin=false,pin}=input;
  const next={mode,noticeMinutes,beforeMinutes,afterMinutes,enabled};
  requireInput(validTiming(next),"Controlla il preavviso e gli orari di accesso.");
  requireInput(typeof enabled==="boolean"&&typeof removePin==="boolean","Controlla le opzioni di ingresso.");
  const change=pin!==undefined&&pin!=="";
  requireInput(!initial||(!enabled&&!change&&!removePin),"Configura il PIN dalla scheda del centro dopo la registrazione.");
  requireInput(mode==="pin"||(!enabled&&!change),"La domotica richiede il collegamento del fornitore. Solo il PIN manuale può essere attivato.");
  requireInput(!removePin||(!enabled&&!change),"Disattiva l’accesso prima di rimuovere il PIN.");
  requireInput(!c.entrance?.sealed||mode==="pin"||removePin,"Conferma la rimozione del PIN salvato.");
  if(mode==="pin"&&!removePin){
    if(change){
      requireInput(validPin(pin),"Usa da 4 a 12 cifre per il PIN.");
      const secret=key();
      requireInput(secret,"Salvataggio protetto del PIN non disponibile.");
      next.sealed=seal(c.id,pin,secret);
    }else if(c.entrance?.mode==="pin"&&c.entrance.sealed)next.sealed=c.entrance.sealed;
  }
  if(enabled){
    requireInput(published(c),"L’accesso si attiva solo per un centro pubblicato.");
    requireInput(readPin({id:c.id,entrance:next}),"Per attivare l’accesso inserisci un PIN valido.");
    next.enabledAt=c.entrance?.enabled&&c.entrance?.enabledAt||clock.now;
  }
  c.entrance=next;
}

// Only the account holding the field booking can obtain a shared keypad PIN.
// Check-in at the desk remains an independent, personal proof of attendance.
function windowFor(c,b,uid,clock){
  const p=c.entrance;
  if(!uid||!b||b.userId!==uid||b.courseId||!pitch(c,b)||
    !c.resources.some(r=>r.id===b.resourceId&&r.active===true)||
    c.closures?.some(x=>x.from<=b.date&&b.date<=x.until))return;
  const now=Date.parse(clock.now), start=startsAt(b), end=startsAt({...b,start:b.end});
  const from=start-p.beforeMinutes*minute, until=end+p.afterMinutes*minute;
  if(!(end>start&&now<until))return;
  return {start,from,until,available:now>=from};
}
const active=c=>published(c)&&c.entrance?.mode==="pin"&&c.entrance.enabled===true&&validTiming(c.entrance);
export function entranceView(c,u,clock){
  const windows=new Map();
  if(!u.id||u.staff||u.desk||u.manager||!active(c)||!readPin(c)){
    return {mode:c.entrance?.mode==="free"?"free":"qr",windows};
  }
  for(const b of c.bookings){
    const w=windowFor(c,b,u.id,clock);
    if(w)windows.set(b.id,{from:iso(w.from),until:iso(w.until),available:w.available});
  }
  return {mode:"pin",windows};
}

export function revealEntrance(c,uid,bookingId,clock){
  if(!active(c)||bookingId==null)return;
  const b=c.bookings.find(item=>item.id===bookingId);
  const w=windowFor(c,b,uid,clock);
  if(!w?.available)return;
  const pin=readPin(c);
  if(pin)return {pin,until:iso(w.until)};
}

export function entranceAlerts(c,uid,clock){
  if(!active(c)||!uid)return [];
  const now=Date.parse(clock.now), events=[];
  for(const b of c.bookings){
    const w=windowFor(c,b,uid,clock);
    if(!w||now>=w.start)continue;
    const at=Math.max(w.start-c.entrance.noticeMinutes*minute,Date.parse(c.entrance.enabledAt)||0,
      Date.parse(b.createdAt)||0,Date.parse(b.updatedAt)||0);
    if(at>now)continue;
    events.push({id:["entrance",c.id,b.id,b.date,b.start,b.end,b.resourceId].join("/"),
      at:iso(at),centerId:c.id,category:"bookings",tab:"entrance"});
  }
  return events.length&&readPin(c)?events:[];
}
