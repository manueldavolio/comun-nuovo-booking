const utc = value=>new Date(value).toISOString().replaceAll("-","").replaceAll(":","").split(".")[0]+"Z";
const formatter=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Rome",hourCycle:"h23",hour:"2-digit"});
function at(day,time){
  const noon=Date.parse(day+"T12:00Z");
  return utc(Date.parse(day+"T"+time+":00Z")-(Number(formatter.format(noon))-12)*3600000);
}
const escape=s=>String(s||"").replaceAll("\\","\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/[,;]/g,x=>"\\"+x);
const fold=s=>{
  const encoder=new TextEncoder();let line="",len=0;
  for(const ch of s){const n=encoder.encode(ch).length;if(len+n>75){line+="\r\n ";len=1}line+=ch;len+=n}
  return line;
};
export function calendarItems(c){
  const own=c.servizi.items.filter(x=>x.mine);
  const lessons=(c.academy?.courses||[]).filter(i=>i.mine&&!i.closed).flatMap(i=>i.lessons.filter(l=>l.future&&!l.cancelled&&!l.paused).map(l=>({...l,field:i.field,sport:i.title})));
  return [...own,...lessons].map(x=>({uid:c.id+"-"+x.id+"@tapandplay.it",summary:x.sport+" · "+x.field,
    location:[c.name,c.address,c.city].filter(Boolean).join(", "),start:at(x.date,x.start),end:at(x.date,x.end)}));
}
export function eventFile(items,now){
  const rows=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//TapAndPlay//IT","CALSCALE:GREGORIAN","X-WR-CALNAME:Tap&Play"];
  for(const s of items)rows.push("BEGIN:VEVENT","UID:"+escape(s.uid),"DTSTAMP:"+utc(now),"DTSTART:"+s.start,"DTEND:"+s.end,
    "SUMMARY:"+escape(s.summary),"LOCATION:"+escape(s.location),"CLASS:PRIVATE","END:VEVENT");
  return [...rows,"END:VCALENDAR"].map(fold).join("\r\n")+"\r\n";
}
export function download(items,now){
  const url=URL.createObjectURL(new Blob([eventFile(items,now)],{type:"text/calendar;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="TapAndPlay.ics";a.click();setTimeout(()=>URL.revokeObjectURL(url),12000);
}
