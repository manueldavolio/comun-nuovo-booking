const submit=t=>`<button type="submit" class="btn primary">${t}</button>`;
const option=(h,id,title)=>`<option value="${h.esc(id)}">${h.esc(title)}</option>`;
const chooseSport=h=>`<label>Sport<select name="sport" required>${sports(h).map(s=>option(h,s,s)).join("")}</select></label>`;
const capacity='<label>Giocatori per squadra<input name="capacity" type="number" value="5" min="1" max="30" required></label>';
const tick=t=>`<label class="tick"><input type="checkbox" required>${t}</label>`;
function openModal(h,seasonId,save){
  const me=own(h),{seasons}=h.c.sfide;
  const campaign=seasons.find(s=>s.id===seasonId);
  const form=h.modal("Cerca avversario",`<label>Squadra<select name="teamId">${me.map(t=>option(h,t.id,t.name+" · "+t.sport)).join("")}</select></label>
    <label>Competizione<select name="seasonId"></select></label>
    <div class="fields"><label>Giorno<input type="date" name="date" min="${h.today}" required></label>${capacity}</div>
    <div class="fields"><label>Dalle<input type="time" name="from" min="09:00" max="22:00" value="19:00" step="1800" required></label>
    <label>Entro le<input type="time" name="until" min="10:00" max="23:00" value="22:00" step="1800" required></label></div>
    <div class="fields"><label>Durata<select name="minutes">${[60,90,120].filter(n=>!h.c.publicMinutes||h.c.publicMinutes.includes(n)).map(n=>option(h,n,n+" min")).join("")}</select></label>
    <label>Campo<select name="cover"><option value="any">Tutti</option><option value="indoor">Al coperto</option><option value="outdoor">All’aperto</option></select></label></div>
    <small>Proposte valide fino a 24 ore. Tu confermerai la prenotazione. Per la League pubblichiamo nomi delle squadre e risultati.</small>
    ${submit("Pubblica disponibilità")}`,d=>{
      const s=seasons.find(x=>x.id===d.seasonId);
      return save("open",{...d,minutes:Number(d.minutes),capacity:s?.capacity||Number(d.capacity),final:!!s?.canFinal},"Disponibilità pubblicata","find");
    });
  const el=form.elements;
  const sync=()=>{
    const s=seasons.find(x=>x.id===el.seasonId.value);
    el.capacity.disabled=!!s;
    if(s)el.capacity.value=s.capacity;
    const min=s&&s.from>h.today?s.from:h.today;
    el.date.min=min;el.date.max=s&&!s.canFinal?s.until:add(h.today,365);
    if(!el.date.value||el.date.value<min||el.date.value>el.date.max)el.date.value=min;
  };
  const eligible=(s,t)=>s.sport===t.sport&&(!s.ended||s.canFinal&&s.finalists.includes(t.id));
  const refresh=()=>{
    const t=me.find(t=>t.id===el.teamId.value);
    el.seasonId.innerHTML=option(h,"","Amichevole")+seasons.filter(s=>eligible(s,t)).map(s=>option(h,s.id,s.title+(s.canFinal?" · Finale":"")+" · "+s.capacity+" vs "+s.capacity)).join("");
    sync();
  };
  if(campaign)el.teamId.value=me.find(t=>eligible(campaign,t))?.id||me[0].id;
  el.teamId.onchange=refresh;el.seasonId.onchange=sync;
  refresh();
  if(campaign){el.seasonId.value=campaign.id;sync()}
}
export function bindSfide(h){
  const {sfide:d}=h.c;
  const show=tab=>{state(h).tab=tab;h.render()};
  const save=async(cmd,params,success,tab)=>{
    const data=await h.run({...params,type:"sfide."+cmd});
    h.close();
    if(tab)show(tab);
    h.toast(cmd==="score"&&data.confirmed?"Risultato verificato":cmd==="score"&&data.disputed?"I punteggi non coincidono. Confrontati con l’altro capitano.":success);
  };
  document.querySelectorAll("#courts [data-sf]").forEach(b=>b.onclick=()=>{
    const {sf:cmd,id}=b.dataset;
    if(cmd==="tab")return show(id);
    if(cmd==="createTeam")return h.modal("Crea squadra",`
      ${h.c.profiles.some(p=>p.mine)?"":'<label>Il tuo nome in campo<input name="alias" maxlength="30" required></label>'}
      <label>Nome squadra<input name="name" maxlength="40" required></label>
      ${chooseSport(h)}
      <label>Livello<select name="level">${["1 · Principiante","2 · Base","3 · Intermedio","4 · Avanzato","5 · Esperto"].map((x,i)=>option(h,i+1,x)).join("")}</select></label>
      <small>Potrai invitare gli altri giocatori nella sezione Squadre.</small>${submit("Crea squadra")}`,
      x=>save(cmd,{...x,level:Number(x.level)},"Squadra creata","find"));
    if(cmd==="season")return h.modal("Nuova stagione",`
      <label>Nome stagione<input name="title" maxlength="60" required placeholder="Es. Lega invernale"></label>
      <div class="fields">${chooseSport(h)}${capacity}</div>
      <div class="fields"><label>Dal<input name="from" type="date" value="${h.today}" min="${h.today}" required></label>
      <label>Al<input name="until" type="date" value="${add(h.today,90)}" min="${h.today}" required></label></div>
      <label>Premio facoltativo<input name="prize" maxlength="140" placeholder="Es. Coppa del centro"></label>
      <label>Premio mensile facoltativo<input name="monthlyPrize" maxlength="100" placeholder="Es. Maglie della squadra"></label>
      <div class="fields"><label>Promozioni<input type="number" name="promote" value="0" min="0" max="50" required></label>
        <label>Retrocessioni<input type="number" name="relegate" value="0" min="0" max="50" required></label></div>
      <small>Alla fine della fase regolare vengono indicate le squadre promosse e retrocesse se ci sono iscritti sufficienti. L’iscrizione successiva è libera.</small>
      <label class="tick"><input type="checkbox" name="final" checked>Finale tra le prime due alla chiusura della stagione</label>
      <small>Ogni sfida confermata vale per la classifica. Il centro gestisce la consegna del premio.</small>${submit("Crea stagione")}`,
      x=>save(cmd,{...x,capacity:Number(x.capacity),promote:Number(x.promote),relegate:Number(x.relegate),final:!!x.final},"Stagione attivata","league"));
    if(cmd==="open"||cmd==="seasonOpen")return openModal(h,id,save);
    if(cmd==="close"||cmd==="decline")return h.modal(cmd==="close"?"Ritirare la ricerca?":"Chiudere la proposta?",
      '<p>Il campo rimarrà libero. Le squadre coinvolte riceveranno un avviso.</p>'+submit("Conferma"),()=>save(cmd,{id},"Aggiornato"));
    if(cmd==="propose"){
      const s=d.suggestions[Number(id)],t=own(h).find(t=>t.id===s.teamId);
      return h.modal("Proponi la partita",`${title(h,s)}
        <strong>${h.esc(t.name)} – ${h.esc(s.opponent)}</strong>
        <label>${date(s.date)} · Campo e orario<select name="turn" required>
        ${s.picks.map((p,i)=>option(h,i,p.start+"–"+p.end+" · "+p.field+" · "+h.eur(p.total))).join("")}</select></label>
        ${tick("Accetto orario e prezzo per il campo. L’altro capitano può confermare entro 24 ore, finché il campo è libero.")}
        ${submit("Invia proposta")}`,v=>{
          const p=s.picks[Number(v.turn)];
          return save(cmd,{openId:s.id,teamId:s.teamId,resourceId:p.resourceId,start:p.start,total:p.total},"Proposta inviata","inbox");
        });
    }
    if(cmd==="accept"){
      const p=d.offers.find(x=>x.id===id),fee=h.c.settings.referee;
      const form=h.modal("Conferma e prenota",`${title(h,p)}${summary(h,p)}
        ${fee>0?`<label class="tick"><input type="checkbox" name="referee">Richiedi arbitro al centro · +${h.eur(fee)}</label><small>Supplemento a carico della tua squadra. Il centro deve confermare la disponibilità.</small>`:""}
        <label>Telefono per il centro<input type="tel" name="phone" autocomplete="tel" maxlength="30" required></label>
        <small>Il campo verrà prenotato a nome della tua squadra. Potrai gestirlo in Prenotazioni.</small>
        ${h.c.sport?.cancelHours?info("Disdetta online fino a "+h.c.sport.cancelHours+" h prima dell’inizio."):""}
        ${tick("Confermo il campo e le convocazioni delle due squadre.")}${submit("Prenota campo · "+h.eur(p.total))}`,v=>save(cmd,{id,phone:v.phone,referee:!!v.referee,refereeFee:fee},"Campo prenotato","fixtures"));
      if(fee>0)form.elements.referee.onchange=()=>{
        form.querySelector('button[type="submit"]').textContent="Prenota campo · "+h.eur(p.total+(form.elements.referee.checked?fee:0));
      };
      return form;
    }
    if(cmd==="score"){
      const f=d.fixtures.find(x=>x.id===id),s=f.scores[f.side]||f.scores[f.side==="home"?"away":"home"];
      return h.modal("Verifica il risultato",`
        ${["home","away"].map(key=>`<label>${h.esc(f[key])} · ${key==="home"?"casa":"ospiti"}<input name="${key}" required type="number" min="0" max="150" value="${s?.[key]??""}"></label>`).join("")}
        ${f.final?`<label>Se in parità, chi ha vinto lo spareggio?<select name="winner">${option(h,"","Scegli")}${option(h,"home",f.home)}${option(h,"away",f.away)}</select></label>`:""}
        ${tick("Ho controllato il risultato. Quando i punteggi coincidono diventa definitivo.")}
        ${submit("Conferma risultato")}`,v=>save(cmd,{id,home:Number(v.home),away:Number(v.away),winner:v.winner},"Attendi la conferma dell’altro capitano."));
    }
  });
}
const own=h=>h.c.teams.filter(t=>t.captain);
const sports=h=>[...new Set(h.c.resources.filter(r=>r.active&&r.public!==false).flatMap(r=>r.sports))];
const add=(date,days)=>new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);
const btn=(h,cmd,name,id="",style="")=>`<button type="button" class="btn ${style}" data-sf="${cmd}" data-id="${h.esc(id)}">${h.esc(name)}</button>`;
const date=d=>d.split("-").reverse().join("/");
const when=f=>date(f.date)+" · "+f.start+"–"+f.end;
const game=(h,x)=>x.seasonId?(h.c.sfide.seasons.find(s=>s.id===x.seasonId)?.title||"League")+(x.final?" · Finale":""):"Amichevole";
const title=(h,x)=>`<small class="sf-kicker">${h.esc(game(h,x))} · ${h.esc(x.sport)}${x.capacity?" · "+x.capacity+" vs "+x.capacity:""}</small>`;
const summary=(h,x)=>`<h3>${h.esc(x.home)} – ${h.esc(x.away)}</h3><p>${h.esc(when(x))}<br>${h.esc(x.field)}${typeof x.total==="number"?" · "+h.eur(x.total)+(x.referee?" con richiesta arbitro":" per campo"):""}</p>`;
const description=(h,s)=>`${h.esc(s.title)} · ${h.esc(s.sport)} · ${s.capacity} vs ${s.capacity}`;
const scoreLabel=s=>s.home+" – "+s.away+(s.winner?" · spareggio "+(s.winner==="home"?"casa":"ospiti"):"");
const info=t=>`<p class="sf-info">${t}</p>`;
function state(h){
  const key=h.c.id+"|"+h.u.id;
  if(h.sfideUI?.key!==key)h.sfideUI={key,tab:h.c.sfide.offers.some(x=>x.incoming)?"inbox":h.c.sfide.manage?"league":"find"};
  return h.sfideUI;
}
export function renderSfide(h){
  const current=state(h),d=h.c.sfide;
  const tabs=[["find","Amichevoli",find],["inbox","Proposte",inbox],["fixtures","Partite",fixtures],["league","League",league]];
  const panel=tabs.find(([id])=>id===current.tab);
  return `<section class="sf-root stack"><div><small class="sf-kicker">${h.esc(h.c.name)}</small><h1>Sfide</h1></div>
    <nav aria-label="Sezioni Sfide" class="sf-nav">${tabs.map(([id,label])=>`<button type="button" data-sf="tab" data-id="${id}" ${current.tab===id?'aria-current="page"':""}>${label}${id==="inbox"&&d.offers.length?" ("+d.offers.length+")":""}</button>`).join("")}</nav>
    ${panel[2](h)}</section>`;
}
function find(h){
  const {esc:e,c}=h,{searches,suggestions,member}=c.sfide;
  const my=own(h),name=id=>e(my.find(t=>t.id===id)?.name);
  if(!member)return info("Accedi con il tuo account Tap&amp;Play per cercare avversari e partecipare alla League.");
  if(!my.length)return `<section class="card stack"><h2>Sei il capitano?</h2>
    <p>Crea una squadra oppure usa il codice di una squadra esistente per entrare nella rosa. Le sfide si concordano tra i due capitani.</p>
    <div class="row">${sports(h).length?btn(h,"createTeam","Crea la mia squadra","","primary"):""}<button class="btn" data-nav="team">Le mie squadre</button></div></section>`;
  return `<div class="sf-columns">
    <div class="stack"><div class="spread"><h2>Avversari compatibili</h2>${btn(h,"open","Cerca avversario","","primary")}</div>
    <p>Mostriamo prima le squadre con orari in comune. Per le amichevoli e la stagione regolare la differenza di livello è al massimo di un punto.</p>
    ${suggestions.map((s,i)=>`<article class="card stack">
      <div class="spread">${title(h,s)}${s.paired?'<span class="sf-tag">Orari compatibili</span>':""}</div>
      <h3>${name(s.teamId)} – ${e(s.opponent)}</h3>
      <p>${date(s.date)} · ${s.from}–${s.until} · ${s.minutes} min<br>Avversari di livello ${s.level}/5 · campo da ${h.eur(Math.min(...s.picks.map(p=>p.total)))}</p>
      ${btn(h,"propose","Proponi campo e orario",i,"primary")}
    </article>`).join("")||info("Ancora nessun abbinamento con un campo libero. Pubblica la tua disponibilità e controlla gli avvisi nella campanella.")}
    </div>
    <div class="stack"><h2>Le tue ricerche</h2>
      ${searches.map(s=>`<article class="card stack"><small class="sf-kicker">${e(game(h,s))} · ${s.capacity} vs ${s.capacity}</small>
        <h3>${name(s.teamId)}</h3><p>${date(s.date)} · ${s.from}–${s.until} · ${s.minutes} min<br>${({indoor:"Al coperto",outdoor:"All’aperto",any:"Tutti i campi"})[s.cover]}</p>
        ${btn(h,"close","Ritira ricerca",s.id)}</article>`).join("")||info("Indica quando potete giocare. Il campo resta libero fino alla conferma dei due capitani.")}
      ${btn(h,"createTeam","Crea un’altra squadra")}
    </div></div>`;
}
function inbox(h){
  const offers=h.c.sfide.offers;
  return `<div class="sf-cards">${offers.map(p=>`<article class="card stack">${title(h,p)}<h2>${p.incoming?"Proposta ricevuta":"In attesa di conferma"}</h2>
    ${summary(h,p)}
    ${p.free?`<small>Valida fino al ${new Date(p.expires).toLocaleString("it-IT",{timeZone:"Europe/Rome",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})} o fino alla partita, se precedente.</small>`:info("Disponibilità o tariffa cambiate. Chiudi la proposta e scegli un altro campo.")}
    <div class="row">${p.incoming&&p.free?btn(h,"accept","Conferma e prenota",p.id,"primary"):""}${btn(h,"decline",p.incoming?"Rifiuta":"Ritira",p.id)}</div></article>`).join("")||info("Qui trovi le proposte inviate e ricevute. Scadono entro 24 ore.")}</div>`;
}
function fixture(h,f){
  const mine=f.scores?.[f.side],other=f.scores?.[f.side==="home"?"away":"home"];
  return `<article class="card stack">${title(h,f)}${summary(h,f)}
    ${f.paused?info("Centro chiuso. Contatta il gestore."):f.score?`<b>Risultato verificato · ${scoreLabel(f.score)}</b>`:f.canScore?
    `${mine?info("Hai indicato "+scoreLabel(mine)+(other?". I risultati non coincidono.":" · Attendi l’altro capitano.")):""}
     ${other?info("L’altro capitano ha indicato "+scoreLabel(other)+"."):""}
     ${btn(h,"score",other?"Verifica risultato":mine?"Correggi punteggio":"Inserisci risultato",f.id,"primary")}`:
    f.ended?info("In attesa della conferma dei capitani."):f.mine?'<button class="btn" data-nav="team">Convocazioni e squadra</button>':""}
    </article>`;
}
function fixtures(h){
  const all=h.c.sfide.fixtures.filter(f=>f.mine||h.isStaff);
  const sorted=all.sort((a,b)=>Number(b.canScore)-Number(a.canScore)||Number(a.ended)-Number(b.ended)||
    (a.ended?-1:1)*(a.date+a.start).localeCompare(b.date+b.start));
  return `<div class="sf-cards">${sorted.map(f=>fixture(h,f)).join("")||info("Quando l’altro capitano conferma, il campo viene prenotato e la sfida appare qui.")}</div>`;
}
function league(h){
  const {esc:e}=h,{seasons,fixtures,manage}=h.c.sfide;
  return `<div class="stack">
    <div class="spread"><h2>Tap&amp;Play League</h2>${manage&&sports(h).length?btn(h,"season","Nuova stagione","","primary"):""}</div>
    <p>Classifiche di ${e(h.c.name)}. Una vittoria vale 3 punti e un pareggio 1. Contano solo i risultati confermati dai due capitani.</p>
    ${[...seasons].reverse().map(s=>{
      const ready=own(h).some(t=>t.sport===s.sport&&(!s.ended||s.canFinal&&s.finalists.includes(t.id)));
      const events=fixtures.filter(f=>f.seasonId===s.id).sort((a,b)=>(b.date+b.start).localeCompare(a.date+a.start));
      return `<article class="card stack"><div class="spread">
        <h3>${description(h,s)}</h3><span class="sf-tag">${s.champion?"Conclusa":s.ended?s.canFinal?"Finale da concordare":"Fase conclusiva":s.from>h.today?"In arrivo":"In corso"}</span></div>
        <p>${date(s.from)} – ${date(s.until)} · ${s.final?"Finale tra le prime due":"Titolo alla prima classificata"}</p>
        ${s.prize?`<strong>Premio · ${e(s.prize)}</strong>`:""}
        ${s.promote||s.relegate?`<small>Fase regolare · ${s.promote} promozioni · ${s.relegate} retrocessioni${s.ended&&s.ranking.length<s.promote+s.relegate?" · Iscritti insufficienti":""}</small>`:""}
        ${s.monthlyPrize?`<small>Premio mensile · ${e(s.monthlyPrize)}</small>`:""}
        ${s.leaders?.length?`<details><summary>Squadre del mese</summary>${s.leaders.map(r=>`<p>${new Date(r.month+"-01T12:00Z").toLocaleDateString("it-IT",{month:"long",year:"numeric"})} · ${e(r.team)} · ${r.points} pt${r.settled?"":" · provvisorio"}</p>`).join("")}</details>`:""}
        ${s.champion?`<div class="sf-winner">${h.icon("trophy")} Vince ${e(s.champion)}</div>`:""}
        ${s.ranking.length?`<div class="sf-scroll"><table><thead><tr><th>Squadra</th><th>G</th><th>V</th><th>N</th><th>P</th><th>DR</th><th>Pt</th></tr></thead><tbody>
          ${s.ranking.map((r,i)=>`<tr><th>${i+1}. ${e(r.name)}${r.movement?`<br><small>${r.movement==="promoted"?"↑ Promossa":"↓ Retrocessa"}</small>`:""}</th><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td>${r.for-r.against}</td><td><b>${r.points}</b></td></tr>`).join("")}
          </tbody></table></div><small>A parità di punti contano differenza reti, reti segnate e ordine alfabetico.</small>`:info("La classifica si popola alla conferma della prima sfida.")}
        ${s.ended&&s.unresolved?info("Risultati ancora da confermare · "+s.unresolved):""}
        ${ready?btn(h,"seasonOpen",s.canFinal?"Organizza la finale":"Cerca una sfida",s.id,"primary"):""}
        ${events.length?`<details><summary>Partite e risultati (${events.length})</summary><div class="sf-cards">${events.map(f=>fixture(h,f)).join("")}</div></details>`:""}
      </article>`;
    }).join("")||info(manage?"Imposta sport, calendario e premio per avviare la prima stagione.":"Il gestore del centro può avviare la prima stagione. Nel frattempo prova un’amichevole.")}
  </div>`;
}
