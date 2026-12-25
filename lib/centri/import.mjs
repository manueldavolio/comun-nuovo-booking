import {bookAction} from "./book.mjs";

// Il codice gara è stabile fra i file. Il nome non identifica una prenotazione.
function fixtureSnapshot(b) {
  return JSON.stringify([b.name,b.resourceId,b.date,b.start,b.end,b.sport,b.total,b.status]);
}
function fixtureLabel(c,b){
  const r=c.resources.find(r=>r.id===b.resourceId);
  return [b.name,r?.name,b.sport,b.date.split("-").reverse().join("/"),b.start+"–"+b.end].join(" · ");
}
function fixtureCheck(ok,msg) {
  if(!ok) throw new Error(msg);
}
function applyFixture(c,u,row,ctx) {
  const name=typeof row?.name==="string"?row.name.trim():"";
  fixtureCheck(name && name.length<=100 && !/[\x00-\x1f\x7f]/.test(name),"Nome gara non valido");
  const resource=c.resources.find(r=>r.id===row.resourceId && r.active);
  fixtureCheck(resource,"Campo non trovato in questo centro");
  const previous=c.bookings.find(b=>b.bgtFixture?.id===row.id);
  const desired={resourceId:resource.id,date:row.date,start:row.start,end:row.end,sport:row.sport,name};
  if(row.total!=null) {
    fixtureCheck(Number.isSafeInteger(row.total)&&row.total>=0,"Importo in centesimi non valido");
    desired.total=row.total;
  }
  fixtureCheck([desired.date,desired.start,desired.end,desired.sport].every(x=>typeof x==="string"),"Mancano sport, data o orario");
  const oldTotal=previous?.total??null;
  const before=previous?fixtureLabel(c,previous):"";
  if(previous) {
    fixtureCheck(previous.status==="confirmed"&&previous.bgtFixture.snapshot===fixtureSnapshot(previous),
      "Gara modificata manualmente o annullata. Verifica nella griglia");
    if(Object.entries(desired).every(([k,v])=>previous[k]===v))
      return {id:row.id,status:"same",after:before,total:previous.total};
    fixtureCheck(!previous.paid && !previous.seriesId && !previous.userId &&
      previous.date+previous.start>ctx.today+ctx.time,"Gara trascorsa, incassata o associata a terzi");
  }
  fixtureCheck(desired.date+desired.start>ctx.today+ctx.time,"Gara già iniziata");
  const result=bookAction(c,u,{...desired,id:previous?.id,type:previous?"move":"book"},ctx);
  const b=c.bookings.find(item=>item.id===result.id);
  b.name=name;
  b.bgtFixture={id:row.id,snapshot:fixtureSnapshot(b)};
  const after=fixtureLabel(c,b),status=previous?"update":"add";
  return {id:row.id,status,before,after,oldTotal,
    total:b.total,revision:JSON.stringify([previous?.id||"",before,oldTotal,b.bgtFixture.snapshot])};
}
export function importAction(c,u,a,ctx) {
  fixtureCheck(u.id && ["owner","manager"].includes(u.role),"Accesso riservato ai responsabili del centro");
  fixtureCheck(["importPreview","importApply"].includes(a.type) &&
    Array.isArray(a.rows) && a.rows.length>0 && a.rows.length<=250,"Importa da 1 a 250 gare per file");
  const ids=new Set();
  for(const item of a.rows) {
    fixtureCheck(typeof item?.id==="string" && /^[\w./-]{1,80}$/.test(item.id),"Codice gara mancante o non valido");
    fixtureCheck(!ids.has(item.id),"Codice gara ripetuto nel file: "+item.id);
    ids.add(item.id);
  }
  const apply=a.type==="importApply";
  const selected=new Set(Array.isArray(a.selected)?a.selected:[]);
  if(apply) fixtureCheck(selected.size && [...selected].every(id=>ids.has(id)) && a.revisions,
    "Ripeti l’anteprima e seleziona le gare da confermare");
  // Non si modifica il centro se anche una sola gara selezionata non supera i nuovi controlli.
  const temp=structuredClone(c);
  const results=[];
  for(const row of a.rows) {
    if(apply&&!selected.has(row.id)) continue;
    // Le operazioni usate qui convalidano la singola gara prima di memorizzarla.
    try {
      const result=applyFixture(temp,u,row,ctx);
      if(apply) fixtureCheck(result.revision && Object.hasOwn(a.revisions,row.id) && a.revisions[row.id]===result.revision,
        "La gara è cambiata. Ripeti l’anteprima");
      results.push(result);
    }catch(error) {
      if(apply) throw new Error("Gara "+row.id+" · "+error.message);
      results.push({id:row.id,status:"conflict",reason:error.message});
    }
  }
  if(apply){
    for(const result of results) temp.audit.unshift({id:ctx.id(),actor:u.name||"Staff",at:ctx.now,action:"Gara BGT",detail:[result.id,result.before,result.after].filter(Boolean).join(" → ")});
    Object.assign(c,temp);
  }
  return {rows:results,count:results.filter(x=>x.revision).length};
}
