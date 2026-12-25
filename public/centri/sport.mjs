const labels={present:"Presente",absent:"Assente",clear:"Da verificare"};
const dayLabel=day=>day.split("-").reverse().join("/");
const shift=(day,step)=>new Date(Date.parse(day)+step*86400000).toISOString().slice(0,10);
const ruleText=hours=>hours?"Almeno "+hours+(hours===1?" ora":" ore")+" prima dell’inizio":"Fino all’inizio della prenotazione";

function state(h){
  const key=JSON.stringify([h.c.id,h.u.id,h.c.sport.manage]);
  if(h.sportUI?.key!==key)h.sportUI={key,day:h.today,panel:h.c.sport.manage?"attendance":"ranking"};
  return h.sportUI;
}
function figures(items){
  return '<div class="sp-figures">'+items.map(([name,value])=>'<div><b>'+value+'</b><small>'+name+'</small></div>').join("")+'</div>';
}

function ranking(h){
  const {esc:e,icon}=h,s=h.c.sport;
  const myScores=s.ratings.map(r=>`
    <div class="sp-score">
      <div class="spread"><h3>${e(r.sport)}</h3><span class="sp-points">${r.points} <small>Elo</small></span></div>
      <small>Ultima partita · ${r.delta>0?"+":""}${r.delta} punti</small>
      ${figures([["Vinte",r.wins],["Pari",r.draws],["Perse",r.played-r.draws-r.wins]])}
    </div>`).join("");
  const tables=s.boards.map(({sport,players})=>{
    let rank=0;
    return `<div class="stack"><h3>${e(sport)}</h3>
      <ol class="sp-board">${players.map((p,i)=>{
        if(!i||players[i-1].points!==p.points)rank=i+1;
        return `<li class="${p.mine?"sp-me":""}"><span>${rank}°</span><div><b>${e(p.name)}${p.mine?" · Tu":""}</b><small>${p.played===1?"1 partita":p.played+" partite"}</small></div><strong>${p.points}</strong></li>`;
      }).join("")}</ol></div>`;
  }).join("");
  return `<div class="sp-columns">
    <section class="card stack">
      <h2>${icon("chart",20)} Il tuo punteggio</h2>
      ${myScores||'<p class="muted">Conferma una convocazione in Squadre. Vedrai i primi punti quando il capitano registra il risultato.</p>'}
      ${s.profile?`<p class="muted">${s.visible?"In classifica mostri il nome del profilo sportivo, i punti e il numero di partite.":"Il punteggio è privato. Puoi mostrare in classifica il nome del profilo sportivo, i punti e il numero di partite."}</p>
        <button class="btn ${s.visible?"":"primary"}" data-sp-visible>${s.visible?"Esci dalla classifica":"Entra in classifica"}</button>`
        :'<button class="btn primary" data-nav="team">Completa il profilo in Squadre</button>'}
      <details class="sp-info"><summary>Come si calcolano i punti?</summary>
        <p>Parti da 1.000 punti per sport. Il metodo Elo confronta le medie delle due squadre. Battere una squadra più forte vale di più. Se manca la rosa avversaria, la sua media vale 1.000.</p>
        <p>Contano le partite di squadra con un risultato registrato dal capitano. Il calcolo include chi ha confermato, salvo assenze registrate. Un risultato corretto aggiorna anche le partite successive.</p>
      </details>
    </section>
    <section class="card stack">
      <h2>${icon("trophy",20)} Classifica del centro</h2>
      ${tables||'<p class="muted">Qui compariranno i giocatori che scelgono di partecipare dopo la prima partita con un risultato.</p>'}
      <small>Solo i partecipanti che hanno scelto di comparire. A parità di punti si condivide la posizione.</small>
    </section>
  </div>`;
}

function personal(h){
  const s=h.c.sport,{present,absent,percent}=s.reliability;
  return `<div class="sp-columns">
    <section class="card stack">
      <h2>Le tue presenze</h2>
      ${figures([["Presenze",present],["Assenze",absent],["Affidabilità",percent===null?"—":percent+"%"]])}
      <p class="muted">La percentuale indica a quanti appuntamenti hai partecipato tra quelli verificati dal gestore. La vedete solo tu e la direzione del centro.</p>
      <small>Hai trovato un errore? Chiedi al centro di correggere la registrazione. Le assenze non comportano penalità automatiche.</small>
    </section>
    <section class="card stack">
      <h2>Storico</h2>
      ${s.mine.map(r=>`<div class="spread sp-history"><div><b>${h.esc(r.sport)}</b><small>${h.esc(dayLabel(r.date))} · ${h.esc(r.start)}</small></div><span class="sp-${r.state}">${labels[r.state]}</span></div>`).join("")||'<p class="muted">Nessuna presenza o assenza registrata finora.</p>'}
    </section>
  </div>`;
}

function attendance(h){
  const {esc:e,icon}=h,s=h.c.sport,{day}=state(h);
  const rows=h.c.bookings.filter(b=>b.status==="confirmed"&&b.date===day).sort((a,b)=>a.start.localeCompare(b.start));
  const totals=new Map(s.totals.map(t=>[t.uid,t]));
  let present=0,absent=0,pending=0;
  const cards=rows.map(b=>{
    const field=h.c.resources.find(r=>r.id===b.resourceId)?.name||"Campo";
    const started=b.date+b.start<=h.today+h.time;
    const people=[{key:"booking",name:b.name,uid:b.userId},...s.players.filter(p=>p.bookingId===b.id)];
    const peopleRows=people.map(p=>{
      const current=s.attendance.find(x=>x.bookingId===b.id&&x.key===p.key)?.state||"clear";
      if(current==="present")present++;
      else if(current==="absent")absent++;
      else if(started)pending++;
      const stat=totals.get(p.uid);
      const note=!p.uid?"Senza profilo collegato":stat?`Affidabilità ${stat.percent}% · ${stat.present} su ${stat.present+stat.absent}`:"Nessuno storico";
      return `<div class="sp-person">
        <div><b>${e(p.name)}</b><small>${p.key==="booking"?"Prenotante":"Convocato"} · ${note}</small></div>
        ${started?`<button class="btn sp-${current}" data-sp-booking="${e(b.id)}" data-sp-key="${e(p.key)}" aria-label="${e(p.name)}, ${labels[current]}. Modifica">${labels[current]} ${icon("edit",14)}</button>`:'<small>In programma</small>'}
      </div>`;
    }).join("");
    return `<section class="card stack"><div class="spread"><h3>${e(b.start)}–${e(b.end)}</h3><b>${e(field)} · ${e(b.sport)}</b></div>${peopleRows}</section>`;
  }).join("");
  return `<div class="sp-columns">
    <section class="card stack">
      <h2>Registro presenze</h2>
      <div class="sp-date">
        <button class="square" aria-label="Giorno precedente" data-sp-shift="-1">${icon("chevronLeft",18)}</button>
        <input aria-label="Giorno del registro" type="date" data-sp-day value="${e(day)}" max="${e(h.today)}">
        <button class="square" aria-label="Giorno successivo" data-sp-shift="1" ${day>=h.today?"disabled":""}>${icon("chevronRight",18)}</button>
      </div>
      ${day!==h.today?'<button class="btn" data-sp-shift="0">Torna a oggi</button>':""}
      ${figures([["Presenti",present],["Assenti",absent],["Da verificare",pending]])}
      <small>Segna la presenza dall’inizio della prenotazione e l’assenza solo al termine. Puoi correggere le registrazioni anche nei giorni successivi.</small>
      <small>Il registro comprende chi prenota e chi ha confermato una convocazione in Squadre. L’affidabilità si calcola solo per i profili collegati e resta privata.</small>
    </section>
    <div class="stack">${cards||'<p class="card muted">Nessuna prenotazione confermata in questo giorno.</p>'}</div>
  </div>`;
}

function policy(h){
  const {cancelHours,manage}=h.c.sport;
  return `<section class="card stack sp-rule">
    <h2>Disdetta online</h2>
    <strong>${ruleText(cancelHours)}</strong>
    <p>Questa regola vale per le nuove prenotazioni. Chi ha già prenotato conserva la propria scadenza, visibile nei dettagli della prenotazione.</p>
    <small>Se il termine è scaduto, contatta il centro per annullare. Non sono previste penali automatiche.</small>
    ${manage?'<button class="btn primary" data-sp-policy>Modifica il preavviso</button>':'<button class="btn" data-nav="mine">Le mie prenotazioni</button>'}
  </section>`;
}

export function renderSport(h){
  const s=h.c.sport;
  if(!h.u.id)return '<section class="card stack sp-rule"><h1>Classifica e presenze</h1><p>Accedi per vedere i tuoi risultati e le tue presenze in questo centro.</p><button class="btn primary" data-sp-login>Accedi</button></section>';
  const {panel}=state(h);
  const panels=s.manage?[["attendance","Presenze",attendance],["policy","Disdette",policy],["ranking","Classifica",ranking]]:
    [["ranking","Classifica",ranking],["personal","Presenze",personal],["policy","Disdette",policy]];
  const show=panels.find(x=>x[0]===panel)[2];
  return `<div class="stack sp-root">
    <div class="spread"><h1>${s.manage?"Attività sportive":"Il mio sport"}</h1>
      <div class="tabs" role="group" aria-label="Attività sportive">${panels.map(([key,label])=>`<button data-sp-panel="${key}" aria-pressed="${panel===key}" class="${panel===key?"active":""}">${label}</button>`).join("")}</div>
    </div>${show(h)}
  </div>`;
}

function editPresence(h,id,key){
  const {esc:e}=h,s=h.c.sport;
  const b=h.c.bookings.find(x=>x.id===id);
  const name=key==="booking"?b.name:s.players.find(p=>p.bookingId===id&&p.key===key).name;
  const current=s.attendance.find(x=>x.bookingId===id&&x.key===key)?.state||"clear";
  const finished=b.date+b.end<=h.today+h.time;
  h.modal("Registra presenza",`
    <div><b>${e(name)}</b><small>${e(dayLabel(b.date))} · ${e(b.start)}–${e(b.end)} · ${e(b.sport)}</small></div>
    <label>Stato<select name="state">${Object.entries(labels).map(([v,label])=>`<option value="${v}" ${v===current?"selected":""} ${v==="absent"&&!finished?"disabled":""}>${label}</option>`).join("")}</select></label>
    <small>${finished?"Scegli “Da verificare” per annullare una registrazione.":"Potrai indicare un’assenza al termine dell’orario prenotato."}</small>
    <button class="btn primary">Salva</button>`,async values=>{
      if(values.state!==current)await h.run({type:"sport.attendance",bookingId:id,key,state:values.state});
    });
}

export function bindSport(h){
  const root=document.querySelector("#courts");
  for(const el of root.querySelectorAll("[data-sp-panel]"))el.onclick=()=>{
    state(h).panel=el.dataset.spPanel;h.render();
  };
  for(const el of root.querySelectorAll("[data-sp-shift]"))el.onclick=()=>{
    const step=Number(el.dataset.spShift);
    state(h).day=step?shift(state(h).day,step):h.today;h.render();
  };
  const day=root.querySelector("[data-sp-day]");
  if(day)day.onchange=()=>{
    if(day.value&&day.value<=h.today)state(h).day=day.value;
    h.render();
  };
  for(const el of root.querySelectorAll("[data-sp-booking]"))el.onclick=()=>editPresence(h,el.dataset.spBooking,el.dataset.spKey);
  const rule=root.querySelector("[data-sp-policy]");
  if(rule)rule.onclick=()=>h.modal("Preavviso per disdire",`
    <label>Ore di preavviso<input name="hours" type="number" min="0" max="168" step="1" value="${h.c.sport.cancelHours}" required inputmode="numeric"></label>
    <p>Inserisci 0 per consentire la disdetta fino all’inizio. Il limite massimo è 168 ore, cioè una settimana.</p>
    <small>Solo per le nuove prenotazioni. Anche chi prenota all’ultimo momento dovrà contattare il centro se il termine è già passato.</small>
    <button class="btn primary">Applica alle nuove prenotazioni</button>`,async values=>{
      await h.run({type:"sport.policy",hours:Number(values.hours)});
    });
  const visibility=root.querySelector("[data-sp-visible]");
  if(visibility)visibility.onclick=async()=>{
    const visible=!h.c.sport.visible;
    visibility.disabled=true;
    try{await h.run({type:"sport.visibility",visible})}
    catch{visibility.disabled=false}
  };
  const login=root.querySelector("[data-sp-login]");
  if(login)login.onclick=()=>h.login();
}
