// Il file rimane nel browser. Al calendario arrivano solo le colonne scelte.
export const maxBytes=20*1024*1024;
const fold=s=>String(s??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"");
export const columns=[
  ["field","Campo",["resource_name","campo","nome campo","impianto","field","field name","court","court name","pista","cancha","risorsa","nome risorsa","resource","resource_id","court id","field id"]],
  ["sport","Sport",["sport_id","sport","sport name","disciplina","attività","deporte","sport type"]],
  ["date","Giorno",["booking_start_date","start_datetime","start_date","data inizio","data di inizio","fecha inicio","data e ora","datetime","data","date","giorno","fecha","booking date","data prenotazione","fecha reserva"]],
  ["start","Ora di inizio",["booking_start_date","start_datetime","start_time","ora inizio","ora di inizio","orario inizio","orario","inizio","start","from","dalle","ora","ora da","hora inicio","hora","data e ora","datetime","start_date","data inizio"]],
  ["end","Ora di fine",["booking_end_date","end_datetime","end_time","ora fine","ora di fine","orario fine","fine","end","to","alle","ora a","hora fin","end_date","data fine"]],
  ["duration","Durata in minuti",["duration (minuti)","durata minuti","durata (min)","duration minutes","duration min","minuti","minutes","durata","duration","duracion"]],
  ["name","Nome cliente",["participant_name_1","nome cliente","cliente","nome e cognome","intestatario","prenotato da","customer name","customer","player name","user name","client name","participant name","nome","name","nominativo","nombre","nombre cliente","titolare","contatto","giocatore"]],
  ["phone","Telefono",["participant_phone_1","participant_phone_number_1","telefono","telefono cliente","numero telefono","cellulare","tel","mobile","phone","phone number","customer phone","telefono movil","telefono utente"]],
  ["id","ID prenotazione",["booking_id","id prenotazione","codice prenotazione","codice","ID","external id","id esterno","reservation id","numero prenotazione","id reserva"]],
  ["total","Prezzo totale (€)",["prezzo totale","importo totale","total price","total amount","precio total","totale euro","totale","total","price","prezzo","importo","costo","amount","tariffa","precio","importo eur","prezzo euro","price eur"]],
  ["status","Stato prenotazione",["booking_status","stato prenotazione","stato","status","reservation status","estado","stato gara"]],
  ["canceled","Annullata",["is_canceled","is_cancelled","canceled","cancelled","annullata","annullato","cancellata","disdetta","annullamento","cancelada"]],
  ["payment","Stato pagamento",["payment_status","stato pagamento","pagamento","pagato","payment","paid","payment state","estado pago","estado del pago"]]
];
export function parseBookingCsv(source){
  if(typeof source!=="string"||source.length>maxBytes)throw Error("Scegli un CSV fino a 20 MB.");
  let text=source.replace(/^\uFEFF/,"").replace(/^(?:[ \t]*\r?\n)+/,"");
  const hint=/^sep=([,;\t])\r?\n/i.exec(text);
  if(hint)text=text.slice(hint[0].length);
  const counts=new Map([[",",0],[";",0],["\t",0]]);
  let quoted=false;
  for(const char of text){
    if(char==='"')quoted=!quoted;
    if(quoted)continue;
    if(char==="\r"||char==="\n")break;
    if(counts.has(char))counts.set(char,counts.get(char)+1);
  }
  const sep=hint?.[1]||[...counts].sort((a,b)=>b[1]-a[1])[0][0];
  const records=[];
  let cells=[],cell="",line=hint?2:1,begin=line,closed=false;
  quoted=false;
  function push(){
    if(cells.length>=256)throw Error("Il CSV supera 256 colonne.");
    cells.push(cell.trim());cell="";closed=false;
  }
  function finish(){
    push();
    if(cells.some(Boolean))records.push({line:begin,cells});
    if(records.length>50001)throw Error("Carica al massimo 50.000 righe per volta.");
    cells=[];
  }
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'&&quoted){
      if(text[i+1]==='"'){cell+='"';i++}
      else{quoted=false;closed=true}
    }else if(ch==="\n"||ch==="\r"){
      if(text[i+1]==="\n"&&ch==="\r")i++;
      if(quoted)cell+="\n";else finish();
      line++;if(!quoted)begin=line;
    }else if(quoted)cell+=ch;
    else if(ch===sep)push();
    else if(ch==='"'&&!cell.trim()&&!closed){cell="";quoted=true}
    else if(closed&&ch.trim()||ch==='"')throw Error("Virgolette non valide alla riga "+begin+".");
    else cell+=ch;
    if(cell.length>65536)throw Error("Una cella supera il limite alla riga "+begin+".");
  }
  if(quoted)throw Error("Virgolette non chiuse alla riga "+begin+".");
  finish();
  const headers=records.shift()?.cells;
  if(!headers||headers.length<2||!records.length)throw Error("Serve una riga di intestazione e almeno una prenotazione. Usa virgola, punto e virgola o tabulazione.");
  const normalized=headers.map(fold);
  const mapping=Object.fromEntries(columns.map(([key,,aliases])=>[key,aliases.map(a=>normalized.indexOf(fold(a))).find(i=>i>=0)??-1]));
  const playtomic=["bookingid","bookingstartdate","resourcename","sportid"].every(s=>normalized.includes(s));
  return {headers,records,mapping,playtomic};
}
export function euroCents(raw){
  const value=raw.replace(/\s/g,"").replace(/^(?:€|EUR)|(?:€|EUR)$/gi,"");
  if(!value)throw Error("Prezzo in euro non valido.");
  let amount=value;
  if(/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(value))amount=value.replace(/\./g,"");
  if(/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(value))amount=value.replace(/,/g,"");
  if(!/^\d+([.,]\d{1,2})?$/.test(amount))throw Error("Prezzo in euro non valido.");
  const cents=Math.round(Number(amount.replace(",","."))*100);
  if(!Number.isSafeInteger(cents))throw Error("Importo troppo alto.");
  return cents;
}
const pad=n=>String(n).padStart(2,"0");
const localDate=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
function moment(raw){
  if(!raw)return {};
  const d=/^(?:(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}))(?=$|[T ])/i.exec(raw);
  const date=d?(d[1]||d[6])+"-"+pad(d[2]||d[5])+"-"+pad(d[3]||d[4]):"";
  if(date&&(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))throw Error("Data non valida.");
  const rest=raw.slice(d?.[0].length||0).replace(/^[T ]+/i,"");
  if(!rest)return {date};
  const m=/^(\d{1,2})[:.](\d{2})(?::00(?:[.]0+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(rest);
  if(!m||+m[1]>24||+m[2]>59||+m[1]===24&&+m[2]!==0)throw Error("Controlla data e orario.");
  const time=pad(m[1])+":"+m[2];
  if(!m[3])return {date,time};
  const value=new Date(date+"T"+time+m[3]);
  if(!Number.isFinite(+value))throw Error("Fuso orario non valido.");
  const parts=Object.fromEntries(localDate.formatToParts(value).map(part=>[part.type,part.value]));
  return {date:parts.year+"-"+parts.month+"-"+parts.day,time:parts.hour+":"+parts.minute};
}
const minutes=s=>+s.slice(0,2)*60 + +s.slice(3);
function duration(raw){
  const text=raw.replace(/\s/g,"");
  const interval=/^(\d{1,2}):(\d\d)(?::00)?$/.exec(text);
  if(interval&&+interval[2]<60)return +interval[1]*60 + +interval[2];
  const value=/^(\d+)(?:m|min|minuti|minutes)?$/i.exec(text);
  if(!value)throw Error("Indica la durata in minuti.");
  return +value[1];
}
function period(values){
  const day=moment(values.date);
  const begin=values.start?moment(values.start):day;
  const finish=moment(values.end);
  const date=begin.date||day.date,start=begin.time||day.time;
  if(!date||!start)throw Error("Data o ora di inizio mancante.");
  const nextMidnight=finish.time==="00:00"&&finish.date===new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
  if(begin.date&&day.date&&begin.date!==day.date||finish.date&&finish.date!==date&&!nextMidnight)throw Error("Controlla il giorno di inizio e fine.");
  const length=values.duration?duration(values.duration):null;
  const endMinute=nextMidnight?1440:finish.time?minutes(finish.time):minutes(start)+length;
  if(!Number.isFinite(endMinute)||endMinute<=minutes(start)||endMinute>1440||length!=null&&length!==endMinute-minutes(start))throw Error("Controlla fine e durata della prenotazione.");
  return {date,start,end:pad(Math.floor(endMinute/60))+":"+pad(endMinute%60)};
}
const canceled=new Set(["canceled","cancelled","annullata","annullato","annullate","cancellata","cancellato","disdetta","disdetto","void","voided","stornato","stornata","deleted","cancelado","cancelada","anulada","anulado","cancellation"]);
const validStatus=new Set(["","active","approved","paid","unpaid","booked","reserved","confirmed","completed","closed","played","checkedin","attiva","attivo","approvata","confermata","confermato","inprogramma","effettuata","pagata","pagato","nonpagata","nonpagato","prenotato","prenotata","completata","chiusa","giocata","confirmada","reservada","completada"]);
const yes=new Set(["1","true","yes","y","si","vero","s","x"]);
const no=new Set(["","0","false","no","n","falso"]);
const match=s=>s.trim().replace(/\s+/g," ").toLowerCase();
function valuesFor(mapping,cells){
  return Object.fromEntries(columns.map(([key])=>[key,cells[mapping[key]]||""]));
}
function ignored(v){
  return yes.has(fold(v.canceled))||[v.canceled,v.status].some(s=>canceled.has(fold(s)));
}
function sourceKey(v){
  return JSON.stringify([match(v.field),match(v.sport)]);
}
export function csvGroups(data,resources){
  const groups=new Map();
  let canceledCount=0;
  for(const record of data.records){
    const v=valuesFor(data.mapping,record.cells);
    if(ignored(v)){canceledCount++;continue}
    const key=sourceKey(v);
    if(!groups.has(key)){
      const matches=resources.filter(f=>f.active&&v.field&&(match(f.name)===match(v.field)||f.id===v.field));
      const target=matches.length===1?matches[0]:null;
      groups.set(key,{field:v.field,sport:v.sport,count:0,resourceId:target?.id||"",targetSport:sportMatch(target,v.sport)});
    }
    groups.get(key).count++;
  }
  return {groups,canceledCount};
}
export function sportMatch(target,sport){
  const sports=target?.sports||[];
  return sports.find(s=>match(s)===match(sport))||(!sport&&sports.length===1?sports[0]:"");
}
function normalize(v,groups,resources){
  if(v.canceled&&(!fold(v.canceled)||!no.has(fold(v.canceled))))throw Error("Indicatore di annullamento sconosciuto.");
  if(v.status&&(!fold(v.status)||!validStatus.has(fold(v.status))))throw Error("Controlla lo stato della prenotazione.");
  const {date,start,end}=period(v);
  const group=groups.get(sourceKey(v)),field=resources.find(f=>f.active&&f.id===group?.resourceId);
  if(!field)throw Error("Associa il campo al centro.");
  if(!field.sports.includes(group.targetSport))throw Error("Associa uno sport del campo.");
  if(v.id.length>180||v.payment.length>40)throw Error("ID o stato pagamento troppo lungo.");
  const name=v.name.replace(/\s+/g," ").trim()||"Prenotazione importata";
  return {externalId:v.id,resourceId:field.id,sport:group.targetSport,date,start,end,
    name,phone:v.phone,total:v.total?euroCents(v.total):null,paymentStatus:v.payment,canceled:false};
}
function identical(a,b){
  return JSON.stringify({...a.row,line:b.line})===JSON.stringify(b.row);
}
export function bookingRows(data,groups,resources){
  const rows=[],ids=new Map(),slots=new Map();
  for(const record of data.records){
    const v=valuesFor(data.mapping,record.cells);
    const item={line:record.line,field:v.field,sport:v.sport,name:v.name,payment:v.payment,when:[v.date!==v.start?v.date:"",v.start,v.end].filter(Boolean).join(" ")};
    rows.push(item);
    if(v.id){
      if(!ids.has(v.id))ids.set(v.id,[]);
      ids.get(v.id).push(item);
    }
    if(record.cells.length!==data.headers.length){item.status="invalid";item.reason="Numero di colonne errato.";continue}
    if(ignored(v)){item.status="canceled";item.reason="Annullata nel file di origine.";continue}
    try{
      const normalized=normalize(v,groups,resources);
      const row={...normalized,line:item.line,source:data.playtomic?"playtomic":"csv"};
      item.row=row;
      if(canceled.has(fold(v.payment))||["failed","refunded","rimborsato","rimborsata","reversed"].includes(fold(v.payment)))
        item.warning="Verifica il pagamento prima di selezionare la prenotazione.";
      item.field=resources.find(f=>f.id===row.resourceId).name;
      item.name=row.name;item.sport=row.sport;
      item.when=row.date.split("-").reverse().join("/")+" · "+row.start+"–"+row.end;
      const key=JSON.stringify([row.resourceId,row.date]);
      if(!slots.has(key))slots.set(key,[]);
      slots.get(key).push(item);
      item.status="ready";
    }catch(error){item.status="invalid";item.reason=error.message}
  }
  // Un annullamento può precedere o seguire la conferma nel file.
  for(const entries of ids.values()){
    if(entries.length<2||entries.every(item=>item.status==="canceled"))continue;
    const first=entries[0];
    if(entries.every(item=>item.status==="ready"&&identical(first,item))){
      for(const other of entries.slice(1)){
        other.status="same";other.reason="Duplicata nel file alla riga "+first.line+".";
      }
    }else for(const item of entries){
      item.status="conflict";item.reason="Stesso ID con dati o stati diversi nel file.";
    }
  }
  // Anche due righe inviate in lotti diversi possono contendersi lo stesso turno.
  for(const daily of slots.values()){
    const sorted=daily.filter(item=>item.status==="ready").sort((a,b)=>a.row.start.localeCompare(b.row.start));
    let last;
    for(const item of sorted){
      if(last&&item.row.start<last.row.end){
        if(identical(last,item)){
          item.status="same";item.reason="Duplicata nel file alla riga "+last.line+".";
        }else{
          item.status=last.status="conflict";
          item.reason="Sovrapposizione con la riga "+last.line+".";
          last.reason="Sovrapposizione con la riga "+item.line+".";
        }
      }
      if(!last||last.row.end<item.row.end)last=item;
    }
  }
  return rows;
}
export function batches(rows){
  const result=[],encoder=new TextEncoder();
  let batch=[],size=0;
  for(const row of rows){
    const bytes=encoder.encode(JSON.stringify(row)).length+1;
    if(bytes>145000)throw Error("Riga "+row.line+" troppo lunga.");
    if(batch.length>=150||size+bytes>145000){result.push(batch);batch=[];size=0}
    batch.push(row);
    size+=bytes;
  }
  if(batch.length)result.push(batch);
  return result;
}
