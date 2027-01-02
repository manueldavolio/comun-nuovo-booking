// The contract describes demo availability only. It never contains a command,
// an address, an installation identifier or a copy of the source report.
export const methods={unknown:"Da verificare",api:"API del fornitore",import:"Importazione di orari",none:"Nessun collegamento"};
export const options={unknown:"Da verificare",yes:"Sì",no:"No"};
export const serviceNames={lighting:"Luci",heating:"Riscaldamento",access:"Accessi"};
export const servicesFor=indoor=>Object.keys(serviceNames).filter(k=>indoor===true||k!=="heating");
const pick=(map,k)=>typeof k==="string"&&Object.hasOwn(map,k)?k:"unknown";

export function safeLabel(raw){
  if(typeof raw!=="string"||raw.length>48)return "";
  const s=raw.trim().normalize("NFC").replace(/ +/g," ");
  if(!/^[\p{L}\d][\p{L}\d '&’().-]*$/u.test(s)||!/[\p{L}]/u.test(s))return "";
  if(/\b(?:token|secret|pin|password|chiave|bearer|auth|api[ -]?key|pwd|www)\b|\d{4,}|[\w-]{25,}|[a-z0-9]\.[a-z]{2,}\b/i.test(s))return "";
  return s;
}

export function cleanSite(s){
  return {vendor:safeLabel(s?.vendor),software:safeLabel(s?.software),method:pick(methods,s?.method)};
}
export function cleanMapping(mapping,indoor){
  return Object.fromEntries(servicesFor(indoor).map(key=>{
    const row=mapping?.[key],scheduling=pick(options,row?.scheduling);
    return [key,{zone:safeLabel(row?.zone),scheduling,feedback:pick(options,row?.feedback)}];
  }));
}

export function setupKeys(uid,scope,field){
  const key="tp:impianti:demo:v1:"+JSON.stringify([uid,scope]);
  return {site:key,court:key+":"+JSON.stringify([field.number,field.name,field.indoor])};
}

const validTime=t=>typeof t==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
const validDay=d=>typeof d==="string"&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function examplePlan(report,field,site,mapping){
  if(report?.practice!==true||report.simulation!==true||report.timezone!=="Europe/Rome"||!validDay(report.date))return null;
  // Always re-read the unmodified schedule, even if a scenario is being previewed.
  const source=report.fields?.find(f=>f.number===field?.number&&f.name===field?.name);
  if(!source||typeof source.indoor!=="boolean"||!Array.isArray(source.windows))return null;
  const services=cleanMapping(mapping,source.indoor);
  for(const [name,item] of Object.entries(services)){
    item.intervals=[];
    if(report.closed)continue;
    for(const w of source.windows){
      if(w?.service!==name)continue;
      if(!validTime(w.start)||!(validTime(w.end)||w.end==="24:00")||w.end<=w.start)return null;
      item.intervals.push({start:w.start,end:w.end});
    }
  }
  return {format:"tapplay.facilities.example",version:1,source:"demo_daily_plan",simulation:true,actuationEnabled:false,
    date:report.date,timezone:"Europe/Rome",indoor:source.indoor,closed:report.closed===true,
    integration:cleanSite(site),services};
}

export const questions=[
  "Quali sistemi ricevono oggi gli orari delle prenotazioni?",
  "Come si aggiornano gli orari in caso di disdetta o proroga?",
  "Quali zone sono condivise tra più campi?",
  "Si può verificare lo stato effettivo di ogni dispositivo?",
  "Che cosa succede senza rete e chi può intervenire sul posto?",
  "Sono disponibili documentazione, costi e ambiente di prova?"
];

export function meetingNote(plan,venue,field){
  const {vendor,software,method}=plan.integration;
  return ["Tap&Play  /  Scheda tecnica privata",safeLabel(venue)||"Sede demo",safeLabel(field)||"Campo demo",
    "Piano del "+plan.date.split("-").reverse().join("/")+" · Ora di Roma",
    "Simulazione della giornata di base. Scenari esclusi. Nessun dispositivo collegato.","",
    "Sistema della sede","Fornitore · "+(vendor||"Da verificare"),"Software · "+(software||"Da verificare"),
    "Collegamento · "+methods[method],"","Verifiche per il campo",
    ...Object.entries(plan.services).flatMap(([k,row])=>[
      serviceNames[k]+" · "+(row.zone||"Zona da identificare"),
      "  Programmazione esterna · "+options[row.scheduling]+"    Stato leggibile · "+options[row.feedback],
      "  "+(plan.closed?"Centro chiuso":row.intervals.map(w=>w.start+"–"+w.end).join(", ")||"Nessuna fascia prevista"),""]),
    "Da chiedere al fornitore",...questions.map((q,i)=>(i+1)+". "+q),""].join("\r\n");
}
