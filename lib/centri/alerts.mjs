import {requestAlerts} from "./richieste.mjs";
import {lastminuteAlerts} from "./lastminute.mjs";
import {activeOfferIds,privateNoticeIds} from './book.mjs';

/** Preferenze personali, indipendenti dalle revisioni del calendario.
 * Il servizio rilegge i ruoli e i posti a ogni controllo, anche per le altre sedi. */
const defaults=()=>({staff:false,bookings:false,games:false,cities:[],sport:'',since:{}});
const manager=(c,uid)=>c.members?.find(x=>x.id===uid&&['owner','manager','staff'].includes(x.role));
const folded=s=>String(s||'').trim().normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('it-IT');
const closed=(c,date)=>(c.closures||[]).some(x=>x.from<=date&&date<=x.until);
const valid=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[\x00-\x1f]/.test(s);
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const idFor=auth=>{
  if(!auth?.id||!/^[a-zA-Z0-9_-]{1,117}$/.test(auth.id))throw Error('Account non valido');
  return 'ca-alerts-'+auth.id;
};
export async function readAlertPrefs(store,auth){
  const row=await store.load(idFor(auth));
  if(!row)return {prefs:defaults(),revision:0,seen:[]};
  if(!row.data.market||row.data.alertOwner!==auth.id)throw Error('Registro non disponibile');
  return {prefs:row.data.prefs,revision:row.revision,seen:row.data.seen||[]};
}
function preferences(input,before,now,canManage){
  if(!input||input.lastminute!==undefined&&typeof input.lastminute!=="boolean"||!['staff','bookings','games'].every(k=>typeof input[k]==='boolean')||
    !Array.isArray(input.cities)||input.cities.length>20||!input.cities.every(s=>valid(s,70))||
    (input.sport!==''&&!valid(input.sport,35))||((input.games||input.lastminute)&&!input.cities.length))return null;
  const p={staff:canManage&&input.staff,bookings:input.bookings,games:input.games,lastminute:!!input.lastminute,
    cities:[...new Set(input.cities.map(s=>s.trim()))],sport:input.sport.trim(),since:{}};
  for(const key of ['staff','bookings','games','lastminute'])if(p[key])p.since[key]=before.since?.[key]||now;
  return p;
}
function currentCenter(c,uid,p){
  if(!c||c.market||!c.id||!Array.isArray(c.members))return false;
  const staff=manager(c,uid);
  return !!((staff&&p.staff)||((staff||c.listed)&&(p.bookings||(p.games||p.lastminute)&&p.cities.some(x=>folded(x)===folded(c.city)))));
}
const shortDate=d=>d.split('-').reverse().join('/');
const ownerKinds=new Set(['confirmation','cancel','move','restore','series','reminder','offer','food','studio','game','academy','stasera','sfide','richieste','club','servizi']);
export async function collectAlerts(store,auth,p,ctx,gamesView){
  if(!auth?.id||!(p?.staff||p?.bookings||p?.games||p?.lastminute))return [];
  const uid=auth.id,events=[],now=Date.parse(ctx.now);
  const leads=uid.startsWith("tp-")&&(p.bookings||p.staff)?(await store.load("ca-requests-v1"))?.data:null;
  const candidates=(await store.all()).filter(c=>currentCenter(c,uid,p));
  for(const stub of candidates){
    const c=Array.isArray(stub.bookings)&&Array.isArray(stub.notifications)?stub:(await store.load(stub.id))?.data;
    if(!currentCenter(c,uid,p))continue;
    const staff=manager(c,uid);
    const add=(category,id,at,text,tab)=>{
      const time=Date.parse(at);
      if(!Number.isFinite(time)||time>now||!p[category])return;
      if(category!=='games'&&(time<Date.parse(p.since?.[category])||now-time>7*86400000))return;
      events.push({category,id:JSON.stringify([c.id,category,id]),centerId:c.id,center:c.name,at,text,tab});
    };
    if(leads)for(const e of requestAlerts(leads,c,uid,staff,ctx))add(e.category,"request/"+e.id,e.at,e.text,"richieste");
    if(staff&&p.staff)for(const b of c.bookings||[]){
      if(b.status!=='confirmed'&&b.status!=='cancelled'||b.beforeCancel==='block'||b.paused)continue;
      const at=b.status==='cancelled'?b.cancelledAt:b.updatedAt||b.createdAt;
      if(!at||at<p.since.staff)continue;
      const event=b.status==='cancelled'?'Disdetta':b.updatedAt?'Prenotazione aggiornata':'Nuova prenotazione';
      const court=c.resources.find(r=>r.id===b.resourceId)?.name||'Campo';
      add('staff','booking/'+b.id+'/'+at,at,event+' · '+court+' · '+shortDate(b.date)+' '+b.start+'–'+b.end,'admin');
    }
    const hidden=staff?null:privateNoticeIds(c);
    const activeOffers=activeOfferIds(c,ctx);
    for(const n of c.notifications||[]){
      if(hidden?.has(n.bookingId))continue;
      const own=n.userId===uid&&ownerKinds.has(n.kind)&&p.bookings;
      const internal=n.userId==='staff'&&staff&&p.staff;
      if(!own&&!internal)continue;
      if(n.kind==='reminder'){
        const b=c.bookings.find(x=>x.id===n.bookingId);
        if(!b||closed(c,b.date)||b.status!=='confirmed'||b.date+b.start<=ctx.today+ctx.time||b.updatedAt>n.at)continue;
      }
      if(n.kind==='offer'&&!activeOffers.has(n.id))continue;
      if(internal&&['confirmation','move','restore','cancel'].includes(n.kind))continue;
      add(internal?'staff':'bookings','notice/'+n.id,n.at,n.text,['academy','stasera','sfide','richieste','club','servizi'].includes(n.kind)?n.kind:internal?'admin':n.kind==='game'?'games':n.kind==='studio'?'board':'mine');
    }
    if(p.lastminute&&p.cities.some(x=>folded(x)===folded(c.city))){
      for(const event of lastminuteAlerts(c,ctx,p.sport)){
        const at=event.at<p.since.lastminute?p.since.lastminute:event.at;
        add('lastminute','last/'+event.id,at,event.text,'lastminute');
      }
    }
    if(!p.games||!p.cities.some(x=>folded(x)===folded(c.city)))continue;
    const {games}=gamesView(c,{...auth,role:staff?.role||'player'},ctx);
    for(const g of games){
      if(g.mine||g.joined||g.closed||g.paused||!(g.remaining>0)||g.date+g.start<=ctx.today+ctx.time||closed(c,g.date)||
        p.sport&&folded(p.sport)!==folded(g.sport))continue;
      const at=g.openedAt||g.createdAt||p.since.games;
      add('games','match/'+g.id+'/'+at,at,'Partita aperta a '+c.city+' · '+g.sport+' · '+shortDate(g.date)+' '+g.start+' · '+
        (g.remaining===1?'1 posto libero':g.remaining+' posti liberi'),'games');
    }
  }
  return events.sort((a,b)=>b.at.localeCompare(a.at)||a.id.localeCompare(b.id)).slice(0,100);
}
export async function alertEndpoint(store,auth,centerId,action,ctx,gamesView){
  if(!auth?.id)return response({error:'Accedi per gestire le notifiche.'},401);
  if(!['alerts.get','alerts.save','alerts.read'].includes(action.type))return response({error:'Azione non disponibile.'},400);
  const current=await readAlertPrefs(store,auth);
  let {prefs,revision,seen}=current;
  const conflict=()=>response({error:'Le preferenze sono cambiate. Riapri gli avvisi.'},409);
  if(action.type==='alerts.save'){
    if(action.version!==revision)return conflict();
    const canManage=action.prefs?.staff&&(await store.all()).some(c=>!c.market&&manager(c,auth.id));
    if(action.prefs?.staff&&!canManage)return response({error:'Gli avvisi del centro sono riservati allo staff.'},403);
    prefs=preferences(action.prefs,current.prefs,ctx.now,!!canManage);
    if(!prefs)return response({error:'Scegli da 1 a 20 comuni per le partite e verifica lo sport.'},400);
  }
  const items=await collectAlerts(store,auth,prefs,ctx,gamesView);
  if(action.type==='alerts.read'){
    if(action.version!==revision)return conflict();
    const selected=new Set(Array.isArray(action.ids)?action.ids:[]);
    seen=[...new Set([...items.filter(x=>selected.has(x.id)).map(x=>x.id),...seen])].slice(0,250);
  }
  const changed=seen.length!==current.seen.length||seen.some((s,i)=>s!==current.seen[i]);
  if(action.type==='alerts.save'||changed){
    const record={id:idFor(auth),alertOwner:auth.id,market:true,listed:false,name:'Preferenze avvisi',members:[],invites:[],resources:[],prefs,seen};
    if(revision){
      if(!await store.save(record,revision))return conflict();
    }else{
      try{await store.init([record])}catch(e){if(await store.has(record.id))return conflict();throw e}
    }
    revision++;
  }
  return response({prefs,revision,items:items.map(x=>({...x,read:seen.includes(x.id)})),now:ctx.now});
}
