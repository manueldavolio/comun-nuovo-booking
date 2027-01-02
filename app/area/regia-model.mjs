export const shift=(d,i)=>new Date(Date.parse(d)+i*86400000).toISOString().slice(0,10);
export const hm=t=>String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
export const when=d=>new Date(d+"T12:00Z").toLocaleDateString("it-IT",{weekday:"short",day:"numeric",month:"short",timeZone:"Europe/Rome"});
export const euros=n=>(+n||0).toLocaleString("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:0});
export const clashes=(a,b)=>a.start<b.end&&a.end>b.start;
export function free(f,date,start,end,busy){
  return !!f?.windows[date]?.some(([a,b])=>start>=a&&end<=b&&start<end)&&
    !busy.some(e=>date===e.date&&(e.fieldId===f.id||f.links?.includes(e.fieldId))&&clashes(e,{start,end}));
}
export function example(reg,date){
  const windows=Object.fromEntries(Array.from({length:366},(_,i)=>[shift(date,i),[[540,1380]]]));
  const fields=reg.fields.map(f=>({...f,windows})),[a,b=a]=fields,entries=[];
  function seed(id,title,f,start,options={},day=0){
    const sport=f.sports[0];
    entries.push({id,title,date:shift(date,day),fieldId:f.id,start,end:start+60,people:sport==="Calcio a 7"?14:10,
      sport,price:f.rate,paid:day||start<=1080?f.rate:0,...options});
  }
  if(reg.scene==="delay"){
    seed("bgt","Orione - Falchi",a,1050,{bgt:true,delay:20,end:1130});
    seed("next","Amici del martedì",a,1110);
  }else if(reg.scene==="rooms"){
    seed("volley","Volley Blu",a,1080,{sport:"Pallavolo",people:12,price:45,paid:45});
    seed("bgt","Aurora - Stella",a,1140,{bgt:true});
  }else{
    seed("bgt","Aquile - Grifoni",b,1080,{bgt:true});
    seed("school","Scuola calcio",a,1080,{people:12});
  }
  seed("flex","Gruppo Aurora",a,1260,{flex:true});
  for(const n of [1,3,4,5,6]){
    seed("club"+n,"Sport Club",a,n===6?660:1080,{},n);
    if(n===3||n===4)seed("csi"+n,"Allenamento CSI",b,1200,{},n);
  }
  return {...reg,fields,entries,prevPaid:a.rate*6+b.rate,busy:[]};
}
// Resolve the affected sequence in chronological order. A fixed booking or a
// closure stops the entire proposal, including any otherwise feasible prefix.
export function cascade(source,events,fields){
  if(!source||source.block||!source.delay)return null;
  const f=fields.find(x=>x.id===source.fieldId);
  let edge=source.end;
  const moves={},affected=[];
  const related=events.filter(e=>e.id!==source.id&&e.date===source.date&&(e.fieldId===source.fieldId||f?.links?.includes(e.fieldId))).sort((a,b)=>a.start-b.start);
  if(!free(f,source.date,source.start,edge,[]))return null;
  for(const e of related){
    if(e.end<=source.start)continue;
    if(e.start>=edge)break;
    if(e.block||e.bgt||e.fieldId!==source.fieldId||e.start<source.start)return null;
    const end=edge+e.end-e.start;
    if(!free(f,e.date,edge,end,[]))return null;
    moves[e.id]={fieldId:f.id,start:edge,end};
    affected.push({...e,to:edge,until:end});
    edge=end;
  }
  return {moves,affected};
}
export function lockers(events,config={},collision=false){
  const rooms=[16,16,20,12].map((n,i)=>({name:"Spogliatoio "+(i+1),id:"s"+(i+1),capacity:config.caps?.[i]??n}));
  const clean=config.clean??10;
  const rows=events.map(e=>{
    const manual=config.fixed?.[e.id]||(collision&&["volley","bgt"].includes(e.id)?"s1":"");
    return {...e,people:config.people?.[e.id]??e.people,room:manual,roomStart:e.start-20,roomEnd:e.end+20};
  });
  const conflicts=(a,b)=>a!==b&&!b.block&&a.roomStart<b.roomEnd+clean&&a.roomEnd+clean>b.roomStart;
  for(const e of rows){
    if(e.block||e.room)continue;
    e.room=rooms.filter(r=>r.capacity>=e.people&&!rows.some(b=>r.id===b.room&&conflicts(e,b)))
      .sort((a,b)=>a.capacity-b.capacity)[0]?.id||"";
  }
  for(const e of rows.filter(e=>!e.block)){
    const r=rooms.find(r=>r.id===e.room);
    e.roomIssue=!r?"Manca una sala":e.people>r.capacity?"Capienza insufficiente":
      rows.some(b=>b.room===e.room&&conflicts(e,b))?"Sovrapposizione o pulizia":"";
    if(e.roomIssue)e.roomIds=[];
  }
  return {rooms,events:rows,clean};
}
export function stage(base,date,state,guided){
  const plan=state.plan||{},data=guided?example(base,date):base;
  const all=[...data.entries,...(plan.extra||[]),...(state.holds||[])].map(e=>{
    if(guided&&e.id==="bgt"&&data.scene==="delay"||!guided&&state.lateId===e.id&&e.date===date&&!e.block){
      const delay=state.delay??20;
      return {...e,delay,end:(guided?e.start+60:e.end)+delay,adjusted:!!state.moves};
    }
    return {...e,...state.moves?.[e.id],...plan.moves?.[e.id]};
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.start-b.start);
  const week=all.filter(e=>e.date<=shift(date,6)),today=week.filter(e=>e.date===date);
  const lock=lockers(today,state.lock,guided&&data.scene==="rooms"&&!state.lock?.auto);
  const busy=[...all,...data.busy];
  return {...data,...lock,week,busy};
}
const days=["domenica","lunedi","martedi","mercoledi","giovedi","venerdi","sabato"];
const months="gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split(" ");
const simplify=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
export function ask(text,{date,fields,busy,week,prevPaid}){
  const q=simplify(text),error=message=>({message});
  const day=days.findIndex(d=>q.includes(d));
  if(/incass|entrate|ricav/.test(q)){
    const paid=week.reduce((s,e)=>s+(e.block?0:e.paid||0),0),diff=Math.round((paid-prevPaid)*100)/100;
    return {message:when(date)+" – "+when(shift(date,6))+" · "+euros(paid)+" incassati per le attività dei 7 giorni selezionati. Sette giorni precedenti "+euros(prevPaid)+" ("+(diff>0?"+":"")+euros(diff)+")."};
  }
  const matches=fields.filter(f=>q.includes(simplify(f.name)));
  if(/accendi|spegni/.test(q)&&/luc|riscald/.test(q)){
    const key=/riscald/.test(q)?"heat":"light",on=q.includes("accendi");
    if(/accendi/.test(q)&&/spegni/.test(q)||/luc/.test(q)&&/riscald/.test(q)||/\d:\d|\balle|\btra |domani|stasera|\bnon\b/.test(q))return error("Prova un solo comando immediato per volta.");
    const targets=(matches.length?matches:fields).filter(f=>key==="light"||f.indoor);
    if(!targets.length)return error("Qui non ci sono campi coperti con riscaldamento.");
    if(!matches.length&&fields.length>1&&!q.includes("tutt"))return error("Specifica il nome del campo o scrivi «tutte le luci».");
    return {message:(on?"Accendere ":"Spegnere ")+(key==="light"?"le luci":"il riscaldamento")+" ora? "+targets.map(f=>f.name).join(", "),targets,key,on};
  }
  const time=q.match(/(?:dalle|da|ore|tra le|\b)(\s*\d{1,2})(?:[:.](\d\d))?\s*(?:alle|a|e le|[-–])\s*(\d{1,2})(?:[:.](\d\d))?\b/);
  if(day<0||!time)return error("Indica giorno della settimana e orari, ad esempio «Martedì dalle 20 alle 22». Puoi chiedere anche gli incassi o i comandi luce.");
  const start=+time[1]*60+(+time[2]||0),end=+time[3]*60+(+time[4]||0);
  if(+time[2]>59||+time[4]>59||start>=end||end>1440)return error("Controlla gli orari. La fine deve essere successiva all’inizio nello stesso giorno.");
  const range=[...q.matchAll(new RegExp(months.join("|"),"g"))].map(m=>months.indexOf(m[0]));
  const anchor=new Date(date),m=anchor.getUTCMonth(),y=anchor.getUTCFullYear();
  const years=[...q.matchAll(/\b20\d\d\b/g)].map(t=>+t[0]);
  const first=range[0]??m;
  let year=y+Number(first<m);
  if(years.length)year=years[0]-Number(years.length===1&&range[1]<first&&q.indexOf(String(years[0]))>q.indexOf(months[range[1]]));
  const last=range[1]??first;
  const iso=(m,d)=>new Date(Date.UTC(year,m,d)).toISOString().slice(0,10);
  const firstDate=range.length?iso(first,1):date,limit=range.length?iso(last+(last<first?12:0)+1,0):shift(date,6);
  if(limit>shift(date,365)||limit<date||range.length>2||years.length>2||years.length&&!range.length||
    years.length===2&&years[1]!==year+Number(last<first))return error("Indica un periodo di mesi entro i prossimi 12 mesi.");
  const sports=[...new Set([...fields.flatMap(f=>f.sports),"Calcio a 7","Calcetto","Pallavolo","Basket","Tennis","Padel"])].filter(s=>q.includes(simplify(s)));
  if(sports.length&&!fields.some(f=>sports.some(s=>f.sports.includes(s))))return error("Lo sport indicato non è disponibile in questa sede.");
  const candidates=(matches.length?matches:fields).filter(f=>!sports.length||sports.some(s=>f.sports.includes(s)));
  const choices=[];let total=0;
  for(let d=date;d<=limit;d=shift(d,1)){
    if(d<firstDate||new Date(d).getUTCDay()!==day)continue;
    total++;
    const f=candidates.find(f=>free(f,d,start,end,busy));
    if(!f)continue;
    const sport=sports.find(s=>f.sports.includes(s))||f.sports[0];
    choices.push({fieldId:f.id,title:q.includes("csi")?"Squadra CSI":"Gruppo di prova",date:d,start,end,sport,
      id:"ask-"+d+"-"+start+"-"+f.id,people:sport==="Calcio a 7"?14:10,price:Math.round(f.rate*(end-start)/60*100)/100});
  }
  return {choices,message:choices.length+" date libere su "+total+" · "+hm(start)+"–"+hm(end)+" · "+when(firstDate<date?date:firstDate)+" – "+when(limit)+". Una proposta per data."};
}
