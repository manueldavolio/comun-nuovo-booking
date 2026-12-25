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
  // Tap&Play has dedicated same-origin POST routes. Keep all legacy and preview endpoints isolated.
  const host = (req.headers.get("host") || req.nextUrl.hostname).toLowerCase().split(":")[0].replace(/\.$/,"");
  if (host === "tapandplay.it" || host === "www.tapandplay.it") {
    if (host === "tapandplay.it" && req.method === "POST" &&
        ["/api/portale/accesso","/api/portale/area","/api/portale/centri","/api/portale/push","/api/portale/sicurezza","/api/portale/assistenza","/api/portale/club"].includes(pathname)) {
      if (req.headers.get("origin") !== "https://tapandplay.it" || req.headers.get("sec-fetch-site") === "cross-site")
        return new NextResponse(null, {status:403});
      return privateResponse(NextResponse.next());
    }
    if (!["GET", "HEAD"].includes(req.method)) return new NextResponse(null, {status:405, headers:{Allow:"GET, HEAD"}});
    if (host === "www.tapandplay.it") {
      const url = new URL("https://tapandplay.it");
      url.pathname = pathname;
      url.search = req.nextUrl.search;
      return NextResponse.redirect(url,308);
    }
    if (pathname === "/") {
      const url = req.nextUrl.clone();
      url.pathname = "/gioca";
      return privateResponse(NextResponse.rewrite(url));
    }
    if (pathname === "/api/portale/avvisi-cron" && req.method==="GET") return privateResponse(NextResponse.next());
    if (pathname === "/area" || pathname === "/accedi" || pathname === "/informazioni") {
      const response = privateResponse(NextResponse.next());
      response.headers.set("X-Frame-Options","DENY");
      response.headers.set("Referrer-Policy","same-origin");
      response.headers.set("X-Robots-Tag","noindex, nofollow");
      return response;
    }
    if (pathname === "/robots.txt") return new NextResponse("User-agent: *\nAllow: /\nDisallow: /api/\n", {headers:{"Content-Type":"text/plain; charset=utf-8"}});
    if (pathname === "/favicon.ico") return NextResponse.redirect(new URL("https://tapandplay.it/portale/simbolo.svg"));
    if (pathname === "/gioca" || pathname === "/api/portale" || pathname === "/tap-sw.js" ||
        pathname.startsWith("/_next/static/") || pathname.startsWith("/portale/") ||
        /^\/centri\/[a-zA-Z0-9_-]+\.(?:mjs|css|webp|svg|png)$/.test(pathname) || pathname === "/gioca/manifest.webmanifest" ||
        /^\/gioca\/icon-(180|192|512)\.png$/.test(pathname)) return NextResponse.next();
    return new NextResponse(null,{status:404});
  }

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
  matcher: [{source:"/:path*", has:[{ type:"host", value:"(?:www[.])?tapandplay[.]it[.]?" }]}, "/", "/prenota", "/centri", "/centri/apri", "/centri/gestore", "/centri/gestore/login", "/admin/:path*", "/api/admin/:path*"],
};
