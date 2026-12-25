import {createHash,randomBytes} from "node:crypto";
import {reply} from "../centri/api.mjs";
import {context} from "../centri/hub.mjs";
import {serviziView} from "../centri/servizi.mjs";
import {academyView} from "../centri/academy.mjs";
import {calendarItems,eventFile} from "../../public/centri/calendario.mjs";

const digest=x=>createHash("sha256").update(x).digest("hex");
export const calendarId=uid=>"ca-calendar-"+digest(uid).slice(0,32);
export async function subscription(store,auth,input,ctx=context()){
  if(!auth?.id||!["status","activate","revoke"].includes(input?.type))return reply({error:"Accedi per continuare."},403);
  const id=calendarId(auth.id),row=await store.load(id);
  const active=row?.data.owner===auth.id&&row.data.market&&!!row.data.digest;
  if(input.type==="status")return reply({active:!!active});
  if(row&&(!row.data.market||row.data.owner!==auth.id))return reply({error:"Calendario non valido."},403);
  const key=input.type==="activate"?randomBytes(32).toString("base64url"):"";
  const data={id,name:"Agenda privata",owner:auth.id,market:true,listed:false,invites:[],members:[],resources:[],at:ctx.now,digest:key?digest(key):null};
  if(row){
    if(!await store.save(data,row.revision))return reply({error:"Aggiorna e riprova."},409);
  }else if(key)await store.init([data]);
  return reply(key?{path:"/api/portale/agenda/"+id+"."+key+".ics"}:{ok:true});
}
export async function readCalendar(store,file,ctx=context()){
  const m=/^(ca-calendar-[0-9a-f]{32})\.([-_A-Za-z0-9]{43})\.ics$/.exec(file);
  if(!m)return null;
  const row=await store.load(m[1]);
  if(!row?.data.market||!row.data.owner||row.data.digest!==digest(m[2]))return null;
  const u={id:row.data.owner,role:"player"};
  const items=[];
  for(const entry of await store.all()){
    if(!entry.listed||entry.status!=="approved")continue;
    const c=(await store.load(entry.id))?.data;
    if(!c?.listed||c.market||c.application?.status!=="approved")continue;
    items.push(...calendarItems({id:c.id,name:c.name,city:c.city,address:c.address,...serviziView(c,u,ctx),...academyView(c,u,ctx)}));
  }
  return eventFile(items,ctx.now);
}
