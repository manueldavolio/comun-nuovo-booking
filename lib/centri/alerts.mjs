import {campaignFor} from "./campaigns.mjs";
import {createHash} from 'node:crypto';
import {privateNoticeIds} from './book.mjs';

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
  if(!input||!['staff','bookings','games'].every(k=>typeof input[k]==='boolean')||
    !Array.isArray(input.cities)||input.cities.length>20||!input.cities.every(s=>valid(s,70))||
    (input.sport!==''&&!valid(input.sport,35))||(input.games&&!input.cities.length))return null;
  const p={staff:canManage&&input.staff,bookings:input.bookings,games:input.games,
    cities:[...new Set(input.cities.map(s=>s.trim()))],sport:input.sport.trim(),since:{}};
  for(const key of ['staff','bookings','games'])if(p[key])p.since[key]=before.since?.[key]||now;
  return p;
}
function currentCenter(c,uid,p){
  if(!c||c.market||!c.id||!Array.isArray(c.members))return false;
  const staff=manager(c,uid);
  return !!((staff&&p.staff)||((staff||c.listed)&&(p.bookings||p.games&&p.cities.some(x=>folded(x)===folded(c.city)))));
}
const shortDate=d=>d.split('-').reverse().join('/');
const ownerKinds=new Set(['confirmation','cancel','move','restore','series','reminder','offer','food','studio','game']);
export async function collectAlerts(store,auth,prefs,ctx,gamesView,history=false){
  // La cronologia è consultabile senza abilitare le push. Le righe precedenti
  // al consenso sono di sola lettura e non rientrano mai nel giro di invio.
  const p=!history?prefs:store.inboxScope==='staff'
    ?{...prefs,staff:true,bookings:false,games:false}
    :{...prefs,staff:false,bookings:true};
  if(!auth?.id||!(p?.staff||p?.bookings||p?.games))return [];
  const uid=auth.id,events=[],now=Date.parse(ctx.now);
  const candidates=(await store.all()).filter(c=>currentCenter(c,uid,p));
  for(const stub of candidates){
    const c=Array.isArray(stub.bookings)&&Array.isArray(stub.notifications)?stub:(await store.load(stub.id))?.data;
    if(!currentCenter(c,uid,p))continue;
    const staff=manager(c,uid);
    const bookings=new Map((c.bookings||[]).map(b=>[b.id,b]));
    const recorded=new Set();
    const add=(category,id,at,text,tab,kind,booking,expired=false)=>{
      const time=Date.parse(at);
      if(!Number.isFinite(time)||time>now||!p[category])return;
      if((category!=='games'||history)&&now-time>7*86400000)return;
      const archived=kind==="campaign"?false:expired||!prefs[category]||category!=='games'&&time<Date.parse(prefs.since?.[category]);
      if(archived&&!history)return;
      const row={category,id:JSON.stringify([c.id,category,id]),centerId:c.id,center:c.name,at,text,tab,kind};
      if(history){
        row.archived=archived;
        // Never join a personal notice to another player's reservation.
        if(booking&&(category==='staff'?staff:booking.userId===uid)&&!booking.paused&&
           ['confirmed','cancelled'].includes(booking.status)&&booking.beforeCancel!=='block'){
          const {id,date,start,end,sport,status,resourceId}=booking;
          const court=c.resources.find(r=>r.id===resourceId)?.name||'Campo';
          row.slot={id,date,start,end,court,sport,status,closed:closed(c,date)};
          row.changed=booking.updatedAt>at||booking.cancelledAt>at;
        }
      }
      if(!recorded.has(row.id))events.push(row);
      recorded.add(row.id);
    };
    if(history&&store.inboxScope==="bookings"&&prefs.promoSince){
      const invite=campaignFor(c,uid,prefs,ctx);
      if(invite)add("bookings","campaign/"+invite.key,invite.at,invite.text,"book","campaign");
    }
    if(staff&&p.staff)for(const b of bookings.values()){
      if(b.status!=='confirmed'&&b.status!=='cancelled'||b.beforeCancel==='block'||b.paused)continue;
      if(b.csv&&!b.updatedAt&&!b.cancelledAt)continue;
      const at=b.status==='cancelled'?b.cancelledAt:b.updatedAt||b.createdAt;
      if(!at||!history&&at<p.since?.staff)continue;
      const kind=b.status==='cancelled'?'cancel':b.updatedAt?'update':'new';
      const event=kind==='cancel'?(b.lateCancellation?'Disdetta tardiva':'Disdetta'):kind==='update'?'Prenotazione aggiornata':'Nuova prenotazione';
      const court=c.resources.find(r=>r.id===b.resourceId)?.name||'Campo';
      add('staff','booking/'+b.id+'/'+at,at,event+' · '+court+' · '+shortDate(b.date)+' '+b.start+'–'+b.end,'admin',kind,b);
    }
    const hidden=staff?null:privateNoticeIds(c);
    for(const n of c.notifications||[]){
      if(hidden?.has(n.bookingId))continue;
      const own=n.userId===uid&&ownerKinds.has(n.kind)&&p.bookings;
      const internal=n.userId==='staff'&&staff&&p.staff;
      const b=bookings.get(n.bookingId);
      // Historical staff events use only the ordinary booking label and times,
      // never the private message sent to the customer.
      if(history&&staff&&p.staff&&b&&!b.csv&&!b.paused&&b.beforeCancel!=='block'&&
         ['confirmed','cancelled'].includes(b.status)&&['confirmation','move','restore','cancel'].includes(n.kind)){
        if(n.at!==(b.status==='cancelled'?b.cancelledAt:b.updatedAt||b.createdAt)){
          const label={confirmation:'Nuova prenotazione',move:'Spostamento',restore:'Prenotazione ripristinata',cancel:'Disdetta'}[n.kind];
          add('staff','booking/'+b.id+'/'+n.at,n.at,label,'admin',n.kind==='confirmation'?'new':n.kind,b,true);
        }
        continue;
      }
      if(!own&&!internal)continue;
      let expired=false;
      if(n.kind==='reminder'){
        if(!b)continue;
        expired=closed(c,b.date)||b.status!=='confirmed'||b.date+b.start<=ctx.today+ctx.time||b.updatedAt>n.at;
      }
      if(n.kind==='offer'){
        const w=c.waitlist?.find(x=>x.id===n.bookingId);
        if(!w||w.status!=='offered'||closed(c,w.date)||w.date+w.start<=ctx.today+ctx.time||w.expiresAt<=ctx.now)continue;
      }
      if(internal&&['confirmation','move','restore','cancel'].includes(n.kind))continue;
      const text=internal&&n.kind==='reminder'?String(n.text||'Promemoria prenotazione').replace(/^Promemoria della tua prenotazione/,'Promemoria prenotazione'):n.text;
      add(internal?'staff':'bookings','notice/'+n.id,n.at,text,internal?'admin':n.kind==='game'?'games':n.kind==='studio'?'board':'mine',n.kind,b,expired);
    }
    if(history&&staff&&p.staff)for(const b of bookings.values()){
      if(!b.createdAt||b.csv||b.paused||b.beforeCancel==='block'||!['confirmed','cancelled'].includes(b.status))continue;
      if(b.updatedAt||b.cancelledAt)
        add('staff','booking/'+b.id+'/'+b.createdAt,b.createdAt,'Nuova prenotazione','admin','new',b,true);
    }
    if(!p.games||!p.cities.some(x=>folded(x)===folded(c.city)))continue;
    const {games}=gamesView(c,{...auth,role:staff?.role||'player'},ctx);
    for(const g of games){
      if(g.mine||g.joined||g.closed||g.paused||!(g.remaining>0)||g.date+g.start<=ctx.today+ctx.time||closed(c,g.date)||
        p.sport&&folded(p.sport)!==folded(g.sport))continue;
      const at=g.openedAt||g.createdAt||p.since.games;
      add('games','match/'+g.id+'/'+at,at,'Partita aperta a '+c.city+' · '+g.sport+' · '+shortDate(g.date)+' '+g.start+' · '+
        (g.remaining===1?'1 posto libero':g.remaining+' posti liberi'),'games','game');
    }
  }
  return events.sort((a,b)=>b.at.localeCompare(a.at)||a.id.localeCompare(b.id)).slice(0,100);
}
export async function alertEndpoint(store,auth,centerId,action,ctx,gamesView){
  if(!auth?.id)return response({error:'Accedi per gestire le notifiche.'},401);
  if(!['alerts.get','alerts.save','alerts.read','alerts.promos'].includes(action.type))return response({error:'Azione non disponibile.'},400);
  const current=await readAlertPrefs(store,auth);
  let {prefs,revision,seen}=current;
  const conflict=()=>response({error:'Le preferenze sono cambiate. Riapri gli avvisi.'},409);
  if(action.type==="alerts.promos"){
    if(store.inboxScope!=="bookings"||action.history!==true||typeof action.enabled!=="boolean")return response({error:"Apri gli avvisi personali."},403);
    if(action.version!==revision)return conflict();
    prefs={...current.prefs};
    if(action.enabled)prefs.promoSince=current.prefs.promoSince||ctx.now;
    else delete prefs.promoSince;
  }
  if(action.type==='alerts.save'){
    if(action.version!==revision)return conflict();
    const canManage=action.prefs?.staff&&(await store.all()).some(c=>!c.market&&manager(c,auth.id));
    if(action.prefs?.staff&&!canManage)return response({error:'Gli avvisi del centro sono riservati allo staff.'},403);
    prefs=preferences(action.prefs,current.prefs,ctx.now,!!canManage);
    if(prefs&&current.prefs.promoSince)prefs.promoSince=current.prefs.promoSince;
    // Saving personal alerts in the player area cannot grant or revoke a centre subscription.
    if(prefs&&store.preserveStaff&&current.prefs.staff){
      prefs.staff=true;
      prefs.since.staff=current.prefs.since.staff;
    }
    if(!prefs)return response({error:'Scegli da 1 a 20 comuni per le partite e verifica lo sport.'},400);
  }
  const history=action.history===true&&action.type!=='alerts.save'&&['staff','bookings'].includes(store.inboxScope);
  const items=await collectAlerts(store,auth,prefs,ctx,gamesView,history);
  if(action.type==='alerts.read'){
    if(action.version!==revision)return conflict();
    const selected=new Set(Array.isArray(action.ids)?action.ids:[]);
    seen=[...new Set([...items.filter(x=>!x.archived&&selected.has(x.id)).map(x=>x.id),...seen])].slice(0,250);
  }
  const changed=seen.length!==current.seen.length||seen.some((s,i)=>s!==current.seen[i]);
  if(action.type==='alerts.save'||action.type==='alerts.promos'||changed){
    const record={id:idFor(auth),alertOwner:auth.id,market:true,listed:false,name:'Preferenze avvisi',members:[],invites:[],resources:[],prefs,seen};
    if(revision){
      if(!await store.save(record,revision))return conflict();
    }else{
      try{await store.init([record])}catch(e){if(await store.has(record.id))return conflict();throw e}
    }
    revision++;
  }
  return response({prefs,revision,items:items.map(x=>({...x,read:x.archived||seen.includes(x.id),
    ...(history?{tag:'tp-'+createHash('sha256').update(x.id).digest('hex').slice(0,24)}:{})})),now:ctx.now});
}
