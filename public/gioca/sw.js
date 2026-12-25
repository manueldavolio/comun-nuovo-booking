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
  if(url.origin!==self.location.origin||!url.pathname.startsWith("/gioca/"))return;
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

function notificationTarget(value){
  const area=new URL("/gioca/area",self.location.origin);
  if(typeof value!=="string"||value.length>512)return area.href;
  let input;
  try{input=new URL(value,self.location.origin)}catch{return area.href}
  if(input.origin!==area.origin||input.pathname!==area.pathname||input.username||input.password)return area.href;
  // Ricostruzione esplicita, senza URL di ritorno, codici, token o frammenti.
  for(const key of ["center","vista"]){
    const param=input.searchParams.get(key);
    if(param&&/^[a-z0-9_-]{1,100}$/i.test(param))area.searchParams.set(key,param);
  }
  return area.href;
}

self.addEventListener("push",event=>{
  let payload;
  try{payload=event.data?.json()}catch{}
  const body=typeof payload?.body==="string"?payload.body.trim().slice(0,240):"";
  const tag=typeof payload?.tag==="string"?payload.tag.trim().slice(0,90):"";
  event.waitUntil(self.registration.showNotification("Tap&Play",{
    body:body||"Hai un nuovo avviso. Apri Tap&Play per leggerlo.",
    icon:"/gioca/icon-192.png",
    ...(tag?{tag}:{}),
    data:{url:notificationTarget(payload?.url)}
  }));
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  const url=notificationTarget(event.notification.data?.url);
  event.waitUntil((async()=>{
    const tabs=await self.clients.matchAll({type:"window"});
    const existing=tabs.find(tab=>tab.url===url);
    if(existing)return existing.focus();
    return self.clients.openWindow(url);
  })());
});
