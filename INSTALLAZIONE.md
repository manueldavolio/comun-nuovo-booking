# Campi Aperti sul telefono

Per usare la versione web installabile, apri il collegamento HTTPS del centro da una pagina completa del browser. Se sei in una chat o in un riquadro di anteprima, aprilo prima in Safari o Chrome. Usa un collegamento normale del portale ed evita i link personali ricevuti per pagare una quota.

## iPhone

1. Apri il portale in Safari.
2. Tocca **Condividi**. Con alcuni layout devi prima aprire **Altro**.
3. Scegli **Aggiungi alla schermata Home**. Se manca, cercalo in **Modifica azioni**.
4. Attiva **Apri come app web**, se disponibile, e tocca **Aggiungi**.
5. Apri **Campi Aperti** dalla schermata Home e accedi con il tuo account se richiesto.

[Guida Apple per iPhone](https://support.apple.com/it-it/guide/iphone/iphea86e5236/ios)

## Android

1. Apri il portale in Chrome.
2. Tocca i tre puntini accanto alla barra degli indirizzi.
3. Scegli **Installa e crea scorciatoia**, quindi **Installa**, oppure usa la voce di installazione proposta dal browser.
4. Conferma e apri **Campi Aperti** dalla schermata Home.

Se il browser offre solo una scorciatoia, questa può aprirsi come normale pagina web. Puoi comunque usare il portale da Chrome.

[Guida Chrome per Android](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=it)

## Uso al centro

Con un unico account puoi scegliere tra i centri che ti hanno dato accesso. Controlla il nome del centro prima di modificare prenotazioni o registrare incassi. Su un dispositivo condiviso, esci dall'account alla fine del turno.

La disponibilità dei campi, le modifiche e i pagamenti richiedono la connessione. In assenza di rete l'app già installata può mostrare una pagina di avviso. Il servizio di installazione non memorizza i calendari né ripete operazioni offline. Se la connessione cade durante il pagamento, verifica l'esito prima di riprovare.

## Verifiche per chi pubblica la versione web

- Su Next.js usa la pagina di avvio `/centri/apri` e il manifest `/centri/app.webmanifest`. Il file `/centri/sw.js` opera sotto `/centri/`. Mantieni l'indirizzo di avvio entro questo percorso, evitando un redirect verso `/centri` senza barra finale.
- Su un dominio dedicato che apre il portale alla radice, imposta `id`, `start_url` e `scope` del manifest a `/`. Servi il worker da `/sw.js` con ambito `/`. Mantieni le icone nella cartella del manifest.
- Configura l'icona Apple da 180 px, il colore del tema e il collegamento al manifest. Servi il manifest in JSON e il worker come JavaScript via HTTPS. Verifica gli URL dopo la pubblicazione, anche quando il portale richiede accesso.
- Prova l'installazione su dispositivi reali. Verifica il riavvio dall'icona, l'accesso, il cambio di centro, la riconnessione e un eventuale rientro dalla pagina di pagamento.

## Distribuzione tramite gli store

Questa versione è un'app web installabile. Per la distribuzione nativa su App Store o Google Play restano da realizzare i pacchetti per le due piattaforme, configurarli negli account sviluppatore, firmarli, testarli sui dispositivi e sottoporli a revisione. Gli avvisi interni e le conferme WhatsApp sono distinti dalle notifiche push del sistema operativo.
