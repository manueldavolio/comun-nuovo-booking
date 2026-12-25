const labels={played:"Partite",wins:"Vittorie",goals:"Gol",assists:"Assist",mvp:"MVP"};
const date=d=>d.split("-").reverse().join("/");
const action=(title,tab)=>`<button class="btn" type="button" data-nav="${tab}">${title}</button>`;
const count=(data,key)=>`<div><strong>${data[key]}</strong><small>${labels[key]}</small></div>`;
const month=d=>new Date(d+"T12:00Z").toLocaleDateString("it-IT",{month:"long",year:"numeric"});
function goal(h,g){
  const success=g&&g.value>=g.target;
  return `<section class="card stack"><div class="spread"><h2>Obiettivo di ${month(h.today)}</h2>
    <button class="btn" type="button" data-pp="goal">${g?"Modifica":"Imposta obiettivo"}</button></div>
    ${g?`<div class="spread"><b>${labels[g.metric]}</b><span>${g.value} su ${g.target}</span></div>
    <progress max="${g.target}" value="${Math.min(g.value,g.target)}" aria-label="Progresso ${labels[g.metric]}"></progress>
    <small>${success?"Obiettivo raggiunto. ":""}Il conteggio riparte il primo giorno di ogni mese.</small>`:
    "<p>Scegli un traguardo personale da raggiungere ogni mese. Il tuo obiettivo resta privato.</p>"}</section>`;
}
function badges(h,items){
  return `<section class="card stack"><div class="spread"><h2>Badge</h2><strong>${items.filter(b=>b.earned).length} / ${items.length}</strong></div>
    <div class="pp-badges">${items.map(b=>`<div class="${b.earned?"pp-earned":""}">
      ${h.icon(b.earned?"trophy":"shield",22)}
      <span><b>${b.label}</b><small>${b.earned?"Sbloccato":(b.metric==="target"?"In corso":b.value+" / "+b.target+" "+(labels[b.metric]?.toLowerCase()||"titoli"))}</small></span>
    </div>`).join("")}</div></section>`;
}
function activity(h,d){
  const e=h.esc,s=h.c.sport||{};
  return `<section class="card stack"><div class="spread"><h2>Livello e presenze</h2>${action("Il mio sport","sport")}</div>
    ${s.ratings?.map(r=>`<div class="spread"><b>${e(r.sport)}</b><span>${r.points} punti Elo · ${r.played} partite</span></div>`).join("")||"<small>Il primo risultato registrato attiva il tuo punteggio.</small>"}
    ${s.reliability?.percent!=null?`<small>Presenze registrate dal centro · ${s.reliability.percent}%</small>`:""}</section>
    <section class="card stack"><div class="spread"><h2>Squadre</h2>${action("Apri Squadre","team")}</div>
    ${d.teams.map(t=>`<div class="pp-row"><b>${e(t.name)}${t.captain?" · Capitano":t.active?"":" · Storico"}</b>
      <small>${e(t.sport)} · ${t.stats.played} partite · ${t.stats.goals} gol · ${t.stats.assists} assist</small></div>`).join("")||"<small>Entra in squadra con il codice del capitano o crea la tua.</small>"}</section>
    <section class="card stack"><div class="spread"><h2>Trofei</h2>${action("Apri Sfide","sfide")}</div>
    ${d.trophies.map(t=>`<div class="pp-row"><b>${e(t.title)}</b><small>${e(t.team)} · ${e(t.sport)} · ${date(t.from)} – ${date(t.until)}</small></div>`).join("")||"<small>Qui trovi i titoli della League vinti con le squadre con cui hai giocato.</small>"}</section>`;
}
function history(h,d){
  const e=h.esc;
  return `<section class="card stack"><h2>Partite giocate</h2>
    <small>Contano le convocazioni accettate con risultato registrato, escluse le assenze segnate dal centro.</small>
    ${d.history.map(r=>`<article class="pp-row">
      <small>${date(r.date)} · ${r.start} · ${e(r.sport)}${r.final?" · Finale":""}${r.league?" · "+e(r.league):""}</small>
      <div class="spread"><b>${e(r.team)} – ${e(r.opponent)}</b><strong>${r.goalsFor} – ${r.against}</strong></div>
      <span>${({wins:"Vittoria",losses:"Sconfitta",draws:"Pareggio"})[r.outcome]}${r.playoff?" allo spareggio":""} · ${r.goals} gol · ${r.assists} assist${r.mvp?" · MVP":""}</span>
      <small>${r.verified?"Risultato confermato dai capitani":"Risultato del capitano"}${r.presence?" · Presenza verificata":""}</small>
    </article>`).join("")||"<p>La prima partita conclusa con un risultato apparirà qui.</p>"}</section>`;
}
export function renderPassaporto(h){
  const d=h.c.passaporto,e=h.esc;
  if(!d)return '<section class="card stack"><h1>Passaporto sportivo</h1><p>Accedi con il tuo account Tap&amp;Play per vedere statistiche e traguardi.</p></section>';
  return `<section class="pp-root stack">
    <div><h1>Passaporto sportivo</h1><p>Il tuo riepilogo privato · ${e(h.c.name)}</p></div>
    <section class="pp-head stack">
      <div class="spread"><div><h2>${e(d.profile?.name||"Il mio profilo")}</h2>
      <p>${d.profile?e(d.profile.sport)+" · "+e(d.profile.role)+" · Livello "+d.profile.level+"/5":"Scegli un nome da usare in campo."}</p></div>
      ${action(d.profile?"Profilo e squadre":"Completa il profilo","team")}</div>
      <div class="pp-counts">${Object.keys(labels).map(k=>count(d.stats,k)).join("")}</div>
    </section>
    <div class="pp-cols"><div class="stack">${goal(h,d.goal)}${badges(h,d.badges)}${activity(h,d)}</div>
      <div class="stack">${history(h,d)}</div></div></section>`;
}
export function bindPassaporto(h){
  const b=document.querySelector('#courts [data-pp="goal"]');
  if(!b)return;
  b.onclick=()=>{
    const g=h.c.passaporto.goal;
    const form=h.modal("Il mio obiettivo mensile",`
      <label>Traguardo<select name="metric">${Object.entries(labels).map(([k,v])=>`<option value="${k}" ${k===g?.metric?"selected":""}>${v}</option>`).join("")}</select></label>
      <label>Quantità al mese<input required name="target" type="number" min="1" max="500" value="${g?.target||4}"></label>
      <small>Il conteggio comprende anche le partite già giocate questo mese nel centro.</small>
      <button class="btn primary" type="submit">Salva obiettivo</button>
      ${g?'<button class="btn" formnovalidate type="submit" value="remove">Rimuovi obiettivo</button>':""}`,
      async(x,_,submit)=>{
        const remove=submit?.value==="remove";
        await h.run({type:remove?"passaporto.remove":"passaporto.goal",metric:x.metric,target:Number(x.target)});
        h.close();h.toast(remove?"Obiettivo rimosso":"Obiettivo salvato");
      });
    return form;
  };
}
