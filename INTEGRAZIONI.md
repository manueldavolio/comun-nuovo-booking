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
