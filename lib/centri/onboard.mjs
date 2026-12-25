import {parseCourt,parseServices} from '../../public/centri/onboard.mjs';

function requireValue(condition,message) {
  if(!condition) throw new Error(message || 'Configurazione del portale non valida');
}
function cleanLabel(value,n) {
  requireValue(typeof value==='string' && value.trim() && value.length<=n && !/[\x00-\x1f]/.test(value),'Controlla i nomi di campi e sport');
  return value.trim();
}
function price(value,label) {
  requireValue(Number.isInteger(value)&&value>=0&&value<=1000000,'Verifica il prezzo per '+label);
  return value;
}
function promptText(value) {
  requireValue(value==null || typeof value==='string' && value.length<=600,'Descrizione troppo lunga');
  return value||'';
}

// Le scelte confermate nel riepilogo prevalgono sulla bozza estratta dal testo.
// Nessun identificativo o ruolo viene accettato dal client.
export function configure(c,data,ctx,editSettings) {
  if(data.portal===undefined)return c;
  const portal=data.portal;
  requireValue(c.resources.length===0 && Array.isArray(portal?.fields) && portal.fields.length>0 && portal.fields.length<=80,
    'Inserisci da 1 a 80 campi nel nuovo centro');
  const color=portal.color??c.color;
  requireValue(typeof color==='string' && /^#[0-9a-f]{6}$/i.test(color),'Scegli un colore valido');
  requireValue(portal.listed===undefined || typeof portal.listed==='boolean');
  const names=new Set();
  const resources=portal.fields.map(field=>{
    const name=cleanLabel(field?.name,70);
    requireValue(!names.has(name.toLowerCase()),'Usa un nome diverso per ogni campo');
    names.add(name.toLowerCase());
    const parsed=parseCourt(promptText(field.prompt));
    const input=field.rates??parsed.rates;
    const indoor=field.indoor??parsed.indoor;
    requireValue(typeof indoor==='boolean','Specifica se '+name+' è al coperto o all’aperto');
    requireValue(Array.isArray(input)&&input.length>0&&input.length<=30,'Aggiungi gli sport di '+name);
    const sports=[], entries=[];
    for(const row of input) {
      const sport=cleanLabel(row?.sport,35);
      requireValue(!sports.some(s=>s.toLowerCase()===sport.toLowerCase()) && !Object.hasOwn(Object.prototype,sport),
        'Controlla gli sport duplicati o non validi di '+name);
      sports.push(sport);
      entries.push([sport,price(row.price,name+' · '+sport)]);
    }
    return {id:ctx.id(),name,indoor,active:true,sports,rates:Object.fromEntries(entries)};
  });
  const extracted=parseServices(promptText(portal.servicesPrompt));
  const supplied=portal.services;
  requireValue(supplied===undefined || (supplied && typeof supplied==='object' && !Array.isArray(supplied)));
  const settings={discounts:[]};
  for(const key of ['heating','video','referee','pizza','drink','reward']){
    const value=supplied && Object.hasOwn(supplied,key) ? supplied[key] :
      Object.hasOwn(extracted,key)?extracted[key]:0;
    settings[key]=price(value,'servizi extra');
  }
  editSettings(c,{resources,settings});
  Object.assign(c,{color,listed:portal.listed===true});
  return c;
}
