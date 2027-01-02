import {extraTime,bookAction,slots} from "../centri/book.mjs";
import {fieldPrice} from "../../public/centri/schedule.mjs";
import {romeSlotTime} from "../../public/centri/cancellation.mjs";

const check=(ok,message)=>{if(!ok)throw Error(message)};
const free=(groups,id)=>!groups.some(g=>g.whole===id||g.parts.includes(id));
const resource=(c,id)=>c.resources.find(r=>r.id===id);
const label=(c,id)=>resource(c,id)?.name||"Campo disattivato";
const priceAt=(n,p)=>Math.round(n*p/100);
const shift=(t,n)=>{
  const m=60*Number(t.slice(0,2))+Number(t.slice(3))+n;
  return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
};
function splitField(c,field,percent,clock){
  check(Number.isSafeInteger(percent)&&percent>0&&percent<=100,"Indica una percentuale intera da 1 a 100 per ogni metà.");
  check(c.resources.length<=78,"Ci sono già troppi campi. Collega le parti esistenti.");
  const rates=values=>Object.fromEntries(Object.entries(values).map(([k,v])=>{
    check(Number.isSafeInteger(v)&&v>=0&&v<=1_000_000&&(!v||priceAt(v,percent)>0),"Verifica le tariffe del campo prima di dividerlo.");
    return [k,priceAt(v,percent)];
  }));
  return ["A","B"].map(suffix=>{
    const name=field.name.slice(0,59).trim()+" · Metà "+suffix;
    check(!c.resources.some(r=>r.name.toLowerCase()===name.toLowerCase()),"Esiste già "+name+". Collega i campi esistenti o rinominali.");
    const weekly=field.weekly?.map(day=>day?.map(({start,end,rates:custom})=>({start,end,rates:rates(custom||{})}))??null);
    return {id:clock.id(),name,active:true,indoor:!!field.indoor,sports:[...field.sports],rates:rates(field.rates),
      ...(field.public===false?{public:false}:{}),...(weekly?{weekly}:{})};
  });
}
function checkCalendar(c,group,clock){
  const events=[...c.bookings.filter(b=>b.status!=="cancelled"),...(c.waitlist||[]).filter(w=>w.status==="offered"&&w.expiresAt>clock.now)]
    .filter(b=>b.date+b.end>clock.today+clock.time&&(b.resourceId===group.whole||group.parts.includes(b.resourceId)))
    .sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
  let day,endWhole,endPart;
  for(const e of events){
    if(e.date!==day){day=e.date;endWhole=endPart=""}
    const whole=e.resourceId===group.whole;
    check((whole?endPart:endWhole)<=e.start,"Conflitto il "+day.split("-").reverse().join("/")+" alle "+e.start+". Verifica agenda e opzioni prima di collegare i campi.");
    if(whole&&e.end>endWhole)endWhole=e.end;
    if(!whole&&e.end>endPart)endPart=e.end;
  }
}

// Rehearse a player confirmation on an isolated calendar. No writes or messages.
function preview(c,input,clock){
  const r=resource(c,input.field),date=input.date;
  check(r?.active&&r.public!==false&&r.sports?.includes(input.sport),"Scegli un campo prenotabile e uno sport.");
  check(typeof input.start==="string"&&/^([01]\d|2[0-2]):(00|30)$/.test(input.start),"Indica un orario valido entro le 22:30.");
  const start=input.start,end=shift(start,60),sport=input.sport;
  const now=new Date(romeSlotTime(Date.parse(date+"T00:00:00Z"),Number(start.slice(0,2))*60+Number(start.slice(3))+50)).toISOString();
  const ctx={...clock,today:date,time:shift(start,50),now};
  const item={resourceId:r.id,date,start,end,sport};
  if(!slots(c,{role:"manager"},{...item,minutes:60},ctx).includes(start))return {offered:false,reason:"Il primo turno non è disponibile. Scegli un altro orario."};
  const total=fieldPrice(r,sport,date,start,end),player={id:"sample-player",role:"player"};
  const trial={...item,id:clock.id(),userId:player.id,total,paid:0,parts:1,shares:[{index:1,amount:total,paid:0}],status:"confirmed"};
  const copy={...c,bookings:[...c.bookings,trial],allowExtraTime:true};
  const offer=extraTime(copy,player,trial,ctx);
  if(!offer)return {offered:false,reason:"Nessuna proposta. Controlla chiusure, turni successivi, durata consentita e tariffa."};
  bookAction(copy,player,{type:"extend30",id:trial.id,confirmed:true,expectedEnd:offer.end,expectedTotal:offer.total,expectedPrice:offer.price},ctx);
  return {offered:true,field:r.name,at:ctx.time,from:start,...offer};
}
export async function fields({c,input,clock,save}){
  const groups=c.fieldGroups||[];
  if(input.op==="load"){
    return {id:c.id,venue:c.name,enabled:c.allowExtraTime===true,groups:groups.map(({whole,parts,created})=>({
      whole,name:label(c,whole),created:!!created,parts:parts.map(id=>({id,name:label(c,id)}))
    })),resources:c.resources.filter(r=>r.active&&r.sports?.length).map(r=>({
      id:r.id,name:r.name,sports:r.sports,rates:r.rates,online:r.public!==false,free:free(groups,r.id),
      sample:slots({...c,bookings:c.bookings.filter(b=>b.date===input.date),waitlist:(c.waitlist||[]).filter(w=>w.date===input.date)},
        {role:"manager"},{resourceId:r.id,date:input.date,minutes:90},clock).sort((a,b)=>Math.abs(Number(a.replace(":",""))-2000)-Math.abs(Number(b.replace(":",""))-2000))[0]||"20:00"
    })),extended:c.bookings.filter(b=>b.extension30&&b.status==="confirmed"&&b.date===input.date).length};
  }
  if(input.op==="previewExtra")return preview(c,input,clock);
  check(input.confirmed===true,"Conferma la modifica prima di salvare.");
  const next={...c};
  if(input.op==="toggleExtra"){
    check(typeof input.enabled==="boolean","Seleziona lo stato dei prolungamenti.");
    next.allowExtraTime=input.enabled;
  }else if(input.op==="unlink"){
    const group=groups.find(g=>g.whole===input.whole);
    check(group,"Collegamento non trovato.");
    if(group.created){
      const onPart=b=>group.parts.includes(b.resourceId)&&b.date+b.end>clock.today+clock.time;
      check(!c.bookings.some(b=>onPart(b)&&b.status!=="cancelled")&&
        !(c.waitlist||[]).some(w=>onPart(w)&&["waiting","offered"].includes(w.status))&&
        !(c.studio||[]).some(i=>onPart(i)&&i.status==="live")&&
        !(c.series||[]).some(s=>group.parts.includes(s.resourceId)&&s.until>=clock.today&&s.status==="pending"),
        "Sposta prima gli impegni e le richieste sulle due metà.");
      next.resources=c.resources.map(r=>group.parts.includes(r.id)?{...r,active:false}:r);
    }
    next.fieldGroups=groups.filter(g=>g!==group);
  }else if(input.op==="link"||input.op==="split"){
    const whole=resource(c,input.whole);
    check(whole?.active&&whole.sports?.length&&free(groups,whole.id),"Scegli un campo intero libero da altri collegamenti.");
    const split=input.op==="split";
    const generated=split?splitField(c,whole,input.percent,clock):[];
    if(split)next.resources=[...c.resources,...generated];
    const parts=split?generated.map(r=>r.id):input.parts;
    check(Array.isArray(parts)&&parts.length>=2&&parts.length<80&&parts.every(id=>typeof id==="string"&&id!==whole.id&&
      resource(next,id)?.active&&free(groups,id))&&new Set(parts).size===parts.length,"Scegli almeno due parti distinte e disponibili nella stessa sede.");
    const group={whole:whole.id,parts:[...parts],...(split?{created:true}:{})};
    checkCalendar(next,group,clock);
    next.fieldGroups=[...groups,group];
  }else throw Error("Operazione non disponibile.");
  await save(next);
  return {ok:true};
}
