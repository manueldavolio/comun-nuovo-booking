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
