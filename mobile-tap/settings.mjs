export const id="it.tapandplay.app";
export const navy="#101d32";

export function destination(value){
  if(value===undefined||value==="")return new URL("https://tapandplay.it/gioca");
  if(!/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app(?:\/gioca)?\/?$/.test(value)){
    throw new Error("Per l’anteprima usa il solo indirizzo HTTPS del tuo deployment Vercel, senza chiavi, parametri o porte.");
  }
  return new URL("/gioca",value);
}

// La WebView parte da una risorsa locale. Il dominio remoto non entra nella
// lista delle origini abilitate a richiamare funzioni native di Capacitor.
export function config(){
  return {
    appId:id,appName:"Tap and Play",webDir:"www",backgroundColor:navy,
    loggingBehavior:"none",server:{errorPath:"offline.html",cleartext:false},
    android:{allowMixedContent:false,webContentsDebuggingEnabled:false},
    ios:{contentInset:"automatic",webContentsDebuggingEnabled:false}
  };
}
