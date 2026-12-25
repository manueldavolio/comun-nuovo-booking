import "server-only";
import { createClient } from "@supabase/supabase-js";

// Preview and local builds have no production credentials. A missing backend must
// stay offline even if a public production URL was included in a client build.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const configured = !!url && !!key;
export const supabase = createClient(configured ? url : "https://offline.invalid", configured ? key : "disabled", {
  auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false },
  ...(!configured ? {global:{fetch:async()=>new Response(null,{status:503})}} : {})
});
