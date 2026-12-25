const answer=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const denied=()=>answer({error:"Operazione non consentita."},403);
const invalid=()=>answer({error:"Controlla i dati della richiesta."},400);
const uuid=value=>typeof value==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const clean=s=>typeof s==="string"&&s.length<=1000&&!/[\x00-\x08\x0b-\x1f]/.test(s.replaceAll("\r",""))?s.trim():null;
const fields="id,kind,body,state,created_at,changed_at,reply";
export function requests(db){
  const rows=()=>db.from("tp_support_requests");
  function check({error,data}){
    if(error)throw Error("Assistenza non disponibile");
    return data;
  }
  return {
    async mine(uid){
      const [active,history]=await Promise.all([
        rows().select(fields).eq("user_id",uid).in("state",["open","review"]).order("created_at",{ascending:false}),
        rows().select(fields).eq("user_id",uid).in("state",["resolved","withdrawn"]).order("changed_at",{ascending:false}).limit(20)
      ]);
      return [...check(active),...check(history)];
    },
    async queue(){
      return check(await rows().select(fields+",account:tp_portal_accounts(email,name)").in("state",["open","review"]).order("created_at").limit(100));
    },
    async create(uid,kind,body){
      const res=await rows().insert({user_id:uid,kind,body}).select(fields).single();
      if(res.error?.code==="23505")return null;
      return check(res);
    },
    async update(id,uid,from,change){
      let query=rows().update({...change,changed_at:new Date().toISOString()}).eq("id",id).eq("state",from);
      if(uid)query=query.eq("user_id",uid);
      return check(await query.select(fields).maybeSingle());
    }
  };
}
export async function support(store,user,input){
  if(user?.desk||!user?.id?.startsWith("tp-")||!uuid(user.id.slice(3)))return denied();
  const uid=user.id.slice(3),admin=user.role==="admin";
  if(input?.type==="list"){
    const mine=await store.mine(uid);
    return answer(admin?{mine,queue:await store.queue()}:{mine});
  }
  if(input?.type==="create"){
    const {kind}=input,body=clean(input.body);
    if(!["help","privacy","delete"].includes(kind)||body===null||(!body&&kind!=="delete")||(kind==="delete"&&input.confirm!==true))return invalid();
    const item=await store.create(uid,kind,body);
    return item?answer({item},201):answer({error:"Hai già una richiesta aperta per questo motivo."},409);
  }
  if(!uuid(input?.id)||!["open","review"].includes(input.from))return invalid();
  const withdraw=input.type==="withdraw";
  if(!withdraw&&!admin)return denied();
  const reply=clean(input.reply||"");
  if(!withdraw&&!(input.type==="review"&&input.from==="open"||input.type==="resolved"&&reply))return invalid();
  const change=withdraw?{state:"withdrawn"}:input.type==="review"?{state:"review"}:{state:"resolved",reply};
  // This is a verified request for human handling. No automatic Auth deletion or booking cancellation.
  const item=await store.update(input.id,withdraw?uid:null,input.from,change);
  return item?answer({item}):answer({error:"Richiesta non disponibile. Aggiorna la pagina."},409);
}
