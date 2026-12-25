import {wasPresent,wasAbsent} from "./sport.mjs";
import {closureOn,publicField} from "./book.mjs";

const day=86_400_000;
const need=(ok,text)=>{if(!ok)throw new Error(text)};
const registered=u=>!!u?.id&&!u.guest&&!u.id.startsWith("ospite-");
const staff=(c,id)=>c.members?.find(m=>m.id===id);
const moderator=(c,u)=>registered(u)&&["owner","manager"].includes(u.role)&&staff(c,u.id)?.role===u.role;
const blank=()=>({messages:[],reviews:[],reports:[],codes:[],referrals:[],timeouts:[]});
function clean(text,max){
  need(typeof text==="string"&&text.trim()&&text.length<=max&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(text),"Verifica il testo e la lunghezza.");
  return text.trim().replace(/ +/g," ");
}
function nickname(c,uid){
  // Non usare nome anagrafico, intestatario del campo, indirizzo email o numero di telefono.
  const alias=c.profiles?.find(p=>p.uid===uid)?.name;
  return alias&&/^[\p{L}\p{M}][\p{L}\p{M} ’'.-]{0,29}$/u.test(alias)?alias:"Giocatore";
}
function rooms(c,uid,ctx){
  const list=[];
  const now=ctx.today+ctx.time;
  const bookings=new Map(c.bookings.map(b=>[b.id,b]));
  for(const kind of ["game","match"]){
    for(const g of (kind==="game"?c.games:c.matches)||[]){
      const b=bookings.get(g.bookingId);
      if(g.cancelled||b?.status!=="confirmed"||b.date+b.end<=now||
         !publicField(c,b.resourceId)||closureOn(c,b.date))continue;
      if(kind==="game"&&(b.userId!==g.hostId||!["date","start","end","sport","resourceId"].every(k=>g[k]===b[k])))continue;
      const people=g.players.filter(p=>p.uid&&(kind==="game"||p.answer==="yes"));
      const host=kind==="game"&&g.hostId===uid;
      const player=people.find(p=>p.uid===uid);
      if(!host&&!player)continue;
      const label=b.sport+" · "+b.date.split("-").reverse().join("/")+" · "+b.start;
      list.push({id:kind+"-"+g.id,label,kind,count:people.length+Number(kind==="game"),
        alias:host?"Organizzatore":player.name});
    }
  }
  for(const t of c.teams||[]){
    const player=t.roster.find(p=>p.uid===uid);
    if(player)list.push({id:"team-"+t.id,label:t.name,kind:"team",count:t.roster.filter(p=>p.uid).length,alias:player.name});
  }
  return list;
}
// Verifica il titolo alla recensione anche in lettura, per disdette o rettifiche successive.
function visits(c,ctx){
  const valid=new Map(), latest=new Map();
  const add=(uid,b,score=false)=>{
    if(!uid||wasAbsent(c,b,uid)||!score&&!wasPresent(c,b,uid))return;
    const prev=latest.get(uid);
    if(!prev||prev.date+prev.end<b.date+b.end)latest.set(uid,b);
  };
  for(const b of c.bookings){
    if(b.status!=="confirmed"||b.noShow||!b.sport||b.date+b.end>ctx.today+ctx.time||
       !publicField(c,b.resourceId)||closureOn(c,b.date))continue;
    valid.set(b.id,b);
    add(b.userId,b);
  }
  for(const m of c.matches||[]){
    const b=valid.get(m.bookingId);
    if(b)for(const p of m.players)if(p.answer==="yes"&&p.uid)add(p.uid,b,!!m.score);
  }
  return latest;
}
const recent=(item,ctx)=>Date.parse(ctx.now)-Date.parse(item.at)<30*day;
const muted=(s,uid,ctx)=>s.timeouts.find(x=>x.uid===uid&&x.until>ctx.now)?.until;
const reviewable=(c,uid,log)=>log.has(uid)&&!staff(c,uid);
function publicItem(row,uid,reported){
  const {id,alias,text,at,stars}=row;
  return {id,alias,text,at,stars,mine:row.uid===uid,reported:reported.has(id)};
}
export function communityView(c,u,ctx){
  const s=c.community||blank(), member=registered(u), uid=member?u.id:"";
  const log=visits(c,ctx);
  const reported=new Set(s.reports.filter(r=>r.by===uid).map(r=>r.target));
  const visible=s.reviews.filter(r=>!r.hidden&&reviewable(c,r.uid,log));
  const own=visible.find(r=>r.uid===uid);
  const reviews=visible.slice(-50);
  if(own&&!reviews.includes(own))reviews.unshift(own);
  const community={
    member,rooms:[],reviews:reviews.reverse().map(r=>publicItem(r,uid,reported)),
    count:visible.length,average:visible.length?visible.reduce((sum,r)=>sum+r.stars,0)/visible.length:0
  };
  if(!member)return {community};
  const groups=rooms(c,uid,ctx);
  const byRoom=new Map(groups.map(({alias,...g})=>[g.id,{...g,messages:[]}]));
  for(const m of s.messages){
    if(!m.hidden&&recent(m,ctx))byRoom.get(m.room)?.messages.push(publicItem(m,uid,reported));
  }
  const referred=s.referrals.filter(x=>x.by===uid);
  const played=referred.filter(x=>{
    const b=log.get(x.uid);
    return b&&b.date+b.end>x.when;
  }).length;
  Object.assign(community,{
    rooms:[...byRoom.values()],mutedUntil:muted(s,uid,ctx),
    canReview:reviewable(c,uid,log)&&!s.reviews.some(r=>r.uid===uid&&r.hidden),
    alias:nickname(c,uid),code:s.codes.find(x=>x.uid===uid)?.code,
    accepted:s.referrals.some(x=>x.uid===uid),invited:referred.length,played
  });
  if(moderator(c,u)){
    community.reports=[];
    const pending=new Map();
    for(const r of s.reports)if(!r.decision){
      const target=pending.get(r.target)||[];
      target.push(r.reason);
      pending.set(r.target,target);
    }
    // Al moderatore arriva solo il contenuto segnalato, mai il resto della chat.
    for(const item of [...s.messages,...s.reviews]){
      if(!pending.has(item.id)||item.uid===uid||item.hidden)continue;
      const {id,text,alias,stars,at}=item;
      community.reports.push({id,text,alias,stars,at,reasons:pending.get(id)});
    }
  }
  return {community};
}
function resolve(s,id,decision,u,ctx){
  for(const r of s.reports)if(r.target===id&&!r.decision){
    Object.assign(r,{decision,resolvedAt:ctx.now,resolvedBy:u.id});
  }
}
function prune(s,ctx){
  // Conserva una segnalazione finché la direzione la prende in carico.
  s.reports=s.reports.filter(r=>!r.decision||recent({at:r.resolvedAt},ctx));
  s.timeouts=s.timeouts.filter(r=>r.until>ctx.now);
  const pending=new Set(s.reports.filter(r=>!r.decision).map(r=>r.target));
  const counts=new Map();
  s.messages=s.messages.reverse().filter(m=>{
    if(pending.has(m.id))return true;
    const n=(counts.get(m.room)||0)+1;
    counts.set(m.room,n);
    return n<=60&&recent(m,ctx);
  }).reverse();
}
function redeem(s,u,a,ctx){
  const code=clean(a.code,24).replace(/[- ]/g,"").toUpperCase();
  const by=s.codes.find(x=>x.code===code)?.uid;
  need(by&&by!==u.id,"Codice non valido per questo centro o questo account.");
  const chain=new Map(s.referrals.map(x=>[x.uid,x.by]));
  need(!chain.has(u.id),"Hai già accettato un invito in questo centro.");
  for(let id=by;id;id=chain.get(id))need(id!==u.id,"Non puoi ricambiare un invito già accettato.");
  s.referrals.push({uid:u.id,by,when:ctx.today+ctx.time,at:ctx.now});
}
export function communityAction(c,u,a,ctx){
  need(registered(u),"Accedi con il tuo account per partecipare.");
  const s=c.community||blank();
  const post=["community.send","community.review"].includes(a.type);
  if(post)need(!muted(s,u.id,ctx),"Il centro ha sospeso temporaneamente la pubblicazione.");
  let result={};
  if(a.type==="community.send"){
    const group=rooms(c,u.id,ctx).find(g=>g.id===a.room);
    need(group,"Chat non disponibile per questo account.");
    const recentPosts=s.messages.filter(m=>m.uid===u.id&&Date.parse(ctx.now)-Date.parse(m.at)<60000);
    need(recentPosts.length<12,"Troppi messaggi. Riprova tra un minuto.");
    const message={room:group.id,text:clean(a.text,500),uid:u.id,alias:group.alias||nickname(c,u.id),id:ctx.id(),at:ctx.now};
    s.messages.push(message);
    result={id:message.id};
  }else if(a.type==="community.review"){
    const log=visits(c,ctx);
    need(reviewable(c,u.id,log),"Puoi recensire il centro dopo una prenotazione conclusa.");
    need(Number.isInteger(a.stars)&&a.stars>=1&&a.stars<=5,"Scegli un voto da 1 a 5.");
    const old=s.reviews.find(r=>r.uid===u.id);
    need(!old?.hidden,"Questa recensione è stata rimossa dal centro.");
    need(!old||!s.reports.some(r=>r.target===old.id&&!r.decision),"Recensione in verifica.");
    const review={id:ctx.id(),uid:u.id,alias:nickname(c,u.id),text:clean(a.text,500),stars:a.stars,at:ctx.now};
    if(old)s.reviews.splice(s.reviews.indexOf(old),1);
    s.reviews.push(review);
    result={id:review.id};
  }else if(["community.remove","community.report","community.moderate"].includes(a.type)){
    const item=s.messages.find(m=>m.id===a.id)||s.reviews.find(r=>r.id===a.id);
    need(item&&!item.hidden,"Contenuto non disponibile.");
    if(a.type==="community.remove"){
      need(item.uid===u.id,"Puoi eliminare solo i tuoi contenuti.");
      resolve(s,item.id,"withdrawn",u,ctx);
      if(item.room){item.text="";item.hidden=true}
      else s.reviews.splice(s.reviews.indexOf(item),1);
    }else if(a.type==="community.report"){
      const visible=item.room?recent(item,ctx)&&rooms(c,u.id,ctx).some(g=>g.id===item.room):reviewable(c,item.uid,visits(c,ctx));
      need(visible&&item.uid!==u.id,"Contenuto non disponibile.");
      need(!s.reports.some(r=>r.target===item.id&&r.by===u.id),"Hai già segnalato questo contenuto.");
      need(s.reports.filter(r=>r.by===u.id&&Date.parse(ctx.now)-Date.parse(r.at)<day).length<20,"Hai raggiunto il limite di segnalazioni per oggi.");
      s.reports.push({target:item.id,by:u.id,reason:clean(a.reason,180),at:ctx.now});
    }else{
      need(moderator(c,u)&&item.uid!==u.id,"Operazione riservata alla direzione.");
      need(s.reports.some(r=>r.target===item.id&&!r.decision),"Segnalazione già gestita o assente.");
      need(["hide","keep","mute"].includes(a.decision),"Scegli un intervento.");
      resolve(s,item.id,a.decision,u,ctx);
      if(a.decision!=="keep"){item.hidden=true;item.text=""}
      if(a.decision==="mute"){
        s.timeouts.push({uid:item.uid,until:new Date(Date.parse(ctx.now)+day).toISOString()});
      }
    }
  }else if(a.type==="community.invite"){
    let own=s.codes.find(x=>x.uid===u.id);
    if(!own){
      let code;
      do{code=crypto.randomUUID().replaceAll("-","").slice(0,12).toUpperCase()}while(s.codes.some(x=>x.code===code));
      own={uid:u.id,code};s.codes.push(own);
    }
    result={code:own.code};
  }else if(a.type==="community.accept")redeem(s,u,a,ctx);
  else throw new Error("Azione non disponibile.");
  prune(s,ctx);
  c.community=s;
  return result;
}
