import Stripe from "stripe";

// Preview builds can import the routes without live credentials. Block all
// operations locally when Stripe isn't configured, before any network call.
const key = process.env.STRIPE_SECRET_KEY;
export const stripe: Stripe = key
  ? new Stripe(key)
  : new Proxy({} as Stripe, {
      get() { throw new Error("Pagamenti non configurati in questo ambiente."); }
    });
