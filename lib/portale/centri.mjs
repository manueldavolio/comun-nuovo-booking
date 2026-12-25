// Sedi approvate per Tap&Play. Solo riferimenti all'agenda esistente.
// I collegamenti sono configurati dalla direzione, mai dai dati del modulo pubblico.
export const sedi = Object.freeze([
  Object.freeze({
    id: 'comun-nuovo',
    zona: 'Bergamo BG',
    prenotazioni: 'https://prenotazionicomunnuovo.vercel.app/centri/apri',
    immagine: '/centri/hall.webp'
  })
]);

export function sede(id) {
  return sedi.find(s => s.id === id);
}
