import {platform,reply} from "../centri/api.mjs";
import {postgresStore} from "../centri/postgres.mjs";
import {context} from "../centri/hub.mjs";
import {importAction} from "../centri/import.mjs";

export function previewStore(client){
  return postgresStore({from:()=>client.from("tp_preview_venues")},"status:data->application->>status");
}
export async function identity(header,client){
  const token=/^Bearer ([^\s]{1,12000})$/i.exec(header||"")?.[1];
  if(!token)return null;
  const {data,error}=await client.auth.getUser(token);
  const u=data?.user;
  if(error||!u?.email_confirmed_at||!u.email||!u.id||u.is_anonymous)return null;
  return {id:"tp-"+u.id,email:u.email.toLowerCase(),name:typeof u.user_metadata?.name==="string"?u.user_metadata.name.trim().slice(0,70):""};
}
export function local(request){
  return request.headers.get("origin")===new URL(request.url).origin&&request.headers.get("sec-fetch-site")!=="cross-site"&&
    request.headers.get("content-type")?.startsWith("application/json");
}
export function approved(c){
  return c?.application?.status==="approved"&&c.listed===true&&!c.market;
}
const newApplication=(c,ctx)=>{c.application={status:"pending",requested:!!c.listed,at:ctx.now};c.listed=false};
function guarded(base,ctx,action){
  const originals=new Map();
  return {...base,
    async all(){
      return (await base.all()).map(c=>({...c,listed:!!c.listed&&(c.status||c.application?.status)==="approved"}));
    },
    async init(items){
      for(const c of items)if(!c.market)newApplication(c,ctx);
      await base.init(items);
    },
    async load(id){
      const row=await base.load(id);
      if(row&&!row.data.market){
        const c=row.data;
        if(!approved(c))c.listed=false;
        originals.set(id,[c.name,c.city,c.address,c.logo].join("\n"));
      }
      return row;
    },
    async save(c,version){
      if(!c.market){
        const changed=originals.get(c.id)!==[c.name,c.city,c.address,c.logo].join("\n");
        if(changed||!c.application||c.application.status==="rejected"&&c.listed)newApplication(c,ctx);
        if(c.application.status==="approved")c.application.requested=!!c.listed;
        else if(action.type==="branding"&&action.listed===false){c.application.requested=false;c.listed=false}
        else{
          if(c.listed)c.application.requested=true;
          c.listed=false;
        }
      }
      return base.save(c,version);
    }
  };
}
export async function portalRequest(request,store,auth,clock=context()){
  if(!local(request))return reply({error:"Origine non ammessa"},403);
  if(!auth)return reply({login:true,error:"Accedi con un indirizzo email confermato."},401);
  const raw=await request.text();
  if(raw.length>160000)return reply({error:"Richiesta troppo grande"},413);
  let action;
  try{action=JSON.parse(raw)?.action}catch{return reply({error:"Dati non validi"},400)}
  if(!action||typeof action.type!=="string")return reply({error:"Operazione non valida"},400);
  if(["checkout","sendSocial","bgt.hours"].includes(action.type))return reply({error:"Servizio esterno disabilitato in anteprima."},403);
  if(action.type==="newCenter"&&!action.portal?.fields?.length)return reply({error:"Aggiungi almeno un campo prima di inviare la richiesta."},400);
  return platform(new Request(request.url,{method:"POST",headers:request.headers,body:raw}),guarded(store,clock,action),auth,{clock,importer:importAction,tapplay:true});
}

export async function moderation(store,input,allowed,clock=context()){
  if(!allowed)return reply({error:"Accesso riservato alla direzione"},403);
  if(input.type==="list"){
    const items=[];
    for(const id of await store.ids()){
      if(id.startsWith("ca-"))continue;
      const row=await store.load(id), c=row?.data;
      if(!c?.application||c.market)continue;
      const fields=c.resources.filter(r=>r.active).map(r=>({name:r.name,sports:r.sports}));
      items.push({id,revision:row.revision,name:c.name,city:c.city,address:c.address,listed:c.listed,
        contact:c.members.find(m=>m.role==="owner")?.email,fields,...c.application});
    }
    return reply({items:items.sort((a,b)=>Number(b.status==="pending")-Number(a.status==="pending")||b.at.localeCompare(a.at))});
  }
  if(!["approved","rejected","suspended"].includes(input.type))return reply({error:"Seleziona un esito."},400);
  const row=await store.load(input.id),c=row?.data;
  if(!c?.application||c.market)return reply({error:"Centro non disponibile"},404);
  const conflict=()=>reply({error:"La scheda è cambiata. Aggiorna prima di decidere."},409);
  if(row.revision!==input.revision)return conflict();
  if(input.type==="approved"&&!c.resources.some(f=>f.active&&f.public!==false&&f.sports?.length))return reply({error:"Manca un campo attivo."},400);
  const reason=typeof input.reason==="string"?input.reason.trim().slice(0,250):"";
  if(input.type!=="approved"&&!reason)return reply({error:"Indica le modifiche richieste al centro."},400);
  const requested=c.application.requested;
  c.application={at:clock.now,reason,requested,status:input.type};
  c.listed=input.type==="approved"&&requested;
  c.audit.unshift({id:clock.id(),at:clock.now,actor:"Direzione Tap&Play",action:"Verifica centro",detail:input.type});
  if(!await store.save(c,row.revision))return conflict();
  return reply({ok:true});
}
