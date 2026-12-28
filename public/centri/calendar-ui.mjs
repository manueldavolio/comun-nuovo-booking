import {occupancy} from './occupancy.mjs';

// Solo viste del gestore. Le prenotazioni rimangono la fonte di verità per la cassa.
const extras = [
  ['video','video','Riprese BGT'], ['heating','flame','Riscaldamento'],
  ['referee','flag','Arbitro'], ['pizza','pizza','Pizze'], ['drink','coffee','Bevande']
];

export function serviceIndex(center) {
  const tables = new Map();
  for (const r of center.food?.reservations || []) {
    if (r.bookingId && ['reserved','seated','served'].includes(r.status)) tables.set(r.bookingId,r);
  }
  return booking => {
    const items = [];
    if (booking.status === 'confirmed') {
      const table = tables.get(booking.id);
      if (table && table.date === booking.date) {
        const guests = table.guests === 1 ? '1 posto' : table.guests+' posti';
        items.push(['dining','Tavolo · '+guests+(table.start?' alle '+table.start:''),table.guests]);
      }
      for (const [key,symbol,title] of extras) {
        const quantity = booking.extras?.[key];
        if (quantity > 0) items.push([symbol,title+(quantity>1?' × '+quantity:'')]);
      }
    }
    if (Number.isSafeInteger(booking.arrivals) && booking.arrivals>0)
      items.unshift(['calendarCheck','Check-in · '+booking.arrivals,booking.arrivals]);
    // Tavolo e ingressi restano leggibili anche sulle colonne strette.
    return items;
  };
}

export function serviceIcons(h,items,expanded=false) {
  if (!items.length) return '';
  const badges = items.map(([symbol,label,count]) =>
    `<span title="${h.esc(label)}" aria-label="${h.esc(label)}">${h.icon(symbol,14)}${expanded?h.esc(label):count?h.esc(count):''}</span>`);
  return `<span class="a-services${expanded?' a-services-detail':''}">${badges.join('')}</span>`;
}

export function sportIcon(sports) {
  const sport = (sports || []).join(' ').toLowerCase();
  if (/calc|football|soccer|futsal/.test(sport)) return 'ball';
  if (/tennis|padel|pickleball|squash/.test(sport)) return 'tennis';
  if (/basket|pallacanestro/.test(sport)) return 'basketball';
  if (/volley|pallavolo/.test(sport)) return 'volleyball';
  if (/sala|event/.test(sport)) return 'users';
  return 'court';
}

export function centerHeading(h) {
  const {name,logo,color}=h.c;
  const accent=/^#[\da-f]{6}$/i.test(color)?color:'#cbfb46';
  const image=typeof logo==='string' && /^https:\/\/[a-z\d.-]+\/[^\s"'<>\\]*$/i.test(logo)
    ?`<img src="${h.esc(logo)}" alt="" referrerpolicy="no-referrer" draggable="false">`:'';
  return `<span class="a-identity" style="--venue:${accent}" title="${h.esc(name)}">
    ${h.icon('court',21)}${image}</span>`;
}

export function agendaTotals(h,days,entries,bookings,verify) {
  const {percent,occupiedMinutes,availableMinutes}=occupancy(h.c,days,entries);
  const scope=days.length>1?'della settimana':'della giornata';
  const time=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
  let paid=0, pending=0, review=0, minutes=0;
  for (const b of bookings) {
    minutes+=time(b.end)-time(b.start);
    paid+=b.paid;
    const balance=Math.max(0,b.total-b.paid);
    if (verify(b)) review+=balance;
    else pending+=balance;
  }
  const hours=n=>(n/60).toLocaleString('it-IT',{maximumFractionDigits:2});
  const hint=percent===null?'Nessuna ora disponibile':hours(occupiedMinutes)+' ore su '+hours(availableMinutes)+' disponibili, esclusi blocchi e chiusure';
  const metric=(title,value,symbol,kind='')=>`<div class="a-figure ${kind}"><small>${h.icon(symbol,15)}${title}</small><strong>${value}</strong></div>`;
  return `<section class="a-dashboard" aria-label="Riepilogo ${scope}">
    ${metric('Incassato',h.eur(paid),'wallet','a-in')}
    ${metric('Da incassare',h.eur(pending),'coins','a-out')}
    ${metric('Prenotazioni',bookings.length,'calendar')}
    ${metric('Ore prenotate',hours(minutes),'clock')}
    <div class="a-figure a-util" title="${hint}"><small>${h.icon('chart',15)}Occupazione</small>
      <strong>${percent===null?'—':percent+'%'}</strong>
      ${percent===null?'':`<meter min="0" max="100" value="${percent}" aria-label="${hint}"></meter>`}
    </div>
    ${review?`<p class="a-review">${h.icon('info',15)}Saldo da verificare · ${h.eur(review)} da importazioni, esclusi dal totale da incassare.</p>`:''}
  </section>`;
}
