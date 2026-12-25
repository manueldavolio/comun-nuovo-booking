import {randomBytes,createHash} from "node:crypto";
import {reply,platform} from "./api.mjs";
import {postgresStore} from "./postgres.mjs";
import {importAction} from "./import.mjs";

const staffId="cn-gestore";
const venue="comun-nuovo";
const guestCookie="__Host-cn_player";
const expires=180*86400;
const readOnly=new Set(["list","get","overview","search","games.nearby","alerts.get","share","seriesPreview","importPreview","plan"]);
const sameOrigin=request=>request.headers.get("origin")===new URL(request.url).origin && request.headers.get("sec-fetch-site")!=="cross-site";
function session(response,value){
  response.headers.append("Set-Cookie",guestCookie+"="+value+"; Max-Age="+(value?expires:0)+"; Path=/; Secure; HttpOnly; SameSite=Lax");
  return response;
}
export function exitGuest(request) {
  return sameOrigin(request)?session(reply({ok:true}),""):reply({error:"Origine non ammessa"},403);
}
// The cookie is a random bearer value. Only its one-way digest is ever used
// as an identifier, including in participant lists and the booking ledger.
export function guestIdentity(value){
  if(typeof value!=="string"||!/^[a-f0-9]{64}$/.test(value))return null;
  return {id:"ospite-"+createHash("sha256").update("cn:player:v1:"+value).digest("hex"),name:"",email:""};
}
export async function comunNuovo(request,{staff=false,account=null,authorize,client,production,afterBooking,canMessage=false,clock,store}){
  if(!sameOrigin(request))return reply({error:"Origine non ammessa"},403);
  if(staff&&!await authorize?.(request.cookies.get("admin_auth")?.value))return reply({error:"Accedi come gestore",login:true},401);
  if(!request.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Richiesta non valida"},400);
  const raw=await request.text();
  if(raw.length>160000)return reply({error:"Richiesta troppo grande"},413);
  let input;
  try{input=JSON.parse(raw)}catch{return reply({error:"Dati non validi"},400)}
  const a=input?.action;
  if(!a||typeof a.type!=="string")return reply({error:"Operazione non valida"},400);
  if((input.centerId&&input.centerId!==venue)||a.type.startsWith("net.")||
    ["newCenter","invite","accept","remove","checkout","sendSocial","bgt.hours"].includes(a.type))
    return reply({error:"Servizio non attivo per questo centro"},403);
  if(!production&&!readOnly.has(a.type))return reply({error:"Questa anteprima è in sola lettura."},403);
  const cookie=request.cookies.get(guestCookie)?.value;
  // Verified by the Tap&Play route before dispatch. Never read an identity from the action.
  if(account && (staff || !/^tp-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(account.id) || !account.email))
    return reply({error:"Sessione non valida",login:true},401);
  const newGuest=!staff&&!account&&!guestIdentity(cookie);
  if(newGuest&&a.type!=="list")return reply({error:"Ricarica la pagina e consenti i cookie per prenotare."},401);
  const token=newGuest?randomBytes(32).toString("hex"):cookie;
  const auth=staff?{id:staffId,name:"Gestore Comun Nuovo",email:""}:account||guestIdentity(token);
  if(account){
    if(["importPreview","importApply"].includes(a.type))return reply({error:"Operazione riservata al gestore"},403);
    a.asPlayer=true;
    if(a.type==="book")a.customerEmail=account.email;
  }
  const email=typeof a.customerEmail==="string"?a.customerEmail.toLowerCase().trim():"";
  if(!staff&&a.type==="book"&&(!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)||email.length>254))
    return reply({error:"Inserisci un indirizzo email valido per la conferma."},400);
  const base=store||postgresStore(client);
  const scoped={
    ...base,
    all:async()=>(await base.all()).filter(c=>c.id===venue),
    load:id=>id===venue||id==="ca-alerts-"+auth.id?base.load(id):null,
    init:async items=>{
      if(!production||items.length!==1||items[0].id!=="ca-alerts-"+auth.id)throw Error("Operazione non consentita");
      await base.init(items);
    },
    save:async (c,revision)=>{
      if(!production)return true;
      if(c.id!==venue&&c.id!=="ca-alerts-"+auth.id)throw Error("Operazione non consentita");
      return base.save(c,revision);
    }
  };
  const proxy=new Request(request.url,{method:"POST",headers:{"Content-Type":"application/json"},body:account?JSON.stringify(input):raw});
  let confirmed;
  const response=await platform(proxy,scoped,auth,{
    clock,privateOffice:true,importer:importAction,canMessage:()=>canMessage,
    onBooking:(c,id)=>{
      const b=c.bookings.find(item=>item.id===id);
      if(!staff)b.customerEmail=email;
      confirmed={...b,fieldName:c.resources.find(r=>r.id===b.resourceId).name};
    }
  });
  // Notification failures cannot roll back a reservation or cause a second charge.
  if(production&&response.ok&&confirmed&&afterBooking) {
    try{await afterBooking(confirmed)}catch{console.error("Conferma da verificare",confirmed.id)}
  }
  return newGuest?session(response,token):response;
}
