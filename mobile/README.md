# Tap&Play per iOS e Android

La ricerca usa il catalogo pubblico di tapandplay.it. La prima richiesta recupera la data proposta dal portale. Poi l’utente sceglie giorno, durata di 60 o 90 minuti, sport e ora indicativa. Le disponibilità si aggiornano anche al ritorno dal browser.

Il pulsante di prenotazione apre il portale con selezione precompilata. Il portale verifica di nuovo orari e importo e chiede conferma. La condivisione invia il link solo dopo una scelta nel menu di sistema. Profilo, prenotazioni, notifiche e assistenza si aprono nel browser. L’app non gestisce password, addebiti o notifiche push native.

Sul dispositivo restano gli identificativi dei centri preferiti. Si possono togliere premendo la stella. La lista è locale e condivisa fra gli utenti dello stesso dispositivo. Gli orari e i nomi mostrati provengono sempre dalla risposta pubblica corrente.

## Sviluppo locale

Dentro la cartella mobile, con Node 22 o 24 e npm, eseguire questi comandi.

```sh
npm ci
npm test
npm start
```

Per verificare le esportazioni JavaScript di Expo SDK 54 usare `npm run bundle:ios` e `npm run bundle:android`. Le cartelle prodotte in dist contengono il codice della piattaforma. Per l’installazione su telefono serve una build nativa.

## Build native

Il file eas.json separa le build interne dalle build di distribuzione. Il profilo preview prepara un APK per Android e un’app per simulatore iOS. Il profilo production prepara il formato app bundle per Google Play e la build iOS per dispositivo.

Per esempio, una volta configurato il progetto nel proprio account Expo, usare il profilo di anteprima desiderato.

```sh
eas build --profile preview --platform android
eas build --profile preview --platform ios
```

Prima di una distribuzione verificare la disponibilità dell’identificativo proposto it.tapandplay.app, la firma e le immagini definitive. La configurazione usa l’icona del portale se disponibile nella copia completa del progetto. Preparare l’icona ad alta risoluzione e controllare il risultato su entrambi i sistemi.

Prima del rilascio provare su dispositivo l’apertura dal link condiviso, il rientro dopo il login, gli orari appena occupati, il cambio di giorno, il ripristino dei preferiti e gli errori di rete. La pubblicazione sugli store rimane separata dalla build.
