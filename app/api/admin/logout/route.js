import { NextResponse } from "next/server";
import { signedAdminId } from "@/lib/admin-session";
import { audit, revokeLegacy } from "@/lib/portale/security.mjs";

export async function POST(request) {
  if(request.headers.get("origin")!==request.nextUrl.origin || request.headers.get("sec-fetch-site")==="cross-site") {
    return NextResponse.json({error:"Origine non autorizzata"},{status:403});
  }
  let ok=true;
  try {
    const sessionId=await signedAdminId(request.cookies.get("admin_auth")?.value);
    if(sessionId){
      ok=await revokeLegacy(sessionId);
      await audit(request,{id:"legacy",role:"legacy"},"legacy.logout",!!ok,{sessionId});
    }
  } catch {ok=false}
  const response=NextResponse.json(ok?{ok:true}:{error:"Revoca della sessione da verificare."},
    {status:ok?200:503,headers:{"Cache-Control":"private, no-store"}});
  for(const name of ["admin_auth","cn_admin_device","cn_admin_challenge"]){
    response.cookies.set(name,"",{
      httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:0
    });
  }
  return response;
}
