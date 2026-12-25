import { managementMailbox } from "@/lib/portale/management-mailbox.mjs";
import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { adminSessionSeconds, createAdminSession } from "@/lib/admin-session";
import { supabase } from "@/lib/supabase";
import { audit, beforeAccess, openLegacy } from "@/lib/portale/security.mjs";

export const runtime = "nodejs";
const challengeName = "cn_admin_challenge";
const lifetime = 300;
const actor = {id:"legacy", role:"legacy"};
const cookie = {httpOnly:true, secure:process.env.NODE_ENV==="production", sameSite:"lax" as const, path:"/"};

const reply = (data: object,status = 200) =>
  NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const digest = (s:string) => createHash("sha256").update(s).digest();

async function recipient() {
  const {data,error} = await supabase.from("tp_portal_accounts")
    .select("user_id,email").eq("role","admin").single();
  if (error || !data?.user_id || typeof data?.email !== "string" ||
      !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(data.email)) throw new Error("Direzione non disponibile");
  return data;
}

export async function POST(req:NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin || req.headers.get("sec-fetch-site") === "cross-site" ||
      req.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return reply({error:"Origine non autorizzata."},403);
  }
  const unavailable = () => reply({error:"Accesso non disponibile. Riprova tra poco."},503);
  const adminPassword = process.env.ADMIN_PASSWORD;
  const secret = process.env.TAP_SECURITY_SECRET;
  if (!adminPassword || !secret || secret.length < 32 || process.env.VERCEL_ENV !== "production") return unavailable();

  try {
    const body = await req.text();
    if (body.length > 4096) return reply({error:"Richiesta non valida."},400);
    let params;
    try { params = JSON.parse(body); } catch { return reply({error:"Richiesta non valida."},400); }
    const verify = params?.code !== undefined;
    const rejected = await beforeAccess(req,{action:verify?"legacy.verify":"legacy.send"});
    if (rejected) return rejected;
    const denied = async () => {
      await audit(req,actor,"legacy.login",false,{});
      return reply({error:verify?"Codice non valido o scaduto. Riprova o richiedine un altro.":"Accesso non riuscito. Verifica la password."},401);
    };
    if (!verify && (typeof params?.password!=="string" || !timingSafeEqual(digest(params.password),digest(adminPassword)))) {
      return await denied();
    }
    const now = Math.floor(Date.now()/1000);
    const challenge = req.cookies.get(challengeName)?.value || "";
    const [sid,expiry,signature] = challenge.split(".");
    if (verify && (typeof params.code!=="string" || !/^\d{8}$/.test(params.code) ||
        challenge.length!==112 || !/^[a-f0-9-]{36}$/.test(sid) || !/^\d{10}$/.test(expiry) ||
        Number(expiry)<=now || Number(expiry)>now+lifetime || !/^[a-f0-9]{64}$/.test(signature))) return await denied();

    const admin = await recipient();
    const destination = managementMailbox(admin.user_id,admin.email,"admin");
    // Bound to both the current password and the current super administrator.
    const proof = (id:string,deadline:string,code:string) => createHmac("sha256",secret)
      .update(JSON.stringify(["cn-confirm-v2",id,deadline,admin.user_id,admin.email,destination,adminPassword,code])).digest();
    if (!verify) {
      const from = process.env.RESEND_FROM_EMAIL || process.env.RECEIPT_FROM_EMAIL || process.env.BOOKING_EMAIL_FROM;
      const key = process.env.RESEND_API_KEY;
      if (!from || !key) return unavailable();
      const id = randomUUID();
      const deadline = String(now + lifetime);
      const code = randomInt(100000000).toString().padStart(8,"0");
      const mac = proof(id,deadline,code).toString("hex");
      const sent = await new Resend(key).emails.send({
        from, to:[destination], subject:"Verifica accesso gestore · Comun Nuovo",
        text:"Codice per l’accesso gestore di Comun Nuovo\n\n"+code+
          "\n\nÈ valido per 5 minuti e può essere usato una sola volta. Non condividerlo. Se non hai chiesto l’accesso, avvisa subito la direzione."
      });
      if (sent.error || !sent.data?.id) return unavailable();
      const response = reply({challenge:true});
      response.cookies.set(challengeName,[id,deadline,mac].join("."),{...cookie,maxAge:lifetime});
      return response;
    }

    if (!timingSafeEqual(Buffer.from(signature,"hex"), proof(sid,expiry,params.code)) ||
        Number(expiry)<=Math.floor(Date.now()/1000)) return await denied();
    // The first successful verification inserts this unique SID. Revocation keeps the row.
    const token = await createAdminSession(sid);
    if (!await openLegacy(req,sid)) return await denied();
    await audit(req,actor,"legacy.login",true,{sessionId:sid});
    const response = reply({ok:true});
    response.cookies.set(challengeName,"",{...cookie,maxAge:0});
    response.cookies.set("admin_auth",token,{...cookie,maxAge:adminSessionSeconds});
    return response;
  } catch {
    return unavailable();
  }
}
