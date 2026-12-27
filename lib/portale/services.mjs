import {assigned,managesOperators,published,venueId} from "./venues.mjs";
import {reply} from "../centri/api.mjs";
import {courseAction,courseView} from "./courses.mjs";
import {visitAction,visitView} from "./visits.mjs";
import {revealEntrance} from "./entrance.mjs";
import {passAction,passView} from "./passes.mjs";
import {saveCosts,profitView} from "./profit.mjs";

const deny=()=>reply({error:"Centro o servizio non disponibile."},403);
const conflict=()=>reply({error:"L’agenda è cambiata. Aggiorna i dati prima di riprovare."},409);
const operations={
  "course.coach":"Profilo istruttore salvato","course.archive":"Disponibilità istruttore aggiornata",
  "course.create":"Lezioni inserite in agenda","course.pay":"Quota lezione incassata",
  "course.join":"Iscrizione confermata","course.leave":"Iscrizione annullata","course.cancel":"Lezione annullata",
  "visit.check":"Ingresso confermato","visit.issue":"Codice pronto","visit.rate":"Recensione registrata",
  "pass.issue":"Buono emesso","pass.claim":"Buono associato","pass.rotate":"Codice aggiornato",
  "pass.use":"Buono utilizzato","pass.counter":"Buono utilizzato","profit.save":"Costi del campo salvati"
};

export async function serviceRequest(store,account,input,ctx){
  const {centerId,action:a,revision,month}=input;
  const office=input.office===true;
  if(!account?.id||!account.email||account.desk&&!office||!a||typeof a.type!=="string")return deny();
  const visible=c=>office?!!assigned(c,account):published(c);
  if(a.type==="services.list"){
    const centers=(await store.all()).filter(visible).map(c=>({id:c.id,name:c.name,city:c.city}));
    return reply({centers});
  }
  if(!venueId(centerId))return deny();
  const row=await store.load(centerId), c=row?.data;
  if(!visible(c)||c.id!==centerId)return deny();
  const manager=office&&!input.counter&&managesOperators(assigned(c,account));
  const u={id:account.id,email:account.email,name:account.name,manager,staff:office,desk:office&&!manager};
  if(a.type==="entrance.reveal"){
    if(office||account.desk||input.counter)return deny();
    const result=revealEntrance(c,account.id,a.bookingId,ctx);
    return result?reply(result):deny();
  }
  const save=a.type!=="services.view";
  let result;
  if(save){
    if(!Object.hasOwn(operations,a.type))return deny();
    if(u.desk&&!["visit.check","pass.counter"].includes(a.type))return deny();
    if(!published(c)&&!(manager&&/^(profit|course)\./.test(a.type)))return deny();
    // A QR is normally issued on a different device after the desk has loaded.
    // Revalidate the single-use token against the fresh row, then save with its revision.
    if(a.type!=="visit.check"&&row.revision!==revision)return conflict();
    if(a.type==="profit.save"&&a.month!==month)return deny();
    const fn={course:courseAction,pass:passAction,visit:visitAction,profit:saveCosts}[a.type.split(".")[0]];
    try{result=fn(c,u,a,ctx)}catch(e){
      return reply({error:e.name==="Error"?e.message:"Verifica i dati prima di riprovare."},400);
    }
    if(!a.type.startsWith("pass.")&&!["visit.issue","visit.rate"].includes(a.type)){
      c.audit.unshift({id:ctx.id(),actor:u.name||"Utente",actorId:u.id,at:ctx.now,
        action:operations[a.type],detail:a.type==="profit.save"?a.month+" · "+c.resources.find(r=>r.id===a.field).name:""});
    }
  }
  const fields=c.resources.filter(r=>manager||r.public!==false&&r.active)
    .map(({id,name,sports,active,public:listed})=>({id,name,sports,active,public:listed!==false}));
  const data={id:c.id,name:c.name,manager,staff:u.staff,desk:u.desk,today:ctx.today,fields,
    revision:row.revision+Number(save),listed:published(c),
    courses:u.desk?null:courseView(c,u,ctx),passes:passView(c,u,ctx),
    visits:visitView(c,u,ctx),profit:profitView(c,u,ctx,month)};
  if(save&&!(await store.save(c,row.revision)))return conflict();
  return reply({data,notice:save?result?.notice||operations[a.type]:""});
}
