/** Solo server. Ogni centro ha credenziali esplicite: nessuna chiave di default. */
import {bookAction,publicField} from "./book.mjs";

function requirePayment(value, message) {
  if (!value) throw new Error(message);
}

function getKeys(c, env) {
  let keys;
  try {
    const map = JSON.parse(env.CENTRI_STRIPE_KEYS || "{}");
    if (Object.hasOwn(map,c.id)) keys = map[c.id];
  } catch { /* Non includere dettagli delle credenziali negli errori. */ }
  requirePayment(keys?.secret && keys?.webhook, "Pagamenti online non configurati per questo centro");
  return keys;
}

async function client(c,env,StripeClass) {
  const keys = getKeys(c,env);
  const Stripe = StripeClass || (await import("stripe")).default;
  return {stripe:new Stripe(keys.secret,{maxNetworkRetries:1, timeout:8000}), webhook:keys.webhook};
}

function bill(c,u,a) {
  const b = c.bookings.find(item => item.status === "confirmed" &&
    (a.id ? item.id === a.id : a.code && item.shares?.some(s => s.id === a.code)));
  const staff = ["owner","manager","staff"].includes(u?.role);
  const mine = u?.id && b && (b.userId === u.id || staff);
  const s = a.code ? b?.shares?.find(s => s.id === a.code) : b?.shares?.find(s => s.index === a.part);
  requirePayment(u?.id && b && (staff || publicField(c,b.resourceId)) && (mine || (a.code && s)) &&
    (!a.code || s) && (a.part == null || a.part === s?.index), "Prenotazione o quota non disponibile");
  const amount = s ? s.amount - s.paid : b.total - b.paid;
  requirePayment(Number.isSafeInteger(amount) && amount >= 50, "Quota saldata o inferiore a 0,50 €");
  return {b,part:s?.index ?? null,amount};
}

function landing(env,c,paid) {
  let url;
  try { url = new URL("/centri", env.CENTRI_ORIGIN); } catch { /* origine gestita dal server */ }
  requirePayment(url?.protocol === "https:" && !url.username && !url.password, "Indirizzo pubblico del centro non configurato");
  url.searchParams.set("center",c.id);
  url.searchParams.set("paid",paid ? "1" : "0");
  return url.toString();
}

function redirect(session) {
  requirePayment(session?.id && session.status === "open" && session.url?.startsWith("https://"),
    "Pagamento in verifica, aggiorna le prenotazioni");
  return {id:session.id,url:session.url};
}

async function stripeRequest(send) {
  try { return await send(); }
  catch { throw new Error("Impossibile contattare Stripe, riprova fra poco"); }
}

// Il chiamante restituisce l'URL solo dopo avere salvato c con controllo di versione.
export async function startCheckout(c,u,a,ctx,env=process.env,StripeClass) {
  const {b,part,amount} = bill(c,u,a);
  const {stripe} = await client(c,env,StripeClass);
  const sessions = stripe.checkout.sessions;
  const checkouts = c.checkouts ??= [];
  const previous = checkouts.filter(x => x.bookingId === b.id && x.status === "open" &&
    (x.part == null || part == null || x.part === part));
  for (const x of previous) {
    const same = x.userId === u.id && x.part === part && x.amount === amount;
    if (!same && x.expiresAt > ctx.now) throw new Error("Pagamento online già in corso");
    const session = await stripeRequest(() => sessions.retrieve(x.id));
    if (session.status === "expired" && session.payment_status === "unpaid") x.status = "expired";
    else {
      requirePayment(same, "Pagamento in corso o in verifica");
      return redirect(session);
    }
  }
  const metadata = {center:c.id,booking:b.id,part:part == null ? "all" : String(part)};
  const sequence = checkouts.filter(x=>x.bookingId===b.id && x.part===part).length;
  const expires = (Math.floor(Date.parse(ctx.now) / 300_000) + 8) * 300;
  const session = await stripeRequest(() => sessions.create({
    mode:"payment", payment_method_types:["card"], locale:"it", expires_at:expires,
    success_url:landing(env,c,true),cancel_url:landing(env,c,false),
    adaptive_pricing:{enabled:false}, metadata,
    line_items:[{quantity:1,price_data:{currency:"eur",unit_amount:amount,
      product_data:{name:[c.name,b.date,b.start,part ? "Quota " + part : "Saldo"].join(" · ")}}}]
  },{
    idempotencyKey:["centri",c.id,b.id,metadata.part,amount,sequence,expires].join(":")
  }));
  const result = redirect(session);
  checkouts.push({id:session.id,bookingId:b.id,userId:u.id,amount,part,status:"open",
    createdAt:ctx.now,expiresAt:new Date(session.expires_at * 1000).toISOString()});
  return result;
}

export async function receiveCheckout(c,rawBody,signature,ctx,env=process.env,StripeClass) {
  const {stripe,webhook} = await client(c,env,StripeClass);
  let event;
  try { event = stripe.webhooks.constructEvent(rawBody, signature, webhook); }
  catch { throw new Error("Firma Stripe non valida"); }
  if (!["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.expired"].includes(event.type)) {
    return {ignored:true};
  }
  const object = event.data.object;
  const x = c.checkouts?.find(x => x.id === object.id);
  if (!x || object.metadata?.center !== c.id) return {ignored:true};
  if (x.status === "paid") return {id:x.id,paid:true,duplicate:true};
  const session = await stripeRequest(() => stripe.checkout.sessions.retrieve(x.id,{expand:["line_items"]}));
  requirePayment(session.id === x.id && session.mode === "payment" &&
    session.metadata?.center === c.id && session.metadata.booking === x.bookingId &&
    session.metadata.part === (x.part == null ? "all" : String(x.part)) && session.currency === "eur" &&
    session.amount_total === x.amount, "Sessione Stripe non corrispondente");
  if (session.status === "expired" && session.payment_status === "unpaid") {
    x.status="expired";
    return {id:x.id,paid:false,expired:true};
  }
  if (session.payment_status !== "paid" || session.status !== "complete") return {id:x.id,paid:false};
  const items = session.line_items;
  requirePayment(items && !items.has_more && items.data.length === 1 && items.data[0].quantity === 1 &&
    items.data[0].amount_total === x.amount, "Importo della sessione Stripe non corrispondente");
  const result = bookAction(c,{id:"stripe",name:"Stripe",role:"system"},
    {type:"pay",id:x.bookingId,method:"online",amount:x.amount,part:x.part,ref:x.id},ctx);
  x.status = "paid";
  x.paidAt = ctx.now;
  (c.receipts ??= []).push({id:event.id,sessionId:x.id,paymentId:result.id,at:ctx.now});
  return {id:x.id,paid:true};
}
