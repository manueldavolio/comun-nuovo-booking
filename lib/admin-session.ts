// Used by both Next middleware (Edge) and server routes. No Node imports here.
const encoder = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const adminSessionSeconds = 4 * 3600;

async function signingKey() {
  const secret = process.env.TAP_SECURITY_SECRET;
  if (!secret || secret.length < 32) throw new Error("Accesso non disponibile");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name:"HMAC", hash:"SHA-256" }, false, ["sign","verify"]);
}

function signedBytes(sid: string, expiry: string) {
  return encoder.encode("cn-admin-v2:" + sid + ":" + expiry);
}

export async function createAdminSession(sid: string) {
  if (!uuid.test(sid)) throw new Error("Sessione non valida");
  const expiry = String(Math.floor(Date.now()/1000) + adminSessionSeconds);
  const bytes = await crypto.subtle.sign("HMAC", await signingKey(), signedBytes(sid,expiry));
  const signature = Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,"0")).join("");
  return sid + "." + expiry + "." + signature;
}

// Verifies only the local signature, for logout. Authorization must also check revocation.
export async function signedAdminId(token?: string) {
  if (!token || token.length !== 112) return null;
  const [sid,expiry,signature] = token.split(".");
  if (!uuid.test(sid) || !/^\d{10}$/.test(expiry) || !/^[0-9a-f]{64}$/.test(signature)) return null;
  const now = Math.floor(Date.now()/1000);
  if (Number(expiry)<=now || Number(expiry)>now + adminSessionSeconds) return null;
  const bytes = Uint8Array.from(signature.match(/../g)!, pair => parseInt(pair,16));
  const ok = await crypto.subtle.verify("HMAC", await signingKey(), bytes, signedBytes(sid,expiry));
  return ok ? sid : null;
}

export async function validAdminSession(token?: string) {
  try {
    const sid = await signedAdminId(token);
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!sid || !base || !key) return false;
    const url = new URL("/rest/v1/tp_live_sessions", base);
    if (url.protocol !== "https:") return false;
    url.search = new URLSearchParams({
      select:"sid", sid:"eq."+sid, kind:"eq.legacy", revoked_at:"is.null",
      expires_at:"gt."+new Date().toISOString(), limit:"1"
    }).toString();
    const abort = new AbortController();
    const timeout = setTimeout(()=>abort.abort(), 5000);
    try {
      const response = await fetch(url.toString(), {
        method:"GET", cache:"no-store", redirect:"error", signal:abort.signal,
        headers:{apikey:key, Authorization:"Bearer "+key, Accept:"application/json"}
      });
      if (!response.ok) return false;
      const rows = await response.json();
      return Array.isArray(rows) && rows.length === 1 && rows[0]?.sid === sid;
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return false;
  }
}
