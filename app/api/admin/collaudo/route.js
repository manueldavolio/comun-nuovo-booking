import {validAdminSession} from "@/lib/admin-session";
import {reviewResponse} from "../../../../lib/centri/review.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

// The existing admin middleware protects page and API. Recheck the
// signature here before opening the read-only, projected review record.
export async function GET(request) {
  return reviewResponse(request, {
    preview: process.env.VERCEL_ENV === "preview",
    verify: () => validAdminSession(request.cookies.get("admin_auth")?.value),
    read: async () => {
      const {supabase} = await import("@/lib/supabase");
      const {data,error} = await supabase.from("ca_cn_review_v1")
        .select("id,revision,data,summary").eq("id","comun-nuovo").single();
      if(error) throw Error("Archivio non disponibile");
      return data;
    }
  });
}
