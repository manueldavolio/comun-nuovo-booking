// Il calendario pubblico fornisce solo le fasce libere. Non inoltrare mai
// identificativi utente, dati della sede, cookie o il corpo della richiesta.
export async function publicHours({date,field},ctx,fetcher=fetch){
  if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||date<ctx.today||
    !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
    !['palazzetto','tendone'].includes(field))return null;
  const resource=field==='palazzetto'?'2dde6968-69ff-4efc-853e-9a58eb25e6ce':'63e4d3bb-b89e-4714-b446-0cc927020553';
  const url=new URL('https://prenotazionicomunnuovo.vercel.app/api/availability');
  url.searchParams.set('resourceId',resource);
  url.searchParams.set('date',date);
  url.searchParams.set('minutes','60');
  const response=await fetcher(url,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8500)});
  if(!response.ok)throw Error('Servizio orari non disponibile');
  const data=await response.json();
  if(!Array.isArray(data?.slots)||data.slots.length>48)throw Error('Risposta non valida');
  const slots=new Set();
  const format=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  for(const entry of data.slots){
    const from=Date.parse(entry?.startISO),to=Date.parse(entry?.endISO);
    if(!Number.isFinite(from)||to-from!==3600000||from%1800000!==0)throw Error('Orario non valido');
    const start=format.format(from),end=format.format(to);
    if(start.slice(0,10)!==date||end.slice(0,10)!==date||start.slice(-5)<'09:00'||end.slice(-5)>'23:00')continue;
    if(date>ctx.today||start.slice(-5)>ctx.time)slots.add(start.slice(-5)+'–'+end.slice(-5));
  }
  return {date,field,slots:[...slots].sort(),checked:ctx.time};
}
