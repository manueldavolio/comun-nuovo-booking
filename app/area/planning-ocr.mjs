// Only called by the explicit scan action. Every dependency is self-hosted.
// The PDF and its rendered pages stay in this tab, including during recognition.
const root="/portale/planning-lib/ocr-7.0.0";
let script;
function reader(){
  if(!script)script=new Promise((resolve,reject)=>{
    const node=document.createElement("script");
    node.src=root+"/tesseract.min.js";
    const fail=()=>{
      script=null;node.remove();
      reject(Error("Lettore per scansioni non disponibile. Riprova con la connessione attiva."));
    };
    node.onload=()=>globalThis.Tesseract?.createWorker?resolve(globalThis.Tesseract):fail();
    node.onerror=fail;
    document.head.appendChild(node);
  });
  return script;
}
function imageFor(page){
  const {width,height}=page.getViewport({scale:1});
  if(!(width>0&&height>0&&Number.isFinite(width*height)))throw Error("Pagina non valida.");
  // Around 216 dpi for A4, with fixed memory and side limits on mobile.
  const scale=Math.min(3,2900/Math.max(width,height),Math.sqrt(4700000/(width*height)));
  const viewport=page.getViewport({scale});
  const canvas=document.createElement("canvas");
  canvas.width=Math.ceil(viewport.width);
  canvas.height=Math.ceil(viewport.height);
  const canvasContext=canvas.getContext("2d",{alpha:false});
  if(!canvasContext)throw Error("Memoria insufficiente per la scansione.");
  return {canvas,task:page.render({canvasContext,viewport,background:"white"})};
}
export async function scanPages(pdf,pages,onProgress=()=>{},signal){
  signal?.throwIfAborted();
  if(!pages.length)return [];
  if(pages.length>5||pages.some(n=>!Number.isInteger(n)||n<1||n>pdf.numPages))
    throw Error("Per la scansione seleziona fino a 5 pagine del PDF.");
  let worker,task,timer,stop,done=false,current=0;
  const stopped=new Promise((_,reject)=>{stop=reject});
  const abort=()=>stop(signal.reason||new DOMException("Lettura interrotta.","AbortError"));
  const wait=async promise=>{
    clearTimeout(timer);
    timer=setTimeout(()=>stop(Error("Tempo esaurito. Prova con una sola pagina più nitida.")),75000);
    const value=await Promise.race([promise,stopped]);
    signal?.throwIfAborted();
    return value;
  };
  signal?.addEventListener("abort",abort,{once:true});
  try{
    onProgress("Preparo il lettore italiano sul dispositivo…");
    const api=await wait(reader());
    worker=await wait(api.createWorker("ita",api.OEM.LSTM_ONLY,{
      workerPath:root+"/worker.min.js",workerBlobURL:false,corePath:root,langPath:root,cacheMethod:"none",
      errorHandler:()=>stop(Error("Lettura della scansione non riuscita.")),
      logger:({status,progress})=>{
        if(!done&&current&&status==="recognizing text"&&Number.isFinite(progress)){
          onProgress("Scansione "+current+" di "+pages.length+" · "+Math.round(progress*100)+"%");
        }
      }
    },{user_words_suffix:""}).then(w=>{
      if(done)w.terminate();
      return w;
    }));
    await wait(worker.setParameters({tessedit_pageseg_mode:api.PSM.SINGLE_BLOCK,user_defined_dpi:"216",preserve_interword_spaces:"1"}));
    const results=[];
    for(const n of pages){
      current++;
      onProgress("Scansione "+current+" di "+pages.length+" · pagina "+n);
      const page=await wait(pdf.getPage(n));
      let canvas;
      try{
        ({canvas,task}=imageFor(page));
        await wait(task.promise);
        task=null;
        const {data}=await wait(worker.recognize(canvas));
        results.push({page:n,lines:data.text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)});
      }finally{
        task?.cancel();
        if(canvas){canvas.width=0;canvas.height=0}
        page.cleanup();
      }
    }
    return results;
  }catch{
    signal?.throwIfAborted();
    throw Error("Scansione non riuscita sul dispositivo. Verifica la connessione o prova con una pagina più nitida.");
  }finally{
    done=true;
    clearTimeout(timer);
    signal?.removeEventListener("abort",abort);
    await worker?.terminate();
  }
}
