# Campi Aperti

Prima versione multicentro separata dal calendario esistente. La pagina si apre su `/centri/apri`. Le nuove chiamate usano esclusivamente `/api/centri` e le sue sottorotte. Il codice non legge né trasferisce risorse, abbonamenti, utenti o incassi della sede esistente. Nessun aggiornamento dello schema viene eseguito all’avvio.

## Prova con più sedi

1. Prepara un progetto Supabase di collaudo isolato, con mail di conferma abilitata e ritorno alla pagina `/centri/apri` ammesso per il dominio di prova. Usa soltanto dati fittizi.
2. Crea la tabella dedicata con una migrazione nel progetto di collaudo. Il seguente contratto SQL documenta la struttura richiesta dal server.

```sql
begin;
create table if not exists public.ca_venues (
  id text primary key,
  revision integer not null default 1 check (revision > 0),
  data jsonb not null,
  constraint ca_venues_id_check check (
    jsonb_typeof(data) = 'object'
    and data ? 'id' and data->>'id' is not null and data->>'id' = id
  )
);
alter table public.ca_venues enable row level security;
revoke all on table public.ca_venues from public, anon, authenticated;
grant select, insert, update on table public.ca_venues to service_role;
commit;
```

3. Imposta `NEXT_PUBLIC_CENTRI_SUPABASE_URL` e `NEXT_PUBLIC_CENTRI_SUPABASE_KEY` (chiave pubblicabile) nel client. Sul server configura `CENTRI_SUPABASE_URL` per lo stesso progetto e `CENTRI_SUPABASE_SERVICE_ROLE_KEY` esclusivamente come segreto. Non riutilizzare le chiavi dell’app storica. Le route precedenti possono richiedere le proprie variabili di build. Senza configurazione separata la nuova pagina lo segnala e la sua API restituisce 503.
4. Avvia il progetto con `npm ci` e `npm run dev`. Registrati, conferma l’indirizzo e crea il primo centro. In Gestione imposta campi, sport, tariffe orarie in euro ed eventuali servizi aggiuntivi. Da Profilo puoi creare altri centri, passare da una sede all’altra e consultare il riepilogo del giorno.
5. Il titolare configura visibilità, colore, logo HTTPS e accessi. Gli inviti sono associati all’indirizzo verificato e sono da accettare nel selettore del centro. Comunica il link al collaboratore separatamente. Il responsabile gestisce anche tariffe e importazioni, lo staff usa agenda e cassa. I giocatori vedono le proprie prenotazioni e le fasce occupate degli altri senza i loro recapiti.
6. Verifica con un secondo account che l’invito valga per una sola sede. Prova revoca, ricerca per ora, prenotazione concorrente, pagamento parziale e ripristino. Le assegnazioni di ruolo sono ricavate dall’archivio a ogni operazione. Nel primo prototipo chi ha un account confermato può creare un proprio centro privato e scegliere di elencarlo. Prevedere verifica dei gestori prima di un lancio pubblico.

## Partite aperte, notifiche e chiusure

- In **Prenotazioni** scegli una tua prenotazione futura confermata e premi **Apri partita**. Indica il numero di persone mancanti e il livello. In **Partite aperte** trovi anche le disponibilità degli altri centri accessibili. Ogni iscritto occupa un posto. Il nome in campo è visibile all’organizzatore. Le quote rimangono invariate.
- Il server verifica la disponibilità e la revisione del calendario. A capienza raggiunta l’annuncio sparisce dalla ricerca e torna se qualcuno rinuncia. L’organizzatore può chiudere la ricerca, riaprirla o ritirarla senza perdere la prenotazione. Lo spostamento o la disdetta del campo ritirano la ricerca e generano avvisi per gli iscritti.
- **Campanella → Preferenze notifiche** permette di attivare separatamente gli avvisi del centro, le proprie prenotazioni e le partite per comune e sport. Le preferenze sono personali. Il consenso agli avvisi sul dispositivo è locale e richiede un browser compatibile.
- **Gestione → Chiusure** permette al titolare o al responsabile di chiudere l’intera sede dal primo all’ultimo giorno inclusi, indicare un motivo visibile ai clienti e verificare gli impegni già registrati prima di confermare. Gli impegni rimangono in agenda. Per eventuali variazioni occorre concordarle con gli interessati. La revoca mantiene le giornate già trascorse. Le chiusure valgono nell’archivio della sede in cui sono state registrate.

## Uso e limiti

- Le ore sono quelle italiane, con intervalli di mezz’ora dalle 9 alle 23. Le offerte last minute usano il tempo residuo. Un’attesa accettata deve essere confermata entro dieci minuti o, se precedente, entro l’inizio della fascia.
- L’assistente interpreta formule italiane predefinite, mostra le righe interessate e ricontrolla centro, versione, date e conflitti alla conferma. Non usa un modello generativo. I risultati sono da verificare prima di applicare le modifiche.
- I report del nuovo modulo sono in CSV e il riepilogo della prenotazione è stampabile. Il vecchio report Excel rimane disponibile nella parte esistente.
- Per attivare pagamenti di prova definire `CENTRI_ORIGIN` (origine HTTPS), `CENTRI_STRIPE_KEYS` come mappa JSON degli ID sede con attributi `secret` e `webhook` per ciascun centro. Configurare il webhook `/api/centri/stripe?center=ID_DEL_CENTRO` per `checkout.session.completed`, `checkout.session.expired` e `checkout.session.async_payment_succeeded`. Il ritorno dal checkout non registra il saldo. Verificare anche la consegna del webhook firmato. Rimborsi e riconciliazioni eccezionali devono essere gestiti separatamente.
- Per promemoria, WhatsApp e BGT consultare [INTEGRAZIONI.md](INTEGRAZIONI.md). Configurare un processo periodico autorizzato per gli invii anche quando l’app è chiusa. Nessun invio viene configurato dal ramo stesso. Per il telefono consultare [INSTALLAZIONE.md](INSTALLAZIONE.md).
- Prima di caricare dati reali servono un piano di migrazione con verifica e recupero, un collaudo dei servizi esterni e prove su dispositivi. Il prototipo usa una riga JSON per sede, con aggiornamento condizionato alla revisione riletta. Per molti centri o uno storico importante occorre suddividere le tabelle, indicizzare la ricerca, paginare i dati e collaudare la concorrenza. I calendari di prova e quello storico non condividono la disponibilità. Evitare di accettare prenotazioni reali in parallelo.

## Verifiche

```sh
node --test tests/centri/*.test.mjs
npm run build
```

Le prove automatiche usano archivi locali e simulazioni dei fornitori. Se si modifica `book.mjs`, rigenerare anche il calcolo client. Il server esegue sempre il proprio controllo di tariffe e disponibilità.

```sh
npx esbuild tests/centri/client-quotes.mjs --bundle --format=esm --minify --outfile=public/centri/quotes.mjs
```

L’immagine del campo è illustrativa. Le icone Lucide sono accompagnate dalla licenza nella cartella pubblica. Il progetto di prova privato ospitato separatamente usa identità ChatGPT, archivio dedicato e dati dimostrativi. Questo ramo usa l’adattatore Next.js, Supabase e i connettori facoltativi per ogni sede.

## Portale e servizi del centro

- Il selettore in alto permette di registrare una sede con 1–80 campi. Esempio di descrizione per il Tendone, «Al coperto, calcetto 55 €/ora e tennis 20 €/ora». Il riconoscimento usa regole locali. Il titolare controlla prezzi, copertura, sport e supplementi prima di scegliere se rendere visibile il centro. Un gestore può invitare un collaboratore del servizio di assistenza tramite il titolare del centro. Le modifiche richiedono un ruolo esplicito.
- In **Gestione → Offerte e tornei** il centro genera suggerimenti dalle disponibilità o dalle voci di menu. Un’offerta campo corrisponde a giorno, impianto, disciplina, inizio e fine. Il prezzo indicato è il totale della fascia. Viene applicato il minore fra la tariffa corrente e quella dell’offerta. La validità è verificata dal server. Lo staff può salvare una bozza, pubblicarla sul portale, creare una locandina o proporla a BGT.
- L’iscrizione a una promozione bar è distinta dalla prenotazione del tavolo. In **Sala e menu** il gestore configura giorni, capienza, orari, turni, menu e sconto. Il diritto allo sconto dipende da una prenotazione sportiva valida nella stessa data e viene riverificato al saldo. Gli ordini si pagano al locale.
- I tornei prevedono da 2 a 24 squadre, iscrizioni autonome o da banco, girone unico, registrazione risultati e classifica. Il campo può essere bloccato alla pubblicazione. Le quote si raccolgono in sede. La domanda di affiliazione passa dal portale BGT con condizioni da concordare. La sezione Partner comprende BGT e ASI e permette al titolare di gestire altre schede locali.
- **Gestiamola Centro** è un modulo gestionale separato, visibile a titolare e responsabili. Prima nota, anagrafiche, quote, documenti, scadenze, ricevute interne e riconciliazione usano i dati della singola sede. Gli incassi sportivi e le comande saldate alimentano la prima nota. Controllare i duplicati prima di confermare l’importazione da CSV. Il [trasferimento mensile verso Gestiamola](INTEGRAZIONI.md#gestiamola) richiede revisione e conferma esplicita nella società destinataria. Restano esterni emissione fiscale, invio allo SDI, dichiarazioni, adempimenti e validazione del bilancio.
- In **Rete dei centri** le convenzioni raccolgono manifestazioni di interesse. L’ordine effettivo, i documenti e i pagamenti avvengono fra le parti. Solo la direzione abilita la sponsorizzazione, registra una provvigione per adesione e organizza fino a sei serate bimestrali per volta. In prova il titolare dell’anteprima può collaudare tutti i passaggi in un registro separato. Gli esempi non sono offerte commerciali.

