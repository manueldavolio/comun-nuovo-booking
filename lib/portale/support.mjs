const answer=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const denied=()=>answer({error:"Operazione non consentita."},403);
const invalid=()=>answer({error:"Controlla i dati della richiesta."},400);
const uuid=value=>typeof value==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const clean=s=>typeof s==="string"&&s.length<=1000&&!/[\x00-\x08\x0b-\x1f]/.test(s.replaceAll("\r",""))?s.trim():null;
const fields="id,kind,body,state,created_at,changed_at,reply";
export function requests(db){
  const rows=()=>db.from("tp_support_requests");
  const cases=()=>db.from("tp_erasure_cases");
  const evidence="request_id,opened_at,prepared_at,finished_at,outcome";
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
    async evidence(){
      // The database clears subject_id only when Auth deletes this identity or the case closes.
      const [toConfirm,closed]=await Promise.all([
        cases().select(evidence).is("subject_id",null).is("finished_at",null).order("prepared_at").limit(100),
        cases().select(evidence).not("finished_at","is",null).order("finished_at",{ascending:false}).limit(25)
      ]);
      return {toConfirm:check(toConfirm),closed:check(closed)};
    },
    async confirm(id,outcome){
      return check(await cases().update({outcome,finished_at:new Date().toISOString()})
        .eq("request_id",id).is("subject_id",null).is("finished_at",null).select(evidence).maybeSingle());
    },
    async create(uid,kind,body){
      const res=await rows().insert({user_id:uid,kind,body}).select(fields).single();
      if(res.error?.code==="23505")return null;
      return check(res);
    },
    async update(id,uid,from,change,scope,actor){
      let query=rows().update({...change,changed_at:new Date().toISOString()}).eq("id",id).eq("state",from);
      if(uid)query=query.eq("user_id",uid);
      if(scope==="delete")query=query.eq("kind","delete").neq("user_id",actor);
      if(scope==="other")query=query.neq("kind","delete");
      return check(await query.select(fields).maybeSingle());
    }
  };
}
export async function support(store,user,input){
  if(user?.desk||!user?.id?.startsWith("tp-")||!uuid(user.id.slice(3)))return denied();
  const uid=user.id.slice(3),admin=user.role==="admin";
  if(input?.type==="list"){
    const mine=await store.mine(uid);
    if(!admin)return answer({mine});
    const [queue,evidence]=await Promise.all([store.queue(),store.evidence?.()]);
    return answer({mine,queue,evidence});
  }
  if(input?.type==="create"){
    const {kind}=input,body=clean(input.body);
    if(!["help","privacy","delete"].includes(kind)||body===null||(!body&&kind!=="delete")||(kind==="delete"&&input.confirm!==true))return invalid();
    const item=await store.create(uid,kind,body);
    return item?answer({item},201):answer({error:"Hai già una richiesta aperta per questo motivo."},409);
  }
  if(!uuid(input?.id))return invalid();
  const stale=()=>answer({error:"Pratica non disponibile, già aggiornata o non autorizzata. Aggiorna la pagina."},409);
  if(input.type==="confirmErasure"){
    if(!admin)return denied();
    if(input.checked!==true||input.notified!==true||!["erased","restricted"].includes(input.outcome))return invalid();
    const item=await store.confirm(input.id,input.outcome);
    return item?answer({item}):stale();
  }
  if(!["open","review"].includes(input.from))return invalid();
  const withdraw=input.type==="withdraw";
  if(!withdraw&&!admin)return denied();
  const reply=clean(input.reply||"");
  // No automatic removal of the identity, customer records or reservations.
  // Distinct server-side transitions prevent a general support reply from closing erasure work.
  if(["prepare","refuse"].includes(input.type)){
    const prepare=input.type==="prepare";
    if(!reply||input.checked!==true||prepare&&(input.from!=="open"||input.notified!==true))return invalid();
    const item=await store.update(input.id,null,input.from,{state:prepare?"review":"resolved",reply},"delete",uid);
    return item?answer({item}):stale();
  }
  if(!withdraw&&!(input.type==="review"&&input.from==="open"||input.type==="resolved"&&reply))return invalid();
  const change=withdraw?{state:"withdrawn"}:input.type==="review"?{state:"review"}:{state:"resolved",reply};
  // This is a verified request for human handling. No automatic Auth deletion or booking cancellation.
  const item=await store.update(input.id,withdraw?uid:null,input.from,change,withdraw?"own":"other",uid);
  return item?answer({item}):answer({error:"Richiesta non disponibile. Aggiorna la pagina."},409);
}
