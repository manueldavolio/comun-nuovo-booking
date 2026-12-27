import {scheduled} from "./schedule.mjs";
// Il link precompila la scelta. Il centro ricalcola prezzo e disponibilità prima della conferma.
export function openTapLink(h,params,root){
  if(!h.single||h.staff||h.isStaff||(!h.guest&&!h.tap)||!h.u?.id||h.u.role!=="player")return;
  const one=key=>params.getAll(key).length===1?params.get(key):null;
  if(one("da")!=="portale"||one("vista")!==h.tab||
     ["paid","quota","provaOrario","success","canceled","cancelled","token_hash","code"].some(k=>params.has(k)))return;
  if(h.tab==="games"){
    const id=one("partita");
    if(!params.has("partita"))return;
    const game=h.c.games?.find(g=>g.id===id&&!g.closed&&!g.paused&&g.remaining>0&&g.date+g.start>h.today+h.time);
    const card=game&&[...root.querySelectorAll("article[data-game-id]")].find(el=>el.dataset.gameId===id);
    if(card)card.scrollIntoView({block:"center"});
    else h.toast("La partita non è più disponibile. Controlla le altre partite aperte.");
    return;
  }
  if(h.tab!=="book")return;
  const date=one("data"),start=one("ora"),sport=one("sport"),resourceId=one("campo"),duration=one("durata");
  const field=h.c.resources.find(r=>r.id===resourceId&&r.active&&r.public!==false);
  const invalid=()=>h.toast("La selezione di Tap&Play non è disponibile. Scegli un campo e un orario.");
  if(!field?.sports.includes(sport)||!["60","90"].includes(duration)||
     !/^\d{4}-\d\d-\d\d$/.test(date)||date<h.today||!Number.isFinite(Date.parse(date))||
     new Date(date).toISOString().slice(0,10)!==date||Date.parse(date)-Date.parse(h.today)>365*86400000||
     !/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(start)||date+start<=h.today+h.time)return invalid();
  const minutes=Number(duration),finish=Number(start.slice(0,2))*60+Number(start.slice(3))+minutes;
  if(finish>24*60||(Array.isArray(h.c.publicMinutes)&&!h.c.publicMinutes.includes(minutes)))return invalid();
  const end=String(Math.floor(finish/60)).padStart(2,"0")+":"+String(finish%60).padStart(2,"0");
  if(!scheduled(h.c,date,start,end))return invalid();
  if(!h.slots({resourceId,date,minutes}).includes(start))return h.toast("Questo orario non è più libero. Scegli un altro turno.");
  const slot={date,start,end,sport,resourceId};
  h.bookOffer({...slot,available:true});
  if(h.tap&&one("fonte")==="bgt"&&one("center")===h.c.id)h.bgtVisit?.(slot);
}
