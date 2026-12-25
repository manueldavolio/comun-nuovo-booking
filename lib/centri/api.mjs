import * as tapplay from "./tapplay.mjs";
import {requests} from "./richieste.mjs";
import {pruneStasera} from "./stasera.mjs";
import {publicHours} from "./hours.mjs";
import {network} from "./network.mjs";
import {seedFood} from "./food.mjs";
import {seedStudio} from "./studio.mjs";
import {search,validSearch,overview} from "./search.mjs";
import {center,actor,demoCenters,context,card,execute,view} from "./hub.mjs";
import {bookAction,closureOn,slots} from "./book.mjs";
import {alertEndpoint} from "./alerts.mjs";
import {gamesView,seedGames,syncGames} from "./games.mjs";

// Dati dimostrativi solo nel calendario personale di prova di Comun Nuovo.
function seedHolidays(c,u,ctx){
  if(!c.demo||c.id!=="comun-"+u.id||u.role!=="owner"||c.holidays2026Seeded||ctx.today>"2027-01-01")return;
  c.holidays2026Seeded=true;
  const from="2026-12-25",until="2027-01-01";
  if(c.resources.some(r=>r.active&&r.id==="pal")){
    for(const date of ["2026-12-28","2026-12-29","2026-12-30"]){
      const slot={resourceId:"pal",date,start:"14:00",end:"17:00"};
      if(!closureOn(c,date)&&slots(c,u,{...slot,minutes:180},ctx).includes(slot.start)){
        bookAction(c,u,{...slot,type:"block",note:"Winter Camp Comun Nuovo"},ctx);
      }
    }
  }
  if(!c.closures?.some(x=>x.from<=until&&from<=x.until)){
    (c.closures??=[]).push({id:ctx.id(),from,until,reason:"Chiusura natalizia · Winter Camp riservato il 28, 29 e 30 dicembre dalle 14 alle 17."});
    c.closures.sort((a,b)=>a.from.localeCompare(b.from));
  }
}
async function otherGames(store,auth,centerId,ctx){
  const items=[];
  const allowed=c=>c&&!c.market&&(c.listed||auth.id&&c.members?.some(m=>m.id===auth.id));
  for(const entry of await store.all()){
    if(entry.id===centerId||!allowed(entry))continue;
    const c=Array.isArray(entry.bookings)?entry:(await store.load(entry.id))?.data;
    if(!allowed(c))continue;
    for(const {id,date,start,end,sport,level,remaining,mine,joined,closed,paused} of gamesView(c,actor(c,auth),ctx).games){
      if(!(mine||joined)&&(!remaining||closed||paused))continue;
      items.push({id,date,start,end,sport,level,remaining,mine,joined,closed,paused,centerId:c.id,name:c.name,city:c.city,point:c.staseraPoint||null,wanted:c.games?.find(g=>g.id===id)?.roles||[]});
    }
  }
  return items.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
}
export function reply(payload,status=200){
  return Response.json(payload,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
const visible=(c,auth)=>!c.market&&(c.listed||c.members.some(m=>m.id===auth.id)||!!auth.email&&c.invites.some(m=>m.email===auth.email.toLowerCase()));
export async function platform(request,store,identity,options={}){
  const ctx=options.clock||context();
  const auth={id:identity?.id||"",name:identity?.name||"",email:identity?.email||""};
  try{
    if(!request.headers.get("content-type")?.startsWith("application/json")||request.headers.get("sec-fetch-site")==="cross-site")return reply({error:"Origine non ammessa"},403);
    const raw=await request.text();
    if(raw.length>4200000||raw.length>160000&&!options.sendSocial)return reply({error:"Richiesta troppo grande"},413);
    const {action:a,revision,centerId}=JSON.parse(raw);
    if(raw.length>160000&&a?.type!=="sendSocial")return reply({error:"Richiesta troppo grande"},413);
    if(!a||typeof a.type!=="string")return reply({error:"Richiesta non valida"},400);
    const demo=!!options.demo;
    if(demo&&!auth.id)return reply({error:"Accedi per continuare",login:true},401);
    if(a.type==="bgt.hours"){
      if(!auth.id)return reply({error:"Accedi per continuare"},401);
      try{
        const result=await publicHours(a,ctx,options.hoursFetcher);
        return result?reply(result):reply({error:"Controlla il campo e la data."},400);
      }catch{return reply({error:"Orari non verificabili. Riprova o apri la bacheca BGT."},503)}
    }
    if(options.privateOffice&&["invite","accept"].includes(a.type))
      return reply({error:"Questa gestione privata è riservata al tuo account."},403);
    if(demo&&!(await store.has("comun-"+auth.id)))await store.init(demoCenters(auth,ctx));
    if(a.type.startsWith("richieste.")){
      if(!options.tapplay||!auth.id)return reply({error:"Accedi all’area di Tap&Play."},403);
      try{return reply(await requests(store,auth,centerId,a,ctx))}
      catch(error){return reply({error:error.name==="RequestError"?error.message:"Elenco non disponibile. Riprova."},400)}
    }
    if(a.type.startsWith("net.")){
      if(a.type!=="net.feed"&&!auth.id)return reply({error:"Accedi per continuare"},401);
      try{return reply(await network(store,auth,typeof centerId==="string"?centerId:"",a,ctx,options))}
      catch(e){return reply({error:e.name==="NetworkError"?e.message:"Errore di rete. Riapri la sezione e riprova."},400)}
    }
    if(a.type==="newCenter"){
      if(!auth.id)return reply({error:"Accedi per continuare"},401);
      let c;
      try{c=center(auth,a,ctx)}catch(e){return reply({error:e.name==="Error"?e.message:"Verifica i dati del centro"},400)}
      if(!demo&&options.privateOffice)c.id="operativo-"+c.id;
      if(demo)c.listed=false;
      await store.init([c]);
      return reply({result:{id:c.id}});
    }
    const meta={demo,auth,director:demo||!!auth.id&&!!options.networkAdmins?.includes(auth.id),today:ctx.today,time:ctx.time,now:ctx.now};
    if(a.type.startsWith("alerts."))return await alertEndpoint(store,auth,centerId,a,ctx,gamesView);
    if(a.type==="games.nearby")return reply({items:await otherGames(store,auth,centerId,ctx)});
    if(a.type==="search"){
      if(!validSearch(a,ctx))return reply({error:"Verifica giorno, durata e orario di chiusura"},400);
      return reply({items:await search(store,auth,a,ctx)});
    }
    if(a.type==="overview"){
      if(!auth.id)return reply({error:"Accedi per continuare"},401);
      return reply({items:await overview(store,auth,ctx)});
    }
    if(a.type==="list"){
      const centers=(await store.all()).filter(c=>visible(c,auth)).map(c=>card(c,auth))
        .sort((a,b)=>Number(b.role!=="player")-Number(a.role!=="player")||a.name.localeCompare(b.name,"it"));
      return reply({...meta,centers});
    }
    const rec=typeof centerId==="string"&&await store.load(centerId);
    if(!rec||rec.data.readOnly||!visible(rec.data,auth))return reply({error:"Centro non disponibile"},404);
    const c=rec.data;
    const u=actor(c,auth);
    if(u.role==="player"&&!c.listed&&!["accept","get"].includes(a.type))return reply({error:"Accetta prima l’invito del centro"},403);
    if(!auth.id&&a.type!=="get")return reply({error:"Accesso richiesto"},401);
    const read=["get","share","seriesPreview","plan","importPreview"].includes(a.type);
    if(!read&&revision!==rec.revision)return reply({error:"Il calendario è cambiato. Controlla i dati aggiornati e riprova."},409);
    if(a.type==="sendSocial"){
      if(demo||!options.sendSocial||!options.hasSocial(c.id)||!["owner","manager"].includes(u.role))
        return reply({error:"Operazione riservata alla direzione del centro con connettore attivo"},403);
      const item=view(c,u,ctx).studio.find(i=>i.id===a.item&&i.status==="live"&&i.date+i.start>ctx.today+ctx.time&&!i.paused&&!closureOn(c,i.date)&&(i.type!=="offer"||i.available));
      if(!c.listed||!item||typeof a.caption!=="string"||!a.caption.trim()||a.caption.length>2100||
        typeof a.file!=="string"||!/^data:image\/png;base64,iVBORw0KGgo[a-zA-Z0-9+/]+={0,2}$/.test(a.file))
        return reply({error:"Controlla pubblicazione del centro, disponibilità e formato della locandina"},400);
      try{await options.sendSocial(c.id,item.id,a.file,a.caption,revision);return reply({accepted:true})}
      catch{return reply({error:"Invio non confermato. Controlla il servizio social prima di riprovare."},502)}
    }
    const prior=JSON.stringify(c);
    if(demo&&c.demo){
      seedFood(c,ctx);
      const newSamples=c.studio==null;
      seedStudio(c,u,ctx);
      seedHolidays(c,u,ctx);
      // Sposta solo gli esempi appena generati, mai le attività esistenti.
      if(newSamples)for(const item of c.studio||[]){
        const closure=closureOn(c,item.date);
        if(closure&&item.sample)item.date=new Date(Date.parse(closure.until)+86400000).toISOString().slice(0,10);
      }
      seedGames(c,u,ctx);
    }
    bookAction(c,{role:"system"},{type:"tick"},ctx);
    let result={};
    try {
      if(a.type==="checkout"&&options.checkout)result=await options.checkout(c,u,a,ctx);
      else if(a.type==="importPreview"||a.type==="importApply"){
        if(!["owner","manager"].includes(u.role)||!options.importer)throw new Error("Operazione riservata al responsabile");
        result=options.importer(c,u,a,ctx);
      }else if(a.type!=="get")result=(options.tapplay?tapplay.execute:execute)(c,auth,a,ctx);
      if(a.type==="book")options.onBooking?.(c,result.id);
      if(demo)c.listed=false;
    }catch(error){return reply({error:error instanceof TypeError?"Verifica i dati inseriti.":error.message},400)}
    syncGames(c,ctx);
    if(options.tapplay)pruneStasera(c,ctx);
    let version=rec.revision;
    if(JSON.stringify(c)!==prior){
      if(!await store.save(c,version))return reply({error:"Un altro utente ha aggiornato il centro. Riprova con il calendario aggiornato."},409);
      version++;
    }
    const me=actor(c,auth);
    return reply({...meta,u:me,center:(options.tapplay?tapplay.view:view)(c,me,ctx),revision:version,result,channel:!demo&&c.listed&&["owner","manager"].includes(me.role)&&!!options.hasSocial?.(c.id),online:!!options.canPay?.(c.id),whatsapp:!!options.canMessage?.(c.id)});
  }catch(e){
    if(e instanceof SyntaxError)return reply({error:"Dati non validi"},400);
    console.error("Centri",e.name);
    return reply({error:"Servizio momentaneamente indisponibile. Ricarica prima di riprovare."},503);
  }
}
