import {gamesView,gameAction,syncGames} from "./games.mjs";
import {configure} from "./onboard.mjs";
import {foodView,foodAction} from "./food.mjs";
import {studioView,studioAction} from "./studio.mjs";
import {financeView,financeAction} from "./finance.mjs";
import {bookAction,bookView,privateNoticeIds,publicField} from "./book.mjs";
import {teamAction,teamView,seedTeam} from "./team.mjs";
import {plan,applyPlan} from "./plan.mjs";
import {normalizeSchedule,normalizeFieldWeek,scheduled} from "../../public/centri/schedule.mjs";
import {paymentPlace,paymentLabel,validPaymentPlace,paymentRules,validPaymentRules,paymentSummary} from "../../public/centri/payment-place.mjs";
import {hoursLabel} from "../../public/centri/cancellation.mjs";
export const roleNames={player:"Giocatore",owner:"Titolare",manager:"Responsabile",staff:"Staff"};
export function context(date=new Date()){
  const rome=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(date);
  return {today:rome.slice(0,10),time:rome.slice(-5),now:date.toISOString(),id:()=>crypto.randomUUID()};
}
function need(test,message="Operazione non autorizzata"){if(!test)throw new Error(message)}
function clean(x,max=70){
  need(typeof x==="string"&&x.trim()&&x.length<=max&&!/[\x00-\x1f]/.test(x),"Controlla i dati inseriti");
  return x.trim();
}
function cents(x){need(Number.isInteger(x)&&x>=0&&x<=1000000,"Prezzo non valido");return x}
const roles=["staff","manager","owner"];
export function actor(c,auth,asPlayer=false){
  const m=auth?.id&&c.members.find(m=>m.id===auth.id);
  return {id:auth?.id||"",name:m?.name||auth?.name||"",email:auth?.email||"",role:!asPlayer&&m?m.role:"player"};
}
function resource(id,name,rates,indoor=true){
  return {id,name,rates,sports:Object.keys(rates),active:true,indoor};
}
export function center(auth,data,ctx){
  need(auth.id);
  const c={id:ctx.id(),name:clean(data.name),city:clean(data.city),address:clean(data.address||data.city,140),
    logo:"",color:"#0962ea",createdAt:ctx.now,listed:false,invites:[],
    members:[{...auth,role:"owner"}],resources:[],settings:{heating:0,video:0,referee:0,pizza:0,drink:0,reward:0,discounts:[]},
    bookings:[],series:[],waitlist:[],notifications:[],payments:[],closings:[],audit:[],points:{},
    teams:[],matches:[],profiles:[],challenges:[],checkouts:[],receipts:[]};
  if(data.portal)configure(c,data,ctx,editSettings);
  const schedule=data.schedule===undefined?data.portal?.schedule:data.schedule;
  if(schedule!==undefined)c.schedule=normalizeSchedule(schedule);
  return c;
}
export function demoCenters(auth,ctx) {
  const days=n=>new Date(Date.parse(ctx.today)+n*86400000).toISOString().slice(0,10);
  return [false,true].map(second=>{
    const c=center(auth,second?{name:"Parco Nord",city:"Bergamo",address:"Centro dimostrativo"}:
      {name:"Comun Nuovo",city:"Comun Nuovo",address:"Via Azzurri 2006"},ctx);
    c.id=(second?"nord-":"comun-")+auth.id;
    c.demo=true;
    c.resources=second?[resource("A","Campo 1",{Calcetto:5000},false),resource("B","Campo 2",{Tennis:2200,Padel:3800})]:
      [resource("pal","Palazzetto",{Calcetto:6000,Pallavolo:6000}),resource("ten","Tendone",{Calcetto:5500,Tennis:2000}),resource("sal","Saletta",{Pilates:3000,Pickleball:3000}),resource("eve","Eventi",{Evento:5000})];
    c.settings={heating:500,video:3000,referee:2500,pizza:800,drink:300,reward:500,discounts:[{resourceId:c.resources[0].id,hours:3,price:4000,start:"09:00",end:"23:00"}]};
    c.points[auth.id]=second?1:10;
    const u=actor(c,auth);
    for(const n of [-1,0,1,2,7]){
      for (const [i,start,end,name,paid] of [[0,"17:00","18:00","Scuola calcio",true],[1,"18:00","19:00","Tennis",false],[0,"20:00","21:00","Futsal",false],[1,"21:00","22:00","Tennis",true],[2,"19:00","20:00","Manutenzione",false],[3,"20:00","22:00","Festa",true]]) {
        const r=c.resources[i];if(!r||second&&i===0&&start==="17:00")continue;
        const date=days(n),past={...ctx,today:date,time:"08:00",now:date+"T06:00:00.000Z"};
        const b=bookAction(c,u,{type:i===2?"block":"book",name,date,start,end,resourceId:r.id,note:i===2?name:"",sport:i===1?"Tennis":r.sports[0],userId:i===0&&n===1&&start==="20:00"?auth.id:undefined},past);
        if(paid)bookAction(c,u,{type:"pay",id:b.id,amount:b.total,method:"card"},past);
      }
    }
    c.notifications=[];
    seedTeam(c,u,ctx.today);
    return c;
  });
}
function checkedPaymentPlace(value){
  need(validPaymentPlace(value),"Seleziona un punto di pagamento valido");
  return value;
}
function editSettings(c,a,ctx){
  need(Array.isArray(a.resources)&&a.resources.length<=80&&a.settings,"Configurazione non valida");
  const ids=new Set();
  const resources=a.resources.map(r=>{
    const id=clean(r.id);
    need(/^[A-Za-z0-9_-]+$/.test(id)&&!ids.has(id),"Identificativo campo non valido");ids.add(id);
    need(Array.isArray(r.sports)&&r.sports.length&&r.sports.length<=30,"Scegli uno sport");
    const rates=Object.fromEntries(r.sports.map(s=>[clean(s,35),cents(r.rates[s])]));
    const previous=c.resources.find(row=>row.id===id);
    const weekly=normalizeFieldWeek(r.weekly===undefined?previous?.weekly:r.weekly,Object.keys(rates));
    return {...resource(id,clean(r.name),rates,!!r.indoor),active:r.active!==false,...(weekly?{weekly}:{}),
      ...(previous?.public===false||r.public===false?{public:false}:{})};
  });
  need(c.resources.every(r=>ids.has(r.id)),"Disattiva i campi per conservarne lo storico");
  const s=a.settings;
  const settings=Object.fromEntries(["heating","video","referee","pizza","drink","reward"].map(k=>[k,cents(s[k])]));
  // I moduli precedenti e l’agenda possono salvare solo il listino.
  if(s.paymentPlace!==undefined)settings.paymentPlace=checkedPaymentPlace(s.paymentPlace);
  else if(validPaymentPlace(c.settings.paymentPlace))settings.paymentPlace=c.settings.paymentPlace;
  if(validPaymentRules(c.settings.paymentRules))settings.paymentRules=paymentRules(c);
  need(Array.isArray(s.discounts)&&s.discounts.length<=100,"Verifica gli sconti");
  // L’agenda salva l’intero listino. Solo una regola invariata dello stesso
  // centro conserva la provenienza Club e la data già registrate sul server.
  const clubRules=(c.settings.discounts||[]).filter(r=>r.clubRule===true),kept=new Set();
  settings.discounts=s.discounts.map(d=>{
    need(ids.has(d.resourceId)&&Number.isFinite(d.hours)&&d.hours>0&&d.hours<=8760&&[d.start,d.end].every(t=>typeof t==="string"&&(t==="24:00"||/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(t)))&&d.start<d.end,"Verifica lo sconto");
    const discount={resourceId:d.resourceId,hours:d.hours,price:cents(d.price),start:d.start,end:d.end};
    const saved=clubRules.find(r=>r.resourceId===d.resourceId&&r.start===d.start&&r.end===d.end&&r.hours===d.hours&&r.price===d.price);
    if(saved){
      need(!kept.has(saved),"Regola già presente nell’Assistente.");
      kept.add(saved);
      discount.clubRule=true;
      if(saved.clubCreatedAt)discount.clubCreatedAt=saved.clubCreatedAt;
    }
    return discount;
  });
  if(ctx){
    const changed=new Set(resources.filter(r=>JSON.stringify(r.weekly)!==JSON.stringify(c.resources.find(x=>x.id===r.id)?.weekly)).map(r=>r.id));
    if(changed.size){
      const updated={...c,resources};
      const collision=[...c.bookings.filter(b=>b.status!=="cancelled"&&!b.paused),
        ...(c.studio||[]).filter(i=>i.status==="live"),...(c.waitlist||[]).filter(w=>w.status==="offered"&&w.expiresAt>ctx.now)]
        .find(b=>changed.has(b.resourceId)&&b.date+b.end>ctx.today+ctx.time&&
          scheduled(c,b.date,b.start,b.end,b.resourceId)&&!scheduled(updated,b.date,b.start,b.end,b.resourceId));
      if(collision)throw Error("Impegno già presente il "+collision.date.split("-").reverse().join("/")+" alle "+collision.start+". Spostalo o mantieni aperta la fascia.");
    }
  }
  Object.assign(c,{resources,settings});
}
export function card(c,auth){
  const me=actor(c,auth);
  return {id:c.id,name:c.name,city:c.city,address:c.address,role:me.role,color:c.color,logo:c.logo,
    invited:!!auth.email&&c.invites.some(m=>m.email===auth.email.toLowerCase()),sports:[...new Set(c.resources.filter(r=>r.active&&r.public!==false).flatMap(r=>r.sports))]};
}
export function view(c,u,ctx){
  // Le autorizzazioni effettive provengono dal centro, anche dopo una revoca.
  if(roles.includes(u.role))u=actor(c,u);
  const staff=roles.includes(u.role);
  const resources=staff?c.resources:c.resources.filter(r=>r.public!==false).map(({id,name,active,indoor,sports,rates,weekly})=>
    ({id,name,active,indoor,sports,...(weekly?{weekly:normalizeFieldWeek(weekly,sports)}:{}),rates:Object.fromEntries(sports.map(s=>[s,rates[s]]))}));
  const {heating,video,referee,pizza,drink,reward}=c.settings;
  const settings=staff?c.settings:{heating,video,referee,pizza,drink,reward,paymentPlace:paymentPlace(c),paymentRules:paymentRules(c),
    discounts:(c.settings.discounts||[]).filter(d=>publicField(c,d.resourceId))
      .map(({resourceId,hours,price,start,end})=>({resourceId,hours,price,start,end}))};
  const hidden=staff?null:privateNoticeIds(c);
  return {id:c.id,name:c.name,city:c.city,address:c.address,logo:c.logo,color:c.color,listed:c.listed,
    resources,settings,schedule:normalizeSchedule(c.schedule),...(Array.isArray(c.publicMinutes)?{publicMinutes:c.publicMinutes}:{}),
    ...bookView(c,u,ctx),...teamView(c,u,ctx),...gamesView(c,u,ctx),
    partners:c.partners||[],socials:c.socials||{},...foodView(c,u,ctx),...studioView(c,u,ctx),...financeView(c,u,ctx),
    invites:u.role==="owner"?c.invites:[],members:u.role==="owner"?c.members:[],audit:staff?c.audit:[],
    notifications:c.notifications.filter(n=>!!u.id&&(n.userId==="staff"?staff:n.userId===u.id)&&!hidden?.has(n.bookingId)).slice(-100)
      .map(({id,at,text,kind,bookingId})=>({id,at,text,kind,bookingId}))};
}
const descriptions={extend30:"Prolungamento di 30 minuti",refund:"Rimborso registrato",practicePay:"Pagamento online simulato",paymentPlace:"Punto di pagamento",schedule:"Orari settimanali","closure.add":"Chiusura del centro","closure.remove":"Revoca chiusura",book:"Prenotazione",block:"Blocco",pay:"Pagamento",cancel:"Disdetta",restore:"Ripristino",move:"Spostamento",close:"Chiusura cassa",settings:"Tariffe e campi",branding:"Profilo centro",series:"Serie",approveSeries:"Conferma serie",pauseSeries:"Pausa serie",renewSeries:"Rinnovo serie",resumeSeries:"Ripresa serie",invite:"Invito",remove:"Revoca",accept:"Accesso staff",applyPlan:"Piano confermato",wait:"Lista d’attesa",leaveWait:"Uscita dalla lista"};
export function execute(c,auth,a,ctx){
  const u=actor(c,auth,a.asPlayer===true);
  need(!!u.id,"Accedi per continuare");
  need(typeof a.type==="string"&&a.type.length<=55&&a.type!=="tick");
  if(a.type.startsWith("food."))return foodAction(c,u,a,ctx);
  if(a.type.startsWith("studio."))return studioAction(c,u,a,ctx);
  if(a.type.startsWith("finance."))return financeAction(c,u,a,ctx);
  if(a.type==="partner.save"||a.type==="partner.remove"){
    need(u.role==="owner");
    const list=c.partners??=[];
    const existing=list.find(p=>p.id===a.id);
    need(!a.id||existing,"Partner non trovato");
    if(a.type==="partner.remove"){
      need(existing,"Seleziona un partner");
      c.partners=list.filter(p=>p!==existing);return {};
    }
    const url=new URL(clean(a.url,400));
    need(url.protocol==="https:"&&!url.username&&!url.password,"Inserisci un indirizzo HTTPS valido");
    const row={id:existing?.id||ctx.id(),name:clean(a.name,60),description:clean(a.description,250),url:url.href};
    if(existing)Object.assign(existing,row);
    else{need(list.length<30,"Massimo 30 partner del centro");list.push(row)}
    return {id:row.id};
  }
  if(a.type==="social"){
    need(u.role==="owner");
    const socials={};
    for(const [key,base] of [["instagram","https://www.instagram.com/"],["facebook","https://www.facebook.com/"]]){
      const alias=(a[key]||"").trim().replace(/^@/,"");
      if(!alias)continue;
      need(/^[A-Za-z0-9][A-Za-z0-9._-]{0,69}$/.test(alias),"Usa il nome del profilo, senza il link completo");
      socials[key]=base+alias;
    }
    c.socials=socials;
    return {};
  }
  const before=c.bookings.find(b=>b.id===a.id);
  const old=before?[before.name,before.date,before.start,before.end,c.resources.find(r=>r.id===before.resourceId)?.name].join(" "):"";
  let result={};
  if(a.type==="settings"){need(["owner","manager"].includes(u.role));editSettings(c,a,ctx)}
  else if(a.type==="paymentPlace"){
    need(["owner","manager"].includes(u.role));
    const place=checkedPaymentPlace(a.paymentPlace);
    if(a.paymentRules!==undefined){
      need(validPaymentRules(a.paymentRules),"Scegli contanti o carta e una caparra da 0 a 10.000 €.");
      c.settings.paymentRules=paymentRules({paymentRules:a.paymentRules});
    }
    c.settings.paymentPlace=place;
  }else if(a.type==="branding"){
    need(u.role==="owner");
    need(/^#[0-9a-f]{6}$/i.test(a.color),"Colore non valido");
    const logo=a.logo?clean(a.logo,500):"";
    need(!logo||/^https:\/\/[a-z0-9.-]+\/[^\s"'<>\\]*$/i.test(logo),"Usa un URL immagine HTTPS");
    Object.assign(c,{name:clean(a.name),address:clean(a.address,140),city:clean(a.city),color:a.color,logo,listed:!!a.listed});
  } else if(a.type==="invite"){
    need(u.role==="owner");
    const email=clean(a.email,200).toLowerCase();
    need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&["staff","manager"].includes(a.role)&&!c.members.some(m=>m.email.toLowerCase()===email),"Indirizzo già assegnato o non valido");
    c.invites=c.invites.filter(m=>m.email!==email);
    c.invites.push({id:ctx.id(),email,role:a.role});
  }else if(a.type==="accept"){
    const invite=c.invites.find(i=>i.email===auth.email.toLowerCase());
    need(invite&&u.role==="player"&&!c.members.some(m=>m.id===auth.id));
    c.members.push({...auth,role:invite.role});c.invites=c.invites.filter(i=>i!==invite);
  }else if(a.type==="remove"){
    need(u.role==="owner"&&a.id&&a.id!==u.id&&!c.members.some(m=>m.id===a.id&&m.role==="owner"));
    c.members=c.members.filter(m=>m.id!==a.id);c.invites=c.invites.filter(i=>i.id!==a.id);
  }else if(a.type==="plan"||a.type==="applyPlan"){
    need(roles.includes(u.role));
    if(a.type==="plan")return plan(c,u,a,ctx);
    result=applyPlan(c,u,a,ctx);
  }else if(a.type.startsWith("game.")){
    syncGames(c,ctx);
    return gameAction(c,u,a,ctx);
  }else if(a.type.startsWith("team.")){
    result=teamAction(c,u,a,ctx);
  }else {
    need(["extend30","schedule","closure.add","closure.remove","cancellationPolicy","noShow","book","block","move","cancel","restore","pay","payBatch","refund","practicePay","close","share","series","seriesPreview","approveSeries","rejectSeries","renewSeries","pauseSeries","resumeSeries","wait","leaveWait"].includes(a.type));
    if(["book","series","seriesPreview"].includes(a.type)&&a.asPlayer===true){
      need(c.resources.find(r=>r.id===a.resourceId)?.active,"Campo non attivo");
    }
    if(["pay","payBatch"].includes(a.type)){
      need(["cash","card"].includes(a.method)&&paymentRules(c)[a.method],"Metodo di pagamento non accettato in questo centro.");
    }
    result=bookAction(c,u,a,ctx);
  }
  if(!["share","seriesPreview"].includes(a.type)){
    syncGames(c,ctx);
    const b=c.bookings.find(b=>b.id===(result?.id||a.id))||before;
    const detail=[old,b?[b.name,b.date,b.start,b.end,c.resources.find(r=>r.id===b.resourceId)?.name].join(" "):null].filter((v,i,L)=>v&&L.indexOf(v)===i).join(" → ");
    const action=a.type==="cancellationPolicy"?"Preavviso di disdetta"
      :a.type==="noShow"?(a.absent?"Assenza registrata":"Assenza rimossa")
      :a.type==="cancel"&&b?.customerCancellation?(b.lateCancellation?"Disdetta tardiva":"Disdetta del cliente")
      :descriptions[a.type]||a.type;
    c.audit.unshift({id:ctx.id(),actor:u.name||"Cliente",at:ctx.now,action,
      detail:a.type==="paymentPlace"?paymentLabel(c)+(a.paymentRules?" · "+paymentSummary(c):"")
        :a.type==="cancellationPolicy"?hoursLabel(result.hours)
        :a.type.startsWith("closure.")?[result.from,result.until,result.reason].join(" · ")
        :detail||String(a.name||a.email||a.answer||"").slice(0,200)});
    if (a.type==="book"&&b&&(b.extras.video||b.extras.referee))
      c.notifications.push({id:ctx.id(),userId:"staff",at:ctx.now,bookingId:b.id,kind:"bgt",text:`Servizi richiesti · ${b.date} ${b.start} · ${b.extras.video?"Riprese ":""}${b.extras.referee?"Arbitro":""}`});
  }
  return result??{};
}

