import {venueId} from "../../lib/portale/venues.mjs";

const received=new Intl.DateTimeFormat("it-IT",{timeZone:"Europe/Rome",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});
const day=new Intl.DateTimeFormat("it-IT",{timeZone:"Europe/Rome",weekday:"long",day:"numeric",month:"long",year:"numeric"});
export const receivedAt=at=>received.format(new Date(at));
export const dayLabel=date=>day.format(new Date(date+"T12:00:00Z"));
const headings={
  new:"Nuova prenotazione",confirmation:"Prenotazione confermata",update:"Prenotazione aggiornata",move:"Spostamento",
  restore:"Prenotazione ripristinata",cancel:"Disdetta",reminder:"Promemoria prenotazione",series:"Abbonamento",
  campaign:"Invito del centro",offer:"Posto disponibile",game:"Partita",food:"Ordine",studio:"Bacheca",bgt:"Servizi richiesti"
};
export function heading(item){
  if(item.kind==="cancel"&&item.text?.startsWith("Disdetta tardiva"))return "Disdetta tardiva";
  return Object.hasOwn(headings,item.kind)?headings[item.kind]:"Avviso";
}
export function destination(item){
  if(!venueId(item.centerId))return null;
  const admin=item.category==="staff";
  if(!admin&&item.kind==="campaign")return {href:"/area?"+new URLSearchParams({vista:"book",center:item.centerId}),label:"Vedi disponibilità"};
  if(item.kind==="food")return {
    href:"/area?"+new URLSearchParams({vista:admin?"kitchen":"food",center:item.centerId}),
    label:admin?"Apri sala":"Apri ristoro"
  };
  const view=admin?"admin":["mine","board","games"].includes(item.tab)?item.tab:"mine";
  const base="/area?"+new URLSearchParams({vista:view,center:item.centerId});
  if(item.slot?.id&&(admin||view==="mine"))
    return {href:base+"#slot="+encodeURIComponent(item.slot.id),label:"Apri prenotazione"};
  return {href:base,label:admin?"Apri agenda":view==="games"?"Vedi partite":view==="board"?"Apri bacheca":"Le mie prenotazioni"};
}
export function selectRows(items,mode,focus){
  const list=items.filter(n=>mode==="all"||mode==="unread"&&!n.read||mode==="reminder"&&n.kind==="reminder"||
    mode==="changes"&&["move","restore","cancel","update"].includes(n.kind)||mode==="new"&&["new","confirmation"].includes(n.kind));
  const index=focus?list.findIndex(n=>n.tag===focus):-1;
  if(index>0)list.unshift(...list.splice(index,1));
  return list;
}
