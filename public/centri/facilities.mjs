// Display and file format for the read-only plan. No commands or device IDs.
export const facilityLabels=Object.freeze({
  access:"Accesso presidiato",lighting:"Luci",heating:"Riscaldamento"
});
export const defaultMargins=Object.freeze({
  access:Object.freeze({before:15,after:10}),
  lighting:Object.freeze({before:5,after:5}),
  heating:Object.freeze({before:45,after:0})
});
export function facilitiesCsv(report){
  const cell=v=>{
    const value=String(v).replace(/[\x00-\x1f]/g," ");
    return '"'+(/^[=+@\-\s]/.test(value)?"'":"")+value.replaceAll('"','""')+'"';
  };
  const rows=[["Piano","Sede","Data","Fuso orario","N. campo","Campo","Coperto","Servizio","Inizio","Fine","Minuti","Anticipo impostato","Coda impostata"]];
  for(const field of report.fields)for(const w of field.windows){
    const m=report.margins[w.service];
    rows.push([report.practice?"Demo privata":"Simulazione",report.venue,report.date,report.timezone,field.number,
      field.name,field.indoor?"Sì":"No",facilityLabels[w.service],w.start,w.end,w.minutes,m.before,m.after]);
  }
  return "\uFEFF"+rows.map(row=>row.map(cell).join(";")).join("\r\n");
}
