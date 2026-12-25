import { validAdminSession } from "./lib/admin-session";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const page = ["GET","HEAD"].includes(req.method);
  if (page && ["/","/prenota"].includes(pathname)) {
    const url=req.nextUrl.clone();
    url.pathname="/centri/apri";
    return NextResponse.redirect(url);
  }
  if (page && ["/admin","/admin/calendario","/admin/prenotazioni","/admin/abbonamenti","/api/admin/calendario","/api/admin/prenotazioni"].includes(pathname)) {
    const url=req.nextUrl.clone();
    url.pathname="/admin/campi";
    return NextResponse.redirect(url);
  }

  const isAdminPage = pathname.startsWith("/admin");
  const isAdminApi = pathname.startsWith("/api/admin");

  const isLoginPage = pathname === "/admin/login";
  const isLoginApi = pathname === "/api/admin/login";

  // lascia stare tutto ciò che non è admin
  if (!(isAdminPage || isAdminApi)) {
    return NextResponse.next();
  }

  if (isAdminApi && !["GET", "HEAD"].includes(req.method) && req.headers.get("origin") !== req.nextUrl.origin) {
    return NextResponse.json({error:"Origine non autorizzata"}, {status:403});
  }

  // lascia passare login
  if (isLoginPage || isLoginApi) {
    return NextResponse.next();
  }

  const authCookie = req.cookies.get("admin_auth")?.value;

  if (await validAdminSession(authCookie)) {
    return NextResponse.next();
  }

  // pagine admin -> redirect a login
  if (isAdminPage) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/admin/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // api admin -> 401
  return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
}

export const config = {
  matcher: ["/", "/prenota", "/admin/:path*", "/api/admin/:path*"],
};
