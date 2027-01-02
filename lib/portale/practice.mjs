import {operations} from "./ops.mjs";
import {sameNetwork,linked} from "./ops-network.mjs";
import {facilities} from "./facilities.mjs";
import {portfolio} from "./portfolio.mjs";
import {reply} from "../centri/api.mjs";
import {context} from "../centri/hub.mjs";
import {portalAction,directory} from "./multi.mjs";
import {practiceId} from "./venues.mjs";

const deny=()=>reply({error:"Centro non disponibile per questo account."},403);
const valid=x=>x?.demo===true&&x.listed===false&&x.application?.status==="practice"&&practiceId(x.id);
const actor={role:"admin",id:"tp-d3e00000-0000-4000-8000-000000000000",name:"Prova",email:"demo@example.invalid"};
const clean=c=>({...c,listed:false,demo:true,application:{status:"practice"},commissionBps:0,
  members:[],invites:[],operators:[],notifications:[],entrance:{...c.entrance,mode:c.entrance?.mode||"qr",enabled:false}});
function check(r){
  if(r.error)throw Error("Archivio prove non disponibile");
  return r.data;
}

// Only this restricted adapter ever sees the demo table. No production fallback.
export function practiceStore(db){
  const table=()=>db.from("tp_practice_venues");
  return {
    async all(){
      return check(await table().select("id,name:data->>name").order("id")).filter(r=>practiceId(r.id));
    },
    async load(id){
      if(!practiceId(id))return null;
      const row=check(await table().select("id,revision,data").eq("id",id).maybeSingle());
      return row?.data?.id===id&&valid(row.data)?row:null;
    },
    async save(c,revision){
      if(!valid(c)||!Number.isSafeInteger(revision)||revision<1)return false;
      const result=check(await table().update({data:c,revision:revision+1}).eq("id",c.id).eq("revision",revision).select("revision"));
      return result.length===1&&result[0].revision===revision+1;
    },
    async saveGuarded(c,expected){
      if(!valid(c))return false;
      return check(await db.rpc("tp_save_guarded",{p_demo:true,p_item:c,p_expected:expected}))===true;
    },
    async savePair(a,ra,b,rb){
      if(!valid(a)||!valid(b)||!sameNetwork(a,b,true)||a.id===b.id)return false;
      return check(await db.rpc("tp_save_pair",{p_demo:true,p_first:a,p_first_revision:ra,p_second:b,p_second_revision:rb}))===true;
    },
    async reset(id,revision){
      if(!practiceId(id))return false;
      const row=check(await table().select("baseline").eq("id",id).maybeSingle());
      return row?.baseline?.id===id&&valid(row.baseline)&&this.save(row.baseline,revision);
    }
  };
}
export function practiceRoute(section,input){
  return (section==="directory"||section==="area")&&
    (input?.practice===true||practiceId(input?.centerId)||practiceId(input?.id));
}

export async function practiceRequest(raw,account,section,input,claims,clock=context()){
  if(!account?.id||account.role!=="admin"||account.desk||claims?.aal!=="aal2"||!claims.session_id)return deny();
  const id=section==="directory"?input.id:input.centerId;
  if(id!==undefined&&!practiceId(id))return deny();
  if(section==="directory"&&input.type==="practice.reset"){
    if(!practiceId(id)||input.confirm!==true||!Number.isSafeInteger(input.revision))return deny();
    const current=await raw.load(id);
    if(current&&linked(current.data))return reply({error:"Annulla prima i trasferimenti per pioggia e gli utilizzi di carnet collegati ad altre sedi."},409);
    return await raw.reset(id,input.revision)?reply({ok:true}):reply({error:"L’agenda è cambiata. Ricarica prima di ripristinare."},409);
  }
  // An isolated projection allows staff to test the player flow. Only a
  // private, unlisted copy with no grants can ever be written back.
  const simulate=section==="area"&&["play","services"].includes(input.workspace);
  function project(c){
    return {...c,demo:false,listed:simulate,application:{status:simulate?"approved":"practice"}};
  }
  const store={
    async all(){
      const rows=await Promise.all((await raw.all()).filter(r=>practiceId(r.id)).map(r=>store.load(r.id)));
      return rows.filter(Boolean).map(r=>r.data);
    },
    async load(key){
      if(!practiceId(key))return null;
      const row=await raw.load(key);
      return row?.data?.id===key&&valid(row.data)?{...row,data:project(row.data)}:null;
    },
    ...(raw.saveGuarded?{async saveGuarded(c,expected){
      if(c.id!==id)return false;
      return raw.saveGuarded(clean(c),expected);
    }}:{}),
    async savePair(a,ra,b,rb){
      if(!sameNetwork(a,b,true)||!sameNetwork(a,project((await raw.load(id)).data),true))return false;
      return raw.savePair(clean(a),ra,clean(b),rb);
    },
    async save(c,revision){
      if(!practiceId(c.id)||c.id!==id)return false;
      return raw.save(clean(c),revision);
    }
  };
  if(section==="directory"){
    if(input.type==="ops")return operations(store,actor,input,clock,true);
    if(input.type==="portfolio")return portfolio(store,actor,input,clock,true);
    if(input.type==="facilities")return facilities(store,actor,input,clock,true);
    if(!["list","calendar","entrance","campaigns.save"].includes(input.type))return deny();
    if(input.type==="entrance"&&(input.entrance?.pin||input.entrance?.enabled))return deny();
    return directory(store,actor,input,{clock});
  }
  if(section!=="area"||!practiceId(id)||!["play","manage","operator","services"].includes(input.workspace))return deny();
  const type=input.action?.type;
  if(typeof type!=="string"||type.startsWith("alerts.")||type.startsWith("net.")||
    ["checkout","sendSocial","bgt.hours","invite","remove","accept","newCenter","entrance.reveal"].includes(type))return deny();
  const req={...input,action:{...input.action,whatsapp:false}};
  if(type==="branding")req.action.listed=false;
  // No real email, WhatsApp, push queue, delivery workers or Stripe hooks.
  return portalAction(store,actor,req,{clock});
}
