# Tap&Play per Android e iPhone

Il progetto genera due app ibride con Capacitor 8.7.2. L’identificatore scelto è `it.tapandplay.app`. La pagina iniziale è [Tap&Play](https://tapandplay.it/gioca). Il dominio deve rispondere in HTTPS prima di usare questa configurazione. Il logo viene letto da `../public/portale/simbolo.svg`.

## Generazione e controlli

Occorrono Node.js 22.12 o successivo e npm. Dalla cartella `mobile-tap` esegui questi comandi.

```sh
npm ci
npm run generate
npm test
```

Per una prova mentre il dominio è in attivazione, imposta temporaneamente `TAP_PREVIEW_URL` sul tuo deployment Vercel accessibile da telefono. La configurazione accetta un solo dominio HTTPS di anteprima, senza query o credenziali.

```sh
export TAP_PREVIEW_URL=https://nome-del-tuo-deployment.vercel.app
npm run generate
npm test
unset TAP_PREVIEW_URL
```

Torna a eseguire `npm run generate` e `npm test` senza variabile prima della distribuzione. Solo la generazione aggiorna l’indirizzo scritto nelle app. Controlla l’URL stampato alla fine.

I sorgenti personalizzati sono `MainActivity.java`, `TapController.swift`, `shell.html`, `settings.mjs` e `generate.mjs`. Il comando rigenera icone, pagina locale, navigazione e file gestiti nelle cartelle Android e iOS. Conserva eventuali personalizzazioni nei sorgenti. I comandi `npm run android` e `npm run ios` aggiornano una singola piattaforma.

## Compilazione di prova

- **Android**. Con JDK 21, Android SDK 36 e `ANDROID_HOME` configurato, apri la cartella `android` in Android Studio oppure esegui `cd android && ./gradlew assembleDebug`. Il pacchetto di test compare in `android/app/build/outputs/apk/debug/`.
- **iPhone**. Su macOS con Xcode 26 apri `ios/App/App.xcodeproj`, attendi la risoluzione dei pacchetti Swift e scegli un simulatore. Per il dispositivo fisico configura il team di firma. Per compilare il simulatore da terminale, esegui il comando seguente dalla cartella `mobile-tap`.

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Debug -destination 'generic/platform=iOS Simulator' \
  CODE_SIGNING_ALLOWED=NO build
```

## Verifica su telefono

1. Apri il portale, entra in un centro di prova e controlla che la sessione rimanga attiva dopo la riapertura.
2. Verifica una prenotazione e la disdetta usando solo dati di prova. Apri un link esterno e torna nell’app.
3. Su Android prova Indietro da un modulo aperto, poi da una seconda pagina. Su iPhone prova lo scorrimento laterale.
4. Avvia senza rete e riprova dopo la riconnessione. La pagina locale permette di riprovare l’accesso. Le prenotazioni richiedono rete e un’azione esplicita.

I test automatici verificano configurazione, destinazione, pagina di riprova, sorgenti generati e icone. Occorre ancora compilare e provare entrambe le app sui dispositivi. Le firme di distribuzione, le notifiche push native e la pubblicazione sugli store restano da configurare.
