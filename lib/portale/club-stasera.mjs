// Disponibilità effimere. Per la distanza bastano le sedi pubbliche scelte
// dai giocatori, senza raccogliere la posizione dei loro telefoni.
import {closureOn,quote,slots} from "../centri/book.mjs";

const levels=["Tutti i livelli","Principiante","Intermedio","Avanzato"];
const positions=["Giocatore","Portiere","Difensore","Centrocampista","Attaccante"];
const football=s=>/calc|futsal|^c[57]$/i.test(s);
const allowedRole=(sport,role)=>positions.includes(role)&&(role==="Giocatore"||football(sport));
const levelFits=(a,b)=>a===levels[0]||b===levels[0]||a===b;
const timeOk=v=>typeof v==="string"&&/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(v);
const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(-2));
const hour=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
const overlap=(a,b)=>a.date===b.date&&a.start<b.end&&a.end>b.start;
const same=(a,b)=>["sport","date","resourceId","start","end"].every(k=>a[k]===b[k]);
const future=(slot,clock)=>slot.date===clock.today&&slot.start>clock.time;
// Le date sono civili nel fuso del centro. Le disponibilità SOS scadono
// singolarmente, senza rinnovi. I gruppi continuano a formarsi solo per oggi.
const daysAhead=21;
const calendar=clock=>Array.from({length:daysAhead+1},(_,i)=>
  new Date(Date.parse(clock.today)+i*86400000).toISOString().slice(0,10));
const upcoming=(x,s)=>s.days.has(x.date)&&(x.date!==s.clock.today||x.start>s.clock.time);
const available=(r,s)=>s.days.has(r.date)&&(r.date!==s.clock.today||r.end>s.clock.time);
const dayLabel=slot=>slot.date.slice(8)+"/"+slot.date.slice(5,7);
const contains=(avail,slot)=>avail.sport===slot.sport&&slot.date===avail.date&&avail.start<=slot.start&&avail.end>=slot.end;
const active=b=>b?.status==="confirmed"&&!b.paused&&!b.noShow&&!b.noShowAt&&!b.deletedAt&&!b.cancelled&&!b.refunded&&!b.refundedAt&&!b.refund;
const publicPitch=(r,sport)=>r.active&&r.public!==false&&r.sports?.includes(sport);
const title=slot=>dayLabel(slot)+" · "+slot.sport+" · "+slot.start+"–"+slot.end;
const kmLabel=km=>Math.round(km*10)/10;
const validPoint=p=>Number.isFinite(p?.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p?.lng)&&Math.abs(p.lng)<=180;
function distance(a,b){
  if(!a||!b)return Infinity;
  if(a.id===b.id)return 0;
  if(!validPoint(a)||!validPoint(b))return Infinity;
  const rad=Math.PI/180;
  const h=Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lng-b.lng)*rad/2)**2;
  return 12742*Math.asin(Math.sqrt(Math.min(1,h)));
}
const need=(ok,text)=>{if(!ok)throw Error(text)};
const env=ctx=>({
  byCenter:new Map(ctx.centers.map(c=>[c.id,c])),
  byId:new Map(ctx.db.people.filter(p=>!p.hidden).map(p=>[p.id,p])),
  linked:new Map(),
  requests:ctx.db.stasera?.requests||[],
  groups:ctx.db.stasera?.groups||[],
  calls:ctx.db.stasera?.calls||[],
  days:new Set(calendar(ctx.clock)),
  clock:ctx.clock
});
const times=({date,start,end,sport,resourceId})=>({date,start,end,sport,resourceId});
const field=(c,b)=>c?.resources.find(r=>r.id===b.resourceId&&publicPitch(r,b.sport));
const eligible=(c,b)=>active(b)&&field(c,b)&&!closureOn(c,b.date)&&
  !c.games?.some(g=>g.bookingId===b.id&&!g.cancelled)&&!c.matches?.some(m=>m.bookingId===b.id);
function booking(s,item){
  const c=s.byCenter.get(item.centerId),host=s.byId.get(item.host);
  if(!c||!host)return;
  if(!s.linked.has(item))s.linked.set(item,c.bookings.find(b=>b.userId===host.uid&&same(b,item)&&
    (item.bookingId?item.bookingId===b.id:!b.createdAt||b.createdAt>=item.at)&&
    (item.shareCents==null||item.shareCents<=b.total)&&eligible(c,b)));
  return s.linked.get(item);
}
function nearby(s,r,centerId){
  if(r.radius===0)return centerId===r.centerId;
  return distance(s.byCenter.get(r.centerId),s.byCenter.get(centerId))<=r.radius;
}
// Indicizza una sola volta gli impegni nei giorni selezionabili, anche su altre sedi.
// Nessun dettaglio di prenotazione esce da questo controllo.
function conflicts(s){
  const found=new Map();
  function add(uid,b){
    if(!uid)return;
    if(!found.has(uid))found.set(uid,[]);
    found.get(uid).push(b);
  }
  for(const c of s.byCenter.values()){
    const day=new Map();
    for(const b of c.bookings)if(active(b)&&s.days.has(b.date)){
      add(b.userId,b);
      day.set(b.id,b);
    }
    for(const g of c.games||[])if(!g.cancelled&&day.has(g.bookingId))
      for(const p of g.players||[])add(p.uid,day.get(g.bookingId));
    for(const m of c.matches||[])if(day.has(m.bookingId))
      for(const p of m.players||[])if(p.answer==="yes")add(p.uid,day.get(m.bookingId));
  }
  return found;
}
function busy(s,pid,slot,omit){
  const player=s.byId.get(pid);
  if(!player)return true;
  if(s.groups.some(g=>g!==omit&&g.players.includes(pid)&&overlap(g,slot))||
     s.calls.some(x=>x.guest===pid&&overlap(x,slot)&&booking(s,x)))return true;
  s.commitments??=conflicts(s);
  return !!s.commitments.get(player.uid)?.some(b=>overlap(b,slot));
}
function fits(s,x,r){
  return r?.alerts&&r.pid!==x.host&&contains(r,x)&&levelFits(r.level,x.level)&&
    (x.role==="Giocatore"||x.role===r.role)&&nearby(s,r,x.centerId)&&!busy(s,r.pid,x);
}
const current=(s,pid,date=s.clock.today)=>s.requests.find(r=>r.pid===pid&&r.date===date&&available(r,s));
const invite=(s,x,pid)=>!x.closed&&!x.guest&&upcoming(x,s)&&!!booking(s,x)&&fits(s,x,current(s,pid,x.date));
const sameCall=(x,centerId,bookingId)=>x.centerId===centerId&&x.bookingId===bookingId;
const openFor=(s,centerId,bookingId)=>s.calls.some(x=>!x.closed&&sameCall(x,centerId,bookingId));
function offer(ctx,s,x,r){
  if(x.closed||x.guest||!upcoming(x,s)||x.invited.includes(r.pid)||x.dismissed.includes(r.pid)||
     !booking(s,x)||!fits(s,x,r))return;
  // La ricerca riaperta resta visibile, senza un secondo avviso per la stessa prenotazione.
  if(s.calls.some(old=>old.closed&&sameCall(old,x.centerId,x.bookingId)&&old.invited.includes(r.pid)))return;
  x.invited.push(r.pid);
  (x.sentAt??=[]).push(s.clock.now);
  ctx.notify(r.pid,"SOS "+x.role.toLowerCase()+" · "+title(x)+" · "+s.byCenter.get(x.centerId).name+
    (x.free?" · Quota offerta da chi prenota.":x.shareCents?" · Quota "+(x.shareCents/100).toFixed(2).replace(".",",")+" €.":".")+
    " Apri Stasera per rispondere.");
}
function options(s,r){
  const found=[];
  const grouped=new Set(s.groups.filter(g=>future(g,s.clock)).flatMap(g=>g.players));
  const pool=s.requests.filter(p=>p.group&&!grouped.has(p.pid)&&r.sport===p.sport&&p.size===r.size&&p.minutes===r.minutes&&overlap(p,r)&&levelFits(p.level,r.level));
  if(grouped.has(r.pid))return;
  for(const c of s.byCenter.values()){
    if(!nearby(s,r,c.id))continue;
    const dist=distance(s.byCenter.get(r.centerId),c);
    const day={...c,bookings:c.bookings.filter(b=>b.date===r.date),waitlist:(c.waitlist||[]).filter(w=>w.date===r.date)};
    const near=pool.filter(p=>nearby(s,p,c.id));
    for(const resource of c.resources.filter(f=>publicPitch(f,r.sport))){
      const player={role:"player"};
      const args={date:r.date,resourceId:resource.id,minutes:r.minutes};
      const available=slots(day,player,args,s.clock);
      for(const start of available){
        const slot={date:r.date,sport:r.sport,resourceId:resource.id,start,end:hour(mins(start)+r.minutes)};
        if(!future(slot,s.clock)||!contains(r,slot)||busy(s,r.pid,slot))continue;
        const peers=near.filter(p=>contains(p,slot)&&!busy(s,p.pid,slot));
        const {total}=quote(c,player,slot,s.clock);
        // Il livello aperto non deve unire due persone con preferenze incompatibili.
        const bands=r.level===levels[0]?levels.slice(1):[r.level];
        for(const band of bands){
          const candidates=peers.filter(p=>levelFits(band,p.level));
          const volunteer=candidates.find(p=>p.captain);
          const chosen=new Set([r.pid]);
          if(volunteer)chosen.add(volunteer.pid);
          for(const p of candidates){
            if(chosen.size===r.size)break;
            chosen.add(p.pid);
          }
          found.push({...slot,centerId:c.id,players:[...chosen],total,dist,volunteer:!!volunteer});
        }
      }
    }
  }
  return found.sort((a,b)=>b.players.length-a.players.length||Number(b.volunteer)-Number(a.volunteer)||a.start.localeCompare(b.start)||
    a.dist-b.dist||a.total-b.total||a.centerId.localeCompare(b.centerId))[0];
}
function assemble(ctx,s,r){
  if(!r.group)return;
  const best=options(s,r);
  if(!best||best.players.length!==r.size)return;
  const host=best.players.find(id=>current(s,id)?.captain);
  if(!host)return;
  const group={...times(best),id:ctx.id(),centerId:best.centerId,players:best.players,size:r.size,host,at:s.clock.now,total:best.total};
  s.groups.push(group);
  for(const p of s.requests)if(group.players.includes(p.pid))p.group=false;
  for(const id of group.players)ctx.notify(id,title(group)+" · Gruppo completo. "+
    (id===host?"Rivedi prezzo e disponibilità in Stasera per prenotare il campo.":"Attendi la conferma del campo in Stasera."));
}
function summary(s,item){
  const c=s.byCenter.get(item.centerId);
  return {date:item.date,start:item.start,end:item.end,sport:item.sport,
    venue:c?.name||"Centro non disponibile",city:c?.city||"",field:field(c,item)?.name||""};
}
function suggestion(s,r,p){
  const c=s.byCenter.get(p.centerId);
  const captain=p.players.find(id=>current(s,id)?.captain);
  return {...summary(s,p),total:p.total,km:kmLabel(distance(s.byCenter.get(r.centerId),c)),
    count:p.players.length,needsCaptain:!captain};
}
function groupView(s,g,pid){
  const c=s.byCenter.get(g.centerId),b=booking(s,g);
  const lead=g.host===pid;
  const data={...summary(s,g),id:g.id,lead,confirmed:!!b,total:g.total,
    host:s.byId.get(g.host)?.alias,players:g.players.map(id=>s.byId.get(id)?.alias||"Giocatore")};
  if(b)return data;
  // Nei gruppi precedenti la dimensione è ancora nella disponibilità del capitano.
  const size=g.size??current(s,g.host)?.size;
  if(!size||size<2||g.players.length!==size||g.players.some(id=>!s.byId.has(id)))
    return {...data,unavailable:true,incomplete:true};
  const minutes=mins(g.end)-mins(g.start);
  const player={role:"player"};
  if(!field(c,g)||g.players.some(id=>busy(s,id,g,g))||
     !slots(c,player,{date:g.date,resourceId:g.resourceId,minutes},s.clock).includes(g.start))
    return {...data,unavailable:true};
  data.total=quote(c,player,g,s.clock).total;
  if(lead)data.href="/area?"+new URLSearchParams({vista:"book",da:"portale",campo:g.resourceId,
    sport:g.sport,data:g.date,ora:g.start,durata:minutes,center:g.centerId});
  return data;
}

const byTime=(a,b)=>(a.date+a.start).localeCompare(b.date+b.start);
export function staseraView(ctx){
  if(!ctx.me||ctx.me.hidden||ctx.me.uid!==ctx.account.id)return {};
  const s=env(ctx),pid=ctx.me.id;
  const mineRequests=s.requests.filter(r=>r.pid===pid&&available(r,s)).sort((a,b)=>a.date.localeCompare(b.date));
  const r=mineRequests[0];
  const places=ctx.centers.map(c=>({id:c.id,name:c.name,
    sports:[...new Set(c.resources.filter(f=>f.active&&f.public!==false).flatMap(f=>f.sports))],
    mapped:validPoint(c)})).filter(c=>c.sports.length);
  const mine=ctx.centers.flatMap(c=>c.bookings.filter(b=>b.userId===ctx.account.id&&upcoming(b,s)&&eligible(c,b)&&
    !openFor(s,c.id,b.id))
    .map(b=>({...summary(s,{...b,centerId:c.id}),bookingId:b.id,centerId:c.id,total:b.total}))).sort(byTime);
  const calls=[];
  for(const x of s.calls){
    if(!upcoming(x,s)||x.closed)continue;
    const host=x.host===pid,joined=x.guest===pid;
    if(!host&&!joined&&(!invite(s,x,pid)||x.dismissed.includes(pid)))continue;
    const valid=!!booking(s,x);
    calls.push({...summary(s,x),id:x.id,role:x.role,level:x.level,free:x.free,shareCents:x.shareCents??null,
      host,joined,valid,taken:!!x.guest,
      ...(host?{guest:s.byId.get(x.guest)?.alias,invited:x.invited.length}:{}),
      ...(joined?{organizer:s.byId.get(x.host)?.alias}:{})});
  }
  const group=s.groups.find(g=>future(g,s.clock)&&g.players.includes(pid));
  const result={places,mine,calls:calls.sort(byTime),days:[...s.days]};
  if(r&&(r.group||r.alerts||group)){
    const {pid:_,...preferences}=r;
    result.preferences={...preferences,dates:mineRequests.map(x=>x.date)};
    if(r.group&&!group){
      const best=options(s,r);
      if(best)result.best=suggestion(s,r,best);
    }
  }
  if(group)result.group=groupView(s,group,pid);
  return result;
}

export function staseraPlayers(ctx,centerId,bookingId){
  const s=env(ctx),ids=new Set();
  for(const x of [...s.groups,...s.calls]){
    if(x.centerId!==centerId||x.closed||booking(s,x)?.id!==bookingId)continue;
    for(const id of x.players||[x.host,x.guest])if(s.byId.has(id))ids.add(id);
  }
  return [...ids];
}
// Il dispatcher filtra anche le preferenze del dispositivo, la scadenza,
// il consenso ai push e gli eventi già consegnati. Nessun testo personale.
export function staseraPush(ctx,uid){
  const pid=ctx.db.people.find(p=>p.uid===uid&&!p.hidden)?.id;
  if(!pid||!ctx.db.stasera)return [];
  const s=env(ctx),out=[];
  const prefs=ctx.pushPrefs;
  if(!s.requests.some(r=>r.pid===pid&&r.push===true&&available(r,s)))return [];
  const folded=v=>String(v||"").normalize("NFC").trim().replace(/\s+/g," ").toLocaleLowerCase("it-IT");
  const add=(x,at)=>{
    const request=current(s,pid,x.date);
    if(request?.push!==true||!(Date.parse(at)>=Date.parse(request.pushSince)))return;
    if(prefs){
      const c=s.byCenter.get(x.centerId);
      if(!c||prefs.games!==true||!Array.isArray(prefs.cities)||
        !prefs.cities.some(city=>folded(city)===folded(c.city))||
        prefs.sport&&folded(prefs.sport)!==folded(x.sport)||
        !(Date.parse(at)>=Date.parse(prefs.since?.games)))return;
    }
    out.push({id:"stasera-"+x.id,at,category:"games",tab:"club",centerId:x.centerId});
  };
  for(const x of s.calls){
    const i=x.invited.indexOf(pid);
    if(i>=0&&!x.dismissed.includes(pid)&&invite(s,x,pid))add(x,x.sentAt?.[i]||x.at);
  }
  for(const g of s.groups){
    if(future(g,s.clock)&&g.players.includes(pid)&&s.byCenter.has(g.centerId)&&!groupView(s,g,pid).unavailable)add(g,g.at);
  }
  return out;
}
function choose(ctx,s,input){
  const {centerId,sport,start,end,minutes,size,radius,role,level}=input;
  const c=s.byCenter.get(centerId);
  need(c&&typeof sport==="string"&&c.resources.some(f=>publicPitch(f,sport)),"Seleziona un centro e uno sport disponibili.");
  need([0,5,10,20,30,50].includes(radius),"Controlla il raggio di ricerca.");
  need(allowedRole(sport,role)&&levels.includes(level),"Verifica il ruolo e il livello.");
  need(timeOk(start)&&(timeOk(end)||end==="24:00")&&start<end,"Verifica la fascia oraria.");
  const group=input.group===true,alerts=input.alerts===true;
  need(alerts||group,"Attiva la ricerca di un gruppo o gli avvisi SOS.");
  const dates=input.dates===undefined?[s.clock.today]:input.dates;
  need(Array.isArray(dates)&&dates.length>0&&dates.length<=s.days.size&&new Set(dates).size===dates.length&&
    dates.every(day=>s.days.has(day)),"Scegli i giorni disponibili entro le prossime tre settimane.");
  const today=dates.includes(s.clock.today);
  need(!today||end>s.clock.time,"Per oggi scegli una fascia che non sia già trascorsa.");
  need(!group||today,"La ricerca di un gruppo richiede la disponibilità per oggi.");
  need(alerts||dates.length===1,"Per gli altri giorni attiva gli inviti SOS.");
  need([60,90].includes(minutes)&&(!group||mins(end)-mins(start)>=minutes),"Lascia abbastanza tempo per la partita.");
  need(Number.isInteger(size)&&size>=2&&size<=30,"Scegli un gruppo da 2 a 30 persone.");
  const pid=ctx.me.id;
  need(!s.groups.some(g=>future(g,s.clock)&&g.players.includes(pid)),"Esci prima dal gruppo che hai trovato.");
  const selected=new Map(dates.map(date=>{
    const inGroup=group&&date===s.clock.today;
    const next={pid,centerId,sport,start,end,minutes,size,radius,role,level,date,group:inGroup,
      alerts,captain:inGroup&&input.captain===true};
    if(input.push===true){
      // Aggiungere una data non deve scartare gli inviti ancora in coda per
      // le altre. Dopo revoca o cambio dei criteri valgono solo i nuovi avvisi.
      const prev=current(s,pid,date);
      const unchanged=prev?.push===true&&Number.isFinite(Date.parse(prev.pushSince))&&
        Object.keys(next).every(key=>prev[key]===next[key]);
      next.push=true;
      next.pushSince=unchanged?prev.pushSince:s.clock.now;
    }
    return [date,next];
  }));
  s.requests=s.requests.filter(r=>r.pid!==pid);
  s.requests.push(...selected.values());
  if(alerts)for(const x of s.calls)if(selected.has(x.date))offer(ctx,s,x,selected.get(x.date));
  if(group)assemble(ctx,s,selected.get(s.clock.today));
  return dates.length===1&&today?"Disponibilità aggiornata per oggi.":"Disponibilità aggiornata per i giorni selezionati.";
}
function openCall(ctx,s,input){
  const {centerId,bookingId,role,level}=input;
  const c=s.byCenter.get(centerId);
  const b=c?.bookings.find(x=>x.id===bookingId&&x.userId===ctx.account.id);
  need(b&&upcoming(b,s)&&eligible(c,b),"Seleziona una tua prenotazione confermata entro tre settimane.");
  if(input.expected!==undefined)need(input.expected&&["date","start","end","sport","total"].every(k=>input.expected[k]===b[k])&&
    input.expected.field===field(c,b).name,"La partita è cambiata. Aggiorna il Club e ricontrolla i dettagli.");
  const {shareCents}=input;
  // La quota è informativa. Non si modificano i pagamenti né il prezzo del campo.
  if(input.expected!==undefined)need(input.free===true||shareCents!=null,"Indica una quota o offrila tu.");
  if(shareCents!=null)need(input.free!==true&&Number.isSafeInteger(shareCents)&&shareCents>0&&
    Number.isSafeInteger(b.total)&&shareCents<=b.total,"Indica una quota positiva entro il totale della prenotazione.");
  need(allowedRole(b.sport,role)&&levels.includes(level),"Verifica il ruolo e il livello.");
  need(!openFor(s,centerId,bookingId),"Hai già un SOS attivo per questa prenotazione.");
  const previous=s.calls.filter(x=>sameCall(x,centerId,bookingId));
  // Nuovo ID per invalidare le risposte vecchie. Chi ha già detto di no non viene richiamato.
  const dismissed=[...new Set(previous.flatMap(x=>x.dismissed))];
  const x={...times(b),id:ctx.id(),host:ctx.me.id,centerId,bookingId,role,level,free:input.free===true,
    ...(shareCents!=null?{shareCents}:{}),at:s.clock.now,invited:[],dismissed};
  s.calls.push(x);
  for(const r of s.requests)offer(ctx,s,x,r);
  if(previous.length)return "SOS riaperto. Avvisiamo solo chi non ha già ricevuto l’invito.";
  return x.invited.length?"SOS inviato alle persone compatibili.":"SOS attivo. Avviseremo chi si rende disponibile.";
}
function answer(ctx,s,input){
  const x=s.calls.find(item=>item.id===input.id),pid=ctx.me.id;
  need(x&&!x.closed&&upcoming(x,s),"Questa richiesta non è più attiva.");
  if(input.type==="stasera.close"){
    need(x.host===pid,"Solo chi ha prenotato può ritirare l’SOS.");
    if(x.guest)ctx.notify(x.guest,title(x)+" · L’organizzatore ha ritirato la richiesta. L’invito è annullato.");
    x.closed=true;
    delete x.guest;
    return "SOS ritirato. La prenotazione resta attiva e puoi inviare un nuovo SOS.";
  }
  if(input.type==="stasera.leave"){
    need(x.guest===pid,"Non risulti presente.");
    delete x.guest;
    x.dismissed.push(pid);
    ctx.notify(x.host,title(x)+" · Il posto è tornato libero.");
    for(const r of s.requests)offer(ctx,s,x,r);
    return "Rinuncia registrata. Abbiamo avvisato chi organizza.";
  }
  need(invite(s,x,pid)&&!x.dismissed.includes(pid),"Invito scaduto, posto occupato o disponibilità non compatibile.");
  if(input.type==="stasera.dismiss"){
    x.dismissed.push(pid);
    return "Proposta rimossa.";
  }
  need(input.type==="stasera.join","Operazione non disponibile.");
  need(x.shareCents==null||input.shareCents===x.shareCents,"Rileggi e conferma la quota della partita.");
  x.guest=pid;
  ctx.notify(x.host,title(x)+" · Un giocatore ha accettato il tuo invito.");
  return "Posto confermato. Trovi qui i dettagli della partita.";
}
function leaveGroup(ctx,s,g,pid){
  const b=booking(s,g);
  const disband=!b||pid===g.host;
  if(disband)s.groups=s.groups.filter(item=>item!==g);
  else g.players=g.players.filter(id=>id!==pid);
  for(const id of g.players)if(id!==pid)ctx.notify?.(id,title(g)+(disband?
    " · Il gruppo si è sciolto. Controlla la tua disponibilità.":" · Una persona ha rinunciato. Puoi usare SOS per trovare un sostituto."));
}
// Uscire dal Club ha gli stessi effetti dell’uscita dal gruppo. La pulizia
// automatica può non avere l’agenda: in quel caso groupView ricontrolla la capienza.
export function leaveUpcomingGroups(ctx,pid){
  if(!ctx.centers||!ctx.db.stasera?.groups?.length)return;
  const s=env(ctx);
  for(const g of s.groups)if(future(g,s.clock)&&g.players.includes(pid))leaveGroup(ctx,s,g,pid);
  ctx.db.stasera.groups=s.groups;
}
export function staseraAction(ctx,input){
  need(ctx.me?.uid&&!ctx.me.hidden&&ctx.me.uid===ctx.account.id,"Attiva il profilo Club per partecipare.");
  const s=env(ctx),pid=ctx.me.id;
  // Durata breve per la ricerca. Un breve storico dei soli abbinamenti
  // permette al centro di controllare l'elenco dei presenti dopo la gara.
  s.requests=s.requests.filter(r=>available(r,s)&&s.byId.has(r.pid));
  const since=new Date(Date.parse(s.clock.today)-14*86400000).toISOString().slice(0,10);
  s.groups=s.groups.filter(g=>g.date>=since);
  s.calls=s.calls.filter(x=>x.date>=since);
  let result;
  if(input.type==="stasera.search")result=choose(ctx,s,input);
  else if(input.type==="stasera.silence"){
    const rows=s.requests.filter(r=>r.pid===pid);
    need(rows.length,"Non c’è una ricerca attiva.");
    for(const r of rows){
      delete r.push;
      delete r.pushSince;
      r.alerts=false;
    }
    s.requests=s.requests.filter(r=>r.pid!==pid||r.date===s.clock.today);
    result="Avvisi di ricerca disattivati. Il gruppo resta confermato.";
  }else if(input.type==="stasera.stop"){
    const group=s.groups.find(g=>future(g,s.clock)&&g.players.includes(pid));
    if(group)leaveGroup(ctx,s,group,pid);
    s.requests=s.requests.filter(r=>r.pid!==pid);
    result="Ricerca interrotta. Le prenotazioni restano invariate.";
  }else if(input.type==="stasera.open")result=openCall(ctx,s,input);
  else result=answer(ctx,s,input);
  ctx.db.stasera={requests:s.requests,groups:s.groups,calls:s.calls};
  return result;
}

// Dati generati solo per l'anteprima isolata con utenti e prenotazioni fittizi.
export function staseraSeed(ctx){
  const c=ctx.centers[0],host=ctx.db.people.find(p=>p.id!==ctx.me?.id&&
    c?.bookings.some(b=>b.userId===p.uid&&eligible(c,b)&&future(b,ctx.clock)));
  if(!host||!ctx.me)return;
  const b=c.bookings.find(b=>b.userId===host.uid&&eligible(c,b)&&future(b,ctx.clock));
  const role=football(b.sport)?"Portiere":"Giocatore";
  const run=(person,input)=>staseraAction({...ctx,me:person,account:{id:person.uid}},input);
  const search={type:"stasera.search",centerId:c.id,sport:b.sport,start:"18:00",end:"23:00",minutes:60,
    size:football(b.sport)?10:4,radius:10,role:"Giocatore",level:"Intermedio",group:true,alerts:false,captain:false};
  for(const person of ctx.db.people.filter(p=>![ctx.me.id,host.id].includes(p.id)).slice(0,search.size-1))run(person,search);
  run(ctx.me,{...search,role,alerts:true,group:false});
  run(host,{type:"stasera.open",centerId:c.id,bookingId:b.id,role,level:search.level,free:true});
}
