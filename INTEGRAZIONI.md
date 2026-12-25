# Notifiche e calendario gare

La prova usa dati fittizi. I centri dimostrativi permettono di provare le anteprime. La pubblicazione su BGT e l’inserimento in prima nota sono riservati ai centri operativi. Un centro reale riceve le notifiche interne anche senza canali esterni.

## Attivazione lato server

Salva `CENTRI_CHANNELS_JSON` nelle variabili private del progetto di destinazione. Ogni chiave di primo livello è l'identificativo esatto di un centro. Ometti i canali e i tipi di messaggio da lasciare spenti. Evita variabili pubbliche, file distribuiti al browser o credenziali comuni a tutti i centri.

```json
{
  "ID_DEL_CENTRO": {
    "wa": {
      "version": "v22.0",
      "phoneId": "ID_TELEFONO_META",
      "token": "TOKEN_RISERVATO",
      "templates": {
        "confirmation": "prenotazione",
        "reminder": "promemoria",
        "offer": "campo_disponibile",
        "cancel": "annullamento",
        "move": "spostamento",
        "restore": "ripristino",
        "series": "abbonamento"
      }
    },
    "bgt": {
      "url": "https://example.invalid/richieste",
      "secret": "SEGRETO_DIVERSO_PER_OGNI_CENTRO"
    }
  }
}
```

Sostituisci i segnaposto. Versione e nomi dei template sono esempi da allineare all'account Meta. Configura per ogni evento un [template italiano approvato su WhatsApp](https://www.postman.com/meta/whatsapp-business-platform/request/o65u5m5/send-message-template-text) con due parametri testuali nel corpo. Il primo contiene campo e sport, il secondo contiene giorno e fascia oraria nel fuso di Roma. Per le offerte usa un testo che ricordi di controllare la scadenza aggiornata sul portale. Il sistema ricontrolla il consenso WhatsApp associato alla prenotazione o alla lista di attesa, il destinatario, il telefono e la validità dell'evento prima di avviare l'invio. I numeri italiani senza prefisso internazionale vengono normalizzati. Per i numeri esteri serve + oppure 00.

Imposta un segreto casuale `CENTRI_CRON_SECRET` e configura un servizio di pianificazione per richiamare `GET /api/centri/cron` con intestazione `Authorization: Bearer <CENTRI_CRON_SECRET>`. Una cadenza al minuto è consigliata per le opzioni di dieci minuti se l'hosting la supporta. Con volumi elevati separa le code per centro, controlla il tempo massimo di esecuzione e monitora le attese. Il passaggio genera i promemoria nelle 24 ore precedenti e verifica le offerte in scadenza. La prova locale dei test usa esclusivamente risposte simulate.

## Invio delle richieste a Bergamo Tornei

L'endpoint ricevente va configurato anche su BGT. Il portale invia via HTTPS una richiesta di servizio, senza confermare disponibilità, addebitare una seconda quota o assegnare automaticamente un arbitro. Il corpo JSON contiene `event` pari a `booking.services.requested`, `id`, `centerId`, `bookingId`, `resourceId`, `date`, `start`, `end`, `zone`, `sport` e `services` con `video` o `referee`. Esclude telefono e nome del prenotante.

Usa un segreto casuale di almeno 32 caratteri, distinto per centro. Il ricevente deve verificare il centro, rifiutare timestamp vecchi e controllare la firma in tempo costante. `X-BGT-Timestamp` riporta i secondi Unix. `X-BGT-Signature` contiene il prefisso `sha256=` e il risultato esadecimale di HMAC-SHA256 sul timestamp seguito da un punto e dal corpo UTF-8 originale. La chiave `Idempotency-Key` coincide con l'identificativo dell'evento. Memorizzala e rispondi con HTTP 2xx anche alle ripetizioni già gestite dello stesso evento. Avvisa il centro della disponibilità con il canale concordato. Eventuali rettifiche successive alla consegna vanno concordate con BGT.

## Verifica delle consegne

Controlla i conteggi restituiti dal processo pianificato e il campo interno `delivery` di ogni notifica. Il campo `providerId` permette di risalire al messaggio accettato da Meta.

- `accepted` indica l'accettazione da parte del fornitore. La ricezione sul telefono richiede una verifica separata.
- `skipped` indica evento scaduto, sostituito o privo di consenso valido.
- `retry` indica un nuovo tentativo pianificato, fino a quattro tentativi totali per errori temporanei gestibili.
- `unknown` richiede un controllo presso il fornitore prima di riprovare per evitare doppioni.
- `failed` richiede la verifica dell'integrazione. La chiamata non riparte automaticamente.

## Avvisi personali

Le azioni `alerts.get`, `alerts.save` e `alerts.read` in `/api/centri` richiedono un account autenticato. Le preferenze e gli identificativi già letti sono salvati in un record separato dal calendario e dal catalogo delle sedi. Il server ricontrolla i ruoli e la visibilità a ogni richiesta. Le partite in zona sono selezionate in base ai comuni scelti e allo sport, senza chiedere la posizione GPS. Le prenotazioni e gli avvisi di gestione coprono fino a sette giorni a partire dall’attivazione. La campanella mantiene anche lo storico del centro.

Il browser controlla gli avvisi in primo piano e al rientro. Le notifiche di sistema sono facoltative e richiedono il consenso sul dispositivo. Non è previsto un servizio push in background a pagina chiusa. I canali esterni restano separati.

## Calendario BGT

Il titolare o il responsabile può importare dal pannello un CSV UTF-8 separato da virgole o punti e virgola, oppure un array JSON con gli stessi campi. Utilizza un codice gara stabile e univoco fra stagioni e campionati del centro. Indica solo le gare da disputare in questa sede.

```csv
id;name;resourceId;date;start;end;sport;total
2027-C5-043;Blu - Verdi;Palazzetto;2027-01-14;19:30;20:30;Calcetto;6000
```

Il campo può essere identificato dal codice o da un nome univoco fra quelli attivi. Il prezzo totale è in centesimi. Lascialo vuoto per usare la tariffa applicabile. Ogni file può contenere fino a 250 gare entro il limite di peso indicato. Se il portale segnala una richiesta troppo grande, suddividi il lotto.

1. Carica i dati nel centro corretto e scegli **Verifica gare**.
2. Controlla orari precedenti e proposti, importi e conflitti.
3. Seleziona le righe valide e conferma. Ripeti il controllo dopo ogni modifica al calendario.

L'aggiornamento riguarda solo gare importate con lo stesso codice e rimaste invariate rispetto all'ultimo import. Una prenotazione manuale, già incassata, annullata o corretta a mano non viene spostata da questa procedura. Le righe omesse dal file restano in calendario. Un conflitto emerso durante la conferma interrompe il lotto senza scritture parziali. L'importazione è manuale e le date usano l'ora di Roma.

## Squadre e disponibilità

Ogni centro conserva il proprio profilo sportivo e la propria bacheca. Gli iscritti scelgono separatamente la visibilità del profilo e gli avvisi di ricerca. I capitani possono convocare i membri, inserire ospiti senza account e aprire una ricerca per un singolo posto. Per gli ospiti conferma il capitano. Il risultato, i gol e l'MVP sono registrati dal capitano di casa dopo la gara. Le statistiche derivano dalle presenze confermate, senza verifica federale.

## Rete e direzione

Nel progetto multicentro configurare la variabile privata `CENTRI_NETWORK_ADMINS` con gli identificativi degli account Supabase della direzione separati da virgole. Il valore vuoto disabilita i poteri di direzione. La voce Direzione è disponibile anche nel piè di pagina per un amministratore di rete che accede al portale di un centro pubblico senza essere nel suo staff. Il registro comune usa l’ID riservato `ca-network` in `ca_venues`, con revisione indipendente. La coda dei centri lo ignora. Il registro delle convenzioni e quello contabile del centro sono separati.

I fornitori accedono con account confermato e aprono **Partner → Proponi un’offerta**. La direzione vede l’email per contattarli. Verifica prima il pagamento esterno della sponsorizzazione e poi registra il riferimento dell’incasso, l’importo e la percentuale concordata. Il sistema calcola la commissione sulla cifra dell’ordine confermato dal responsabile. L’interesse del centro non costituisce un ordine. Eventuali comunicazioni, pagamenti, rinunce oltre i termini e accordi sono gestiti dalla direzione. Pianificare verifiche sulle identità aziendali, limiti di traffico e conservazione dei dati prima dell’apertura al pubblico.

## Vetrina BGT

Il servizio `GET /api/centri/bgt` restituisce `{"items": [...]}`. Ogni scheda contiene gli identificativi pubblici del centro e dell’iniziativa, il titolo, i dettagli, la sede, il tipo, lo sport, il campo se presente, il prezzo in centesimi e gli orari locali. Sono esclusi dati dei partecipanti e documentazione commerciale. I testi vengono pubblicati come inseriti dai centri dopo approvazione, quindi controllare i contenuti. La vetrina ricontrolla disponibilità, testo approvato, scadenza, blocchi campo e capienza. Un cambio di condizioni richiede una nuova proposta.

La sezione [Spazi liberi e allenamenti](https://www.bergamotornei.org/spazi-liberi) è in anteprima per il titolare BGT autenticato. Per gli altri account e gli ospiti compare «Coming soon». Il server verifica il ruolo anche per le richieste di orari e annunci. Le disponibilità pubbliche di Comun Nuovo restano indipendenti dai dati degli altri centri.

Nell’anteprima privata apri **BGT · Spazi liberi** o **Orari reali di Comun Nuovo**. La consultazione mostra i turni pubblici da 60 minuti tra le 09 e le 23 italiane per Palazzetto e Tendone, separati dalle offerte dimostrative. La richiesta invia al calendario pubblico del centro la risorsa, la data e la durata, senza dati dell’account. Il sito del centro rimane il punto di conferma. La schermata aggiorna le fasce ogni minuto e distingue un errore di rete da una giornata senza turni.

Per una sede operativa entra in **Gestione privata** e abilita le proposte a BGT durante la creazione oppure in **Gestione → Portale**. L’agenda è personale e rimane separata da quella del centro di Comun Nuovo. Gli inviti tra account e i link per dividere la quota richiedono la versione multicentro pubblica.

Dal pannello privato usa **Gestione → Rete dei centri → Spazio BGT**. Crea un’offerta, proponila alla direzione e approvala. Per inviarla in revisione scegli **Rivedi su BGT**. Il titolare BGT deve accedere, indicare un contatto pubblico e confermare la pubblicazione. Nel trasferimento il browser verifica l’origine e la finestra. La scheda è una copia editoriale. Scade quando inizia l’attività. Se le condizioni cambiano, usa [Gestisci annunci BGT](https://www.bergamotornei.org/spazi-liberi?manage=1) per ritirarla. Un ritiro nel gestionale da solo non ritira la copia.

Per l’aggiornamento automatico delle proposte del portale multicentro pubblico, configurare `CENTRI_PUBLIC_ORIGIN` su BGT con la sola origine HTTPS del Next.js pubblico. La versione privata non espone il feed. `integrations/bgt/SpaziCentri.jsx` è un esempio per altre installazioni. Il collegamento puntuale alla proposta è `/centri/apri?center=ID&vista=board&iniziativa=ID_INIZIATIVA`.

L’affiliazione apre [Affilia il tuo torneo](https://www.bergamotornei.org/affilia-il-tuo-torneo.html). La compilazione della domanda e la conferma di eventuali condizioni agevolate restano a carico del richiedente e dell’organizzazione.

## Gestiamola

Apri **Gestiamola → Trasferisci a Gestiamola** da una sede gestita come titolare o responsabile. Scegli il mese, controlla il contenuto e apri il collegamento nel browser principale consentendo la nuova scheda. Su Gestiamola occorre accedere con un profilo autorizzato alla contabilità della società. Scegli la società, esamina il riepilogo delle voci nuove ed esistenti, infine conferma. La destinazione registra una sola volta gli identificativi della sede e dei movimenti per la società.

Questo è un trasferimento assistito in una direzione. Le modifiche successive non aggiornano automaticamente le voci importate. Gli annullamenti e i dati importati da CSV sono esclusi. Le descrizioni manuali vanno controllate prima dell’invio. Le sedi dimostrative permettono solo una simulazione. L’area privata operativa parte vuota. Per un eventuale dominio di produzione Next.js autorizzare la sua origine HTTPS esatta in `CAMPI_APERTI_ORIGIN` sul servizio Gestiamola.

## Locandine e social

Il generatore esporta PNG dal browser. Le bozze e le prove sono contrassegnate come anteprime. Prima di generare o condividere la locandina di una fascia pubblicata, il portale ricontrolla data, orario, disponibilità e dati dell’offerta nella sede selezionata. La condivisione nativa richiede un dispositivo e un’app compatibili. Il testo può anche essere copiato a parte. Collegare i profili pubblici Instagram e Facebook da **Gestione → Portale** mostra i link sul portale del centro. Nessuna password viene richiesta.

L’invio assistito è facoltativo e separato dai link ai profili. Per ogni centro pubblico con un servizio social già autorizzato definire `CENTRI_SOCIAL_CHANNELS_JSON` esclusivamente sul server come mappa `{"ID_SEDE":{"url":"https://connector.example.invalid/share","token":"TOKEN_DEL_CONNETTORE"}}`. Il servizio di destinazione deve gestire gli account e i permessi di pubblicazione. Il browser non può scegliere la destinazione. Solo il titolare o un responsabile della sede possono confermare l’invio di una locandina per un’iniziativa pubblicata e futura. Il POST con autenticazione Bearer contiene `centerId`, `itemId`, `revision`, `caption` e `file`, una data URL PNG fino a 3,1 MB prima della codifica. La destinazione deve validare e decodificare l’immagine, gestire `Idempotency-Key` e rispondere con 2xx dopo aver preso in carico il materiale. Controllare il risultato sul canale. Nel prototipo privato questo invio è disattivato.

