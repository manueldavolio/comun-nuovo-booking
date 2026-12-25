import {brand} from "../gioca/brand.mjs";
import Help from "./richieste";
import "./info.css";
export const metadata={
  title:"Assistenza, privacy e condizioni · Tap&Play",
  description:"Richieste di assistenza e informazioni su prenotazioni e dati personali.",
  icons:{icon:brand.mark,apple:"/gioca/icon-180.png"}
};
export const viewport={themeColor:"#07142d"};
const Mail=()=><a href={"mailto:"+brand.contact}>{brand.contact}</a>;
export default function Info(){
  return <div className="ti">
    <header>
      <div><a className="ti-logo" href="/"><img src={brand.mark} width="36" alt=""/>Tap&amp;Play</a>
        <a href="/">Trova un campo</a></div>
      <h1>Come possiamo aiutarti?</h1>
      <nav aria-label="Informazioni sul servizio">
        <a href="#assistenza">Assistenza e account</a><a href="#condizioni">Condizioni</a><a href="#privacy">Privacy</a>
      </nav>
    </header>
    <main>
      <section id="assistenza">
        <h2>Assistenza e account</h2>
        <p>Per un imprevisto sul campo contatta direttamente il centro. Puoi controllare o disdire una partita dalle <a href="/area?vista=mine">tue prenotazioni</a>.</p>
        <p>Se hai problemi con l’accesso, prova a <a href="/accedi?modo=recupero">recuperare la password</a>. Per assistenza sul portale, sui tuoi dati o per chiedere la cancellazione dell’account scrivi a <Mail/> oppure invia una richiesta qui sotto.</p>
        <Help/>
      </section>
      <section id="condizioni">
        <h2>Condizioni di utilizzo e prenotazione</h2>
        <p>Tap&amp;Play è il portale di ASI Bergamo per trovare campi, prenotare e unirsi a partite aperte. Ogni centro gestisce le proprie disponibilità, il prezzo, l’accesso agli impianti e il servizio sportivo.</p>
        <h3>Prima di confermare</h3>
        <p>Usa recapiti corretti e tieni riservati i codici di accesso. Controlla centro, campo, data, orario italiano e prezzo. Il prezzo indicato è per il campo. Il pagamento avviene al centro. La selezione di un orario non lo blocca. Verifica la conferma in <a href="/area?vista=mine">Le mie prenotazioni</a>.</p>
        <h3>Disdette e assenze</h3>
        <p>Per le prenotazioni confermate senza incassi puoi disdire prima dell’inizio. Il centro può impostare un preavviso, visibile nel riepilogo. Sotto quella soglia la disdetta è segnalata al centro come tardiva e il posto torna disponibile, tenendo conto della lista d’attesa. Se manchi, il centro può registrare l’assenza. Per rettifiche, spostamenti, chiusure o prenotazioni con incassi già registrati rivolgiti al centro. Tap&amp;Play non applica penali automatiche.</p>
        <h3>Partite aperte</h3>
        <p>Pubblica solo partite legate a prenotazioni che gestisci. Se partecipi e poi non puoi più esserci, ritira l’iscrizione. Il ritiro di un singolo giocatore lascia attiva la prenotazione del campo.</p>
        <h3>Per i centri</h3>
        <p>Mantieni aggiornati campi, tariffe, orari e chiusure. Importa solo dati che sei autorizzato a gestire e verifica l’anteprima. Invita esclusivamente personale autorizzato, revoca gli accessi a fine collaborazione e controlla i conflitti in agenda. La pubblicazione del centro richiede la verifica della direzione.</p>
      </section>
      <section id="privacy">
        <h2>Informativa sulla privacy</h2>
        <p>Il titolare del trattamento per il portale è <strong>ASI – Comitato Provinciale Bergamo</strong>, Via Azzurri 2006 snc, 24040 Comun Nuovo (BG). Contatto per i dati personali <Mail/>.</p>
        <h3>Dati, finalità e basi giuridiche</h3>
        <p>Puoi consultare gli orari senza account. Per creare un profilo e gestire le richieste usiamo nome, email, identificativo, dati di accesso e, per la prenotazione, recapito telefonico, centro, sport, data, orario, stato e importo. Trattiamo anche le tue iscrizioni e i messaggi di assistenza. La base è l’esecuzione del servizio richiesto e delle attività preliminari. Senza i dati necessari non possiamo confermare la richiesta.</p>
        <p>Per tutelare account e disponibilità dei campi, gestire contestazioni e prevenire abusi usiamo, per legittimo interesse, dati tecnici di connessione, registri operativi, modifiche, disdette ed eventuali assenze. Non prendiamo decisioni con effetti significativi basate esclusivamente su elaborazioni automatiche. Alcuni dati possono essere conservati per obblighi di legge.</p>
        <p>I dati possono provenire anche dai centri che inseriscono o importano prenotazioni e invitano operatori. Il centro interessato e il suo personale autorizzato accedono alle informazioni necessarie al servizio. Per le attività gestite direttamente dalla struttura, come la propria contabilità, consulta anche la sua informativa. Le partite aperte rendono visibili le informazioni di gioco e i posti disponibili.</p>
        <h3>Avvisi, cookie e servizi esterni</h3>
        <p>Usiamo cookie di sessione e memoria locale per accesso, sicurezza e preferenze. Per gli avvisi facoltativi usiamo il tuo consenso. Puoi revocarlo dalla campanella o nelle impostazioni del dispositivo. Per le partite in zona usiamo comune e sport scelti da te. Per il push salviamo l’indirizzo tecnico e le chiavi dell’iscrizione del browser.</p>
        <p>Tra i fornitori tecnici ci sono Vercel per l’hosting, Supabase per archivio e autenticazione, Resend per le email e i servizi di notifica del browser. Se apri la mappa, il browser si collega a <a href="https://policies.google.com/privacy?hl=it" rel="noreferrer" target="_blank">Google Maps</a>. Per le comunicazioni WhatsApp richieste dal cliente può intervenire Meta. I servizi possono comportare trasferimenti fuori dallo Spazio economico europeo. Puoi chiedere ad ASI Bergamo informazioni sui destinatari, sulle eventuali decisioni di adeguatezza o sulle garanzie applicabili e come ottenerne copia.</p>
        <h3>Sicurezza degli accessi</h3>
        <p>Per il legittimo interesse a proteggere account e dati personali registriamo gli accessi, le operazioni riservate e gli eventi anomali. Per verificare le nuove password durante la registrazione e il recupero, il servizio Pwned Passwords riceve solo i primi cinque caratteri di un’impronta della password. La password e l’indirizzo email non vengono inviati a questo servizio. La direzione può controllare le sessioni e revocarle. Al banco il telefono del cliente viene mostrato solo su richiesta per la singola prenotazione. La postazione condivisa si blocca dopo cinque minuti di inattività.</p>
        <h3>Conservazione</h3>
        <p>Conserviamo il profilo per la durata del rapporto. Per prenotazioni, registri e richieste consideriamo il tempo necessario alla gestione, gli obblighi amministrativi e i termini per eventuali contestazioni. L’iscrizione push scade dopo 30 giorni senza rinnovo. Le copie di recupero dell’agenda del centro sono conservate per 14 giorni. È prevista anche una copia giornaliera cifrata presso Vercel Blob, in un archivio privato a Francoforte, nell’Unione europea, con la stessa durata.</p>
        <p>Conserviamo il registro di sicurezza delle attività per 90 giorni e gli avvisi di sicurezza per 30 giorni. Per documentare la gestione delle richieste privacy, comprese quelle di cancellazione, conserviamo per 12 mesi dalla chiusura un’attestazione minima con il codice della pratica, le date e l’esito, senza nome né recapiti nell’attestazione.</p>
        <h3>I tuoi diritti</h3>
        <p>Puoi chiedere accesso, rettifica, cancellazione, limitazione e portabilità, opporti al trattamento e revocare il consenso senza pregiudicare i trattamenti precedenti. Per esercitare i diritti <a href="#assistenza">invia una richiesta</a> o scrivi a <Mail/>. Puoi presentare reclamo al <a href="https://www.garanteprivacy.it/" rel="noreferrer" target="_blank">Garante per la protezione dei dati personali</a>.</p>
      </section>
      <footer>Tap&amp;Play · ASI Bergamo · 25 dicembre 2026</footer>
    </main>
  </div>;
}
