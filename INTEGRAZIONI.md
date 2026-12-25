# Notifiche e calendario gare

La prova usa dati fittizi. Gli invii verso Meta e BGT restano disattivati nei centri dimostrativi. Un centro reale riceve le notifiche interne anche senza canali esterni.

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

`integrations/bgt/SpaziCentri.jsx` è un componente autonomo predisposto per il portale BGT. In una versione di collaudo del portale, importarlo e montare `<SpaziCentri origin={originePubblicaCampiAperti} />` sotto i collegamenti della home sportiva o in una pagina collegata da `homeShortcuts`. In assenza di origine resta nascosto. Usare l’origine HTTPS del modulo Next configurato con archivio di collaudo, senza includere la pagina né un percorso. La versione privata con accesso ChatGPT non espone questo feed a terzi. L’endpoint ammette la lettura da browser dei domini bergamotornei.org e www.bergamotornei.org. Aprire l’iniziativa direttamente con `/centri/apri?center=ID&vista=board&iniziativa=ID_INIZIATIVA`. Il componente non è stato installato nell’app in uso.

L’affiliazione apre [Affilia il tuo torneo](https://www.bergamotornei.org/affilia-il-tuo-torneo.html). La compilazione della domanda e la conferma di eventuali condizioni agevolate restano a carico del richiedente e dell’organizzazione.

## Locandine e social

Il generatore esporta PNG dal browser. La condivisione nativa richiede un dispositivo e un’app compatibili. Il testo può anche essere copiato a parte. Collegare i profili pubblici Instagram e Facebook da **Gestione → Portale** mostra i link sul portale del centro. Nessuna password viene richiesta.

L’invio assistito è facoltativo e separato dai link ai profili. Per ogni centro pubblico con un servizio social già autorizzato definire `CENTRI_SOCIAL_CHANNELS_JSON` esclusivamente sul server come mappa `{"ID_SEDE":{"url":"https://connector.example.invalid/share","token":"TOKEN_DEL_CONNETTORE"}}`. Il servizio di destinazione deve gestire gli account e i permessi di pubblicazione. Il browser non può scegliere la destinazione. Solo il titolare o un responsabile della sede possono confermare l’invio di una locandina per un’iniziativa pubblicata e futura. Il POST con autenticazione Bearer contiene `centerId`, `itemId`, `revision`, `caption` e `file`, una data URL PNG fino a 3,1 MB prima della codifica. La destinazione deve validare e decodificare l’immagine, gestire `Idempotency-Key` e rispondere con 2xx dopo aver preso in carico il materiale. Controllare il risultato sul canale. Nel prototipo privato questo invio è disattivato.

