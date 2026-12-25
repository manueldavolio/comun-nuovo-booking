// Il calendario pubblico fornisce solo le fasce libere. Non inoltrare mai
// identificativi utente, dati della sede, cookie o il corpo della richiesta.
export async function publicHours({date,field},ctx,fetcher=fetch){
  if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||date<ctx.today||
    !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
    !['palazzetto','tendone'].includes(field))return null;
  const url=new URL('https://www.bergamotornei.org/api/bgt/spazi-liberi');
  url.searchParams.set('availability',date);
  url.searchParams.set('field',field);
  const response=await fetcher(url,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8500)});
  if(!response.ok)throw Error('Servizio orari non disponibile');
  const data=await response.json();
  if(!Array.isArray(data?.slots)||data.slots.length>48)throw Error('Risposta non valida');
  const slots=new Set();
  for(const entry of data.slots){
    if(typeof entry!=='string'||! /^(09|1\d|2[0-2]):(00|30)–(1\d|2[0-3]):(00|30)$/.test(entry)||
      +entry.slice(6,8)!==+entry.slice(0,2)+1||entry.slice(-2)!==entry.slice(3,5)||entry.slice(-5)>'23:00')
      throw Error('Orario non valido');
    if(date>ctx.today||entry.slice(0,5)>ctx.time)slots.add(entry);
  }
  return {date,field,slots:[...slots].sort(),checked:ctx.time};
}
