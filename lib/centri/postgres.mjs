/** Adattatore server-only. Non collegare mai il client privilegiato al browser. */
import {createHash,timingSafeEqual} from "node:crypto";
import {reply, platform} from "./api.mjs";
import {context} from "./hub.mjs";
import {bookAction} from "./book.mjs";
import {receiveCheckout, startCheckout} from "./stripe.mjs";
import {deliver,canMessage} from "./outbox.mjs";

const validId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
function validated(response) {
  if (response.error) throw new Error("Archivio centri non disponibile");
  return response.data;
}

export function postgresStore(client,portal=false) {
  const table = () => client.from("ca_venues");
  async function fetchPages(columns) {
    const rows=[];
    let cursor=null;
    for (;;) {
      let q=table().select(columns,portal?{count:"exact"}:undefined).order("id",{ascending:true}).limit(100);
      if (cursor) q=q.gt("id",cursor);
      const result=await q, page=validated(result);
      if (!page.length) return rows;
      rows.push(...page);
      const last=page[page.length-1].id;
      if (!last || cursor===last) throw new Error("Pagina non valida");
      // Il conteggio riguarda solo le righe dopo il cursore. Una pagina corta
      // da sola non esclude altri ruoli oltre il limite imposto dal server.
      if (portal && Number.isSafeInteger(result.count) && result.count===page.length) return rows;
      cursor=last;
    }
  }
  return {
    ...(portal?{accessEntries:()=>fetchPages("id,market:data->market,demo:data->demo,readOnly:data->readOnly,members:data->members,operators:data->operators")} : {}),
    async all() {
      // La ricerca globale esclude rubriche, transazioni e prenotazioni.
      return fetchPages("id,name:data->>name,city:data->>city,address:data->>address,logo:data->>logo,color:data->>color,listed:data->listed,members:data->members,resources:data->resources,invites:data->invites"+(portal?",application:data->application,market:data->market,demo:data->demo,readOnly:data->readOnly,operators:data->operators":""));
    },
    async ids() { return (await fetchPages("id")).map(r=>r.id); },
    async has(id) { return validId(id) && !!validated(await table().select("id").eq("id",id).maybeSingle()); },
    async init(centers) {
      if (!centers.every(c=>validId(c.id))) throw new Error("Identificativo centro non valido");
      validated(await table().insert(centers.map(c=>({id:c.id,data:c,revision:1}))));
    },
    async load(id) {
      if(!validId(id)) return null;
      const row=validated(await table().select("id,revision,data").eq("id",id).maybeSingle());
      if(row && (row.data?.id!==id || row.id!==id)) throw new Error("Centro incoerente");
      return row;
    },
    async saveGuarded(c,expected) {
      if(!portal||!validId(c.id))return false;
      return validated(await client.rpc("tp_save_guarded",{p_demo:false,p_item:c,p_expected:expected}))===true;
    },
    async savePair(a,ra,b,rb) {
      if(!portal||!validId(a.id)||!validId(b.id)||a.id===b.id)return false;
      return validated(await client.rpc("tp_save_pair",{p_demo:false,p_first:a,p_first_revision:ra,p_second:b,p_second_revision:rb}))===true;
    },
    async save(c,revision) {
      if(!validId(c.id)||!Number.isSafeInteger(revision)||revision<1) throw new Error("Revisione non valida");
      // Un unico UPDATE con entrambi i predicati impedisce di scrivere su uno stato obsoleto.
      const rows=validated(await table().update({data:c,revision:revision+1})
        .eq("id",c.id).eq("revision",revision).select("revision"));
      return rows.length===1 && rows[0].revision===revision+1;
    }
  };
}

function enabled(env) {
  return !!env.CENTRI_SUPABASE_SERVICE_ROLE_KEY && /^https:\/\/[^/]+\/?$/.test(env.CENTRI_SUPABASE_URL||"");
}
async function connect(env,inject) {
  const factory=inject || (await import("@supabase/supabase-js")).createClient;
  return factory(env.CENTRI_SUPABASE_URL,env.CENTRI_SUPABASE_SERVICE_ROLE_KEY,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store"})}
  });
}
function unavailable() {
  return reply({error:"Piattaforma multicentro non configurata",unconfigured:true},503);
}
function serviceError() {
  return reply({error:"Servizio momentaneamente indisponibile"},503);
}
function mapping(raw,id) {
  try {
    const map=JSON.parse(raw||"{}");
    return Object.hasOwn(map,id)?map[id]:null;
  } catch { return null; }
}

export async function centersEndpoint(request,importer,{env=process.env,inject,StripeClass,fetcher=fetch}={}) {
  if (!enabled(env)) return unavailable();
  try {
    const client=await connect(env,inject);
    let auth=null;
    const header=request.headers.get("authorization");
    if (header!==null) {
      const token=/^Bearer ([^\s]+)$/i.exec(header)?.[1];
      if (!token || token.length>12000) return reply({login:true,error:"Accesso non valido"},401);
      const {data,error}=await client.auth.getUser(token);
      const user=data?.user;
      if(error||!user?.id||!user?.email||!user.email_confirmed_at||user.is_anonymous) {
        return reply({login:true,error:"Accedi con un indirizzo email confermato"},401);
      }
      const name=user.user_metadata?.name;
      // Il ruolo viene ricavato da c.members per ogni centro. Il nome è solo per presentazione.
      auth={id:user.id,email:user.email.toLowerCase(),name:(
        typeof name==="string"&&name.trim() ? name.trim() : user.email.split("@")[0]
      ).slice(0,70)};
    }
    function channel(id){
      const cfg=mapping(env.CENTRI_SOCIAL_CHANNELS_JSON,id);
      if(!cfg?.token||!cfg?.url)return null;
      const url=new URL(cfg.url);
      return url.protocol==="https:"&&!url.username&&!url.password?cfg:null;
    }
    return await platform(request,postgresStore(client),auth,{
      hasSocial:id=>!!channel(id),
      sendSocial:async(centerId,itemId,file,caption,revision)=>{
        const cfg=channel(centerId);
        const body=JSON.stringify({centerId,itemId,revision,caption,file});
        const resp=await fetcher(cfg.url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(12000),
          headers:{"Content-Type":"application/json","Authorization":"Bearer "+cfg.token,
            "Idempotency-Key":createHash("sha256").update(body).digest("hex")},body});
        if(!resp.ok)throw new Error("Connettore non disponibile");
      },
      importer,
      networkAdmins:(env.CENTRI_NETWORK_ADMINS||"").split(",").map(s=>s.trim()).filter(Boolean),
      checkout:(c,u,a,ctx)=>startCheckout(c,u,a,ctx,env,StripeClass),
      canPay:id=>{
        const cfg=mapping(env.CENTRI_STRIPE_KEYS,id);
        return !!(cfg?.secret && cfg.webhook && env.CENTRI_ORIGIN?.startsWith("https://"));
      },
      canMessage:id=>["confirmation","reminder","offer"].some(kind=>canMessage(id,env,{kind,phone:true}))
    });
  } catch { return serviceError(); }
}

export async function stripeEndpoint(request,{env=process.env,inject,StripeClass}={}) {
  if (!enabled(env)) return unavailable();
  const id=new URL(request.url).searchParams.get("center");
  const sig=request.headers.get("stripe-signature");
  if (!sig || !validId(id) || !mapping(env.CENTRI_STRIPE_KEYS,id)?.webhook) return reply({error:"Evento non ammesso"},400);
  const raw=await request.text();
  if (raw.length>1000000) return reply({error:"Evento troppo grande"},413);
  try {
    const store=postgresStore(await connect(env,inject));
    for (let i=0;i<3;i++) {
      const rec=await store.load(id);
      if(!rec || rec.data.market || rec.data.demo) return reply({error:"Centro non disponibile"},404);
      const c=rec.data, ctx=context();
      const result=await receiveCheckout(c,raw,sig,ctx,env,StripeClass);
      if (result.duplicate || result.ignored || (!result.paid && !result.expired)) return reply({ok:true});
      if(result.paid) c.audit.unshift({id:ctx.id(),actor:"Stripe",action:"Pagamento online",at:ctx.now,
        detail:c.checkouts.find(x=>x.id===result.id)?.bookingId||""});
      if(await store.save(c,rec.revision)) return reply({ok:true});
    }
    return serviceError();
  } catch (e) {
    if (e.message==="Firma Stripe non valida") return reply({error:e.message},400);
    return serviceError();
  }
}

function authorizedCron(request,env) {
  const secret=env.CENTRI_CRON_SECRET;
  const header=request.headers.get("authorization");
  if(!secret || !header) return false;
  const provided=Buffer.from(header), expected=Buffer.from("Bearer "+secret);
  return provided.length===expected.length && timingSafeEqual(provided,expected);
}

function releaseStale(n,ctx) {
  if(n.dispatch && Date.parse(n.dispatch.at)+15*60000<Date.parse(ctx.now)) {
    // Un invio con esito ignoto non si ritenta in automatico.
    delete n.dispatch;
    n.delivery="unknown";
  }
}
function pending(n,id,env,ctx) {
  if (n.dispatch || n.at>ctx.now || (n.delivery && n.delivery!=="retry") || n.retryAt>ctx.now) return false;
  return canMessage(id,env,n);
}

// Prima prenota gli eventi in archivio. In caso di conflitto nessun invio viene eseguito.
// Dopo l'invio riporta solo l'esito sui relativi eventi, senza sovrascrivere cambi del calendario.
export async function processCenter(store,id,ctx,{env=process.env,fetcher,limit=4}={}) {
  const rec=await store.load(id);
  if (!rec || rec.data.market || rec.data.demo) return {};
  const c=rec.data, before=JSON.stringify(c);
  const result=bookAction(c,{role:"system"},{type:"tick"},ctx);
  for (const n of c.notifications) releaseStale(n,ctx);
  const selected=c.notifications.filter(n=>pending(n,id,env,ctx)).slice(0,limit);
  const lock=ctx.id();
  for (const n of selected) n.dispatch={id:lock,at:ctx.now};
  if (JSON.stringify(c)===before) return {};
  if (!await store.save(c,rec.revision)) return {conflict:1};
  if (!selected.length) return {scheduled:result.count};
  const stats=await deliver(c,ctx,{ids:selected.map(n=>n.id),env,fetcher,limit});
  for (let i=0;i<4;i++) {
    const current=await store.load(id);
    if(!current) throw new Error("Centro non disponibile");
    for (const n of selected) {
      const row=current.data.notifications.find(x=>x.id===n.id && x.dispatch?.id===lock);
      if(!row) continue;
      for(const field of ["delivery","retryAt","attemptedAt","attempts","providerStatus","providerId"]) {
        if(field in n) row[field]=n[field];
        else delete row[field];
      }
      delete row.dispatch;
    }
    if (await store.save(current.data,current.revision)) return {...stats,scheduled:result.count};
  }
  throw new Error("Consegne da verificare");
}

export async function cronEndpoint(request,{env=process.env,inject,fetcher}={}) {
  if (!enabled(env)) return unavailable();
  if (!authorizedCron(request,env)) return reply({error:"Non autorizzato"},401);
  try {
    const store=postgresStore(await connect(env,inject));
    const ids=await store.ids();
    const counts={centers:ids.length,errors:0};
    for (const id of ids) {
      try {
        const stats=await processCenter(store,id,context(),{env,fetcher});
        for (const [k,v] of Object.entries(stats)) counts[k]=(counts[k]||0)+v;
      } catch { counts.errors++; }
    }
    return reply(counts,counts.errors?503:200);
  } catch { return serviceError(); }
}
