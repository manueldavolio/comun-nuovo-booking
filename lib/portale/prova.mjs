import {seedFood} from "../centri/food.mjs";
import { platform } from "../centri/api.mjs";
import { context } from "../centri/hub.mjs";
import { readCatalog } from "./catalog.mjs";

// Il collaudo vive solo nella sessione della scheda. Nessun client del database.
const key = "tp:prova:1";
const roles = {
  gestore: { id: "tp-gestore", name: "Gestore prova", email:"gestore@example.invalid" },
  alex: { id: "tp-alex", name: "Alex Prova", email:"alex@example.invalid" },
  sam: { id: "tp-sam", name: "Sam Prova", email:"sam@example.invalid" }
};
export function laboratorio(storage, clock = () => context()) {
  const snapshot = () => new Map(JSON.parse(storage.getItem(key) || "[]"));
  const write = rows => storage.setItem(key,JSON.stringify([...rows]));
  const store = {
    all: async () => [...snapshot().values()].map(row=>row.data),
    load: async id => snapshot().get(id),
    has: async id => snapshot().has(id),
    async init(items) {
      const rows = snapshot();
      for (const data of items) {
        if (rows.has(data.id)) throw new Error("Centro già presente.");
        rows.set(data.id,{data,revision:1});
      }
      write(rows);
    },
    async save(data,rev) {
      const rows = snapshot();
      if (rows.get(data.id)?.revision !== rev) return false;
      rows.set(data.id,{data,revision:rev+1});
      write(rows);
      return true;
    }
  };
  const ruolo = () => {
    const who = storage.getItem(key+":utente");
    return Object.hasOwn(roles,who) ? who : "gestore";
  };
  const cambia = who => {
    if (!Object.hasOwn(roles,who)) throw new Error("Profilo sconosciuto");
    storage.setItem(key+":utente",who);
  };
  const archivi = () => [...snapshot().values()].map(r=>r.data).filter(c=>!c.market);
  async function esegui(input) {
    const a = input.action;
    if (["checkout","sendSocial","bgt.hours","importApply","importPreview"].includes(a.type))
      return Response.json({error:"Collegamento esterno disattivato nella prova."},{status:403});
    const request = new Request("https://esempio.invalid/prova", {
      method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(input)
    });
    return platform(request,store,roles[ruolo()],{clock:clock(),tapplay:true});
  }
  async function esempio(attivita=false) {
    if (ruolo() !== "gestore" || archivi().length) throw new Error("La prova è già iniziata.");
    // Le azioni e le revisioni sono le stesse della procedura di registrazione.
    let centerId,revision;
    const call = async action => {
      const r = await esegui({action,centerId,revision});
      const data = await r.json();
      if(!r.ok) throw new Error(data.error);
      revision=data.revision;
      return data;
    };
    const field = (name,sport,price,indoor) => ({name,indoor,rates:[{sport,price}]});
    const created = await call({type:"newCenter",name:"Arena di prova",city:"Bergamo",
      address:"Via Esempio 1",portal:{listed:true,fields:[
        field("Campo Blu","Calcetto",6000,true),field("Campo Verde","Tennis",2000,false)
      ]}});
    centerId = created.result.id;
    const {center} = await call({type:"get"});
    const resources = [...center.resources, {name:"Campo Sole",id:"sole",active:true,indoor:false,
      sports:["Padel"],rates:{Padel:4000}}];
    await call({type:"settings",resources,settings:attivita?{...center.settings,referee:2500}:center.settings});
    const date=new Date(Date.parse(clock().today)+3*86400000).toISOString().slice(0,10);
    await call({type:"studio.save",category:"offer",title:"Calcetto in promo",description:"Un’ora sul Campo Blu",
      resourceId:resources[0].id,sport:"Calcetto",date,start:"20:00",end:"21:00",price:4500,status:"live"});
    if(attivita)try{
      const seed=snapshot();seedFood(seed.get(centerId).data,clock());write(seed);
      await call({type:"club.package",kind:"Terzo tempo",title:"Pizza e limonata",menu:["m0","m4"]});
      const sponsorId=(await call({type:"club.partner",kind:"Sponsor",name:"Sport di esempio",benefit:"Prova racchetta in sede",until:date})).result.id;
      await call({type:"club.partner",kind:"CRAL",name:"CRAL di prova",benefit:"Prova di gruppo",sponsorId,until:date});
      await call({type:"spazi.save",resourceId:resources[0].id,category:"campo",capacity:14,equipment:"Spogliatoi, docce, parcheggio",description:"Disponibile anche per feste di squadra."});
      await call({type:"spazi.issue",title:"Noleggio racchetta per una sessione",until:date});
      await call({type:"sport.policy",hours:6});
      await call({type:"lastminute.save",resourceId:resources[0].id,sport:"Calcetto",start:"09:00",end:"23:00",mode:"price",tiers:[{hours:24,value:5000},{hours:3,value:4000},{hours:1,value:3000}]});
      const seasonId=(await call({type:"sfide.season",title:"Bergamo League",sport:"Calcetto",capacity:5,from:clock().today,until:date,prize:"Trofeo del centro",final:true})).result.id;
      const coachId=(await call({type:"academy.coach",name:"Chiara Prova",sport:"Tennis"})).result.id;
      const courseId=(await call({type:"academy.create",title:"Tennis per principianti",coachId,date,start:"18:00",
        end:"19:00",resourceId:resources[1].id,capacity:4,weeks:3})).result.id;
      await call({type:"academy.create",title:"Lezione individuale",coachId,date,start:"19:00",end:"20:00",resourceId:resources[1].id,capacity:1,weeks:1});
      cambia("alex");
      await call({type:"academy.join",id:courseId});
      const bookingId=(await call({type:"book",resourceId:resources[0].id,phone:"00000000",
        date,start:"21:00",end:"22:00",sport:"Calcetto"})).result.id;
      const id=(await call({type:"game.open",bookingId,capacity:2})).result.id;
      await call({type:"stasera.roles",id,roles:["Portiere"]});
      const teamId=(await call({type:"sfide.createTeam",sport:"Calcetto",level:3,name:"Sporting Blu",alias:"Alex"})).result.id;
      await call({type:"sfide.open",teamId,date,from:"18:00",until:"20:00",minutes:60,capacity:5,cover:"any",seasonId});
      cambia("sam");
      await call({type:"sfide.createTeam",sport:"Calcetto",level:3,name:"Real Verde",alias:"Sam"});
      const joined=await call({type:"game.join",id,name:"Sam"});
      await call({type:"community.send",room:joined.center.community.rooms[0].id,text:"Porto io il pallone. Ci troviamo dieci minuti prima?"});
      cambia("gestore");
      await call({type:"stasera.offer",date,sport:"Calcetto",start:"19:00",end:"23:00",name:"Teo",role:"Portiere",level:"Intermedio",consent:true});
    }catch(error){storage.removeItem?.(key);throw error}finally{cambia("gestore")}
    return {centerId,date};
  }
  return {ruolo,cambia,esegui,esempio,archivi,
    leggi:(date,minutes=60)=>readCatalog(store,date,minutes,clock(),archivi().map(c=>c.id)),
    azzera(){storage.removeItem(key);storage.removeItem(key+":utente")}
  };
}
