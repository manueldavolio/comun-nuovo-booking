import {statsView,recordStats} from "./statistiche.mjs";
import {spaziView,spaziAction} from './spazi.mjs';
import {clubView,clubAction} from './club.mjs';
import {passaportoView,passaportoAction} from './passaporto.mjs';
import {serviziView,serviziAction} from './servizi.mjs';
import {analisiView,analisiAction} from './analisi.mjs';
import {staseraView,staseraAction} from './stasera.mjs';
import {sfideView,sfideAction} from './sfide.mjs';
import {lastminuteView,lastminuteAction} from './lastminute.mjs';

import {actor,view as baseView,execute as standardAction} from "./hub.mjs";
export {center,actor,context} from "./hub.mjs";

// Solo il portale Tap&Play e la prova locale selezionano queste estensioni.
export function view(c,u,ctx){
  if(["staff","owner","manager"].includes(u.role))u=actor(c,u);
  return {...statsView(baseView(c,u,ctx)),
    ...staseraView(c,u,ctx),...sfideView(c,u,ctx),...lastminuteView(c,u,ctx),
    ...serviziView(c,u,ctx),...analisiView(c,u,ctx),
    ...spaziView(c,u,ctx),...clubView(c,u,ctx),...passaportoView(c,u,ctx),
  };
}
export function execute(c,auth,a,ctx){
  const u=actor(c,auth,a.asPlayer===true);
  if(!u.id)throw Error("Accedi per continuare");
  if(typeof a.type!=="string"||a.type.length>55||a.type==="tick")throw Error("Operazione non autorizzata");
  if(a.type.startsWith("stasera."))return staseraAction(c,u,a,ctx);
  if(a.type.startsWith("sfide."))return sfideAction(c,u,a,ctx);
  if(a.type.startsWith("lastminute."))return lastminuteAction(c,u,a,ctx);
  if(a.type.startsWith("servizi."))return serviziAction(c,u,a,ctx);
  if(a.type.startsWith("analisi."))return analisiAction(c,u,a,ctx);
  if(a.type.startsWith("spazi."))return spaziAction(c,u,a,ctx);
  if(a.type.startsWith("club."))return clubAction(c,u,a,ctx);
  if(a.type.startsWith("passaporto."))return passaportoAction(c,u,a,ctx);
  if(["team.stats","team.score"].includes(a.type)){
    if(a.type==="team.score"&&c.matches.some(m=>m.id===a.matchId&&m.sfidaId))throw Error("Conferma questo risultato in Sfide");
    const result=recordStats(c,u,a,ctx);
    c.audit.unshift({id:ctx.id(),actor:u.name||"Capitano",at:ctx.now,action:"Statistiche partita",detail:result.id});
    return result;
  }
  return standardAction(c,auth,a,ctx);
}
