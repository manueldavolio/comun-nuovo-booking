// L’unico ingresso dati è il catalogo pubblico del portale. Non salviamo
// catalogo, prezzi o prenotazioni sul dispositivo.
const origin='https://tapandplay.it';
export const links={
  reservations:origin+'/area?vista=mine',
  alerts:origin+'/area?vista=mine&pannello=avvisi',
  profile:origin+'/area?vista=account',
  support:origin+'/informazioni#assistenza',
  privacy:origin+'/informazioni#privacy'
};
const isDay=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&
  new Date(s).toISOString().slice(0,10)===s;
// Date civili restituite dal server di Roma, indipendenti dal fuso del telefono.
export const addDays=(s,n)=>new Date(Date.parse(s)+n*86400000).toISOString().slice(0,10);
export const dayLabel=(s,options={weekday:'long',day:'numeric',month:'long'})=>
  new Date(s).toLocaleDateString('it-IT',{...options,timeZone:'UTC'});
export const euros=amount=>(amount/100).toLocaleString('it-IT',{style:'currency',currency:'EUR',minimumFractionDigits:amount%100?2:0});
const duration=n=>n===60||n===90;
const text=s=>typeof s==='string'&&s.trim().length>0;
const venueId=s=>typeof s==='string'&&(s==='comun-nuovo'||
  (/^tp-venue-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s)&&!/^tp-venue-d3e00000-0000-4000-8000-/i.test(s)));
const fieldId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]+$/.test(s);
const allowed=item=>item&&!item.demo&&!item.readOnly&&!item.market&&item.listed!==false&&item.public!==false&&item.active!==false;
const validSlot=(s,n)=>{
  if(!s||!text(s.sport)||!Number.isSafeInteger(s.total)||s.total<0||!duration(n)||
    !/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(s.start)||typeof s.start!=='string')return false;
  const end=Number(s.start.slice(0,2))*60+Number(s.start.slice(3))+n;
  return end<=1440&&s.end===String(Math.floor(end/60)).padStart(2,'0')+':'+String(end%60).padStart(2,'0');
};
export function requestUrl(date,minutes){
  if((date!==null&&!isDay(date))||!duration(minutes))throw Error('Data o durata non valida.');
  return origin+'/api/portale?minutes='+minutes+(date?'&date='+date:'');
}

export function parseCatalog(payload,{date,minutes}){
  if(!payload||!Array.isArray(payload.venues)||!isDay(payload.date)||!isDay(payload.today)||
    payload.date<payload.today||payload.date>addDays(payload.today,365)||(date&&payload.date!==date)||
    !duration(minutes)||payload.minutes!==minutes)throw Error('Catalogo non disponibile.');
  const venues=[];
  for(const v of payload.venues){
    if(!allowed(v)||!venueId(v.id)||!text(v.name)||!Array.isArray(v.fields)||
      (v.application&&v.application.status!=='approved'))continue;
    const fields=[];
    for(const f of v.fields){
      if(!allowed(f)||!fieldId(f.id)||!text(f.name)||!Array.isArray(f.sports)||!Array.isArray(f.options))continue;
      const sports=f.sports.filter(text);
      const options=f.options.filter(o=>validSlot(o,minutes)&&sports.includes(o.sport))
        .map(({sport,start,end,total})=>({sport,start,end,total}));
      if(sports.length)fields.push({id:f.id,name:f.name,indoor:!!f.indoor,sports,options});
    }
    if(fields.length)venues.push({id:v.id,name:v.name,city:text(v.city)?v.city:'',address:text(v.address)?v.address:'',fields});
  }
  return {date:payload.date,today:payload.today,minutes,venues};
}

export async function fetchCatalog(choice,signal){
  const res=await fetch(requestUrl(choice.date,choice.minutes),{
    credentials:'omit',cache:'no-store',signal,headers:{Accept:'application/json'}
  });
  if(!res.ok)throw Error('Catalogo non disponibile.');
  return parseCatalog(await res.json(),choice);
}

const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
export function search(venues,{query='',sport='',after='',favorites=null}={}){
  const list=[],terms=fold(query).split(/\s+/);
  for(const v of venues){
    if(favorites&&!favorites.includes(v.id))continue;
    const groups=[];
    for(const f of v.fields)for(const discipline of f.sports){
      if(sport&&sport!==discipline)continue;
      const haystack=fold([v.name,v.city,v.address,f.name,discipline].join(' '));
      if(!terms.every(t=>haystack.includes(t)))continue;
      const options=f.options.filter(o=>o.sport===discipline&&o.start>=after).sort((a,b)=>a.start.localeCompare(b.start));
      if(options.length)groups.push({id:f.id,name:f.name,indoor:f.indoor,sport:discipline,options});
    }
    if(groups.length||favorites&&terms.length===1&&!terms[0]&&!sport&&!after)list.push({...v,groups});
  }
  return list;
}

export function bookingUrl({venue,field,slot,date,minutes}){
  if(!venueId(venue.id)||!fieldId(field.id)||!validSlot(slot,minutes)||!isDay(date)||!allowed(venue)||!allowed(field))
    throw Error('Selezione non valida.');
  const params={center:venue.id,campo:field.id,sport:slot.sport,data:date,ora:slot.start,durata:minutes};
  return origin+'/area?vista=book&da=portale&'+Object.entries(params).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
}
export function shareText(choice){
  const {venue,field,slot,date}=choice;
  return [slot.sport+' · '+venue.name+' · '+field.name,
    dayLabel(date)+' · '+slot.start+'–'+slot.end+' · '+euros(slot.total),
    'Controlla se è ancora libero su Tap&Play',bookingUrl(choice)].join('\n');
}
export function readFavorites(raw){
  try{
    const ids=JSON.parse(raw);
    if(Array.isArray(ids))return [...new Set(ids.filter(venueId))];
  }catch{}
  return [];
}
