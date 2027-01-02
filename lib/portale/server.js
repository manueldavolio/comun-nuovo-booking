import "server-only";
import { unstable_noStore as noStore } from "next/cache";
import { postgresStore } from "../centri/postgres.mjs";
import { readCatalog } from "./catalog.mjs";

export async function readPortal(day,minutes=60){
  noStore();
  const {supabase}=await import("@/lib/supabase");
  const store=postgresStore(supabase,true);
  return readCatalog(store,day,minutes);
}

export async function readBgtAvailability(){
  noStore();
  const [{supabase},{bgtAvailability}]=await Promise.all([import("@/lib/supabase"),import("./bgt-availability.mjs")]);
  return bgtAvailability(postgresStore(supabase,true));
}
