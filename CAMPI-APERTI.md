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
