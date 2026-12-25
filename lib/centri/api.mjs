import {search,validSearch,overview} from "./search.mjs";
import {center,actor,demoCenters,context,card,execute,view} from "./hub.mjs";
import {bookAction} from "./book.mjs";
export function reply(payload,status=200){
  return Response.json(payload,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
const visible=(c,auth)=>c.listed||c.members.some(m=>m.id===auth.id)||!!auth.email&&c.invites.some(m=>m.email===auth.email.toLowerCase());
export async function platform(request,store,identity,options={}){
  const ctx=options.clock||context();
  const auth={id:identity?.id||"",name:identity?.name||"",email:identity?.email||""};
  try{
    if(!request.headers.get("content-type")?.startsWith("application/json")||request.headers.get("sec-fetch-site")==="cross-site")return reply({error:"Origine non ammessa"},403);
    const raw=await request.text();
    if(raw.length>160000)return reply({error:"Richiesta troppo grande"},413);
    const {action:a,revision,centerId}=JSON.parse(raw);
    if(!a||typeof a.type!=="string")return reply({error:"Richiesta non valida"},400);
    const demo=!!options.demo;
    if(demo&&!auth.id)return reply({error:"Accedi per continuare",login:true},401);
    if(demo&&!(await store.has("comun-"+auth.id)))await store.init(demoCenters(auth,ctx));
    if(a.type==="newCenter"){
      if(!auth.id)return reply({error:"Accedi per continuare"},401);
      const c=center(auth,a,ctx);
      await store.init([c]);
      return reply({result:{id:c.id}});
    }
    const meta={demo,auth,today:ctx.today,time:ctx.time,now:ctx.now};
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
    if(!rec||!visible(rec.data,auth))return reply({error:"Centro non disponibile"},404);
    const c=rec.data;
    const u=actor(c,auth);
    if(u.role==="player"&&!c.listed&&!["accept","get"].includes(a.type))return reply({error:"Accetta prima l’invito del centro"},403);
    if(!auth.id&&a.type!=="get")return reply({error:"Accesso richiesto"},401);
    const read=["get","share","seriesPreview","plan","importPreview"].includes(a.type);
    if(!read&&revision!==rec.revision)return reply({error:"Il calendario è cambiato. Controlla i dati aggiornati e riprova."},409);
    const prior=JSON.stringify(c);
    bookAction(c,{role:"system"},{type:"tick"},ctx);
    let result={};
    try {
      if(a.type==="checkout"&&options.checkout)result=await options.checkout(c,u,a,ctx);
      else if(a.type==="importPreview"||a.type==="importApply"){
        if(!["owner","manager"].includes(u.role)||!options.importer)throw new Error("Operazione riservata al responsabile");
        result=options.importer(c,u,a,ctx);
      }else if(a.type!=="get")result=execute(c,auth,a,ctx);
    }catch(error){return reply({error:error instanceof TypeError?"Verifica i dati inseriti.":error.message},400)}
    let version=rec.revision;
    if(JSON.stringify(c)!==prior){
      if(!await store.save(c,version))return reply({error:"Un altro utente ha aggiornato il centro. Riprova con il calendario aggiornato."},409);
      version++;
    }
    const me=actor(c,auth);
    return reply({...meta,u:me,center:view(c,me,ctx),revision:version,result,online:!!options.canPay?.(c.id),whatsapp:!!options.canMessage?.(c.id)});
  }catch(e){
    if(e instanceof SyntaxError)return reply({error:"Dati non validi"},400);
    console.error("Centri",e.name);
    return reply({error:"Servizio momentaneamente indisponibile. Ricarica prima di riprovare."},503);
  }
}
