const all=h=>[
  ["Gioca",[
    ["stasera","bolt","Stasera gioco","Trova una partita o proponiti per un ruolo"],
    ["richieste","search","Cerco campo","Invia una richiesta entro il tuo budget"],
    ["games","users","Partite aperte","Cerca un compagno o un portiere"],
    ["sfide","trophy","Amichevoli e League","Abbina le squadre e scegli il campo"],
    ["lastminute","flame","Last Minute","Orari scontati e regole del centro"],
    ["team","shield","Squadre","Rosa, convocazioni e risultati"],
    ["community","users","Community","Chat, recensioni e inviti"],
    ["passaporto","star","Passaporto sportivo","Profilo, gol, assist e traguardi"],
    ["sport","chart","Presenze e ranking","Classifica, affidabilità e disdette"]
  ]],
  ["Al centro",[
    ["book","calendar","Prenota","Disponibilità e tariffe"],
    ["club","pizza","Terzo tempo e convenzioni","Feste, cene, sponsor, aziende e CRAL"],
    ["spazi","gift","Spazi e regali","Affitto impianti, feste e buoni omaggio"],
    ["servizi","ticket","Al campo","Pass QR, calendario e piano maltempo"],
    ["mine","ticket","Le mie prenotazioni","Dettagli e disdette"],
    ["academy","ball","Academy e famiglia","Corsi, lezioni individuali e istruttori"],
    ["board","flag","Offerte e tornei","Iscrizioni, gironi e risultati"],
    ...(h.c.food?.enabled?[["food","pizza","Menu e tavoli","Scegli cosa ordinare prima di giocare"]]:[]),
    ["partner","heart","Partner","Associazioni e attività della zona"]
  ]],
  ...(h.isStaff?[["Gestione",[
    ["admin","calendar","Agenda","Prenotazioni, blocchi e chiusure"],
    ["settings","settings","Portale","Campi, tariffe e collaboratori"],
    ["studio","flag","Offerte e tornei","Crea una competizione o una promozione"],
    ["kitchen","coffee","Sala e menu","Organizza tavoli e ordini"],
    ...(h.c.finance?[["finance","wallet","Gestiamola","Riepiloghi del centro"]]:[]),
    ...(h.c.analisi?[["analisi","chart","Analisi del centro","Fasce libere, clienti, promozioni e simulatore"]]:[]),
    ["assistant","sparkles","Assistente","Analisi e gestione dell’agenda"],
    ...(!h.lab?[["network","users","Rete dei centri","Offerte e partner della rete"]]:[])
  ]]]:[])
];
export function shortcuts(h,staff){
  const links=staff?["admin","studio","lastminute","sfide","academy"]:["stasera","sfide","lastminute","richieste","community"];
  const items=all(h).flatMap(g=>g[1]);
  const actions=links.map(k=>items.find(x=>x[0]===k));
  if(!links.includes(h.tab)&&!["book","admin"].includes(h.tab)&&items.some(x=>x[0]===h.tab))actions[actions.length-1]=items.find(x=>x[0]===h.tab);
  actions.push(["scopri","menu","Tutti i servizi"]);
  return '<nav class="xp-shortcuts" aria-label="Scelte rapide">'+actions.map(([key,i,title])=>
    `<button data-nav="${key}" ${h.tab===key?'aria-current="page"':''}>${h.icon(i,18)}${title}</button>`).join("")+'</nav>';
}
export function renderScopri(h){
  return `<div class="xp-home"><p class="xp-over">${h.esc(h.c.name)}</p><h1>Tutti i servizi</h1>
    <label class="xp-search">${h.icon("search",19)}<input type="search" placeholder="Cerca un servizio" aria-label="Cerca un servizio"></label>
    ${all(h).map(([title,items])=>`<section><h2>${title}</h2><div class="xp-grid">${items.map(([page,icon,title,sub])=>
      `<button data-nav="${page}"><i>${h.icon(icon,23)}</i><span><b>${title}</b><small>${sub}</small></span>${h.icon('chevronRight',15)}</button>`).join("")}</div></section>`).join("")}
    <p data-xp-empty hidden>Nessun servizio trovato. Prova con un altro nome.</p></div>`;
}
export function bindScopri(){
  const root=document.querySelector(".xp-home");
  root.querySelector("input").oninput=e=>{
    const term=e.target.value.trim().toLocaleLowerCase("it");
    for(const b of root.querySelectorAll("button"))b.hidden=!b.textContent.toLocaleLowerCase("it").includes(term);
    for(const s of root.querySelectorAll("section"))s.hidden=!s.querySelector("button:not([hidden])");
    root.querySelector("[data-xp-empty]").hidden=!!root.querySelector("button:not([hidden])");
  };
}
