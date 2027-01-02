import {columns,parseBookingCsv,csvGroups,sportMatch,bookingRows,batches,maxBytes} from "./booking-csv.mjs";

// CSV UTF-8 o JSON. Le celle con virgole, virgolette o punti e virgola possono essere quotate.
function readFixtureCsv(text) {
  const delimiter=text.split(/\r?\n/,1)[0].includes(";")?";":",";
  const values=[];let row=[],cell="",quoted=false;
  for(let i=0;i<text.length;i++) {
    const chr=text[i];
    if(chr==='"'){
      if(quoted && text[i+1]==='"'){cell+='"';i++}
      else quoted=!quoted;
    }else if(!quoted && (chr===delimiter || chr==="\n" || chr==="\r")){
      row.push(cell.trim());cell="";
      if(chr!==delimiter){if(row.some(Boolean))values.push(row);row=[]}
    }else cell+=chr;
  }
  if(quoted)throw new Error("Virgolette non chiuse nel CSV");
  row.push(cell.trim());if(row.some(Boolean))values.push(row);
  const fields=values.shift()||[];
  if(!["id","name","resourceId","date","start","end","sport"].every(key=>fields.includes(key)))
    throw new Error("Controlla la riga di intestazione del CSV");
  return values.map(cells=>{
    if(cells.length!==fields.length)throw new Error("Numero di colonne errato in una riga del CSV");
    return Object.fromEntries(fields.map((key,i)=>[key,cells[i]]));
  });
}
export function readFixtures(value,c) {
  const text=value.trim();
  if(!text || text.length>350000)throw new Error("Carica un calendario di massimo 350 kB");
  const parsed=/^[\[{]/.test(text)?JSON.parse(text):readFixtureCsv(text);
  const rows=Array.isArray(parsed)?parsed:parsed?.rows;
  if(!Array.isArray(rows) || !rows.length || rows.length>250) throw new Error("Scegli un file con 1–250 gare");
  return rows.map(({id,name,resourceId,date,start,end,sport,total})=>{
    const sameName=c.resources.filter(r=>r.active&&r.name===resourceId);
    const field=c.resources.find(r=>r.id===resourceId) || (sameName.length===1?sameName[0]:null);
    if(total!==undefined && total!==null && total!=="" && !/^\d+$/.test(String(total)))throw new Error("Indica il totale in centesimi o lascialo vuoto");
    return {id:String(id??""),name,resourceId:field?.id||resourceId,date,start,end,sport,
      total:total==null||total===""?undefined:Number(total)};
  });
}
let fixtureSession={};
function renderBgt(h) {
  const {c,u,esc:e,eur}=h;
  if(!["owner","manager"].includes(u.role))return '<div class="card">Funzione riservata ai responsabili.</div>';
  if(c.id!==fixtureSession.center || u.id!==fixtureSession.user) fixtureSession={center:c.id,user:u.id};
  const {preview,raw}=fixtureSession;
  const labels={same:"Già presente",conflict:"Conflitto",update:"Variazione",add:"Nuova gara"};
  const r=c.resources.find(r=>r.active);
  const date=new Date(Date.parse(h.today)+604800000).toISOString().slice(0,10);
  const sample="id;name;resourceId;date;start;end;sport;total\nBGT-001;Blu - Bianchi;"+(r?.id||"pal")+";"+date+";20:00;21:00;"+(r?.sports[0]||"Calcetto")+";";
  return `<div class="stack" id="fixture-import">
    <div class="row"><button class="btn" type="button" data-back>← Calendario</button><span class="badge">${e(c.name)}</span></div>
    <h1 class="title">Calendario gare BGT</h1>
    <section class="card stack">
      <strong>Carica il calendario o incolla le gare</strong>
      <p class="muted">Usa un codice gara univoco e stabile fra gli aggiornamenti. Gli importi sono in centesimi. Senza importo vale la tariffa del centro. Le gare mancanti dal file restano nel calendario.</p>
      <details><summary>Formato del file e codici dei campi</summary>
      <pre style="overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere">${e(sample)}</pre>
      ${c.resources.filter(r=>r.active).map(r=>`<p><b>${e(r.name)}</b> · ${e(r.id)} · ${e(r.sports.join(", "))}</p>`).join("")}</details>
      <label>File CSV o JSON<input type="file" accept=".csv,.json" id="fixture-file"></label>
      <textarea rows="4" id="fixture-raw" aria-label="Dati delle gare" placeholder="${e(sample)}">${e(raw||"")}</textarea>
      <button class="btn primary" type="button" data-verify>Verifica gare</button>
    </section>
    ${preview?`<section class="card stack" id="fixture-preview">
      <h2>Controlla le differenze</h2>
      <p>${preview.count} modifiche disponibili su ${preview.rows.length} gare. Seleziona solo quelle che desideri applicare.</p>
      ${preview.rows.map(item=>`<label class="row" style="border-top:1px solid var(--line);padding:14px 0;overflow-wrap:anywhere">
        <input style="width:20px;height:20px" type="checkbox" name="fixture" value="${e(item.id)}" ${item.revision?"":"disabled"}>
        <span class="badge">${labels[item.status]}</span><b>${e(item.id)}</b>
        ${item.before?`<span class="muted">Prima · ${e(item.before)} · ${eur(item.oldTotal)}</span>`:""}
        ${item.reason?`<span style="color:var(--red)">${e(item.reason)}</span>`:`<span>${e(item.after)} · ${eur(item.total)}</span>`}</label>`).join("")}
      ${preview.count?'<div class="row"><button type="button" class="btn" data-all>Seleziona modifiche valide</button><button type="button" class="btn primary" data-apply>Conferma selezione</button></div>':""}
    </section>`:""}
  </div>`;
}
function bindBgt(h) {
  const root=document.querySelector("#fixture-import");
  if(!root)return;
  const state=fixtureSession;
  const raw=root.querySelector("#fixture-raw"), file=root.querySelector("#fixture-file");
  root.querySelector("[data-back]").onclick=()=>h.go("admin");
  raw.oninput=()=>{
    state.raw=raw.value;delete state.preview;delete state.rows;
    root.querySelector("#fixture-preview")?.remove();
  };
  file.onchange=async()=>{
    const source=file.files[0];if(!source)return;
    raw.value="";raw.oninput();
    if(source.size>350000)return h.toast("Il file supera 350 kB");
    try{raw.value=await source.text();raw.oninput()}catch{h.toast("File non leggibile")}
  };
  root.querySelector("[data-verify]").onclick=async ev=>{
    const target=ev.currentTarget;
    try{
      const text=raw.value,rows=readFixtures(text,h.c);
      if(JSON.stringify(rows).length>154000)throw new Error("Dividi il calendario in file più piccoli");
      target.disabled=true;
      const preview=await h.run({type:"importPreview",rows});
      if(state!==fixtureSession || text!==state.raw)return;
      state.rows=rows;state.preview=preview;h.render();
      document.querySelector("#fixture-preview")?.scrollIntoView({block:"start"});
    }catch(error){h.toast(error.message)}
    finally{target.disabled=false}
  };
  const all=root.querySelector("[data-all]"),apply=root.querySelector("[data-apply]");
  if(!apply)return;
  all.onclick=()=>{
    const boxes=[...root.querySelectorAll('input[name="fixture"]:enabled')];
    const next=boxes.some(b=>!b.checked);boxes.forEach(b=>b.checked=next);
    all.textContent=next?"Deseleziona tutto":"Seleziona modifiche valide";
  };
  apply.onclick=async()=>{
    const selected=[...root.querySelectorAll('input[name="fixture"]:checked')].map(b=>b.value);
    if(!selected.length)return h.toast("Seleziona almeno una modifica");
    if(!confirm("Confermi "+selected.length+" modifiche per "+h.c.name+"?"))return;
    const revisions=Object.fromEntries(state.preview.rows.filter(r=>selected.includes(r.id)).map(r=>[r.id,r.revision]));
    apply.disabled=true;
    try{
      const command={type:"importApply",rows:state.rows.filter(r=>selected.includes(r.id)),selected,revisions};
      if(JSON.stringify(command).length>154000)throw new Error("Conferma meno gare per volta");
      const result=await h.run(command);
      if(state!==fixtureSession)return;
      fixtureSession={};h.go("admin");h.toast("Calendario aggiornato · "+result.count+" gare");
    }catch(error){h.toast(error.message)}
    finally{apply.disabled=false}
  };
}

let session;
if(typeof window!=="undefined"){
  const clear=()=>{session=undefined;fixtureSession={}};
  window.addEventListener("stop-centri",clear);
  window.addEventListener("pagehide",clear);
}
const pageSize=25;
const statusLabel={add:"Da importare",imported:"Importata",same:"Duplicata",canceled:"Annullata",conflict:"Conflitto",invalid:"Errore"};
const inCenter=(s,h)=>s && s.center===h.c.id && s.user===h.u.id;
const newFile=h=>({center:h.c.id,user:h.u.id,groupPage:0,page:0,filter:"",busy:false});
const canImport=h=>h.tap&&["owner","manager"].includes(h.u.role);

export function renderImport(h){
  if(!canImport(h))return renderBgt(h);
  if(!inCenter(session,h))session=newFile(h);
  const s=session,e=h.esc;
  const tabs=`<div class="tabs">
    <a class="btn" href="/area?vista=centri&amp;pannello=${h.c.id.startsWith("tp-venue-d3e00000-")?"demo":"rete"}&amp;center=${e(encodeURIComponent(h.c.id))}#planning">PDF o Excel · CSI e corsi</a>
    <button type="button" class="${s.bgt?"":"active"}" aria-pressed="${!s.bgt}" data-import="csv">Prenotazioni CSV</button>
    <button type="button" class="${s.bgt?"active":""}" aria-pressed="${!!s.bgt}" data-import="bgt" ${s.busy?"disabled":""}>Gare BGT</button>
  </div>`;
  if(s.bgt)return `<div class="stack">${tabs}${renderBgt(h)}</div>`;
  const calendar=`/area?vista=admin&amp;center=${e(encodeURIComponent(h.c.id))}`;
  return `<div class="stack bc-import" id="booking-import">
    <div class="spread">${tabs}<a class="btn" href="${calendar}">Vai all’agenda</a></div>
    <div><h1>Importa prenotazioni</h1><p class="muted">${e(h.c.name)}</p></div>
    <fieldset class="stack" ${s.busy?"disabled":""}>
      <section class="card stack">
        <h2>1. Carica un CSV</h2>
        ${s.data?`<div class="spread"><div><strong>${e(s.file)}</strong><small>${s.data.playtomic?"Playtomic":"CSV"} · ${s.data.records.length} righe · ${s.canceledCount} annullate</small></div>
          <button type="button" class="btn" data-clear>Cambia file</button></div>${mapping(h,s)}`:
        `<p>Usa l’esportazione di Playtomic o di un altro gestionale, comprese le prenotazioni passate. Potrai verificare ogni riga prima di confermare.</p>
         <label>File delle prenotazioni<input type="file" id="booking-file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"></label>
         <small>Fino a 20 MB e 50.000 righe. Le colonne possono essere separate da virgole, punti e virgola o tabulazioni.</small>
         <details><summary>Come preparare il file</summary>
          <p>Indica la data, l’ora di inizio e l’ora di fine o la durata in minuti. Il giorno può essere nello stesso campo dell’ora. Puoi associare il campo e lo sport anche dopo aver caricato il file.</p>
          <pre>campo;sport;data;inizio;durata;cliente;prezzo;stato
Campo 1;Padel;28/06/2027;18:00;90;Cliente prova;32,00;confermata</pre>
         </details>`}
        <p class="muted">Le annullate vengono ignorate. Gli stati di pagamento restano da verificare. L’importazione non registra incassi e non modifica le prenotazioni esistenti.</p>
      </section>
      ${s.data&&s.groups.length?`<section class="card stack">
        <h2>2. Associa campi e sport</h2>
        <p class="muted">Controlla le corrispondenze con i campi attivi del centro. Le righe senza associazione restano escluse.</p>
        ${assignments(h,s)}
        <div><button class="btn primary" type="button" data-check>Verifica prenotazioni</button></div>
      </section>`:""}
      <div class="stack" id="booking-outcome" aria-live="polite">
        <strong data-progress ${s.busy?"":"hidden"}>${e(s.progress||"")}</strong>
        ${s.error?`<p role="alert" class="error">${e(s.error)}</p>`:""}
        ${s.imported?`<div class="card spread"><strong>Prenotazioni importate · ${s.imported}</strong><a class="btn primary" href="${calendar}">Vai all’agenda</a></div>`:""}
      </div>
      ${s.preview?preview(h,s):""}
    </fieldset>
  </div>`;
}
function mapping(h,s){
  const {headers,mapping}=s.data;
  return `<details data-mapping ${s.expanded?"open":""}>
    <summary>Controlla le colonne del CSV</summary>
    <p class="muted">Per data e ora insieme seleziona la stessa colonna. Usa gli orari italiani o il formato ISO con fuso orario. Senza cliente useremo “Prenotazione importata”. Senza prezzo applicheremo la tariffa del campo.</p>
    <div class="bc-columns">${columns.map(([key,label])=>`<label>${label}
      <select data-column="${key}"><option value="-1">Non usare</option>
      ${headers.map((title,i)=>`<option value="${i}" ${mapping[key]===i?"selected":""}>${i+1} · ${h.esc(title||"Senza titolo")}</option>`).join("")}</select></label>`).join("")}
    </div>
  </details>`;
}
function nav(count,page,key){
  const pages=Math.ceil(count/pageSize);
  if(pages<2)return "";
  return `<div class="row"><button type="button" class="btn" data-${key}="${page-1}" ${page?"":"disabled"}>Indietro</button>
    <span>${page+1} / ${pages}</span>
    <button type="button" class="btn" data-${key}="${page+1}" ${page+1===pages?"disabled":""}>Avanti</button></div>`;
}
function assignments(h,s){
  const resources=h.c.resources.filter(r=>r.active),e=h.esc,offset=s.groupPage*pageSize;
  if(!resources.length)return '<p class="error">Aggiungi almeno un campo attivo nelle impostazioni del centro.</p>';
  return s.groups.slice(offset,offset+pageSize).map((g,j)=>{
    const target=resources.find(r=>r.id===g.resourceId);
    return `<div class="bc-map">
      <div><strong>${e(g.field||"Campo non indicato")}</strong><small>${e(g.sport||"Sport non indicato")} · ${g.count} ${g.count===1?"riga":"righe"}</small></div>
      <label>Campo del centro
        <select data-field="${offset+j}"><option value="">Scegli campo</option>
        ${resources.map(r=>`<option value="${e(r.id)}" ${r===target?"selected":""}>${e(r.name)}</option>`).join("")}</select>
      </label>
      <label>Sport
        <select data-sport="${offset+j}" ${target?"":"disabled"}><option value="">Scegli sport</option>
        ${(target?.sports||[]).map(sport=>`<option value="${e(sport)}" ${g.targetSport===sport?"selected":""}>${e(sport)}</option>`).join("")}</select>
      </label>
    </div>`;
  }).join("")+nav(s.groups.length,s.groupPage,"groups");
}
function preview(h,s){
  const e=h.esc,counts={};
  for(const item of s.preview)counts[item.status]=(counts[item.status]||0)+1;
  const relevant=s.filter?s.preview.filter(item=>item.status===s.filter):s.preview;
  const offset=s.page*pageSize,selected=s.preview.filter(item=>item.selected).length;
  return `<section class="card stack">
    <h2>Anteprima · ${s.preview.length} righe</h2>
    <div class="row">${Object.entries(statusLabel).filter(([key])=>counts[key]).map(([key,title])=>`<span class="bc-status ${key}">${title} · ${counts[key]}</span>`).join("")}</div>
    ${counts.add?
      `<div class="spread"><label class="tick"><input type="checkbox" data-selectall ${counts.add===selected?"checked":""}> Seleziona tutte le valide (${counts.add})</label>
        <button class="btn primary" type="button" data-confirm ${selected?"":"disabled"}>Importa selezionate (${selected})</button></div>`:
      !counts.imported?'<p>Nessuna prenotazione da importare.</p>':""}
    <div class="spread"><label>Mostra
      <select data-filter><option value="">Tutte le righe</option>
      ${Object.entries(statusLabel).filter(([key])=>counts[key]).map(([key,title])=>`<option value="${key}" ${key===s.filter?"selected":""}>${title} (${counts[key]})</option>`).join("")}</select></label>
      ${nav(relevant.length,s.page,"rows")}</div>
    <table><thead><tr><th>Riga</th><th>Cliente e orario</th><th>Campo</th><th>Prezzo e stato originale</th><th>Esito</th></tr></thead>
    <tbody>${relevant.slice(offset,offset+pageSize).map(item=>{
      const cents=item.total??item.row?.total;
      return `<tr><td><label class="tick">${item.status==="add"?`<input type="checkbox" data-line="${item.line}" ${item.selected?"checked":""} aria-label="Importa riga ${item.line}">`:""}#${item.line}</label></td>
        <td>${e(item.name||"—")}<small>${e(item.when)}</small></td>
        <td>${e(item.field||"—")}<small>${e(item.sport)}</small></td>
        <td>${cents!=null?h.eur(cents):"—"}<small>${e(item.payment)}</small></td>
        <td><span class="bc-status ${item.status}">${statusLabel[item.status]}</span><small>${e(item.reason||"")}</small></td></tr>`;
    }).join("")}</tbody></table>
    ${nav(relevant.length,s.page,"rows")}
  </section>`;
}
function resetPreview(s){
  s.preview=null;s.page=0;s.filter="";s.error="";s.imported=0;
}
function groupRows(h,s){
  const {groups,canceledCount}=csvGroups(s.data,h.c.resources);
  s.groupMap=groups;s.groups=[...groups.values()];s.canceledCount=canceledCount;s.groupPage=0;
  if(!s.groups.length)s.preview=bookingRows(s.data,groups,h.c.resources);
}
function active(h,s){
  return session===s&&inCenter(s,h)&&canImport(h)&&h.tab==="import";
}
async function loadFile(h,s,file){
  s.busy=true;s.progress="Lettura del file…";s.error="";h.render();
  try{
    if(file.size>maxBytes)throw Error("Scegli un file fino a 20 MB.");
    const bytes=await file.arrayBuffer();
    let text;
    try{text=new TextDecoder("utf-8",{fatal:true}).decode(bytes)}
    catch{text=new TextDecoder("windows-1252").decode(bytes)}
    s.data=parseBookingCsv(text);
    s.file=file.name;
    const m=s.data.mapping;
    s.expanded=!s.data.playtomic&&(m.date<0||m.start<0||m.end<0&&m.duration<0);
    groupRows(h,s);
  }catch(err){s.error=err.message}
  finally{s.busy=false;if(active(h,s))h.render()}
}
async function processFile(h,s,apply){
  if(s.busy||!active(h,s))return;
  const items=apply?s.preview:bookingRows(s.data,s.groupMap,h.c.resources);
  const candidates=items.filter(item=>apply?item.status==="add"&&item.selected:item.status==="ready");
  if(apply&&(!candidates.length||!confirm(`Importare ${candidates.length} prenotazioni per ${h.c.name}? Nessun incasso sarà registrato. Le prenotazioni vengono salvate in gruppi di massimo 150. Se il caricamento si interrompe i gruppi già salvati restano in agenda.`)))return;
  if(!apply)resetPreview(s);
  s.error="";s.busy=true;s.progress=apply?"Importazione in corso…":"Verifica in corso…";
  h.render();
  document.querySelector("#booking-outcome")?.scrollIntoView({block:"start"});
  try{
    const byLine=new Map(candidates.map(item=>[item.line,item]));
    const packs=batches(candidates.map(item=>item.row));
    for(const [index,rows] of packs.entries()){
      if(!active(h,s))throw Error("Operazione interrotta.");
      s.progress=`${apply?"Importazione":"Verifica"} · gruppo ${index+1} di ${packs.length}${apply?" · già importate "+s.imported:""}`;
      const progress=document.querySelector("#booking-outcome [data-progress]");
      if(progress)progress.textContent=s.progress;
      const result=await h.run({type:apply?"bookingApply":"bookingPreview",rows});
      if(apply){
        if(result?.count!==rows.length)throw Error("Controlla le prenotazioni salvate in agenda.");
        s.imported+=result.count;
        for(const row of rows)Object.assign(byLine.get(row.line),{status:"imported",selected:false});
      }else{
        const results=new Map(result?.rows?.map(item=>[item.line,item]));
        for(const row of rows){
          const check=results.get(row.line);
          if(!["add","same","conflict","canceled"].includes(check?.status))throw Error("Verifica incompleta.");
          const item=byLine.get(row.line);
          Object.assign(item,{status:check.status,total:check.total,reason:check.reason||(check.status==="add"?item.warning:""),selected:check.status==="add"&&!item.warning});
        }
      }
    }
    s.preview=items;s.filter="";s.page=0;
  }catch(err){
    s.preview=null;
    s.error=err.message+" Ripeti la verifica prima di importare. Le prenotazioni già salvate verranno riconosciute.";
  }finally{
    s.busy=false;
    if(active(h,s)){
      h.render();
      document.querySelector("#booking-outcome")?.scrollIntoView({block:"start"});
    }
  }
}

export function bindImport(h){
  const s=session;
  if(!canImport(h)||!inCenter(s,h))return bindBgt(h);
  document.querySelectorAll("[data-import]").forEach(el=>el.onclick=()=>{
    if(s.busy)return;
    s.bgt=el.dataset.import==="bgt";h.render();
  });
  if(s.bgt)return bindBgt(h);
  const root=document.querySelector("#booking-import");
  if(!root||s.busy)return;
  const set=(selector,event,fn)=>root.querySelectorAll(selector).forEach(el=>el[event]=()=>fn(el));
  set("#booking-file","onchange",el=>{if(el.files[0])loadFile(h,s,el.files[0])});
  set("[data-clear]","onclick",()=>{session=newFile(h);h.render()});
  set("[data-mapping]","ontoggle",el=>{if(el.isConnected)s.expanded=el.open});
  set("[data-column]","onchange",el=>{
    const key=el.dataset.column;
    s.data.mapping[key]=Number(el.value);
    s.expanded=true;resetPreview(s);
    if(["field","sport","status","canceled","payment"].includes(key))groupRows(h,s);
    else if(!s.groups.length)s.preview=bookingRows(s.data,s.groupMap,h.c.resources);
    h.render();
  });
  set("[data-groups]","onclick",el=>{s.groupPage=+el.dataset.groups;h.render()});
  set("[data-field]","onchange",el=>{
    const g=s.groups[+el.dataset.field];
    g.resourceId=el.value;
    g.targetSport=sportMatch(h.c.resources.find(r=>r.id===el.value),g.sport);
    resetPreview(s);h.render();
  });
  set("[data-sport]","onchange",el=>{s.groups[+el.dataset.sport].targetSport=el.value;resetPreview(s);h.render()});
  set("[data-check]","onclick",()=>processFile(h,s,false));
  set("[data-confirm]","onclick",()=>processFile(h,s,true));
  set("[data-filter]","onchange",el=>{s.filter=el.value;s.page=0;h.render()});
  set("[data-rows]","onclick",el=>{
    s.page=+el.dataset.rows;h.render();document.querySelector("#booking-outcome")?.scrollIntoView({block:"start"});
  });
  const all=root.querySelector("[data-selectall]");
  if(!all)return;
  const valid=s.preview.filter(item=>item.status==="add");
  const count=()=>valid.filter(item=>item.selected).length;
  all.indeterminate=!all.checked&&count()>0;
  all.onchange=()=>{for(const item of valid)item.selected=all.checked;h.render()};
  set("input[data-line]","onchange",el=>{
    valid.find(item=>item.line===+el.dataset.line).selected=el.checked;
    const selected=count(),button=root.querySelector("[data-confirm]");
    all.checked=selected===valid.length;all.indeterminate=selected>0&&!all.checked;
    button.disabled=selected===0;button.textContent=`Importa selezionate (${selected})`;
  });
}
