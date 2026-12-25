import {bookAction} from "./book.mjs";
const months="gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split(" ");
const days="domenica lunedi martedi mercoledi giovedi venerdi sabato".split(" ");
const plain=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
const plus=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const time=min=>String(Math.floor(min/60)).padStart(2,"0")+":"+String(min%60).padStart(2,"0");
const format=d=>d.split("-").reverse().join("/");
const euro=x=>(x/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const num=m=>+m.split(":")[0]*60 + +m.slice(-2);
function requirePlan(ok,err){if(!ok)throw new Error(err)}
function month(text,today,upcoming){
  const found=months.findIndex(m=>text.includes(m)), idx=found<0?+today.slice(5,7)-1:found;
  const y=+(text.match(/\b20\d\d\b/)?.[0]||+today.slice(0,4)+(upcoming&&idx+1<+today.slice(5,7)?1:!upcoming&&idx+1>+today.slice(5,7)?-1:0));
  return new Date(Date.UTC(y,idx+1,0)).toISOString().slice(0,10);
}
function holiday(d){
  const y=+d.slice(0,4),a=y%19,b=Math.floor(y/100),f=Math.floor((b+8)/25);
  const h=(19*a+b-Math.floor(b/4)-Math.floor((b-f+1)/3)+15)%30;
  const l=(32+2*(b%4)+2*Math.floor(y%100/4)-h-y%4)%7;
  const n=h+l-7*Math.floor((a+11*h+22*l)/451)+114;
  const easter=new Date(Date.UTC(y,Math.floor(n/31)-1,n%31+1)).toISOString().slice(0,10);
  return [easter,plus(easter,1)].includes(d)||"01-01 01-06 04-25 05-01 06-02 08-15 11-01 12-08 12-25 12-26".split(" ").includes(d.slice(5));
}
function analyze(c,u,a,ctx){
  const result = interpret(c,u,a,ctx);
  if(result.rows)result.rows=result.rows.map(row=>({...row,centerId:c.id}));
  return result;
}
function interpret(c,u,a,ctx){
  const raw=String(a.text||"").trim().slice(0,500),q=plain(raw);
  const field=c.resources.find(r=>q.includes(plain(r.name)));
  const dow=days.findIndex(d=>q.includes(d));
  const times=[...q.matchAll(/(?:dalle|alle|ore|all[e']?|-|–)\s*(\d{1,2})(?:[.:](00|30))?\b/g)].map(t=>time(+t[1]*60+ +(t[2]||0)));
  const active=c.bookings.filter(b=>b.status==="confirmed"&&(!field||field.id===b.resourceId));
  if(/incass|fattur|ricav|occup|fasce|utilizz|quanto|rendi/.test(q)){
    const end=month(q,ctx.today,false),prefix=end.slice(0,7);
    const list=active.filter(b=>b.date.startsWith(prefix)),amount=list.reduce((s,b)=>s+b.total,0);
    const paid=c.payments.filter(p=>p.date.startsWith(prefix)&&(!field||active.some(b=>b.id===p.bookingId))).reduce((s,p)=>s+p.amount,0);
    const bands=Array.from({length:14},(_,i)=>({label:time(540+i*60),minutes:list.reduce((n,b)=>n+Math.max(0,Math.min(num(b.end),600+i*60)-Math.max(num(b.start),540+i*60)),0)})).sort((a,b)=>a.minutes-b.minutes);
    return {answer:`${field?.name||c.name} · ${months[+prefix.slice(5)-1]} ${prefix.slice(0,4)}\n${list.length} prenotazioni · valore ${euro(amount)} · incassi del mese ${euro(paid)}.\n${list.length?"Fasce meno usate: "+bands.slice(0,3).map(b=>b.label+" ("+b.minutes/60+" h)").join(", "):"Nessuna prenotazione registrata."}`};
  }
  if(/spost|anticip|posticip/.test(q)){
    const name=plain(q.match(/(?:di|per)\s+(.+?)\s+(?:del|tutti|alle|il |dalle)/)?.[1]||"");
    requirePlan(name.length>=2&&times.length,"Scrivi ad esempio «Sposta le prenotazioni di Futsal del giovedì alle 19».");
    const matches=active.filter(b=>plain(b.name)===name&&b.date+b.start>ctx.today+ctx.time&&(dow<0||new Date(b.date).getUTCDay()===dow)).sort((a,b)=>a.date.localeCompare(b.date));
    requirePlan(matches.length&&matches.length<=100,"Nessun nome esatto o più di 100 risultati. Controlla nome, campo e giorno.");
    const actions=matches.map(b=>({type:"move",id:b.id,resourceId:b.resourceId,date:b.date,start:times[0],end:times[1]||time(num(times[0])+num(b.end)-num(b.start)),sport:b.sport,total:b.total}));
    const copy=structuredClone(c),rows=actions.map((act,i)=>{
      try{bookAction(copy,u,act,ctx);return {resourceId:act.resourceId,field:c.resources.find(r=>r.id===act.resourceId)?.name,date:act.date,start:act.start,end:act.end,previous:matches[i].start,status:"available"}}
      catch(e){return {date:act.date,status:"conflict",error:e.message}}
    });
    return {answer:`${matches[0].name} · ${actions.length} spostamenti, prezzi invariati`,actions,rows};
  }
  requirePlan(/inser|crea|prenot|aggiung/.test(q)&&field&&dow>=0&&times.length>0&&q.includes("fino"),"Specifica nome, giorno, orari, campo e mese finale come negli esempi.");
  const name=raw.match(/(?:inseriscimi|inserisci|crea|aggiungi|prenota)(?: per)?\s+(.+?)\s+(?:tutt|ogni|il )/i)?.[1]?.trim();
  requirePlan(name&&name.length<=90,"Serve il nominativo prima del giorno");
  let date=plus(ctx.today,(dow-new Date(ctx.today).getUTCDay()+7)%7);
  if(date===ctx.today&&times[0]<=ctx.time)date=plus(date,7);
  const until=month(q.split("fino").pop(),ctx.today,true),skip=[];
  for(let d=date;d<=until&&skip.length<80&&d<=plus(date,366);d=plus(d,7))if(/festiv/.test(q)&&holiday(d))skip.push(d);
  const money=q.match(/(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:euro|€)/);
  const draft={type:"series",resourceId:field.id,name,date,until,start:times[0],end:times[1]||time(num(times[0])+60),skip,
    sport:field.sports.find(s=>q.includes(plain(s)))||field.sports[0],...(money?{total:Math.round(+money[1].replace(",",".")*100)}:{})};
  const p=bookAction(c,u,{...draft,type:"seriesPreview"},ctx);
  return {answer:`${name} · ${field.name} · ${draft.sport} · ${draft.start}–${draft.end} fino al ${format(until)} · ${p.count} date per ${euro(p.total)}`,rows:p.rows,actions:[draft]};
}
export function plan(c,u,a,ctx){
  const {actions,...p}=analyze(c,u,a,ctx);
  return {...p,confirm:!!actions&&!p.rows.some(r=>r.status==="conflict")&&p.rows.some(r=>r.status==="available")};
}
export function applyPlan(c,u,a,ctx){
  const p=analyze(c,u,a,ctx);
  requirePlan(p.actions&&p.answer===a.answer&&JSON.stringify(p.rows)===JSON.stringify(a.rows)&&!p.rows.some(r=>r.status==="conflict"),"Aggiorna l’anteprima prima di confermare.");
  for(const action of p.actions)bookAction(c,u,action,ctx);
  return {count:p.rows.filter(r=>r.status==="available").length};
}
