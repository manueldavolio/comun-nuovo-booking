import {planning} from "./ops-planning.mjs";
import {reply} from "../centri/api.mjs";
import {assigned,managesOperators,practiceId,status,venueId} from "./venues.mjs";
import {sameNetwork} from "./ops-network.mjs";
import {season} from "./ops-season.mjs";
import {fields} from "./ops-fields.mjs";
import {networkPass} from "./ops-pass.mjs";
import {maintenance} from "./ops-maintenance.mjs";
import {rain} from "./ops-rain.mjs";
import {demand} from "./ops-demand.mjs";
import {bgt} from "./ops-bgt.mjs";

const modules={planning,season,staff:season,town:season,fields,pass:networkPass,maintenance,rain,demand,bgt};
const titles={planning:"Importazione planning",season:"Stagione",staff:"Turni",town:"Convenzioni",fields:"Spazi",pass:"Carnet",maintenance:"Manutenzione",rain:"Piano pioggia",demand:"Richieste",bgt:"Calendario BGT"};
const denied=()=>reply({error:"Sezione riservata alla direzione della sede."},403);
const stale="L’agenda è cambiata. Aggiorna i dati e controlla di nuovo prima di confermare.";
export async function operations(store,account,input,clock,practice=false){
  const {id,date,module,op}=input;
  if(!account?.id||account.desk||!venueId(id)||practiceId(id)!==practice||practice&&account.role!=="admin"||
    typeof module!=="string"||!Object.hasOwn(modules,module)||typeof op!=="string"||!/^\w{1,40}$/.test(op))return denied();
  if(typeof date!=="string"||!/^20\d\d-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date||Math.abs(Date.parse(date)-Date.parse(clock.today))>366*86400000)
    return reply({error:"Scegli una data entro un anno da oggi."},400);
  const allow=x=>!!x&&venueId(x.id)&&practiceId(x.id)===practice&&status(x)===(practice?"practice":"approved")&&managesOperators(assigned(x,account));
  const main=await store.load(id),c=main?.data;
  if(c?.id!==id||!allow(c)||!sameNetwork(c,c,practice))return denied();
  const rows=[main];
  if(["rain","season","pass","staff","maintenance","demand"].includes(module)){
    for(const entry of await store.all()){
      if(rows.some(r=>r.data.id===entry.id)||!allow(entry)||!sameNetwork(c,entry,practice))continue;
      const row=await store.load(entry.id);
      if(row?.data?.id===entry.id&&allow(row.data)&&sameNetwork(c,row.data,practice))rows.push(row);
    }
  }
  const revisions=Object.fromEntries(rows.map(row=>[row.data.id,row.revision]));
  let saved=false;
  async function save(...changed){
    const unique=[...new Map(changed.map(v=>[v.id,v])).values()];
    if(saved||op==="load"||op.startsWith("preview")||!unique.length||unique.length>2||
      unique.some(x=>!Object.hasOwn(revisions,x.id)||!allow(x)||!sameNetwork(c,x,practice)))throw Error("Operazione non consentita.");
    if(rows.some(row=>input.revisions?.[row.data.id]!==row.revision)||Object.keys(input.revisions||{}).length!==rows.length)throw Error(stale);
    for(const x of unique){
      (x.audit??=[]).unshift({id:clock.id(),at:clock.now,actor:account.name||"Direzione",actorId:account.id,
        action:titles[module],detail:op+" · "+date});
      x.audit=x.audit.slice(0,1000);
    }
    const [a,b]=unique;
    try{
      if(b)saved=await store.savePair(a,revisions[a.id],b,revisions[b.id]);
      else if(rows.length>1&&store.saveGuarded&&["pass","staff","maintenance","season"].includes(module))
        saved=await store.saveGuarded(a,revisions);
      else saved=await store.save(a,revisions[a.id]);
    }catch{throw Error("Archivio temporaneamente non disponibile. Ricarica per verificare lo stato.")}
    if(!saved)throw Error(stale);
    for(const x of unique)revisions[x.id]++;
  }
  try{
    const result=await modules[module]({rows,c,input,account,clock,practice,save});
    return reply({...result,revisions,saved});
  }catch(error){
    const message=error.constructor===Error?error.message:"Operazione non disponibile. Controlla i dati e riprova.";
    return reply({error:message},message===stale?409:400);
  }
}
