const root="/portale/planning-lib/";
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
let pdfLoader;
function reader(){
  if(!pdfLoader)pdfLoader=new Promise((resolve,reject)=>{
    const tag=document.createElement("script");
    tag.type="module";tag.src=root+"pdf-5.6.205.mjs";
    function fail(){pdfLoader=null;tag.remove();reject(Error("Lettore PDF non disponibile. Riprova con la connessione attiva."))}
    tag.onload=()=>{
      const lib=globalThis.pdfjsLib;
      if(!lib||lib.version!=="5.6.205")return fail();
      lib.GlobalWorkerOptions.workerSrc=root+"pdf-worker-5.6.205.mjs";resolve(lib);
    };
    tag.onerror=fail;
    document.head.appendChild(tag);
  });
  return pdfLoader;
}
function excel(body,signal){
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted();
    const worker=new Worker("/portale/planning-excel.js");
    const abort=()=>stop(null,"Lettura interrotta.");
    const timeout=setTimeout(()=>stop(null,"Lettura troppo lunga. Riduci il file Excel e riprova."),30000);
    function stop(result,error){
      clearTimeout(timeout);worker.terminate();signal?.removeEventListener("abort",abort);
      if(error)reject(Error(error));else resolve(result);
    }
    worker.onmessage=e=>stop(e.data,e.data?.error);
    worker.onerror=()=>stop(null,"Lettore Excel non disponibile. Riprova con la connessione attiva.");
    signal?.addEventListener("abort",abort,{once:true});
    worker.postMessage(body,body.bytes?[body.bytes]:[]);
  });
}
export async function downloadTemplate(){
  const {bytes}=await excel({template:true});
  const url=URL.createObjectURL(new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  const link=document.createElement("a");
  link.href=url;link.download="TapPlay-Planning-CSI-Corsi.xlsx";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
}
// Reassemble baselines before reading adjacent columns. PDF.js can return
// separate words, runs, spaces or complete lines in arbitrary drawing order.
export function linesFor(items){
  const parts=items.filter(t=>t.str?.trim()&&Array.isArray(t.transform)).map(t=>({
    x:t.transform[4],y:t.transform[5],w:Math.abs(t.width||0),h:Math.max(t.height||0,5),text:t.str.trim()
  })).sort((a,b)=>b.y-a.y||a.x-b.x);
  const lines=[];
  for(const item of parts){
    const line=lines.at(-1);
    if(line&&Math.abs(item.y-line.y)<Math.max(2,Math.min(item.h,line.h)*.36))line.items.push(item);
    else lines.push({y:item.y,h:item.h,items:[item]});
  }
  return lines.map(line=>{
    const cells=[];
    for(const part of line.items.sort((a,b)=>a.x-b.x)){
      const last=cells.at(-1);
      const gap=last?part.x-last.right:Infinity;
      if(!last||gap>Math.max(5,part.h*.72))cells.push({x:part.x,right:part.x+part.w,text:part.text});
      else{
        last.text+=(gap>part.h*.12?" ":"")+part.text;
        last.right=Math.max(last.right,part.x+part.w);
      }
    }
    return cells;
  });
}
function tabulate(pages){
  const grid=[],pageFor=[],empty=[];
  let header;
  for(const {page,lines} of pages){
    if(!lines.length){empty.push(page);continue}
    const found=lines.findIndex(row=>row.length>2&&row.some(cell=>/\b(data|giorno)\b/i.test(cell.text))&&
      row.some(cell=>/\b(ora|orario|inizio|dalle|fine)\b/i.test(cell.text)));
    if(found>=0)header=lines[found];
    for(const [i,row] of lines.entries()){
      if(i<found)continue;
      let values=row.map(r=>r.text);
      if(header&&i!==found&&row.length>1){
        const columns=Array(header.length).fill("");
        for(const cell of row){
          let idx=0;
          for(let j=1;j<header.length;j++)if(cell.x>=header[j].x-Math.min(11,(header[j].x-header[j-1].x)*.27))idx=j;
          columns[idx]=(columns[idx]+" "+cell.text).trim();
        }
        if(columns.filter(Boolean).length>1)values=columns;
      }
      grid.push(values);pageFor.push(page);
    }
  }
  return {grid,pageFor,empty};
}
async function pdf(bytes,progress,signal,ocr){
  check(new TextDecoder().decode(bytes.slice(0,1024)).includes("%PDF-"),"Questo file non contiene un PDF leggibile.");
  const lib=await reader();
  signal.throwIfAborted();
  const loading=lib.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:true,
    disableFontFace:true,useWasm:false,enableXfa:false,maxImageSize:14000000,stopAtErrors:true});
  const cancel=()=>{loading.destroy().catch(()=>{})};
  signal.addEventListener("abort",cancel,{once:true});
  let doc;
  try{
    try{doc=await loading.promise}catch(e){
      throw Error(e.name==="PasswordException"?"Il PDF è protetto. Salva una copia senza password.":"PDF non leggibile. Riprova con una copia esportata dal calendario.");
    }
    check(doc.numPages<=80,"Usa un PDF di massimo 80 pagine.");
    let runCount=0;
    const pages=[];
    for(let n=1;n<=doc.numPages;n++){
      signal.throwIfAborted();
      progress("Leggo pagina "+n+" di "+doc.numPages+"…");
      const page=await doc.getPage(n);
      const data=await page.getTextContent();
      runCount+=data.items.length;
      check(runCount<=120000,"Troppo testo nel PDF. Dividilo per mese o per girone.");
      pages.push({page:n,lines:linesFor(data.items)});
      page.cleanup();
    }
    const {grid,pageFor,empty}=tabulate(pages);
    const sheets=[];
    if(grid.length)sheets.push({name:"Calendario PDF",grid,pageFor});
    if(ocr&&empty.length){
      check(empty.length<=5,"Per le scansioni usa file di massimo 5 pagine da riconoscere.");
      const {scanPages}=await import("./planning-ocr.mjs");
      const results=await scanPages(doc,empty,progress,signal);
      const text=results.flatMap(x=>x.lines.map(line=>({page:x.page,text:line})));
      check(text.length,"Nessun testo riconosciuto. Prova con una scansione più nitida o con il modello Excel.");
      sheets.push({name:"Scansione PDF",grid:text.map(x=>[x.text]),pageFor:text.map(x=>x.page),ocr:true});
    }
    return {sheets,empty:ocr?[]:empty};
  }finally{signal.removeEventListener("abort",cancel);await loading.destroy().catch(()=>{})}
}
export async function openPlanning(file,progress,signal,ocr=false){
  check(file&&file.size>=16&&file.size<=10*1024*1024,"Scegli un file non vuoto di massimo 10 MB.");
  const ext=file.name.split(".").pop().toLowerCase();
  check(["pdf","xls","xlsx"].includes(ext),"Scegli un PDF oppure un file Excel XLS o XLSX.");
  const bytes=await file.arrayBuffer();
  signal.throwIfAborted();
  return ext==="pdf"?pdf(bytes,progress,signal,ocr):excel({bytes},signal);
}
