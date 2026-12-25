import { validAdminSession } from "./lib/admin-session";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// This cookie is a local navigation preference. Only admin_auth grants access.
const deviceCookie = "cn_admin_device";
const publicEntry = "/centri/apri";
const appOffice = "/centri/gestore";
const appLogin = "/centri/gestore/login";
const adminOffice = "/admin/campi";
const adminLogin = "/admin/login";
const publicParameters = ["vista","quota","iniziativa","center","paid","success","canceled","cancelled","code","error","token_hash"];

function privateResponse(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  response.headers.set("CDN-Cache-Control", "no-store");
  response.headers.set("Vercel-CDN-Cache-Control", "no-store");
  response.headers.append("Vary", "Cookie");
  return response;
}

function remember(req: NextRequest, response: NextResponse) {
  if (req.method !== "HEAD" && !req.headers.has("next-router-prefetch") &&
      req.headers.get("purpose") !== "prefetch" && req.cookies.get(deviceCookie)?.value !== "1") {
    response.cookies.set(deviceCookie, "1", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
      path: "/", maxAge: 365 * 24 * 60 * 60
    });
  }
  return privateResponse(response);
}

export async function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const destination = (path: string) => {
    const url = req.nextUrl.clone();
    url.pathname = path;
    return url;
  };
  const redirect = (path: string) => privateResponse(NextResponse.redirect(destination(path)));
  const login = (target: string) => {
    const url = destination(adminLogin);
    url.search = "";
    url.searchParams.set("next", target);
    return privateResponse(NextResponse.redirect(url));
  };
  const authenticated = () => validAdminSession(req.cookies.get("admin_auth")?.value);

  const page = ["GET","HEAD"].includes(req.method);
  if (page && ["/","/centri",publicEntry,"/prenota"].includes(pathname)) {
    const explicit = publicParameters.some(key=>searchParams.has(key));
    if (pathname === "/prenota" || explicit) {
      if (pathname === publicEntry) return privateResponse(NextResponse.next());
      const url = destination(publicEntry);
      if (!explicit) url.searchParams.set("vista", "book");
      return privateResponse(NextResponse.redirect(url));
    }

    // Installed versions start at /centri/apri and must stay within /centri/.
    const app = pathname === publicEntry;
    if (await authenticated()) return redirect(app ? appOffice : adminOffice);
    if (req.cookies.get(deviceCookie)?.value === "1") {
      return app ? redirect(appLogin) : login(adminOffice);
    }
    return app ? privateResponse(NextResponse.next()) : redirect(publicEntry);
  }
  if (page && pathname === appLogin) {
    const url = destination(adminLogin);
    url.search = "";
    return privateResponse(NextResponse.rewrite(url));
  }
  if (page && pathname === appOffice) {
    if (!await authenticated()) return redirect(appLogin);
    return remember(req, NextResponse.rewrite(destination(adminOffice)));
  }
  if (page && ["/admin","/admin/calendario","/admin/prenotazioni","/admin/abbonamenti","/api/admin/calendario","/api/admin/prenotazioni"].includes(pathname)) {
    return redirect(adminOffice);
  }

  const isAdminPage = pathname.startsWith("/admin");
  const isAdminApi = pathname.startsWith("/api/admin");

  const isLoginPage = pathname === adminLogin;
  const isLoginApi = pathname === "/api/admin/login";

  // lascia stare tutto ciò che non è admin
  if (!(isAdminPage || isAdminApi)) {
    return NextResponse.next();
  }

  if (isAdminApi && !["GET", "HEAD"].includes(req.method) && req.headers.get("origin") !== req.nextUrl.origin) {
    return privateResponse(NextResponse.json({error:"Origine non autorizzata"}, {status:403}));
  }

  // A same-origin logout can also clear the preference after the 24-hour session expires.
  if (isLoginPage || isLoginApi || pathname === "/api/admin/logout" && req.method === "POST") {
    return privateResponse(NextResponse.next());
  }

  if (await authenticated()) {
    const response = NextResponse.next();
    if (isAdminPage || pathname === "/api/admin/campi") return remember(req,response);
    return privateResponse(response);
  }

  // pagine admin -> redirect a login
  if (isAdminPage) return login(pathname);

  // api admin -> 401
  return privateResponse(NextResponse.json({ error: "Non autorizzato" }, { status: 401 }));
}

export const config = {
  matcher: ["/", "/prenota", "/centri", "/centri/apri", "/centri/gestore", "/centri/gestore/login", "/admin/:path*", "/api/admin/:path*"],
};
