const fold=s=>(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const sports={"c5":"calcetto","calcio a 5":"calcetto","calcio 5":"calcetto","futsal":"calcetto","c7":"calcio a 7","calcio 7":"calcio a 7","volley":"pallavolo","pallacanestro":"basket"};
const identity=name=>sports[fold(name)]||fold(name);
const unique=matches=>matches.length===1?matches[0]:undefined;
const shift=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
export const euros=n=>(n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
export const italianDay=d=>d?.split("-").reverse().join("/")||"Data mancante";
export const types={csi:"Squadre CSI",course:"Corso interno",lesson:"Lezione con iscrizioni"};
export function homeTeams(rows){
  const teams=new Map();
  for(const row of rows){
    if(row.canceled||!row.home||row.kind!=="csi")continue;
    const key=row.home.trim().toLocaleLowerCase("it-IT");
    if(!teams.has(key))teams.set(key,{name:row.home,lines:new Set()});
    teams.get(key).lines.add(row.line);
  }
  return [...teams.values()].sort((a,b)=>a.name.localeCompare(b.name,"it"));
}
export const labels={kind:"Tipo",externalId:"Codice gara",name:"Squadra o corso",home:"Casa",away:"Ospiti",date:"Data",start:"Inizio",end:"Fine",duration:"Durata",field:"Campo",sport:"Sport",coach:"Istruttore",capacity:"Posti",price:"Prezzo in €",weeks:"Settimane",until:"Fino al",status:"Stato"};
export function matchSport(field,name){
  if(!field)return "";
  return (name?unique(field.sports.filter(s=>identity(s)===identity(name))):unique(field.sports))||"";
}
function cents(s){
  if(!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(s))return -1;
  return Math.round(Number(s.replace(",","."))*100);
}
export function drafts(parsed,data,sheet){
  return parsed.rows.map(row=>{
    const f=unique(data.fields.filter(r=>fold(r.name)===fold(row.field)));
    const teacher=unique(data.coaches.filter(r=>fold(r.name)===fold(row.coach)));
    const weeks=row.until&&row.date&&row.until>=row.date?String(1+Math.floor((Date.parse(row.until)-Date.parse(row.date))/604800000)):row.weeks||"1";
    return {...row,page:sheet.pageFor?.[row.line-1],review:!!(row.warning||sheet.ocr),weeks,
      include:!row.canceled,resourceId:f?.id||"",sport:matchSport(f,row.sport),originSport:row.sport,
      coachId:teacher?.id||"",ocr:!!sheet.ocr};
  });
}
export function finish(start,duration){
  if(!/^\d\d:\d\d$/.test(start)||!/^\d{1,3}$/.test(duration)||Number(duration)<1)return "";
  const time=60*Number(start.slice(0,2))+Number(start.slice(-2))+Number(duration);
  return time>1440?"":String(Math.floor(time/60)).padStart(2,"0")+":"+String(time%60).padStart(2,"0");
}
export function fillRows(rows,data,settings){
  const {kind,resourceId,sport,duration,coachId,capacity,price,weeks,replace}=settings;
  const field=data.fields.find(x=>x.id===resourceId);
  return rows.map(r=>{
    if(!r.include||r.canceled)return r;
    const item={...r,kind:kind||r.kind};
    if(field&&(replace||!item.resourceId&&!item.field)){
      item.resourceId=field.id;
      item.sport=matchSport(field,replace?sport:sport||item.originSport);
    }else if(sport&&field?.id===item.resourceId&&(replace||!item.sport))item.sport=sport;
    if(duration&&!item.end)item.end=finish(item.start,duration);
    if(weeks)item.weeks=weeks;
    if(item.kind==="lesson"){
      if(coachId&&(replace||!item.coachId))item.coachId=coachId;
      if(capacity&&(replace||!item.capacity))item.capacity=capacity;
    }
    if(price!==""&&(replace||!item.price))item.price=price;
    return item;
  });
}
export function expand(rows){
  const entries=[],lookup=new Map();
  for(const r of rows){
    if(!r.include||r.canceled)continue;
    if(!/^[1-9]\d?$/.test(r.weeks)||Number(r.weeks)>52)throw Error("Riga "+r.line+" · indica da 1 a 52 settimane.");
    if(r.weeks!=="1"&&(!/^20\d\d-\d\d-\d\d$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||shift(r.date,0)!==r.date))throw Error("Riga "+r.line+" · per ripetere una data serve il primo giorno.");
    const {name,resourceId,sport,kind,start,end}=r;
    for(let i=0;i<Number(r.weeks);i++){
      if(entries.length>=200)throw Error("Puoi verificare fino a 200 appuntamenti alla volta. Seleziona un gruppo di righe o riduci le settimane.");
      const date=i?shift(r.date,i*7):r.date;
      const line=entries.length+1;
      const code=r.externalId.trim();
      const entry={line,kind,name:name.trim().slice(0,101),date,start,end,resourceId,sport,
        externalId:(code&&r.weeks!=="1"?code+"@"+date:code).slice(0,121)};
      if(r.kind==="csi"&&r.price!=="")entry.total=cents(r.price);
      if(r.kind==="lesson")Object.assign(entry,{coachId:r.coachId,price:cents(r.price),
        capacity:/^\d+$/.test(r.capacity)?Number(r.capacity):0});
      lookup.set(line,r);entries.push(entry);
    }
  }
  if(!entries.length)throw Error("Seleziona almeno una riga da verificare.");
  return {entries,lookup};
}
