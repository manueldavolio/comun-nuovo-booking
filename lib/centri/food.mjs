import {closureOn} from "./book.mjs";
import {practiceId} from "../portale/venues.mjs";

// Sala e menu indipendenti per centro. Orari civili del centro, importi in centesimi.
function ensure(ok, text) { if (!ok) throw new Error(text); }
function text(x, max, required = false) {
  const s = typeof x === 'string' ? x.trim() : '';
  ensure(s.length <= max && (!required || s), 'Controlla i campi del modulo');
  return s;
}
function number(x, min, max) {
  ensure(Number.isInteger(x) && x >= min && x <= max, 'Valore numerico non valido');
  return x;
}
function minutes(s) {
  ensure(typeof s === 'string' && /^([01]\d|2[0-3]):(00|30)$/.test(s), 'Scegli un orario a intervalli di 30 minuti');
  return +s.slice(0,2)*60 + +s.slice(3);
}
function format(m) { return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'); }
function day(d) {
  const t = new Date(d+'T12:00Z');
  ensure(typeof d === 'string' && Number.isFinite(t.getTime()) && t.toISOString().slice(0,10) === d, 'Data non valida');
  return t.getUTCDay();
}
function staff(u) { return ['staff','manager','owner'].includes(u?.role); }
function manager(u) { return ['manager','owner'].includes(u?.role); }
function active(r) { return ['reserved','seated'].includes(r.status); }
function defaults(demo) {
  return {
    enabled:!!demo, title:'Club House', opening:'11:00', closing:'23:30', minutes:90,
    days:[1,2,3,4,5,6,0], discount:demo?10:0, capacity:40,
    menu:demo ? [
      ['Pizza','Margherita','Pomodoro, fiordilatte, basilico',800],
      ['Pizza','Diavola','Pomodoro, mozzarella, salame piccante',950],
      ['Cucina','Club sandwich','Pollo alla griglia, insalata, pomodoro e maionese',900],
      ['Cucina','Insalata mediterranea','Feta, cetriolo, olive, pomodorini e origano',850],
      ['Da bere','Limonata della casa','Limone e menta fresca · 33 cl',350],
      ['Da bere','Acqua minerale','Naturale o frizzante · 50 cl',150]
    ].map(([category,name,detail,price],i)=>({id:'m'+i,category,name,detail,price,active:true})) : [],
    reservations:[]
  };
}
export function seedFood(c,ctx) { c.food ??= defaults(true); return c.food; }
function eligible(c,r) {
  return !!r.bookingId && c.bookings.some(b=>b.id===r.bookingId && b.status==='confirmed'
    && b.date===r.date && (r.desk || (b.userId && b.userId===r.userId)));
}
function priced(c,r) {
  if (!active(r)) return {...r};
  const discount = eligible(c,r) ? r.rate : 0;
  return {...r,discount,total:r.subtotal-Math.round(r.subtotal*discount/100)};
}
export function foodView(c,u,ctx) {
  const f = c.food ?? defaults(c.demo);
  const admin = staff(u);
  return {food:{
    ...f,menu:f.menu.filter(i=>admin || (f.enabled && i.active)),
    reservations:f.reservations.filter(r=>admin || (u?.id && r.userId===u.id)).map(r=>priced(c,r)),
    occupancy:f.reservations.filter(r=>active(r) && r.date>=ctx.today)
      .map(({date,start,end,guests})=>({date,start,end,guests}))
  }};
}
function capacity(rows,date,start,end,guests,limit) {
  for(let m=minutes(start); m<minutes(end); m+=30) {
    const t=format(m);
    const used=rows.reduce((n,r)=>n+(active(r)&&r.date===date&&r.start<=t&&t<r.end?r.guests:0),0);
    ensure(used+guests<=limit,'Posti insufficienti per questo turno. Prova un altro orario.');
  }
}
function settings(f,a,ctx) {
  const opening=minutes(a.opening), closing=minutes(a.closing);
  const duration=number(a.minutes,30,240);
  ensure(duration%30===0 && opening+duration<=closing,'Verifica apertura, durata del turno e chiusura');
  ensure(Array.isArray(a.days) && a.days.length>0 && a.days.length<=7,'Seleziona almeno un giorno');
  const days=[...new Set(a.days.map(x=>number(x,0,6)))];
  const limit=number(a.capacity,1,1000);
  for(const r of f.reservations) {
    if(!active(r) || r.date<ctx.today || (r.date===ctx.today && r.end<=ctx.time)) continue;
    ensure(days.includes(day(r.date)) && a.opening<=r.start && r.end<=a.closing,
      'Esiste già un tavolo confermato fuori dai nuovi orari');
    if(limit<f.capacity) capacity(f.reservations,r.date,r.start,r.end,0,limit);
  }
  Object.assign(f,{enabled:a.enabled===true,title:text(a.title,60,true),days,minutes:duration,
    opening:a.opening,closing:a.closing,capacity:limit,discount:number(a.discount,0,100)});
  return {enabled:f.enabled};
}
function item(f,a,ctx) {
  const i=a.id?f.menu.findIndex(p=>p.id===a.id):-1;
  ensure(!a.id || i!==-1,'Voce non trovata');
  const p={id:a.id||ctx.id(),name:text(a.name,60,true),category:text(a.category,40,true),
    detail:text(a.detail,200),price:number(a.price,0,100000),active:a.active===true};
  if(i===-1) f.menu.push(p);
  else f.menu[i]=p;
  return {id:p.id};
}
function notifyFood(c,r,ctx,changed=false) {
  const action={reserved:'confermato',seated:'in servizio',served:'saldato',cancelled:'annullato',absent:'assente'}[r.status];
  const message='Tavolo '+action+' · '+r.date.split('-').reverse().join('/')+' alle '+r.start+' · '+r.guests+' posti';
  for(const userId of [r.userId,changed?null:'staff'].filter(Boolean)){
    c.notifications.push({id:ctx.id(),userId,kind:'food',at:ctx.now,text:message});
  }
}
function order(f,r,items) {
  const lines=items;
  ensure(Array.isArray(lines) && lines.length<=60 && new Set(lines.map(x=>x?.id)).size===lines.length,'Controlla le voci del menu');
  r.items=lines.map(line=>{
    const prior=r.items?.find(i=>i.id===line?.id);
    const listed=f.menu.find(x=>x.id===line?.id && x.active);
    const p=prior||listed;
    ensure(p && (listed||line.qty<=prior.qty),'Voce non disponibile nel menu');
    return {id:p.id,name:p.name,price:p.price,qty:number(line.qty,1,100)};
  });
  r.subtotal=r.items.reduce((s,i)=>s+i.price*i.qty,0);
}
function adjust(c,f,u,a,ctx) {
  ensure(staff(u),'Solo lo staff può aggiornare la comanda');
  const r=f.reservations.find(x=>x.id===a.id);
  ensure(r && active(r),'Comanda già chiusa o non trovata');
  const updated={...r,updatedAt:ctx.now};
  order(f,updated,a.items);
  Object.assign(r,priced(c,updated));
  if (r.userId) c.notifications.push({id:ctx.id(),userId:r.userId,kind:'food',at:ctx.now,
    text:'Comanda aggiornata · '+r.date.split('-').reverse().join('/')+' alle '+r.start});
  return {id:r.id,total:r.total};
}
function reserve(c,f,u,a,ctx) {
  ensure(f.enabled,'Le prenotazioni al tavolo sono sospese');
  const desk=staff(u) && a.desk===true;
  const {date,start}=a;
  ensure(f.days.includes(day(date)),'Servizio chiuso quel giorno');
  ensure(!closureOn(c,date),'Centro chiuso in questa data');
  const endMin=minutes(start)+f.minutes;
  ensure(start>=f.opening && endMin<=minutes(f.closing),'Fuori orario di servizio');
  ensure(date>ctx.today || (date===ctx.today && start>=ctx.time),'Scegli un turno futuro');
  const end=format(endMin), guests=number(a.guests,1,f.capacity);
  capacity(f.reservations,date,start,end,guests,f.capacity);
  const r={date,start,end,guests,desk,userId:desk?null:u.id,bookingId:text(a.bookingId,100),
    name:text(a.name||u.name,80,true),phone:text(a.phone,30,true),note:text(a.note,300),
    createdAt:ctx.now,status:'reserved',rate:0};
  ensure(/^[0-9+(). /-]+$/.test(r.phone)&&r.phone.replace(/\D/g,'').length>=6,'Numero di telefono non valido');
  if(r.bookingId) {
    ensure(eligible(c,r),'Seleziona una prenotazione campo valida per la stessa data');
    ensure(!f.reservations.some(x=>x.bookingId===r.bookingId && !['cancelled','absent'].includes(x.status)),
      'A questa partita è già associato un tavolo');
    r.rate=f.discount;
  }
  order(f,r,a.items??[]);
  r.id=ctx.id();
  const result=priced(c,r);
  f.reservations.push(result);
  notifyFood(c,result,ctx);
  return {id:r.id,total:result.total};
}
function status(c,f,u,a,ctx) {
  const r=f.reservations.find(x=>x.id===a.id);
  ensure(r && (staff(u)||r.userId===u.id),'Tavolo non trovato');
  if(!staff(u)) ensure(a.status==='cancelled' && (r.date>ctx.today || (r.date===ctx.today && r.start>ctx.time)),
    'Contatta il centro per modificare il tavolo');
  ensure(({reserved:['seated','cancelled','absent'],seated:['served']})[r.status]?.includes(a.status),
    'Questo cambio di stato non è consentito');
  const updated=priced(c,r);
  if(a.status==='served') {
    ensure(['cash','card'].includes(a.method),'Seleziona un metodo di pagamento');
    ensure(a.total===updated.total,'Il totale è cambiato. Aggiorna la pagina prima di incassare.');
    updated.method=a.method; updated.paidAt=ctx.now;
  }
  Object.assign(r,updated,{status:a.status,updatedAt:ctx.now});
  notifyFood(c,r,ctx,staff(u));
  return {id:r.id,status:r.status};
}
export function foodAction(c,u,a,ctx) {
  ensure(u?.id,'Accedi per continuare');
  const f=c.food??defaults(c.demo);
  let result;
  if(a.type==='food.reserve') result=reserve(c,f,u,a,ctx);
  else if(a.type==='food.order') result=adjust(c,f,u,a,ctx);
  else if(a.type==='food.status') result=status(c,f,u,a,ctx);
  else {
    ensure(manager(u),'Solo i responsabili possono modificare menu e sala');
    if(a.type==='food.practiceMenu') {
      // The practice adapter projects a private venue into the ordinary manager workflow.
      ensure(practiceId(c.id)&&c.application?.status==='practice'&&c.listed===false,
        'Menu di prova disponibile solo nella demo privata');
      ensure(f.menu.length===0,'Il menu ha già delle voci. Nessun prodotto è stato sostituito.');
      f.menu=defaults(true).menu.map(dish=>({...dish,id:ctx.id()}));
      f.enabled=true;
      result={added:f.menu.length};
    }
    else if(a.type==='food.item') result=item(f,a,ctx);
    else if(a.type==='food.settings') result=settings(f,a,ctx);
    else throw new Error('Azione ristorante non valida');
  }
  c.food=f;
  return result;
}
