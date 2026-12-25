// Il calendario richiede informazioni aggiornate. Nessuna cache applicativa e nessuna coda di invio offline.
const offlineDocument = `<!doctype html>
<html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0962ea">
<title>Campi Aperti · Connessione assente</title>
<style>
:root{color-scheme:light dark;font:17px/1.5 system-ui,sans-serif;color:#102144;background:#f5f8fc}
body{display:grid;min-height:100vh;min-height:100dvh;place-items:center;margin:0}
main{width:min(80vw,400px);padding:24px}
strong{color:#0962ea}h1{font-size:clamp(28px,6vw,36px);line-height:1.12;letter-spacing:-.04em}
a{display:inline-block;background:#0962ea;color:white;border-radius:14px;padding:12px 24px;text-decoration:none;font-weight:700}
@media(prefers-color-scheme:dark){:root{background:#101a2d;color:#eef6ff}strong{color:#72bbff}}
</style></head>
<body><main><strong>Campi Aperti</strong><h1>Connessione assente</h1>
<p>Riconnettiti per vedere le disponibilità aggiornate. Se stavi prenotando, controlla prima la sezione Prenotazioni.</p>
<a href="">Riprova</a></main></body></html>`;

self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  const entry = scope.pathname === "/" ? "/" : scope.pathname + "apri";
  if (url.origin !== scope.origin || url.pathname !== entry) return;
  event.respondWith(fetch(request, {cache:"no-store"}).catch(() => new Response(offlineDocument, {
    status:503,
    headers:{
      "Content-Type":"text/html; charset=utf-8",
      "Cache-Control":"no-store",
      "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'",
      "Referrer-Policy":"no-referrer"
    }
  })));
});
