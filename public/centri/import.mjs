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
export function renderImport(h) {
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
export function bindImport(h) {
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

