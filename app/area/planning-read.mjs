// Parse formatted cells and text lines locally. Keep the original line numbers
// and uncertain values for review. No calendar, pricing or publication choices.
const tidy=v=>String(v??"").replace(/[\u200b\ufeff]/g,"").replace(/\s+/gu," ").trim();
const fold=s=>tidy(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const pad=n=>String(n).padStart(2,"0");
const titles={
  date:"data|giorno|data gara|data partita|data incontro|data lezione|data corso|data evento|data allenamento|data inizio|data e ora inizio|data ora inizio|data e ora|data e ora gara|data e orario|data ora|data orario|giorno gara|data di svolgimento|dal|date|datetime|start date",
  start:"inizio|ora|ore|ora di inizio|ora gara|ora inizio|ora partita|ora incontro|ora inizio gara|orario di gara|orario di inizio|orario gara|orario partita|orario|orari|fascia|fascia oraria|dalle|da|inizio fine|dalle ore|ora da|start|start time|time",
  end:"fine|ora fine|ora di fine|alle ore|ora a|data e ora fine|data ora fine|ora fine gara|orario fine|orario di fine|alle|termine|ora termine|a|end|end time|stop",
  duration:"durata|durata min|durata minuti|minuti|durata in minuti|durata in ore|durata ore|durata h|durata gara|min|duration|minutes",
  field:"campo|campo gara|campo impianto|campo palestra|campo di gioco|campo da gioco|campo di gara|nome campo|struttura|palestra|palazzetto|nome impianto|impianto|impianto sportivo|luogo|sede|sede gara|impianto di gioco|spazio|risorsa|sala|field|court|venue",
  sport:"sport|disciplina|disciplina sportiva|tipologia sport|specialità",
  kind:"tipo|tipologia|tipo attività|tipo evento|tipo riga|tipo prenotazione|tipo gara|kind|type",
  name:"nome|nome squadra|nome società|denominazione|squadra|squadre|squadra corso|squadra o corso|squadra o attività|nome squadra o corso|nome corso|nome attività|nome lezione|titolo|titolo corso|corso|attività|lezione|gara|partita|incontro|evento|gruppo|società|società sportiva|cliente|descrizione|prenotazione|team|name|title",
  home:"casa|squadra casa|squadra di casa|società casa|società di casa|squadra locale|locali|squadra 1|squadra a|squadra ospitante|squadra ospitanti|ospitante|ospitanti|società ospitante|prima squadra|prima nominata|home|home team",
  away:"ospiti|ospite|squadra ospite|squadra ospitata|squadra ospiti|società fuori casa|società ospite|società ospitata|società ospiti|fuori casa|squadra fuori casa|avversaria|avversario|trasferta|squadra 2|squadra b|seconda squadra|seconda nominata|ospitata|away|away team",
  externalId:"codice|codice gara|cod gara|codice partita|codice incontro|numero|numero gara|num gara|numero partita|codice csi|codice gara csi|n gara|nr gara|n partita|n°|nr|gara n|id|id gara|id esterno|codice esterno|externalId|match id",
  price:"prezzo|prezzo euro|prezzo eur|totale|prezzo totale|prezzo lezione|prezzo a persona|prezzo per persona|costo|costo orario totale|tariffa|importo|importo euro|quota|quota individuale|price|total",
  coach:"istruttore|istruttrice|docente|nome istruttore|allenatore|tecnico|maestro|trainer|coach",
  capacity:"capienza|capacità|numero posti|n posti|posti|posti disponibili|max partecipanti|partecipanti massimi|capacity",
  status:"stato|stato gara|stato partita|stato prenotazione|esito|status",
  weeks:"settimane|n settimane|numero settimane|lezioni settimanali consecutive|weeks",
  until:"fino al|fino a|al|ultima data|data fine|data fine corso|fine corso|ultima lezione|until|end date"
};
const keys=Object.keys(titles);
const headings=new Map(keys.flatMap(k=>titles[k].split("|").map(title=>[fold(title),k])));
function mapHead(cells){
  const found={};
  cells.forEach((v,i)=>{
    const label=fold(v),key=headings.get(label);
    if(key!==undefined&&(found[key]===undefined||label==="data"||label==="ora"))found[key]=i;
    if(/^datae?ora(rio|gara)?$/.test(label))found.start??=i;
  });
  // "Gara" identifies a number in many CSI tables, but a match in others.
  if(found.home!=null&&found.away!=null&&fold(cells[found.name])==="gara"){
    found.externalId??=found.name;delete found.name;
  }
  if(found.away!=null&&found.home==null&&["squadra","societa"].includes(fold(cells[found.name]))){
    found.home=found.name;delete found.name;
  }
  return found;
}
function headerScore(map){
  const n=Object.keys(map).length;
  return n>=2&&(map.date!=null||map.start!=null||map.name!=null||map.home!=null)?n:0;
}
const months="gen feb mar apr mag giu lug ago set ott nov dic".split(" ");
const dateRE=/\b(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}([-./])\d{1,2}\1(?:\d{4}|\d\d)|\d{1,2}\s+(?:gen(?:naio)?|feb(?:braio)?|mar(?:zo)?|apr(?:ile)?|mag(?:gio)?|giu(?:gno)?|lug(?:lio)?|ago(?:sto)?|set(?:tembre)?|ott(?:obre)?|nov(?:embre)?|dic(?:embre)?)\.?\s+\d{4})(?!\d)/i;
function asDate(text){
  const value=tidy(text).match(dateRE)?.[0];
  if(!value)return "";
  const parts=value.split(/[-./\s]+/);
  const [day,month,year]=parts[0].length===4?parts.reverse():parts;
  const m=Number(month)||months.indexOf(month.slice(0,3).toLowerCase())+1;
  const iso=(year.length===2?"20":"")+year+"-"+pad(m)+"-"+pad(day);
  return Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().slice(0,10)===iso?iso:"";
}
const clockRE=/\b(\d{1,2})\s*[:.h]\s*(\d{2})(?::(\d\d))?(?:\s*([ap]m))?\b/gi;
const hourRange=/^(?:dalle\s+|ore\s+)?(\d{1,2})\s*(?:[-–—/]|alle|a)\s*(\d{1,2})$/i;
const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
const clock=n=>pad(Math.floor(n/60))+":"+pad(n%60);
function asTime(h,m="00",sec,half){
  let hour=Number(h);
  if(half){
    if(hour>12||!hour)return "";
    hour=hour%12+(/p/i.test(half)?12:0);
  }
  return hour<=24&&+m<60&&!(hour===24&&+m)&&(!sec||sec==="00")?pad(hour)+":"+pad(m):"";
}
function times(text){
  const s=tidy(tidy(text).replace(dateRE," ").trim().replace(/^(?:T|ore\b|ora\b)\s*/i,""));
  const span=s.match(hourRange);
  if(span)return [asTime(span[1]),asTime(span[2])];
  if(/^\d{1,2}$/.test(s))return [asTime(s)];
  return Array.from(s.matchAll(clockRE),m=>asTime(...m.slice(1)));
}
function duration(raw,heading){
  const s=tidy(raw);
  if(/^durata(in)?(ore|h)$/.test(fold(heading))&&/^\d{1,2}(?:[.,]\d+)?$/.test(s))return Number(s.replace(",","."))*60;
  if(/^\d{1,4}\s*(?:min(?:uti)?\.?|m|['′])?$/i.test(s))return parseInt(s,10);
  const hm=s.match(/^(\d{1,2})\s*[:h]\s*(\d\d)?(?:\s*(?:min|m|:00))?$/i);
  if(hm&&Number(hm[2]||0)<60)return Number(hm[1])*60+Number(hm[2]||0);
  if(/^\d{1,2}(?:[.,]\d+)?\s*(?:ore?|h)$/i.test(s))return parseFloat(s.replace(",","."))*60;
  return 0;
}
function euros(s){
  const n=tidy(s).replace(/\s+/g,"").replace(/^(€|EUR)|(€|EUR)$/gi,"");
  if(/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(n))return n.replace(/\./g,"").replace(",",".");
  if(/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(n))return n.replace(/,/g,"");
  return /^\d+(?:[.,]\d{1,2})?$/.test(n)?n.replace(",","."):"";
}
const weekday=/\b(?:lun(?:ed[iì])?|mar(?:ted[iì])?|mer(?:coled[iì])?|gio(?:ved[iì])?|ven(?:erd[iì])?|sab(?:ato)?|dom(?:enica)?)(?=\s|[.,]|$)\.?/i;
const trimEdges=s=>tidy(s).replace(/^[\s,:;|·–—-]+|[\s,:;|·–—-]+$/g,"");
// Some PDF producers collapse a full row into one text run. Recover only
// unambiguous tokens, without inventing an end time or attaching a nearby site.
function freeText(cells){
  let text=cells.join(" ");
  function take(re,index=0){
    const m=text.match(re);if(!m)return "";
    text=text.replace(re," ");return tidy(m[index]);
  }
  const v={};
  v.date=take(dateRE);
  text=text.replace(/^\s*T(?=\d{1,2}:)/,"");
  v.externalId=take(/\b(?:cod(?:ice)?\.?\s*(?:gara)?|gara\s*(?:n(?:r)?[°.º]?|#)|n(?:r)?[°.º]?\s*gara)\s*[:#]?\s*([a-z0-9][a-z0-9/_-]*)\b/i,1);
  v.price=take(/(?:€|EUR)\s*\d+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?\s*(?:€|EUR)/i);
  v.duration=take(/\b\d{1,3}\s*(?:min(?:uti)?\b|['′])/i);
  v.capacity=take(/\b(?:posti|capienza)\s*:?\s*(\d+)\b/i,1);
  const sport=/\b(?:calcetto|calcio\s+a\s+(?:5|7|11)|basket|pallavolo|volley|tennis|padel|pickleball|futsal)\b/i;
  const activity=text.match(sport);
  if(activity){
    v.sport=activity[0];
    // Preserve "Corso di tennis" and "Futsal …" as the name too.
    if(!/\b(?:corso|lezione)(?: di)?\s*$/i.test(text.slice(0,activity.index))&&
      (cells.some(cell=>cell===v.sport)||!text.slice(activity.index+v.sport.length).trim()))text=text.replace(sport," ");
  }
  const stamps=Array.from(text.matchAll(clockRE));
  v.start=stamps.map(m=>m[0]).join(" ");
  if(!v.start)v.start=take(/\b(?:dalle|ore)\s+\d{1,2}\s*(?:[-–—]|alle)\s*\d{1,2}\b/i);
  text=text.replace(clockRE," ").replace(/\b(?:ore|dalle|alle)\b/gi," ");
  v.coach=take(/\b(?:istruttor[ei]|coach)\s*:\s*([^|;]+)/i,1);
  if(!v.externalId&&v.date)v.externalId=take(/^\s*(\d{3,8}|[a-z]{1,4}[-/]\d+)\b/i,1);
  const facility=cells.find(x=>/^(?:campo|palestra|impianto|palazzetto|tendone|sintetico|palacalcetto|palaponte|palasport)\b/i.test(x)
    &&!dateRE.test(x)&&!x.match(clockRE));
  if(facility&&text.includes(facility)){
    v.field=facility;text=text.replace(facility," ");
  }else v.field=take(/\b(?:campo|palestra|impianto|palazzetto|tendone|sintetico|palacalcetto|palaponte|palasport)\b[^;|]*/i);
  if(/^campo\s*:\s*\S/i.test(v.field))v.field=v.field.replace(/^campo\s*:\s*/i,"");
  v.name=trimEdges(text.replace(weekday," "));
  if(/^(?:corso|lezione)\b/i.test(v.name))v.kind="course";
  return v;
}
const off=/\b(?:annullat[aoie]|rinviat[aoie]|sospes[aoie]|cancellat[aoie]|disdett[aoie]|riposo|posticipat[aoie]|cancell?ed|postponed)\b/i;
function normalize(v,kind,line,raw,loose,headers,map){
  const notes=[];
  const name=[v.home,v.away].filter(Boolean).join(" - ")||v.name||"";
  if((v.home||v.away)&&map.home>=0&&map.away>=0&&(!v.home||!v.away))notes.push("Manca una delle squadre.");
  const type=fold(v.kind);
  if(/^(corso|corsi|lezione|lezioni|course|lesson|allenamento)$/.test(type))kind="course";
  else if(/^(csi|squadra|squadre|gara|gare|partita|incontro|campionatocsi)$/.test(type))kind="csi";
  else if(type)notes.push("Controlla il tipo di attività.");
  else if(v.home||v.away)kind="csi";
  else if(v.name&&/^(?:nome|titolo)?(?:corso|lezione)$/.test(fold(headers[map.name])))kind="course";
  const date=asDate(v.date)||(!v.date?asDate(v.start):"");
  const starts=times(v.start||(date?v.date:""));
  const start=starts[0]||"";
  const ends=times(v.end);
  const datedEnd=!v.end&&asDate(v.until)===date&&date?times(v.until)[0]:"";
  let end=(v.end?ends[0]:starts[1]||datedEnd)||"";
  const durationMinutes=duration(v.duration,headers[map.duration]);
  if(!date)notes.push("Controlla la data con l’anno.");
  if(!start||start==="24:00")notes.push("Controlla l’inizio.");
  if(starts.length>2||ends.length>1||v.end&&starts.length>1&&end!==starts[1])notes.push("Più orari nella stessa riga.");
  if(v.duration&&(!durationMinutes||!Number.isInteger(durationMinutes)))notes.push("Durata non valida.");
  if(start&&!end&&!v.end&&Number.isInteger(durationMinutes)&&durationMinutes>0&&minutes(start)+durationMinutes<=1440)end=clock(minutes(start)+durationMinutes);
  if(end==="00:00"&&start>"00:00")end="24:00";
  if(!end||start>=end)notes.push("Controlla la fine o indica la durata.");
  if(end&&start&&durationMinutes&&minutes(start)+durationMinutes!==minutes(end))notes.push("Durata e orari discordanti.");
  if(v.end&&asDate(v.end)&&asDate(v.end)!==date||v.start&&asDate(v.start)&&asDate(v.start)!==date)notes.push("Più date nella riga.");
  if(!name)notes.push("Inserisci il nome.");
  let price=euros(v.price);
  if(v.price&&!price){price=v.price;notes.push("Prezzo da verificare.");}
  const until=datedEnd?"":asDate(v.until);
  if(v.until&&!datedEnd&&(!until||until<date))notes.push("Controlla la data finale.");
  if(v.weeks&&(!/^[1-9]\d*$/.test(v.weeks)||until&&date&&Number(v.weeks)!==1+Math.floor((Date.parse(until)-Date.parse(date))/604800000)))
    notes.push("Controlla il numero di settimane.");
  const canceled=off.test(raw);
  if(canceled)notes.push("Riga sospesa, annullata o da verificare.");
  else if(v.status&&!/^(confermat[ao]|inprogramma|programmata|attiv[ao]|prevista|scheduled|dadisputare)$/i.test(fold(v.status)))
    notes.push("Stato da verificare.");
  if(loose)notes.push("Verifica i dati ricostruiti dal testo.");
  return {line,kind,name,home:v.home||"",date,start,end,field:v.field||"",sport:v.sport||"",externalId:v.externalId||"",price,
    coach:v.coach||"",capacity:v.capacity||"",weeks:v.weeks||"",until,raw,...(canceled?{canceled:true}:{}),
    ...(notes.length?{warning:notes.join(" ")}:{})};
}
const footer=/^(?:pag(?:ina)?\.?\s*\d+|\d+\s*(?:di|\/)\s*\d+$|totale\b|stampat[oa]\b|aggiornat[oa]\s+(?:al|il)\b|www\.|https?:\/\/)/i;
function cellList(row){
  if(!Array.isArray(row)||row.length>512)throw Error("Controlla le colonne del documento.");
  let values=row;
  if(row.length===1&&typeof row[0]==="string"&&/[;|\t]/.test(row[0]))values=row[0].split(/[;|\t]/);
  return Array.from(values,tidy);
}
export function readPlanning(grid,{kind="csi",columns}={}){
  if(!Array.isArray(grid)||grid.length>10000)throw Error("Scegli un foglio o un gruppo di pagine più breve.");
  const source=grid.map(cellList);
  let width=0,header=-1,best=0,auto={};
  for(const [i,cells] of source.entries()){
    if(cells.some(x=>x.length>8192)||cells.length>512)throw Error("Una riga o una cella è troppo lunga.");
    width=Math.max(width,cells.length);
    if(i>60||cells.some(x=>dateRE.test(x)))continue;
    const candidate=mapHead(cells),score=headerScore(candidate);
    if(score>best){header=i;auto=candidate;best=score}
  }
  const headers=Array.from({length:width},(_,i)=>source[header]?.[i]||"Colonna "+(i+1));
  const map=Object.fromEntries(keys.map(k=>{
    const value=columns&&Object.hasOwn(columns,k)?columns[k]:auto[k];
    const index=typeof value==="string"&&/^\d+$/.test(value)?Number(value):value;
    return [k,Number.isInteger(index)&&index>=0&&index<width?index:-1];
  }));
  const mapped=Object.values(map).some(i=>i>=0);
  const rows=[];
  const repeatedTitles=new Set(source.slice(0,Math.max(0,header)).map(cells=>cells.filter(Boolean).join(" · ")));
  for(const [i,cells] of source.entries()){
    if(i<=header||!cells.some(Boolean))continue;
    const raw=cells.filter(Boolean).join(" · ");
    if(!dateRE.test(raw)&&(footer.test(raw)||repeatedTitles.has(raw)||headerScore(mapHead(cells))>=2))continue;
    const loose=!mapped||cells.length===1&&width>1&&dateRE.test(raw)&&!columns;
    if(loose&&!dateRE.test(raw)&&!raw.match(clockRE)&&!/\b\d{1,2}[/.-]\d{1,2}\b/.test(raw)&&!weekday.test(raw))continue;
    const values=loose?freeText(cells):Object.fromEntries(keys.map(k=>[k,cells[map[k]]||""]));
    rows.push(normalize(values,kind==="course"?"course":"csi",i+1,raw,loose,headers,map));
  }
  return {rows,headers,columns:map,headerLine:header+1};
}
