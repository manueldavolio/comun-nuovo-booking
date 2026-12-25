import {renderHours} from './hours.mjs';
export const partners={affilia:'https://www.bergamotornei.org/affilia-il-tuo-torneo.html',bgt:'https://www.bergamotornei.org/',asi:'https://www.asibergamo.com/'};
const categories={Sport:'ball',Bevande:'coffee',Alimentari:'pizza',Sanitario:'heart','Luce e gas':'bolt',Attrezzature:'court',Servizi:'brief',Altro:'gift'};
const status={pending:'In valutazione',live:'Attiva',closed:'Chiusa'};
const kind={offer:'Campo libero',training:'Allenamento',event:'Evento',tournament:'Torneo'};
const price=v=>Math.round(Number(v.replace(',','.'))*100);
const ref=`<label>Riferimento del documento<input name="reference" maxlength="80" required></label>`;
const claim=(h,func)=>async()=>{try{await func()}catch(e){h.toast(e.message)}};
const btn=(action,title,cls="",id="")=>`<button type="button" class="btn ${cls}" data-n-action="${action}" data-n-id="${id}">${title}</button>`;
const money=(key,label,min="0")=>`<label>${label}<input name="${key}" type="number" step="0.01" min="${min}" max="1000000" inputmode="decimal" required></label>`;
const titleField=`<label>Titolo<input name="title" maxlength="100" required></label><label>Descrizione e condizioni<textarea name="description" rows="3" maxlength="700" required></textarea></label>`;
const ext=(h,href,label)=>`<a class="btn" href="${h.esc(href)}" target="_blank" rel="noopener noreferrer">${label} ${h.icon("external",16)}</a>`;
const key=(h)=>h.c.id+"/"+h.u.id;
let active='deals',scope='',filter='';
export function launchpad(h,staff=false){
  const sections=staff?
  [['admin','calendar','Agenda'],['studio','sparkles','Offerte e tornei'],['kitchen','coffee','Sala e menu'],...(h.c.finance?[['finance','wallet','Gestiamola']]:[]),['network','users','Rete dei centri'],['settings','settings','Portale']]:
  [...(h.tab!=='book'?[['book','calendar','Prenota']]:[]),['games','users','Partite aperte'],['board','trophy','Offerte e tornei'],...(h.c.food?.enabled?[['food','coffee','Menu e tavoli']]:[]),['bgt','bolt','BGT · Spazi liberi'],['partner','shield','Partner']];
  sections.push(['community','users','Community'],['sport','trophy','Presenze e ranking'],['academy','calendar','Academy']);
  return `<nav class="nt-links ${staff?'nt-staff':''}" aria-label="${staff?'Gestione centro':'Servizi del centro'}">${sections.map(([key,i,label])=>`<button data-nav="${key}" ${h.tab===key?'aria-current="page"':''}>${h.icon(i,19)} ${label}</button>`).join("")}</nav>`;
}
export function managerTools(h){
  const account=h.c.socials||{};
  return `<div class="nt-tools spread"><div class="row">${btn('portal',h.icon("share",17)+' Link del centro')}${h.u.role==='owner'?btn('social',h.icon('settings',17)+' Collega profili social'):''}</div><div class="row">${profiles(h,account)}</div></div>`;
}
const profiles=(h,account)=>Object.entries(account).map(([k,url])=>ext(h,url,k==='instagram'?'Instagram':'Facebook')).join("");
export function portal(h){
  const url=h.portalUrl('book');
  const f=h.modal("Portale del centro",`<div class="card stack"><b>${h.esc(h.c.name)}</b><span>${h.esc(h.c.city)} · ${h.c.resources.filter(r=>r.active).length===1?"1 campo attivo":h.c.resources.filter(r=>r.active).length+" campi attivi"}</span>
    <p>${h.office?"Archivio riservato. Il link è utilizzabile solo con il tuo accesso.":h.demo?"Questa anteprima rimane privata. L’indirizzo funziona solo per chi ha accesso alla prova.":h.c.listed?"Il portale è visibile ai giocatori.":"Il centro è privato. Il titolare può renderlo visibile dal profilo del centro."}</p></div>
    <label>Indirizzo del portale<input type="url" value="${h.esc(url)}" readonly></label>
    ${btn('copy','Copia indirizzo')}${btn('preview','Vedi da giocatore','primary')}${h.isStaff?btn('settings','Configura il centro e lo staff'):''}`);
  f.querySelector('[data-n-action=preview]').onclick=()=>h.go('book');
  const settings=f.querySelector('[data-n-action=settings]');if(settings)settings.onclick=()=>h.go('settings');
  f.querySelector('[data-n-action=copy]').onclick=async()=>{f.querySelector("input").select();try{await navigator.clipboard.writeText(url);h.toast("Indirizzo copiato")}catch{h.toast("Copia l’indirizzo selezionato")}};
}
function social(h){
  const account=h.c.socials||{};
  h.modal("Profili del centro",`<p>Inserisci i nomi utente per mostrare i profili sul portale. Per condividere una locandina usa «Crea grafica» in Offerte e tornei.</p>
    ${['instagram','facebook'].map(k=>`<label>${k==='instagram'?'Instagram':'Facebook'}<input name="${k}" maxlength="70" value="${h.esc(account[k]?.split('/').pop())}" placeholder="@nomecentro"></label>`).join('')}
    <small>${h.channel?"Connettore social attivo. Ogni invio richiede conferma.":"La condivisione avviene dal tuo dispositivo. Nessun accesso automatico agli account."}</small><button class="btn primary">Salva profili</button>`,data=>h.run({type:'social',...data}));
}
export function bindManagerTools(h){
  document.querySelectorAll('.nt-tools [data-n-action]').forEach(el=>el.onclick=()=>el.dataset.nAction==='social'?social(h):portal(h));
}
export function renderNetwork(h){
  const {esc:e,icon}=h;
  if(h.tab==='partner')return `<section class="stack"><div class="nt-banner"><span>Campi Aperti</span><h1>Partner</h1></div>
    <div class="nt-grid">
    ${[['BGT','Bergamo Tornei','Tornei, campionati e una vetrina per le disponibilità dei centri.',ext(h,partners.bgt,'Portale BGT')+ext(h,partners.bgt+'spazi-liberi','Spazi liberi su BGT')+btn('feed','Bacheca interna')],['ASI','ASI Bergamo','Per le condizioni dedicate e le agevolazioni ASI del tuo torneo, invia la richiesta tramite Bergamo Tornei.',ext(h,partners.asi,'ASI Bergamo')+ext(h,partners.affilia,'Affilia il tuo torneo')]].map(([sign,title,desc,buttons])=>`<article class="card stack nt-feature"><span class="nt-mark">${sign}</span><h2>${title}</h2><p>${desc}</p><div class="row">${buttons}</div></article>`).join('')}
    <article class="card stack nt-feature"><span class="nt-mark">${icon("brief",30)}</span><h2>Sei un fornitore?</h2><p>Proponi una convenzione per i centri sportivi. La direzione verificherà condizioni e sponsorizzazione prima della pubblicazione.</p><div class="row">${btn('pitch','Proponi un’offerta','primary')}${btn('mine','Le mie proposte')}</div></article></div>
    <div class="spread">${h.c.partners.length||h.u.role==='owner'?`<h2>Partner di ${e(h.c.name)}</h2>`:''}${h.u.role==='owner'?btn('partner','Aggiungi partner'):''}</div>
    <div class="nt-grid">${h.c.partners.map(p=>`<article class="card stack nt-feature"><span class="nt-mark">${e(p.name.slice(0,2).toUpperCase())}</span><h2>${e(p.name)}</h2><p>${e(p.description)}</p><div class="row">${ext(h,p.url,e(new URL(p.url).hostname))}${h.u.role==='owner'?btn('partner','Modifica','',e(p.id))+btn('remove','Rimuovi','danger',e(p.id)):''}</div></article>`).join("")}</div>
    ${Object.keys(h.c.socials).length?`<div class="spread card"><h2>Segui ${e(h.c.name)}</h2><div class="row">${profiles(h,h.c.socials)}</div></div>`:''}</section>`;
  const feed=h.tab==='bgt';
  return `<section class="stack"><div class="nt-banner"><span>${feed?'Bergamo Tornei · '+(h.demo?'Anteprima':'Campi Aperti'):e(h.c.name)}</span><h1>${feed?'Spazi liberi e allenamenti':'Rete dei centri'}</h1>
   <p>${feed?(h.isolated?'Consulta le disponibilità di Comun Nuovo e le proposte dei centri.':'Scopri le proposte dei centri e prenota direttamente in bacheca.'):'Acquisti di gruppo, incontri per i gestori e opportunità per i tuoi campi.'}</p></div>
   ${feed&&h.isolated?renderHours(h)+`<div><h2>${h.demo?'Offerte di prova':'Bacheca privata'}</h2><small>${h.demo?'Le simulazioni qui sotto non prenotano campi reali.':'Solo le proposte che confermi anche su BGT diventano pubbliche.'}</small></div>`:''}
   ${feed&&!h.isolated?'<div class="row">'+ext(h,partners.bgt+'spazi-liberi','Spazi liberi su BGT')+'</div>':''}
   <div id="nt-data" class="stack" aria-live="polite">Caricamento…</div></section>`;
}
export function pitch(h){
  if(!h.u?.id)return h.login();
  h.modal('Proponi una convenzione',`<p>La direzione ti ricontatterà all’indirizzo ${h.esc(h.u.email)}. Quota e percentuale saranno concordate prima dell’attivazione.</p>
    <label>Ragione sociale<input name="company" required maxlength="100"></label>
    <label>Settore<select name="category">${Object.keys(categories).map(k=>`<option>${k}</option>`).join("")}</select></label>${titleField}
    <div class="fields"><label>Unità di misura<input name="unit" placeholder="es. casse" maxlength="28" required></label><label>Quantità minima di gruppo<input type="number" name="min" min="1" value="1" max="100000" required></label></div>
    <div class="fields">${money('price','Prezzo per unità (€)')}<label>Scadenza<input type="date" name="until" required min="${h.today}"></label></div>
    <small>Indica 0 per un preventivo su richiesta. L’invio non comporta addebiti.</small>
    <button class="btn primary">Invia alla direzione</button>`,async data=>{
    await h.network({...data,type:'net.pitch',min:+data.min,price:price(data.price)});h.close();h.toast("Proposta inviata per la valutazione");if(h.tab==="network")h.go("network");
  });
}
async function mine(h){
  if(!h.u?.id)return h.login();
  const {offers}=await h.network({type:'net.mine'});
  h.modal("Le mie proposte",offers.map(o=>`<article class="card stack"><b>${h.esc(o.title)}</b><small>${status[o.status]} · Fino a ${h.date(o.until)}</small><span>Quantità richiesta dai centri · ${o.quantity}</span></article>`).join("")||"Nessuna proposta inviata.");
}
export async function propose(h,i){
  if(h.office&&!h.c.listed){
    h.modal('Abilita le proposte a BGT',`<p>In Portale seleziona «Abilita le proposte a BGT» e salva. Il calendario resterà privato.</p><button class="btn primary" type="submit">Apri Portale</button>`,()=>h.go('settings'));return;
  }
  const d=await h.network({type:'net.get'});
  h.modal("Proponi a Bergamo Tornei",`<p><b>${h.esc(i.title)}</b> · ${h.date(i.date)}</p><p>La direzione deve approvare la proposta per mostrarla nello spazio BGT di Campi Aperti. Una nuova versione richiede una nuova approvazione.</p>${h.demo?'<small>In prova la proposta resta privata.</small>':''}<button class="btn primary">Invia per la verifica</button>`,
    async()=>{await h.network({type:'net.propose',version:d.revision,id:i.id});h.close();h.toast('Proposta salvata nella Rete dei centri')});
}
function card(h,i,d,session=false){
  const {esc:e,eur,icon,date}=h;
  const joinable=session?!i.cancelled&&i.date+i.time>h.today+h.time:i.status==="live"&&i.until>=h.today;
  const max=session?i.capacity:i.min;
  return `<article class="card nt-card stack">
    <div class="spread"><span class="nt-chip">${icon(session?'calendar':categories[i.category])} ${session?'Formazione e incontri':e(i.category)}</span><small>${i.example?'Esempio':session?(i.cancelled?'Annullato':'Per i gestori'):i.status==='live'?'Sponsorizzata':status[i.status]}</small></div>
    <div><h2>${e(i.title)}</h2><small>${session?date(i.date)+' · '+i.time+' · '+e(i.place):e(i.company)+' · fino a '+date(i.until)}</small></div>
    <p>${e(i.description)}</p><div class="spread"><strong>${i.price?eur(i.price)+(session?' a persona':' / '+e(i.unit)):session?'Gratuito':'Su preventivo'}</strong>
    <small>${session?i.quantity+' / '+max+' posti':i.quantity+' / '+max+' '+e(i.unit)}</small></div>
    <progress max="${max}" value="${Math.min(i.quantity,max)}" aria-label="Adesioni"></progress>
    <small>${session?'Posti liberi · '+(max-i.quantity):i.quantity>=max?'Soglia di gruppo raggiunta':i.centers+' centri interessati'}${i.mine?' · Il tuo centro ha aderito per '+i.mine:''}</small>
    <div class="row">${joinable&&h.isStaff&&(session||h.u.role!=='staff')?btn(session?'attend':'join',i.mine?'Modifica adesione':session?'Prenota posti':'Mi interessa','primary',i.id):joinable?'':'<small>Adesioni chiuse</small>'}
    ${d.director?btn(session?'roster':'orders',session?'Partecipanti':'Condizioni e ordini','',i.id):''}
    ${d.director&&joinable?btn(session?'stop':'close',session?'Annulla incontro':'Chiudi','',''+i.id):''}</div></article>`;
}
function desk(h,d){
  if(scope!==key(h)){scope=key(h);active='deals';filter=''}
  const {esc:e,eur}=h;
  const tabs=[['deals','Convenzioni'],['events','Incontri'],['bgt','Spazio BGT'],...(d.director?[['control','Direzione']]:[])];
  const pending=d.offers.filter(i=>i.status==='pending');
  const head=`<div class="spread"><div class="tabs">${tabs.map(([k,t])=>btn('section',t+(k==='control'&&pending.length?' · '+pending.length:''),active===k?'active':'',k)).join('')}</div>
    <div class="row">${active==='events'&&d.director?btn('event','Nuovo incontro','primary'):active==='deals'?btn('pitch','Proponi un’offerta'):active==='bgt'?btn('feed','Apri vetrina')+ext(h,partners.bgt+'spazi-liberi','BGT App')+(h.office?ext(h,partners.bgt+'spazi-liberi?manage=1','Gestisci annunci BGT'):''):''}${btn('reload','Aggiorna')}</div></div>`;
  const grid=els=>els.length?`<div class="nt-grid">${els.join('')}</div>`:'<div class="card">Nessuna proposta in questa sezione.</div>';
  if(active==='events')return head+grid(d.sessions.filter(s=>!s.cancelled&&s.date+s.time>h.today+h.time).map(s=>card(h,s,d,true)));
  if(active==='bgt')return head+`<p>Da Offerte e tornei scegli «Proponi a BGT». Quando il campo viene occupato, l’offerta sparisce dalla bacheca interna al successivo aggiornamento.${h.demo?' In prova le approvazioni restano qui.':h.office?' Per pubblicare, conferma su BGT. Gli annunci già pubblicati vanno ritirati anche da Gestisci annunci BGT.':''}</p>`+grid(d.pins.map(i=>`<article class="card stack"><small>${e(i.venue)} · ${status[i.status]}</small><h2>${e(i.title)}</h2><p>${e(i.description)}</p><strong>${h.date(i.date)} · ${i.start}–${i.end} · ${eur(i.price)}</strong>
    <div class="row">${i.status==='pending'&&d.director?btn('pin','Approva','primary',i.id):''}${h.isolated&&i.status==='live'&&d.director?btn('previewBgt',h.office?'Rivedi su BGT':'Anteprima BGT','primary',i.id):''}${i.status!=='closed'?btn('unpin','Ritira','',i.id):''}</div></article>`));
  if(active==='control'&&d.director){
    const paid=d.offers.reduce((n,i)=>n+(i.fee||0),0), earned=d.offers.reduce((n,i)=>n+i.joins.reduce((p,j)=>p+(j.commission||0),0),0);
    return head+`<div class="nt-grid"><div class="card stack"><small>Sponsorizzazioni verificate</small><h1>${eur(paid)}</h1></div><div class="card stack"><small>Commissioni sugli ordini</small><h1>${eur(earned)}</h1></div></div><h2>Proposte da valutare</h2>`+
    grid(pending.map(i=>`<article class="card stack"><small>${e(i.company)} · ${e(i.contact)}</small><h2>${e(i.title)}</h2><p>${e(i.description)}</p><strong>${i.price?eur(i.price):'Preventivo'} · minimo ${i.min} ${e(i.unit)} · ${h.date(i.until)}</strong><div class="row">${i.until>=h.today?btn('approve','Verifica incasso e attiva','primary',i.id):''}${btn('close','Rifiuta','',i.id)}</div></article>`))+
    `<h2>Registro convenzioni</h2>`+grid(d.offers.filter(i=>i.status!=='pending').map(i=>card(h,i,d)))+`<h2>Storico incontri</h2>`+grid(d.sessions.filter(s=>s.cancelled||s.date+s.time<=h.today+h.time).map(i=>card(h,i,d,true)))+
    `<details class="card"><summary>Ultime operazioni</summary>${d.logs.map(a=>`<p>${e(a.actor)} · ${e(a.event.slice(4))} · ${e(a.title)} · ${new Date(a.at).toLocaleString('it-IT',{timeZone:'Europe/Rome'})}</p>`).join("")}</details>`;
  }
  return head+`<label class="nt-select">Settore<select id="nt-filter">${['',...Object.keys(categories)].map(k=>`<option value="${k}" ${k===filter?'selected':''}>${k||'Tutti i settori'}</option>`).join('')}</select></label>`+
   grid(d.offers.filter(i=>i.status==='live'&&i.until>=h.today&&(!filter||filter===i.category)).map(i=>card(h,i,d)));
}

function publicSpace(h,items){
  const {esc:e,icon}=h;
  return items.length?`<div class="nt-grid">${items.map(i=>`<article class="card stack nt-feature"><span class="nt-chip">${icon('bolt',18)} ${kind[i.type]}</span>
    <div><h2>${e(i.title)}</h2><small>${e(i.venue)} · ${e(i.city)}</small></div>
    <p>${e(i.description)}</p><strong>${h.date(i.date)} · ${i.start}–${i.end}</strong>
    <div class="spread"><b>${h.eur(i.price)}</b>${btn('open',i.type==="offer"?(h.demo?'Simula prenotazione':'Prenota'):'Vedi in bacheca','primary',e(i.itemId))}</div></article>`).join("")}</div>`:
    `<div class="card stack"><h2>Al momento non ci sono proposte approvate</h2><p>Puoi consultare le disponibilità del centro direttamente dal calendario.</p><div class="row">${btn('back','Cerca un campo','primary')}${h.isStaff?btn('studio','Crea una proposta'):''}</div></div>`;
}
export async function bindNetwork(h){
  const el=document.querySelector('#nt-data'), feed=h.tab==="bgt";
  const {esc:e,eur}=h;
  let d;
  function show(){
    el.innerHTML=feed?publicSpace(h,d.items):desk(h,d);
    const select=el.querySelector('#nt-filter');if(select)select.onchange=()=>{filter=select.value;show()};
    bind(el);
  }
  async function update(cmd,obj){
    const target=key(h);
    d=await h.network({...obj,type:'net.'+cmd,version:d.revision});
    if(!el?.isConnected||key(h)!==target)return;
    h.close();show();h.toast("Rete aggiornata");
  }
  function bind(node){
    node.querySelectorAll('[data-n-action]').forEach(b=>b.onclick=claim(h,async()=>{
      const {nAction:cmd,nId:id}=b.dataset;
      if(cmd==='partner'){
        const partner=h.c.partners.find(p=>p.id===id);
        return h.modal(partner?"Modifica partner":"Nuovo partner",`<label>Nome<input name="name" maxlength="60" required value="${e(partner?.name)}"></label><label>Descrizione<input name="description" maxlength="250" required value="${e(partner?.description)}"></label><label>Sito web<input name="url" type="url" required pattern="https://.+" placeholder="https://…" value="${e(partner?.url)}"></label><button class="btn primary">Mostra sul portale</button>`, data=>h.run({...data,id,type:"partner.save"}));
      }
      if(cmd==='remove')return h.modal("Rimuovere il partner?",`<p>${e(h.c.partners.find(p=>p.id===id)?.name)}</p><button class="btn danger">Rimuovi dal portale</button>`,()=>h.run({type:'partner.remove',id}));
      if(cmd==='mine')return mine(h);
      if(cmd==='pitch')return pitch(h);
      if(cmd==='feed')return h.go('bgt');
      if(cmd==='studio')return h.go('studio');
      if(cmd==='back')return h.go('book');
      if(cmd==='section'){active=id;return show()}
      if(cmd==='reload')return h.go(h.tab);
      if(cmd==='open'){
        const card=d.items.find(i=>i.itemId===id);
        await h.selectCenter(card.centerId,"board");
        const item=h.c.studio.find(i=>i.id===id);
        if(item?.type==='offer'&&item.available)return h.bookOffer(item);
        if(!item)return h.toast("Questa proposta non è più attiva");
        document.querySelector('[data-st-id="'+CSS.escape(id)+'"]')?.scrollIntoView({block:'center'});
        return;
      }
      const offer=d.offers.find(i=>i.id===id),session=d.sessions.find(i=>i.id===id),row=offer||session||d.pins.find(i=>i.id===id);
      if(cmd==='previewBgt')return openBgt(h,row);
      if(cmd==='pin'||cmd==='unpin')return h.modal(cmd==='pin'?'Approva per lo spazio BGT':'Ritira dallo spazio BGT',`<p>${e(row.title)} · ${e(row.venue)}</p>${cmd==='unpin'&&h.office?`<p>Il ritiro vale per la bacheca interna. Se hai pubblicato anche su BGT, ritira lì la copia.</p>${ext(h,partners.bgt+'spazi-liberi?manage=1','Gestisci annunci BGT')}`:''}<button class="btn primary">Conferma</button>`,()=>update("pin",{id,status:cmd==='pin'?'live':'closed'}));
      if(cmd==='event')return h.modal('Incontro per i gestori',titleField+`<div class="fields">
        <label>Prima data<input type="date" name="date" required min="${h.today}"></label>
        <label>Ora<input type="time" name="time" required value="19:30"></label></div>
        <label>Sede o luogo di incontro<input name="place" required maxlength="100"></label>
        <label>Cadenza<select name="count"><option value="1">Incontro singolo</option>${[2,3,4,5,6].map(n=>`<option value="${n}">${n} incontri, uno ogni due mesi</option>`).join("")}</select></label>
        <div class="fields"><label>Posti per data<input type="number" min="1" max="10000" name="capacity" required value="24"></label>${money('price','Prezzo a persona (€)')}</div>
        <small>Per una serata gratuita indica 0. Le iscrizioni sono separate per data.</small>
        <button class="btn primary">Crea incontri</button>`,data=>update('event',{...data,count:+data.count,price:price(data.price),capacity:+data.capacity}));
      if(cmd==='stop'||cmd==='close')return h.modal(session?'Annullare l’incontro?':'Chiudere la proposta?',`<p>${e(row.title)} · ${row.centers} centri iscritti</p>
        <p>Le adesioni si chiuderanno subito. Avvisa i partecipanti direttamente.</p><button class="btn danger">Conferma</button>`,()=>update(cmd,{id}));
      if(cmd==='approve')return h.modal("Attiva sponsorizzazione",`<b>${e(row.company)} · ${e(row.title)}</b>
        <div class="fields">${money('fee','Quota incassata (€)','0.01')}${money('percent','Commissione (%)')}</div>${ref}
        <label><span><input type="checkbox" required name="received"> Ho verificato il pagamento e le condizioni concordate.</span></label>
        <small>Registro manuale. Nessun addebito automatico.</small><button class="btn primary">Registra e rendi visibile</button>`,
        data=>update("approve",{id,reference:data.reference,fee:price(data.fee),bps:price(data.percent),received:!!data.received}));
      if(cmd==='join'||cmd==='attend')return h.modal(session?'Iscrivi il centro':'Interesse all’acquisto',`<b>${e(row.title)}</b>
        <p>${e(h.c.name)} · ${session?h.date(row.date)+' · '+row.time:'Adesione indicativa. L’ordine verrà concordato separatamente.'}</p>
        <label>${session?'Posti':'Quantità · '+e(offer.unit)}<input type="number" value="${row.mine||1}" min="${row.mine?0:1}" max="${session?session.capacity-session.quantity+session.mine:100000}" required name="qty"></label>
        <small>La direzione riceverà il nome del centro e la tua email. Nessun addebito. ${row.mine?'Imposta 0 per ritirare l’adesione.':''}</small>
        <button class="btn primary">Conferma adesione</button>`,data=>update("join",{id,qty:+data.qty}));
      if(cmd==='orders'||cmd==='roster'){
        const f=h.modal(e(session?"Partecipanti":"Rendiconto convenzione"),`<b>${e(row.title)}</b>
          ${offer?`<div class="stack"><p>${e(offer.company)} · ${e(offer.contact)}</p><small>Sponsorizzazione · ${eur(offer.fee)} · ${e(offer.reference)}<br>Provvigione concordata · ${offer.bps/100}%</small></div>`:''}
          ${row.joins.map((j,k)=>`<div class="card stack"><b>${e(j.name)} × ${j.qty}</b><small>${e(j.contact)}</small>
          ${session?'':j.settled?`<span>Ordine ${eur(j.volume)} · Commissione ${eur(j.commission)}</span><small>${e(j.reference)}</small>`:btn('order','Registra ordine','',k)}</div>`).join("")||"Ancora nessuna adesione."}`);
        f.querySelectorAll('[data-n-action=order]').forEach(t=>t.onclick=()=>{
          const j=offer.joins[+t.dataset.nId];
          h.modal("Registra ordine concluso",`<b>${e(j.name)} · ${e(offer.title)}</b>${money('volume','Importo effettivo dell’ordine (€)','0.01')}${ref}
            <p>La commissione sarà del ${offer.bps/100}%. Registra solo importi già concordati e verificati.</p>
            <button class="btn primary">Conferma importo definitivo</button>`,data=>update("order",{id,centerId:j.centerId,reference:data.reference,volume:price(data.volume)}));
        });
      }
    }));
  }
  if(!el)return bind(document.querySelector('.ca-main'));
  try{d=await h.network({type:feed?'net.feed':'net.get'});if(el.isConnected)show()}
  catch(err){if(el.isConnected){el.innerHTML=`<div class="card">${e(err.message)} ${btn('reload','Riprova')}</div>`;bind(el)}}
}
export async function publish(h,item,blob,caption){
  if(!h.channel||h.demo)return h.toast("Usa la condivisione del dispositivo");
  if(blob.size>3100000)return h.toast("Locandina troppo grande per il connettore. Riduci la foto o usa Condividi.");
  const file=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=fail;reader.readAsDataURL(blob)});
  const id=h.c.id;
  h.modal("Invia ai canali del centro",`<b>${h.esc(h.c.name)} · ${h.esc(item.title)}</b><div class="st-can"><img style="display:block;max-height:34vh;max-width:100%" alt="Anteprima della grafica" src="${h.esc(file)}"></div><p style="white-space:pre-line;overflow-wrap:anywhere">${h.esc(caption)}</p><p>Il servizio configurato per il centro riceverà la grafica e il testo per la pubblicazione.</p><button class="btn primary">Conferma invio</button>`,async()=>{
    if(h.c.id!==id)throw new Error("Centro cambiato");
    await h.network({type:"sendSocial",item:item.id,file,caption});h.close();h.toast("Materiale accettato dal connettore del centro");
  });
}

// Campi Aperti invia solo i dati della scheda approvata. Il titolare conferma a parte su BGT.
export function bgtCard(item,office){
  const {centerId,itemId,venue,city,title,description,date,start,end,type,sport,price}=item;
  if(office&&(!/^operativo-[a-f0-9-]{36}$/.test(centerId)||!/^[a-f0-9-]{36}$/.test(itemId)))throw Error("Centro operativo non valido.");
  if(!start||!end||!Number.isSafeInteger(price))throw Error("Specifica orario e prezzo nella proposta.");
  return {centerId:office?centerId:"demo",itemId:office?itemId:"demo",venue,city,title,description,date,start,end,type,sport,price};
}

function openBgt(h,row){
  if(!h.isolated||!row||row.status!=="live"||!h.director)throw Error("La proposta richiede l’approvazione della direzione.");
  const url=new URL("spazi-liberi?import=1",partners.bgt);
  const tab=window.open(url.href,"_blank");
  if(!tab)throw Error("Consenti l’apertura di una finestra per Bergamo Tornei e riprova.");
  const scope=key(h);
  const finish=()=>{clearTimeout(timer);window.removeEventListener("message",ready)};
  async function ready(event){
    if(event.source!==tab||event.origin!==url.origin||event.data?.type!=="bgt:ready")return;
    finish();
    try{
      if(scope!==key(h))throw Error("Il centro selezionato è cambiato.");
      const {items}=await h.network({type:"net.feed"});
      const item=items.find(i=>i.centerId===row.centerId&&i.itemId===row.itemId);
      if(!item||scope!==key(h))throw Error("Proposta scaduta, ritirata o campo occupato. Aggiorna la bacheca.");
      const pin=bgtCard(item,h.office);
      tab.postMessage({type:"ca:pin",pin},url.origin);
      h.toast(h.office?"Verifica i dati e conferma su BGT.":"Scheda di prova inviata per l’anteprima privata.");
    }catch(error){h.toast(error.message)}
  }
  const timer=setTimeout(()=>{finish();if(!tab.closed)h.toast("Accedi a BGT come titolare, poi riapri la proposta.")},180000);
  window.addEventListener("message",ready);
}

