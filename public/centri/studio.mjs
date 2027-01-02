import {dayWindows,scheduled} from "./schedule.mjs";
import {generate} from "./suggestions.mjs";
const studioUI=(()=>{
  let scope='',filter='all';
  const kinds={offer:['Campo libero','bolt'],training:['Allenamento','ball'],bar:['Bar e ristorante','coffee'],event:['Evento','calendar'],tournament:['Torneo','trophy']};
  const isAdmin=h=>h.tab==='studio'&&h.isStaff;
  const future=(h,i)=>i.date>h.today||i.date===h.today&&i.start>h.time;
  const canDesign=(h,i)=>!i.paused&&(i.status==="draft"||i.status==="live"&&(i.type!=="offer"||i.available&&future(h,i)));
  const previewLabel=(h,i)=>[h.demo||h.practice?"Dati di prova":"",i.status==="draft"?"Bozza":""].filter(Boolean).join(" · ");
  const tomorrow=h=>new Date(Date.parse(h.today)+86400000).toISOString().slice(0,10);
  const label=(h,i)=>h.date(i.date)+' · '+i.start+'–'+i.end;
  const unit=i=>i.type==='tournament'?'a squadra':i.type==='offer'?'il campo':'a persona';
  const cost=(h,i)=>i.price?h.eur(i.price)+' '+unit(i):'Gratis';
  const summary=(h,i)=>`<div class="st-summary"><b>${h.esc(i.title)}</b><span>${label(h,i)}</span><span>${h.esc([i.field,i.sport].filter(Boolean).join(" · "))}</span><strong>${cost(h,i)}</strong></div>`;
  const button=(h,cmd,label,icon='arrow',cls='')=>`<button type="button" class="btn ${cls}" data-st-action="${cmd}">${h.icon(icon,17)}${label}</button>`;
  const affiliate=h=>h.partners?.affilia?`<a class="btn" target="_blank" rel="noopener noreferrer" href="${h.esc(h.partners.affilia)}">${h.icon("shield",17)} Affilia il tuo torneo</a>`:'';
  function panel(h,i){
    const {esc,icon}=h,admin=isAdmin(h),t=i.type==='tournament',offer=i.type==='offer',active=i.status==='live',played=i.games?.length;
    const left=i.capacity-i.count,off=!future(h,i);
    const status=i.status==='draft'?'Bozza':i.status==='closed'?'Archiviata':played?'Girone':off?'Iniziata':i.mine?'Sei iscritto':!i.available?'Al completo':'In bacheca';
    const place=[i.field,i.sport].filter(Boolean).join(" · ");
    return `<article class="st-panel st-${i.type}" data-st-id="${esc(i.id)}">
      <div class="st-art"><div class="st-category">${icon(kinds[i.type][1],18)} ${kinds[i.type][0]}</div>
      <span class="st-status">${i.restricted?'Non pubblicabile':i.paused&&active?'Centro chiuso':active&&!i.available&&!off&&offer?'Occupato':status}</span>
      <div class="st-date">${h.date(i.date)}</div><b>${i.start}–${i.end}</b></div>
      <div class="st-body">
        <h2>${esc(i.title)}</h2>${place?`<small>${esc(place)}</small>`:''}
        <p>${esc(i.description)}</p>
        <div class="st-total"><strong>${cost(h,i)}</strong>
        ${offer?'':`<small>${i.count}/${i.capacity} ${t?'squadre':'posti'}</small>`}</div>
        ${offer?'':`<progress max="${i.capacity}" value="${i.count}" aria-label="Iscrizioni"></progress>`}
        ${admin&&active&&i.blockId?`<small>${i.lostBlock?'Blocco campo rimosso o modificato':'Campo riservato in calendario'}</small>`:''}
        <div class="row">${admin?[
          active&&!offer?button(h,"list",t?"Torneo e iscritti":"Iscritti","users","primary"):'',
          i.status!=="closed"&&(!off||!active)?button(h,"edit","Modifica","edit"):button(h,"duplicate","Duplica","plus"),
          canDesign(h,i)?button(h,"design","Crea grafica","sparkles",!active||offer?"primary":""):"",
          i.status!=="closed"?button(h,"close","Chiudi","close"):"",
          active&&!i.paused&&h.propose&&!off&&i.type!=="bar"&&(!offer||i.available)?button(h,"propose","Proponi a BGT","flag"):"",
        ].join(""):[
          i.mine&&!played&&!off?button(h,"leave","Ritira iscrizione","close"):'',
          !i.mine&&i.available?button(h,offer?"book":"join",offer?"Prenota":t?"Iscrivi squadra":i.type==='bar'?"Aderisci alla promo":"Partecipa",offer?"calendar":"plus","primary"):"",
          t?button(h,"list",played?"Risultati e classifica":"Squadre","trophy"):"",
          !i.available&&!i.mine&&!played?`<small>${off?"Iscrizioni terminate":!left?"Posti esauriti":"Non disponibile"}</small>`:"",
        ].join("")}</div>
      </div></article>`;
  }
  function render(h){
    const admin=isAdmin(h),key=h.c.id+h.tab;
    if(scope!==key){scope=key;filter="all"}
    const items=(h.c.studio||[]).filter(i=>admin||i.status==='live'&&!i.restricted&&(i.mine||!i.paused&&(i.type==='tournament'||future(h,i)&&(i.type!=='offer'||i.available))));
    const visible=items.filter(i=>filter==='archive'?i.status==='closed':i.status!=='closed'&&(filter==='all'||i.type===filter||filter==='mine'&&i.mine));
    const filters={all:"Tutte",...Object.fromEntries(Object.entries(kinds).map(([k,v])=>[k,v[0]])),...(admin?{archive:"Archivio"}:h.u.id?{mine:"Le mie iscrizioni"}:{})};
    return `<section class="stack" id="ca-studio">
      <header class="spread"><div><small>${h.esc(h.c.name)}</small><h1>${admin?"Promozioni e tornei":"Bacheca del centro"}</h1></div>
      <div class="row">${admin?button(h,"public","Vedi bacheca","arrow")+button(h,"suggest","Genera offerte","bolt")+button(h,"create","Nuova iniziativa","plus","primary"):h.isStaff?button(h,"staff","Gestisci","settings"):""}</div></header>
      <nav class="st-filters" aria-label="Filtra iniziative">${Object.entries(filters).map(([k,v])=>`<button data-st-filter="${k}" aria-pressed="${filter===k}">${v}</button>`).join("")}</nav>
      ${visible.length?`<div class="st-grid">${visible.map(i=>panel(h,i)).join("")}</div>`:`<div class="card stack"><h2>${filter==='mine'?'Nessuna iscrizione':'Nessuna iniziativa in questa sezione'}</h2><div class="row">${admin?button(h,"create","Crea la prima iniziativa","plus","primary"):button(h,"calendar","Vai al calendario","calendar")}</div></div>`}
      ${admin&&!h.practice?`<div class="st-affiliate spread"><div><h3>Organizzi un torneo?</h3><span>Richiedi l’affiliazione ASI e un preventivo tramite BGT.</span></div>${affiliate(h)}</div>`:''}</section>`;
  }
  function editor(h,i={},copy=false){
    const {esc}=h,id=copy?"":i.id,locked=id&&(i.blockId||i.count);
    const resources=h.c.resources.filter(r=>r.active!==false&&r.public!==false);
    const f=h.modal(id?"Modifica iniziativa":"Nuova iniziativa",`
      <label>Categoria<select name="category">${Object.entries(kinds).map(([k,v])=>`<option value="${k}" ${i.type===k?'selected':''}>${v[0]}</option>`).join("")}</select></label>
      <label>Titolo<input name="title" maxlength="65" required value="${esc(i.title||'')}" placeholder="Es. Un’ora di calcetto in offerta"></label>
      <label>Dettagli<textarea name="description" rows="2" maxlength="460" placeholder="Cosa include e come partecipare">${esc(i.description||'')}</textarea></label>
      <label>Data<input type="date" name="date" required min="${h.today}" value="${copy||!i.date?tomorrow(h):i.date}"></label>
      <div class="fields">${['start','end'].map((k,n)=>`<label>${n?'Fine':'Inizio'}<select name="${k}" required></select></label>`).join("")}</div>
      <div class="fields"><label>Campo<select name="resourceId"><option value="">Nessuno</option>${resources.map(r=>`<option value="${esc(r.id)}" ${r.id===i.resourceId?'selected':''}>${esc(r.name)}</option>`).join("")}</select></label>
      <label>Sport<select name="sport"></select></label></div>
      <label class="tick"><input name="reserve" type="checkbox" ${i.blockId||i.reserve?'checked':''}>Riserva il campo alla pubblicazione</label>
      <div class="fields"><label><span id="st-price"></span><input name="price" type="number" step=".01" min="0" max="10000" value="${i.price==null?'':i.price/100}" placeholder="0 per gratuito" required></label>
      <label><span id="st-places"></span><input type="number" name="capacity" min="1" value="${i.capacity||8}" required></label></div>
      <small id="st-hint"></small><div class="row">${i.status==="live"&&!copy?"":'<button class="btn" value="draft">Salva bozza</button>'}<button class="btn primary" value="live">${id&&i.status==="live"?"Salva modifiche":h.practice?"Pubblica nella demo":"Pubblica in bacheca"}</button></div>`,async(d,form,btn)=>{
        const get=k=>form.elements.namedItem(k);
        await h.run({type:'studio.save',id,category:get('category').value,title:d.title,description:d.description,
          status:btn?.value||'live',date:get('date').value,start:get('start').value,end:get('end').value,
          price:Math.round(+get('price').value*100),capacity:+get('capacity').value,resourceId:get('resourceId').value,
          sport:get("sport").value,reserve:get('reserve').checked});
        if(filter!=="all"){filter="all";h.render()}
      });
    const field=k=>f.elements.namedItem(k);
    const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
    const clock=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
    const ticks=Array.from({length:49},(_,index)=>clock(index*30));
    const fill=(key,list,preferred,fallback)=>{
      const values=locked?[i[key]]:list;
      const selected=values.includes(preferred)?preferred:fallback;
      field(key).innerHTML=values.map(t=>`<option ${t===selected?"selected":""}>${esc(t)}</option>`).join("");
    };
    const ends=(preferred="")=>{
      const start=field("start").value;
      const options=ticks.filter(t=>scheduled(h.c,field("date").value,start,t,field("resourceId").value));
      fill("end",options,preferred,clock(minute(start)+60));
    };
    const starts=(preferred,end)=>{
      const date=field("date").value;
      if(field("category").value==="offer"&&!field("resourceId").value&&resources.length)field("resourceId").value=resources[0].id;
      const options=ticks.filter((t,index)=>scheduled(h.c,date,t,ticks[index+1],field("resourceId").value));
      fill("start",options,preferred,options.find(t=>scheduled(h.c,date,t,clock(minute(t)+60),field("resourceId").value)));
      ends(field("start").value===preferred?end:"");
    };
    const refresh=()=>{
      const k=field("category").value,off=k==="offer",t=k==="tournament";
      field("resourceId").required=off;
      const r=resources.find(r=>r.id===field("resourceId").value),sport=field("sport").value||i.sport;
      field("sport").innerHTML=(r?.sports||[""]).map(s=>`<option ${s===sport?"selected":""} value="${esc(s)}">${esc(s||"—")}</option>`).join("");
      field("reserve").closest("label").hidden=off||!r;
      if(off||!r)field("reserve").checked=false;
      field("capacity").closest("label").hidden=off;
      field("capacity").disabled=off;field("capacity").min=t?2:1;field("capacity").max=t?24:500;
      if(!off&&t&&+field("capacity").value<2)field("capacity").value=8;
      f.querySelector("#st-price").textContent=off?"Prezzo campo (€)":t?"Quota squadra (€)":"Quota a persona (€)";
      f.querySelector("#st-places").textContent=t?"Squadre (2–24)":"Posti totali";
      const date=field("date").value,closed=!dayWindows(h.c,date,r?.id).length||h.c.closures?.some(x=>x.from<=date&&date<=x.until);
      const start=field("start").value,end=field("end").value;
      const duration=minute(end)-minute(start);
      const allowed=[60,90,120,150,180,240,300,360,420,480,540,600].filter(n=>!Array.isArray(h.c.publicMinutes)||h.c.publicMinutes.includes(n));
      const outside=!scheduled(h.c,date,start,end,r?.id);
      const invalid=off&&!allowed.includes(duration);
      f.querySelector('[value="live"]').disabled=!!closed||outside||invalid;
      f.querySelector("#st-hint").textContent=closed?"Centro chiuso in questa data. Scegli un altro giorno per pubblicare.":outside?"Orario fuori dalle fasce di apertura del centro.":invalid?allowed.length?"Durate prenotabili online in minuti · "+allowed.join(", "):"Nessuna durata prenotabile online.":off?"L’offerta vale per l’intera fascia selezionata. Il campo rimane libero fino alla prenotazione.":r&&field("reserve").checked?"Il calendario verrà bloccato solo alla pubblicazione.":"Le quote si raccolgono al centro. La pubblicazione non occupa il campo.";
    };
    starts(i.start||"17:00",i.end||"18:00");
    refresh();
    if(locked)for(const k of ["category","resourceId","sport","date","start","end","reserve",...(i.count?["price"]:[])])field(k).disabled=true;
    field("category").onchange=()=>{
      if(field("category").value==="bar")field("resourceId").value="";
      field("date").onchange();
    };
    field("date").onchange=()=>{starts(field("start").value||"17:00",field("end").value);refresh()};
    field("start").onchange=()=>{ends();refresh()};
    field("resourceId").onchange=field("date").onchange;
    for(const k of ["reserve","end"])field(k).onchange=refresh;
  }
  function signup(h,i,manual=false){
    if(!h.u.id)return h.login();
    const t=i.type==='tournament';
    h.modal(t?"Iscrivi squadra":"Conferma partecipazione",`${summary(h,i)}
      ${manual?'<label>Referente<input required name="contact" maxlength="100"></label>':''}
      ${t?'<label>Nome squadra<input required name="name" maxlength="45"></label><small>Il nome della squadra sarà pubblico in bacheca.</small>':''}
      ${i.type==="bar"?'<small>L’adesione alla promo non riserva un tavolo al ristorante.</small>':''}
      ${i.price?'<small>Pagamento al centro. Nessun addebito online.</small>':''}
      <button class="btn primary">Conferma iscrizione</button>`,
      async d=>h.run({...d,type:"studio.join",id:i.id,manual}));
  }
  function confirmAction(h,i,type,title,detail,extra={}){
    h.modal(title,summary(h,i)+`<p>${detail}</p><button class="btn ${type==='draw'?'primary':'danger'}">${title}</button>`,
      ()=>h.run({type:'studio.'+type,id:i.id,...extra}));
  }
  function registrations(h,i){
    const admin=isAdmin(h),t=i.type==="tournament",games=i.games||[],open=admin&&!games.length&&future(h,i)&&i.status==="live";
    const team=id=>h.esc(i.entries.find(e=>e.id===id)?.name);
    const f=h.modal(t?"Torneo e classifica":"Partecipanti",`${summary(h,i)}
      <div class="spread"><b>${i.count} / ${i.capacity} ${t?'squadre':'iscritti'}</b>
      ${open&&i.available?button(h,"manual","Aggiungi","plus"):''}</div>
      ${!games.length?(i.entries||[]).map(e=>`<div class="spread"><div>${h.esc(e.name)}${admin&&t?`<small>${h.esc(e.contact)}</small>`:''}</div>${open?`<button type="button" class="link" data-st-remove="${h.esc(e.id)}">Rimuovi</button>`:''}</div>`).join(""):''}
      ${admin&&t&&!i.paused&&!games.length&&i.count>=2?button(h,"draw","Crea girone","trophy","primary"):''}
      ${admin&&games.length?`<details><summary>Referenti delle squadre</summary>${i.entries.map(e=>`<p><b>${h.esc(e.name)}</b> · ${h.esc(e.contact)}</p>`).join("")}</details>`:''}
      ${games.length?`<table class="st-table"><thead><tr><th>Classifica</th><th>G</th><th>Diff.</th><th>Pt</th></tr></thead><tbody>
      ${i.standings.map(s=>`<tr><td>${h.esc(s.name)}</td><td>${s.played}</td><td>${s.for-s.against}</td><td><b>${s.points}</b></td></tr>`).join("")}
      </tbody></table><small>3 punti per vittoria, 1 per pareggio. A pari punti contano differenza reti e reti segnate.</small>
      ${games.map((g,n)=>`${games[n-1]?.round!==g.round?`<h3>Turno ${g.round}</h3>`:''}<div class="st-game"><span>${team(g.home)}</span><button type="button" class="btn" ${admin?'':'disabled'} data-st-score="${h.esc(g.id)}">${g.a==null?admin?'Segna':'–':g.a+' : '+g.b}</button><span>${team(g.away)}</span></div>`).join("")}`:''}
      ${admin&&t?affiliate(h):''}`);
    f.querySelector('[data-st-action="manual"]')?.addEventListener('click',()=>signup(h,i,true));
    f.querySelector('[data-st-action="draw"]')?.addEventListener('click',()=>confirmAction(h,i,"draw","Crea girone","Tutte le squadre si incontreranno una volta. Le iscrizioni verranno chiuse. Le partite non prenotano campi aggiuntivi."));
    f.querySelectorAll('[data-st-remove]').forEach(b=>b.onclick=()=>confirmAction(h,i,"leave","Rimuovi iscrizione",team(b.dataset.stRemove),{entryId:b.dataset.stRemove}));
    if(admin)f.querySelectorAll('[data-st-score]').forEach(b=>b.onclick=()=>{
      const g=games.find(v=>v.id===b.dataset.stScore);
      h.modal("Risultato · turno "+g.round,`<div class="fields">${['a','b'].map((k,n)=>`<label>${team(n?g.away:g.home)}<input type="number" name="${k}" required min="0" max="999" value="${g[k]??''}"></label>`).join("")}</div><button class="btn primary">Salva risultato</button>`,async d=>{
        await h.run({type:"studio.score",id:i.id,gameId:g.id,a:+d.a,b:+d.b});
        const updated=h.c.studio.find(v=>v.id===i.id);
        if(updated)registrations(h,updated);
      });
    });
  }
  // Tutte le elaborazioni sono locali finché non viene scelta una destinazione.
  function poster(h,i,canvas,style,photo,logo){
    const W=1080,H=canvas.height,story=H>W;
    const x=canvas.getContext("2d"),accent=style==="orange"?"#ffd854":style==="night"?"#aeff78":"#beffce";
    const brand=style==="orange"?"#cf421f":style==="night"?"#0d4c50":h.c.color||"#1063f1";
    const dark=style==="orange"?"#471607":style==="night"?"#041d27":"#071d50";
    const gradient=x.createLinearGradient(0,H,1030,0);
    gradient.addColorStop(0,dark);gradient.addColorStop(1,brand);
    x.fillStyle=gradient;x.fillRect(0,0,W,H);
    if(photo){
      const scale=Math.max(W/photo.width,H/photo.height);
      x.drawImage(photo,(W-photo.width*scale)/2,(H-photo.height*scale)/2,photo.width*scale,photo.height*scale);
      const veil=x.createLinearGradient(0,0,0,H);
      veil.addColorStop(0,dark+"bd");veil.addColorStop(.24,dark+"70");veil.addColorStop(.55,dark+"bc");veil.addColorStop(1,dark);
      x.fillStyle=veil;x.fillRect(0,0,W,H);
    }else{
      x.save();x.translate(W*.86,H*.26);x.rotate(style==="night"?.33:-.42);
      x.strokeStyle="#ffffff55";x.lineWidth=6;
      if(style==="orange"||i.type==="bar"){
        for(let r=1;r<10;r++){x.beginPath();x.arc(0,0,r*63,0,Math.PI*2);x.stroke()}
      }else{
        x.strokeRect(-398,-580,796,1160);x.strokeRect(-198,-580,396,194);x.strokeRect(-198,386,396,194);
        x.beginPath();x.arc(0,0,164,0,Math.PI*2);x.moveTo(-398,0);x.lineTo(398,0);x.stroke();
        x.beginPath();x.fillStyle=accent;x.arc(0,0,21,0,Math.PI*2);x.fill();
      }
      x.restore();
      const shade=x.createLinearGradient(0,0,820,60);
      shade.addColorStop(0,dark+"bc");shade.addColorStop(1,dark+"00");x.fillStyle=shade;x.fillRect(0,0,W,H);
    }
    const rect=(l,t,w,b,r,color)=>{
      x.beginPath();
      if(x.roundRect)x.roundRect(l,t,w,b,r);else x.rect(l,t,w,b);
      x.fillStyle=color;x.fill();
    };
    const type=(t,left,baseline,size,weight,color,max=940)=>{
      x.font=weight+" "+size+"px Arial, sans-serif";x.fillStyle=color;x.fillText(t,left,baseline,max);
    };
    const y=story?190:58;
    rect(68,y,86,86,22,"#fff");
    if(logo){
      const size=Math.min(74/logo.width,74/logo.height);
      x.drawImage(logo,111-logo.width*size/2,y+43-logo.height*size/2,logo.width*size,logo.height*size);
    }else{
      x.textAlign="center";type(h.c.name.split(/\s+/).slice(0,2).map(p=>p[0]).join("").toUpperCase(),111,y+58,40,900,dark,70);x.textAlign="left";
    }
    type(h.c.name,180,y+39,40,800,"#fff",811);type(h.c.city===h.c.name?h.c.address:h.c.city,180,y+76,30,500,"#fff",811);
    const word=kinds[i.type][0].toUpperCase(),tagY=story?692:235;
    x.font="900 30px Arial, sans-serif";rect(68,tagY,x.measureText(word).width+52,60,30,accent);
    type(word,94,tagY+41,30,900,dark);
    let fs=story?130:112,lines=[];
    const wrap=(text,size)=>{
      x.font="900 "+size+"px Arial, sans-serif";
      const arr=[''];
      for(const token of text.trim().split(/\s+/)){
        const n=arr.length-1,trial=(arr[n]+' '+token).trim();
        if(x.measureText(trial).width>930&&arr[n])arr.push(token);else arr[n]=trial;
      }
      return arr;
    };
    do{lines=wrap(i.title,fs);if(lines.length<=(story?4:3)&&lines.length*fs<(story?436:303))break;fs-=4}while(fs>48);
    const top=tagY+96;
    lines.forEach((v,n)=>type(v,62,top+fs*(n+.83),fs,900,"#fff",945));
    const base=story?1310:698;
    type(h.date(i.date).toUpperCase(),68,base,40,800,accent,894);
    type(i.start+" – "+i.end,68,base+74,66,900,"#fff",480);
    type([i.field,i.sport].filter(Boolean).join("  /  "),540,base+70,32,600,"#fff",470);
    const footer=story?1505:848;
    rect(68,footer,944,158,28,"#fff");
    type(i.price?h.eur(i.price):"Gratis",105,footer+99,76,900,dark,405);
    if(i.price)type(unit(i),108,footer+135,27,600,dark);
    const preview=previewLabel(h,i);
    type(preview?"ANTEPRIMA":i.type==="offer"?"PRENOTA ORA":i.type==="tournament"?"ISCRIVI LA SQUADRA":"PARTECIPA",526,footer+76,34,900,dark,445);
    type(preview.toUpperCase()||"CAMPI APERTI",526,footer+115,26,600,dark,440);
  }
  async function design(h,i){
    if(!isAdmin(h)||!canDesign(h,i))throw Error("La fascia non è più disponibile.");
    const center=h.c.id,actor=h.u.id,preview=previewLabel(h,i),checkSlot=i.status==="live";
    const active=()=>isAdmin(h)&&h.c.id===center&&h.u.id===actor;
    const signature=(c,row)=>JSON.stringify([c.name,c.city,c.address,c.color,row.type,row.title,row.description,
      row.date,row.start,row.end,row.resourceId,row.field,row.sport,row.price]);
    const original=signature(h.c,i);
    async function verify(){
      if(!active())throw Error("Il centro selezionato è cambiato.");
      if(!checkSlot)return;
      const state=await h.network({type:"get"});
      if(!active()||state.center?.id!==center||state.u?.id!==actor||!["owner","manager","staff"].includes(state.u?.role))
        throw Error("Centro o permessi cambiati. Riapri la bacheca.");
      const latest=state.center.studio?.find(row=>row.id===i.id);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(state.today)||!/^\d{2}:\d{2}$/.test(state.time)||latest?.status!=="live"||latest.paused||i.type==="offer"&&(latest.available!==true||!future(state,latest)))
        throw Error("La fascia non è più disponibile. Aggiorna la bacheca.");
      if(signature(state.center,latest)!==original)throw Error("Offerta modificata. Aggiorna la bacheca e ricrea la grafica.");
    }
    await verify();
    const link=h.isolated||preview?"":h.portalUrl?.("board")||"";
    const text=[preview&&"Anteprima · "+preview,i.title,i.description,[...new Set([h.c.name,h.c.city])].join(" · "),label(h,i),[i.field,i.sport].filter(Boolean).join(" · "),cost(h,i),link].filter(Boolean).join("\n");
    const f=h.modal("Grafica per i social",`${preview?`<strong>Anteprima · ${preview}</strong>`:""}<div class="st-can"><canvas width="1080" height="1080" role="img" aria-label="Anteprima grafica"></canvas></div>
      <div class="fields"><label>Formato<select name="shape"><option value="1080">Post · 1:1</option><option value="1920">Storia · 9:16</option></select></label>
      <label>Stile<select name="theme"><option value="club">Colori del centro</option><option value="night">Notte sul campo</option><option value="orange">Terzo tempo</option></select></label></div>
      <details><summary>Personalizza con foto e logo</summary><div class="stack"><label>Foto di sfondo<input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label>
      <label>Logo<input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label>
      <small>JPG, PNG o WebP fino a 8 MB. Elaborazione sul dispositivo.</small>${button(h,'clear','Rimuovi foto e logo','refresh')}</div></details>
      <label>Didascalia<textarea name="caption" rows="3">${h.esc(text)}</textarea></label>
      <div class="row">${button(h,'download','Scarica PNG','download','primary')}${button(h,'share','Condividi','share')}${button(h,'copy','Copia testo','edit')}
      ${!preview&&h.channel&&future(h,i)&&h.publish?button(h,'publish','Invia ai canali','arrow'):''}</div>`);
    const canvas=f.querySelector("canvas"),field=k=>f.elements.namedItem(k);
    const images={photo:null,logo:null};
    let pendingShare=null;
    const resetShare=()=>{if(pendingShare)pendingShare.reset()};
    f.oninput=resetShare;
    const redraw=()=>{resetShare();canvas.height=+field('shape').value;poster(h,i,canvas,field("theme").value,images.photo,images.logo)};
    field('shape').onchange=field('theme').onchange=redraw;redraw();
    for(const k of Object.keys(images))field(k).onchange=async()=>{
      const file=field(k).files[0];
      if(!file){images[k]=null;redraw();return}
      if(file.size>8*1024*1024||!["image/png","image/jpeg","image/webp"].includes(file.type)){
        field(k).value="";return h.toast("Usa un JPG, PNG o WebP fino a 8 MB");
      }
      const url=URL.createObjectURL(file),img=new Image();
      try{
        img.src=url;await img.decode();
        if(field(k).files[0]===file){images[k]=img;redraw()}
      }catch{h.toast("Impossibile leggere l’immagine")}finally{URL.revokeObjectURL(url)}
    };
    const png=()=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Impossibile creare il PNG")),"image/png"));
    const copy=async()=>{
      try{await navigator.clipboard.writeText(field("caption").value);h.toast("Didascalia copiata")}
      catch{field('caption').focus();field('caption').select();h.toast("Testo selezionato. Usa Copia.")}
    };
    const download=blob=>{
      const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="campi-aperti-"+i.date+".png";
      f.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    };
    // Alcuni browser richiedono un nuovo tocco dopo l'attesa della risposta del calendario.
    function confirmShare(b,data){
      const initial=b.innerHTML;
      const reset=()=>{clearTimeout(timer);pendingShare=null;b.innerHTML=initial};
      const timer=setTimeout(reset,5000);
      pendingShare={data,reset,until:Date.now()+5000};
      b.textContent="Condividi ora";
      h.toast("Grafica pronta. Tocca «Condividi ora».");
    }
    let busy=false;
    f.querySelectorAll("[data-st-action]").forEach(b=>b.onclick=async()=>{
      if(busy)return;
      const cmd=b.dataset.stAction;
      const ready=cmd==="share"&&pendingShare&&Date.now()<pendingShare.until?pendingShare.data:null;
      resetShare();
      if(cmd==="clear"){
        for(const k of Object.keys(images)){images[k]=null;field(k).value=""}
        redraw();return;
      }
      busy=true;b.disabled=true;
      try{
        if(!active()||!f.isConnected)return;
        if(ready)return await navigator.share(ready);
        const [blob]=await Promise.all([cmd==="copy"?null:png(),verify()]);
        if(!active()||!f.isConnected)return;
        if(cmd==="copy")return await copy();
        if(cmd==="download")return download(blob);
        if(cmd==="publish")return await h.publish(i,blob,field("caption").value);
        const data={text:field("caption").value,files:[new File([blob],"iniziativa.png",{type:"image/png"})]};
        if(navigator.share&&navigator.canShare?.(data)){
          if(navigator.userActivation?.isActive===false)return confirmShare(b,data);
          try{return await navigator.share(data)}
          catch(err){if(err.name==="NotAllowedError")return confirmShare(b,data);throw err}
        }
        download(blob);await copy();
      }catch(err){if(err.name!=="AbortError"&&f.isConnected)h.toast(err.message||"Verifica non riuscita. Riprova.")}
      finally{busy=false;b.disabled=false}
    });
  }
  function bind(h){
    const root=document.querySelector('#ca-studio');if(!root)return;
    if(isAdmin(h)&&h.hubEntry?.view==='studio'&&h.hubEntry.panel==='nuova'){
      const date=h.hubEntry.date>=h.today?h.hubEntry.date:tomorrow(h);
      editor(h,{type:'offer',date});
    }
    root.querySelectorAll('[data-st-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.stFilter;h.render()});
    root.querySelectorAll('[data-st-action]').forEach(b=>b.onclick=async()=>{
      const i=(h.c.studio||[]).find(o=>o.id===b.closest('[data-st-id]')?.dataset.stId);
      const cmd=b.dataset.stAction;
      try{
        if(cmd==="staff")return h.go("studio");
        if(cmd==="public")return h.go("board");
        if(cmd==="calendar")return h.go("book");
        if(cmd==="suggest")return generate(h,proposal=>editor(h,proposal));
        if(cmd==="create")return editor(h,Object.hasOwn(kinds,filter)?{type:filter}:{});
        if(!i)return;
        if(cmd==="edit"||cmd==="duplicate")return editor(h,i,cmd==="duplicate");
        if(cmd==="join")return signup(h,i);
        if(cmd==="leave")return confirmAction(h,i,"leave","Ritira iscrizione","Liberiamo il posto per un altro partecipante?");
        if(cmd==="close")return confirmAction(h,i,"close","Chiudi iniziativa","Verrà tolta dalla bacheca. Gli iscritti riceveranno un avviso."+(i.blockId&&future(h,i)&&!i.lostBlock?" Il relativo blocco futuro sarà rimosso.":""));
        if(cmd==="list")return registrations(h,i);
        if(cmd==="design")return await design(h,i);
        if(cmd==="propose")return await h.propose({id:i.id,title:i.title,description:i.description,date:i.date});
        if(cmd==="book")return await h.bookOffer(i);
      }catch(e){h.toast(e.message)}
    });
  }
  return {render,bind};
})();
export function renderStudio(h){return studioUI.render(h)}
export function bindStudio(h){return studioUI.bind(h)}
