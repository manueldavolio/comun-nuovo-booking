"use strict";
// A short-lived worker. Never evaluate formulas, open embedded links or transmit files.
importScripts("/portale/planning-lib/excel-0.18.5.js");
const check=(ok,message)=>{if(!ok)throw Error(message)};
function guardArchive(data){
  const view=new DataView(data);
  if(view.getUint32(0)===0xd0cf11e0)return; // BIFF
  check(view.getUint32(0)===0x504b0304,"Il contenuto non è un file Excel XLS o XLSX.");
  let ptr=data.byteLength-22;
  while(ptr>=Math.max(0,data.byteLength-65558)&&view.getUint32(ptr,true)!==0x06054b50)ptr--;
  check(ptr>=0&&view.getUint32(ptr,true)===0x06054b50,"Archivio Excel illeggibile.");
  const length=view.getUint16(ptr+10,true);
  let start=view.getUint32(ptr+16,true),total=0;
  check(length>0&&length<2500,"Troppi elementi nel documento. Salva solo il foglio del calendario.");
  for(let i=0;i<length;i++){
    check(start+46<=ptr&&view.getUint32(start,true)===0x02014b50,"Formato Excel non supportato.");
    const size=view.getUint32(start+24,true);total+=size;
    check(size<=24*1024*1024&&total<=50*1024*1024,"Excel troppo grande. Esporta solo le righe del calendario.");
    start+=46+view.getUint16(start+28,true)+view.getUint16(start+30,true)+view.getUint16(start+32,true);
  }
}
function workbook(data){
  guardArchive(data);
  const book=XLSX.read(data,{type:"array",cellFormula:false,cellHTML:false,cellStyles:false,cellNF:true,
    bookVBA:false,bookFiles:false,cellDates:false,sheetRows:5001});
  const sheets=[],is1904=!!book.Workbook?.WBProps?.date1904;
  let total=0;
  check(book.SheetNames.length<=60,"Troppi fogli. Salva solo quelli che vuoi importare.");
  for(const [index,name] of book.SheetNames.entries()){
    if(book.Workbook?.Sheets?.[index]?.Hidden)continue;
    const sheet=book.Sheets[name];
    if(!sheet?.["!ref"])continue;
    const grid=[];
    for(const [key,c] of Object.entries(sheet)){
      if(key.startsWith("!")||c.v==null||c.t==="z")continue;
      const {r,c:col}=XLSX.utils.decode_cell(key);
      check(r<5000&&col<128&&++total<=100000,"Massimo 5.000 righe, 128 colonne e 100.000 celle per file.");
      let value=(c.w??String(c.v)).trim();
      if(c.t==="n"&&c.z&&XLSX.SSF.is_date(c.z)){
        const d=XLSX.SSF.parse_date_code(c.v,{date1904:is1904});
        if(d){
          const pad=n=>String(n).padStart(2,"0");
          const date=c.v>=2?pad(d.d)+"/"+pad(d.m)+"/"+d.y:"";
          const time=c.v<2||d.H||d.M||/[hHsS]/.test(c.z)?(c.v===1?"24:00":pad(d.H)+":"+pad(d.M)):"";
          value=[date,time].filter(Boolean).join(" ");
        }
      }else if(c.t==="n"&&!Number.isInteger(c.v)&&c.v>=0&&c.v<1&&/^(general|0\.0+)$/i.test(c.z||"General")&&Math.abs(c.v*1440-Math.round(c.v*1440))<1e-6){
        const clockColumn=grid.slice(0,Math.min(60,r)).some(row=>/^(?:ora|orario|inizio|fine|dalle|alle|durata|ore)\b/i.test(row?.[col]||""));
        if(clockColumn){
          const t=Math.round(c.v*1440);
          value=String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
        }
      }
      check(value.length<=8192,"Cella troppo lunga. Lascia solo il calendario.");
      (grid[r]??=[])[col]=value;
    }
    const original=sheet["!fullref"];
    check(!original||XLSX.utils.decode_range(original).e.r<5000,"Foglio oltre 5.000 righe. Riducilo prima di importare.");
    if(grid.length)sheets.push({name,grid:Array.from(grid,row=>Array.from(row||[],x=>x||""))});
  }
  check(sheets.length,"Nessun foglio visibile con dati.");
  return sheets;
}
function template(){
  const wb=XLSX.utils.book_new();
  const add=(name,head,widths)=>{
    const sheet=XLSX.utils.aoa_to_sheet([head]);
    sheet["!cols"]=widths.map(w=>({wch:w}));
    sheet["!autofilter"]={ref:sheet["!ref"]};
    XLSX.utils.book_append_sheet(wb,sheet,name);
  };
  add("Squadre CSI",["Codice gara","Data","Inizio","Fine","Squadra di casa","Squadra ospite","Campo","Sport","Prezzo (€)","Settimane"],[18,16,12,12,30,30,25,18,16,14]);
  add("Corsi",["Nome corso","Data","Inizio","Fine","Campo","Sport","Istruttore","Posti","Prezzo (€)","Settimane"],[30,16,12,12,25,18,26,10,16,14]);
  return XLSX.write(wb,{type:"array",bookType:"xlsx",compression:true});
}
onmessage=({data})=>{
  try{postMessage(data.template?{bytes:template()}:{sheets:workbook(data.bytes)})}
  catch(e){postMessage({error:/^(Il contenuto|Archivio|Troppi|Formato|Excel|Massimo|Cella|Foglio|Nessun)/.test(e.message)?e.message:"Excel non leggibile. Salva una copia senza password in formato XLSX."})}
};
