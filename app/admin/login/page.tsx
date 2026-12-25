"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

function LoginInner() {
  const searchParams = useSearchParams();
  const target=searchParams.get("next") || "";
  const next = /^\/admin\/[a-zA-Z0-9_/-]+$/.test(target) && target !== "/admin/login" ? target : "/admin/campi";

  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState(false);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/admin/login", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(challenge ? {code} : {password}),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg(j.error || "Errore di accesso");
        return;
      }
      if (j.challenge === true) {
        setPassword("");
        setCode("");
        setChallenge(true);
        return;
      }
      if (!j.ok) {
        setMsg("Accesso non confermato. Riprova.");
        return;
      }
      const inApp = window.location.pathname === "/centri/gestore/login";
      window.location.replace(inApp ? "/centri/gestore" : next);
    } catch {
      setMsg("Accesso non riuscito. Controlla la connessione e riprova.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ padding: 16, display: "flex", justifyContent: "center" }}>
      <form method="post" onSubmit={submit}
        style={{
          width: 420,
          maxWidth: "100%",
          marginTop: 60,
          border: "1px solid #eee",
          borderRadius: 16,
          padding: 16,
        }}
      >
        <h1 style={{ fontSize: 22, fontWeight: 950 }}>Accesso gestore</h1>

        <div style={{ marginTop: 6, opacity: 0.75, fontSize: 13 }}>
          {challenge
            ? "Abbiamo inviato alla direzione un codice di 8 cifre. Inseriscilo qui entro 5 minuti."
            : "Inserisci la password. Per completare l’accesso servirà il codice inviato alla direzione."}
        </div>

        {challenge ? <label style={{ display: "block", marginTop: 14 }}>
          <div style={{ fontWeight: 900, fontSize: 13 }}>Codice ricevuto</div>
          <input
            key="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{8}"
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0,8))}
            style={{width:"100%",padding:10,borderRadius:10,border:"1px solid #ddd",marginTop:6,letterSpacing:3,fontSize:18}}
          />
        </label> : <label style={{ display: "block", marginTop: 14 }}>
          <div style={{ fontWeight: 900, fontSize: 12, opacity: 0.7 }}>
            Password
          </div>
          <input
            key="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{
              width: "100%",
              padding: 10,
              borderRadius: 10,
              border: "1px solid #ddd",
              marginTop: 6,
            }}
          />
        </label>}

        {msg && (
          <div role="alert"
            style={{
              marginTop: 12,
              padding: 10,
              borderRadius: 12,
              background: "#fff3f3",
              border: "1px solid #ffd2d2",
            }}
          >
            {msg}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          style={{
            marginTop: 14,
            padding: "12px 14px",
            borderRadius: 12,
            border: "none",
            background: "#111",
            color: "white",
            fontWeight: 950,
            cursor: "pointer",
            width: "100%",
          }}
        >
          {busy ? "Attendi…" : challenge ? "Verifica ed entra" : "Invia codice"}
        </button>
        {challenge && <button type="button" disabled={busy}
          style={{marginTop:12,padding:10,width:"100%",background:"none",border:"none",color:"#1359bd",textDecoration:"underline",cursor:"pointer"}}
          onClick={()=>{setChallenge(false);setCode("");setMsg("")}}>
          Torna alla password per un nuovo codice
        </button>}
        <a href="/centri/apri?vista=book" style={{
          display: "block", textAlign: "center", padding: "14px 6px",
          marginTop: 6, color: "#1359bd", textDecoration: "underline"
        }}>
          Vai al portale come ospite
        </a>
      </form>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div style={{ padding: 20 }}>Caricamento...</div>}>
      <LoginInner />
    </Suspense>
  );
}
