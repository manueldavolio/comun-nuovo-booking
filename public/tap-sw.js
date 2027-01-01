// Nessuna copia locale di calendari, richieste, pagine personali o credenziali.
const offline=`<!doctype html>
<html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#07142d"><title>Tap&amp;Play · Sei offline</title>
<style>
body{padding:0 24px;margin:0;min-height:100vh;min-height:100dvh;background:#07142d;color:white;font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center}
main{width:min(100%,385px)}strong{color:#cbfb46;font-size:20px;letter-spacing:-.04em}
h1{font-size:clamp(28px,6vw,36px);line-height:1.13;letter-spacing:-.045em}
p{color:#dde7ff;margin:0 0 24px}a{display:inline-block;background:#cbfb46;color:#07142d;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:12px}
a:focus-visible{outline:2px solid #fff;outline-offset:3px}
</style></head>
<body><main><strong>Tap&amp;Play</strong><h1>Connessione assente</h1>
<p>Riconnettiti per vedere gli orari aggiornati. Se hai appena inviato una richiesta, controlla le tue prenotazioni prima di riprovare.</p>
<a href="">Ricarica la pagina</a></main></body></html>`;

self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET"||request.mode!=="navigate")return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!["/","/gioca"].includes(url.pathname))return;
  event.respondWith(fetch(request,{cache:"no-store"}).catch(()=>new Response(offline,{
    status:503,
    headers:{
      "Content-Type":"text/html; charset=utf-8",
      "Cache-Control":"no-store",
      "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'",
      "Referrer-Policy":"no-referrer"
    }
  })));
});

self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("push",event=>event.waitUntil((async()=>{
  let item;
  try{item=event.data.json()}catch{return}
  if(!/^tp-[0-9a-f]{24}$/.test(item?.tag)||item.kind!=="test"&&!/^(?:comun-nuovo|tp-venue-[a-f0-9-]{36})$/i.test(item.center))return;
  // A queued message for an old subscription must not surface after logout or a change of account.
  const sub=await self.registration.pushManager.getSubscription();
  if(!sub)return;
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(sub.endpoint));
  if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("")!==item.device)return;
  const club=item.kind==="games"&&["club","club-studio"].includes(item.view);
  const entrance=item.kind==="personal"&&item.view==="entrance";
  const inbox=!entrance&&(item.kind==="staff"||item.kind==="personal");
  const reasons={new:"Nuova prenotazione",update:"Prenotazione aggiornata",confirmation:"Prenotazione confermata",
    cancel:"Prenotazione annullata",move:"Prenotazione spostata",restore:"Prenotazione ripristinata",
    reminder:"Promemoria prenotazione",offer:"Si è liberato un campo",food:"Aggiornamento ordine",
    series:"Aggiornamento abbonamento",studio:"Novità in bacheca",game:"Aggiornamento partita",bgt:"Servizi richiesti"};
  const subject=Object.hasOwn(reasons,item.reason)?reasons[item.reason]:item.kind==="staff"?"Avviso del centro":"Avviso personale";
  const body=inbox?(Number.isSafeInteger(item.count)&&item.count>1?item.count+" avvisi · Apri il centro notifiche.":subject+" · Tocca per i dettagli."):entrance?"Trovi gli orari di accesso nella tua prenotazione":club?(item.view==="club"?"Apri Stasera per vedere le novità del Club.":"Ci sono offerte last minute nel Club."):item.kind==="security"?"Apri la sezione Sicurezza di Tap&Play.":item.kind==="test"?"Gli avvisi su questo dispositivo funzionano.":item.kind==="games"?"Ci sono partite aperte nella tua zona.":
    item.kind==="staff"?"Hai un aggiornamento dal centro sportivo.":"Hai un nuovo avviso su Tap&Play.";
  const view=entrance||club?item.view:["mine","admin","games","board"].includes(item.view)?item.view:"mine";
  await self.registration.showNotification("Tap&Play",{body,tag:item.tag,icon:"/gioca/icon-192.png",
    data:{view,center:item.center,security:item.kind==="security",inbox,tag:item.tag}});
})()));
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  const {center,view}=event.notification.data||{};
  const url=new URL("/area",self.location.origin);
  if(event.notification.data?.security===true){event.waitUntil(self.clients.openWindow(new URL("/area?vista=centri&sicurezza=1",self.location.origin).href));return;}
  // Anche una notifica del gestore già consegnata dal worker precedente.
  if(event.notification.data?.inbox===true||view==="admin"){
    url.searchParams.set("vista",view==="admin"?"centri":"mine");
    url.searchParams.set("pannello","avvisi");
    const tag=event.notification.data?.tag||event.notification.tag;
    if(/^tp-[a-f0-9]{24}$/.test(tag))url.hash=tag;
    event.waitUntil(self.clients.openWindow(url.href));
    return;
  }
  if(view==="club"||view==="club-studio"){
    url.searchParams.set("vista","club");
    url.searchParams.set("pannello",view==="club"?"stasera":"studio");
    event.waitUntil(self.clients.openWindow(url.href));
    return;
  }
  if(view==="entrance")url.searchParams.set("vista","servizi");
  else if(["mine","admin","games","board"].includes(view))url.searchParams.set("vista",view);
  if(/^(?:comun-nuovo|tp-venue-[a-f0-9-]{36})$/i.test(center))url.searchParams.set("center",center);
  if(view==="entrance")url.searchParams.set("pannello","checkin");
  event.waitUntil(self.clients.openWindow(url.href));
});
