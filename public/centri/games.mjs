const games=h=>h.c.games||[];
const own=(h,b)=>games(h).find(g=>g.mine&&g.bookingId===b.id);
const future=(h,b)=>b.date+b.start>h.today+h.time;
const label=(h,b)=>h.date(b.date)+' · '+b.start+'–'+b.end;
const isEligible=(h,b)=>h.u?.id&&b.userId===h.u.id&&b.status==='confirmed'&&future(h,b)&&
  !own(h,b)&&!(h.c.matches||[]).some(m=>m.bookingId===b.id)&&
  !(h.c.closures||[]).some(x=>x.from<=b.date&&b.date<=x.until)&&
  h.c.resources.some(r=>r.id===b.resourceId&&r.public!==false&&r.active&&r.sports.includes(b.sport));
const eligible=h=>h.c.bookings.filter(b=>isEligible(h,b)).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
const field=(h,b)=>b.field||h.c.resources.find(r=>r.id===b.resourceId)?.name||'Campo';
const action=(cmd,text,tone='')=>`<button type="button" class="btn ${tone}" data-game-action="${cmd}">${text}</button>`;
const status=g=>g.paused?'Sospesa':g.closed?'Ricerca chiusa':g.remaining===0?'Al completo':g.remaining===1?'Ultimo posto':g.remaining+' posti liberi';
const summary=(h,g)=>`<div class="gm-summary"><strong>${h.esc(g.sport)} · ${h.esc(field(h,g))}</strong><span>${h.esc(label(h,g))}</span><span>${h.esc(h.c.name)} · ${h.esc(h.c.city)}</span></div>`;
const submit=text=>`<button type="submit" class="btn primary">${text}</button>`;
function showGame(h,id){
  h.go('games');
  const el=[...document.querySelectorAll('article[data-game-id]')].find(x=>x.dataset.gameId===id);
  if(el)el.scrollIntoView({block:'center'});
}

export function gameButton(h,b){
  const existing=own(h,b);
  if(!existing&&!isEligible(h,b))return '';
  return `<button type="button" class="btn" data-game-booking>${h.icon('users',18)} ${existing?'Gestisci partita aperta':'Apri partita'}</button>`;
}
export function bindGameButton(h,form,b){
  const button=form.querySelector('[data-game-booking]');
  if(!button)return;
  button.onclick=()=>{
    const active=own(h,b);
    if(active)showGame(h,active.id);
    else openForm(h,b);
  };
}
function openForm(h,b){
  if(!h.u?.id)return h.login();
  const options=b?[b]:eligible(h);
  if(!options.length){
    const f=h.modal('Apri partita',`<p>Serve una tua prenotazione futura confermata, senza partite già collegate e in un giorno di apertura.</p>
      ${action('book','Prenota un campo','primary')}${action('mine','Vedi le mie prenotazioni')}`);
    f.querySelector('[data-game-action=book]').onclick=()=>h.go('book');
    f.querySelector('[data-game-action=mine]').onclick=()=>h.go('mine');
    return;
  }
  const center=h.c.id;
  const choose=b?summary(h,b):`<label>La tua prenotazione<select name="bookingId" required>${options.map(x=>
    `<option value="${h.esc(x.id)}">${h.esc(label(h,x)+' · '+x.sport+' · '+field(h,x))}</option>`).join('')}</select></label>`;
  h.modal('Apri partita',`${choose}
    <label>Quante persone mancano?<input type="number" min="1" max="30" step="1" value="1" inputmode="numeric" name="capacity" required></label>
    <label>Livello di gioco<select name="level"><option>Tutti i livelli</option><option>Principiante</option><option>Intermedio</option><option>Avanzato</option></select></label>
    <small>Chi si iscrive occupa un solo posto. La ricerca si chiude quando il gruppo è completo e si riapre in caso di rinuncia.</small>
    <small>${h.demo?'Nella prova le iscrizioni sono simulate.':h.office?'Questa partita resta nel tuo archivio privato.':'La bacheca mostra campo, sport, orari e posti disponibili. I tuoi recapiti restano privati.'} Le quote della prenotazione restano invariate.</small>
    ${submit(h.demo?'Apri nella prova':h.office?'Apri in privato':'Pubblica partita')}`,async data=>{
    const bookingId=b?.id||data.bookingId;
    if(center!==h.c.id||!eligible(h).some(x=>x.id===bookingId))throw Error('Ricontrolla la prenotazione selezionata.');
    const {id}=await h.run({type:'game.open',bookingId,capacity:Number(data.capacity),level:data.level});
    showGame(h,id);h.toast('Partita aperta.');
  });
}

function card(h,g){
  const commands=g.mine?
    (g.paused?'':g.closed?action('reopen','Riapri ricerca','primary'):action('close','Chiudi ricerca'))+action('cancel','Ritira partita','danger'):
    g.joined?action('leave','Ritira iscrizione'):action('join',h.u?.id?'Iscriviti':'Accedi e iscriviti','primary');
  return `<article class="card gm-card" data-game-id="${h.esc(g.id)}">
    <div class="spread"><b class="gm-sport">${h.icon('ball',19)}${h.esc(g.sport)}</b>
      <span class="badge ${g.paused||g.closed||!g.remaining?'gm-muted':''}">${status(g)}</span></div>
    <div><p class="gm-date">${h.esc(h.date(g.date))}</p><h2>${h.esc(g.start)} – ${h.esc(g.end)}</h2></div>
    <div><strong>${h.esc(g.field)} · ${h.esc(h.c.name)}</strong><small>${h.esc(h.c.city)} · ${h.esc(g.level)}</small></div>
    <div class="gm-slots"><div class="spread"><span>${g.mine?'Organizzi tu':g.joined?'Iscrizione confermata':'Iscrizioni singole'}</span><b>${g.count} su ${g.capacity}</b></div>
      <progress aria-label="Posti assegnati" value="${g.count}" max="${g.capacity}"></progress></div>
    ${g.paused?'<small>Campo non disponibile. La ricerca è sospesa fino alla riapertura.</small>':''}
    ${g.mine&&g.players?.length?`<details><summary>Iscritti (${g.count})</summary><ul>${g.players.map(p=>`<li>${h.esc(p.name)}</li>`).join('')}</ul></details>`:''}
    <div class="row">${commands}</div>
  </article>`;
}

export function renderGames(h){
  const rows=games(h).filter(g=>future(h,g));
  const ownRows=rows.filter(g=>g.mine||g.joined);
  const available=rows.filter(g=>!g.mine&&!g.joined&&!g.paused&&!g.closed&&g.remaining>0);
  const grid=list=>`<div class="gm-grid">${list.map(g=>card(h,g)).join('')}</div>`;
  return `<section class="stack" id="ca-games">
    <header class="spread"><div><small>${h.esc(h.c.name)}</small><h1>Partite aperte</h1></div>
      <div class="row">${typeof h.openAlerts==='function'?action('alerts',h.icon('bell',17)+' Avvisi in zona'):''}${action('new',h.icon('plus',17)+' Apri partita','primary')}</div>
    </header>
    <p class="muted">${h.demo?'Prova le iscrizioni con partite simulate.':h.office?'Le partite di questa sede sono riservate al tuo account.':'Puoi partecipare anche senza squadra. Per cercare giocatori, apri una partita da una tua prenotazione.'}</p>
    <section class="stack"><h2>Cercano giocatori</h2>${available.length?grid(available):`<div class="card stack"><p>Non ci sono partite con posti liberi in questo centro.</p>
      <div class="row">${action('book','Prenota un campo')}${h.centers?.length>1?action('choose','Cambia centro'):''}</div></div>`}</section>
    ${ownRows.length?`<section class="stack"><h2>Le mie partite</h2>${grid(ownRows)}</section>`:''}
    <div id="ca-games-nearby"></div>
  </section>`;
}
function gameForm(h,g,cmd){
  if(!h.u?.id)return h.login();
  const center=h.c.id;
  const info={
    join:['Iscriviti alla partita',`<label>Nome in campo<input name="name" maxlength="30" required placeholder="Nome o soprannome" autocomplete="off"></label>
      <small>Il nome è visibile a chi organizza. Non inserire recapiti.</small>
      <p>Riservi un posto. L’iscrizione non comporta addebiti automatici. Verifica la quota con chi organizza.</p>`,'Conferma iscrizione'],
    leave:['Ritira iscrizione','<p>Rinunci al tuo posto. Chi organizza riceverà un avviso.</p>','Conferma rinuncia'],
    close:['Chiudi ricerca','<p>Conservi le iscrizioni ricevute. Non si aggiungeranno altre persone finché non riaprirai la ricerca.</p>','Chiudi ricerca'],
    reopen:['Riapri ricerca','<p>La partita tornerà in bacheca quando ci saranno posti disponibili.</p>','Riapri ricerca'],
    cancel:['Ritira partita','<p>Le iscrizioni saranno annullate e i partecipanti avvisati. La prenotazione del campo rimane confermata.</p>','Ritira partita']
  }[cmd];
  if(!info)return;
  h.modal(info[0],summary(h,g)+info[1]+submit(info[2]),async data=>{
    if(h.c.id!==center)throw Error('Il centro selezionato è cambiato.');
    await h.run({type:'game.'+cmd,id:g.id,...(cmd==='join'?{name:data.name}:{})});
    h.close();
    if(cmd==='join')showGame(h,g.id);
    h.toast(({join:'Iscrizione confermata.',leave:'Iscrizione ritirata.',close:'Ricerca chiusa.',reopen:'Ricerca riaperta.',cancel:'Partita ritirata. Il campo resta prenotato.'})[cmd]);
  });
}
export function bindGames(h){
  const root=document.querySelector('#ca-games');
  if(!root)return;
  if(h.centers?.length>1)void nearby(h,root.querySelector("#ca-games-nearby"));
  root.querySelectorAll('[data-game-action]').forEach(button=>button.onclick=()=>{
    const cmd=button.dataset.gameAction;
    if(cmd==='alerts')return h.openAlerts?.();
    if(cmd==='new')return openForm(h);
    if(cmd==='book')return h.go('book');
    if(cmd==='choose')return h.choose();
    const id=button.closest('[data-game-id]')?.dataset.gameId;
    const g=games(h).find(row=>row.id===id);
    if(!g||!future(h,g))return h.toast('Partita non disponibile.');
    gameForm(h,g,cmd);
  });
}

async function nearby(h,box){
  if(!box)return;
  const e=h.esc;
  try{
    const {items}=await h.network({type:'games.nearby'});
    if(!box.isConnected||!items.length)return;
    const choices=[...new Set(items.map(i=>i.city))].sort();
    box.className='stack';
    box.innerHTML=`<div class="spread"><h2>Negli altri centri</h2>${choices.length>1?`<select aria-label="Filtra per comune"><option value="">Tutti i comuni</option>${choices.map(c=>`<option>${e(c)}</option>`).join('')}</select>`:''}</div><div class="gm-grid"></div>`;
    const grid=box.querySelector('.gm-grid');
    const render=city=>{
      const list=items.filter(i=>!city||i.city===city);
      grid.innerHTML=list.map((g,i)=>`<article class="card stack">
        <div class="spread"><b>${e(g.sport)}</b><span class="badge">${g.mine?'Organizzi tu':g.joined?'Iscrizione confermata':status(g)}</span></div>
        <div><strong>${e(label(h,g))}</strong><small>${e(g.name)} · ${e(g.city)} · ${e(g.level)}</small></div>
        <button type="button" class="btn" data-other="${i}">Vedi partita</button></article>`).join('');
      grid.querySelectorAll('[data-other]').forEach(button=>button.onclick=async()=>{
        const g=list[button.dataset.other];
        try{
          await h.selectCenter(g.centerId,'games');
          if(!games(h).some(item=>item.id===g.id))return h.toast('Partita non più disponibile.');
          const el=[...document.querySelectorAll('article[data-game-id]')].find(x=>x.dataset.gameId===g.id);
          el?.scrollIntoView({block:'center'});
        }catch(error){h.toast(error.message)}
      });
    };
    const select=box.querySelector('select');
    if(select)select.onchange=()=>render(select.value);
    render('');
  }catch{if(box.isConnected)box.textContent='Non è stato possibile aggiornare le partite degli altri centri.'}
}
