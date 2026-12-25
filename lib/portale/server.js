import "server-only";
import { unstable_noStore as noStore } from "next/cache";
import { postgresStore } from "../centri/postgres.mjs";
import {approved,previewStore} from "./rete.mjs";
import {sedi} from "./centri.mjs";
import { readCatalog } from "./catalog.mjs";

export async function readPortal(day, minutes = 60) {
  noStore();
  const { supabase } = await import("@/lib/supabase");
  const book=postgresStore(supabase);
  if(process.env.VERCEL_ENV!=="preview")return readCatalog(book,day,minutes);
  const extra=previewStore(supabase);
  const ids=sedi.map(s=>s.id);
  const candidates=(await extra.all()).filter(c=>c.listed&&c.status==="approved"&&!ids.includes(c.id));
  const store={load:async id=>{
    if(ids.includes(id))return book.load(id);
    const row=await extra.load(id);
    return approved(row?.data)?row:null;
  }};
  return readCatalog(store,day,minutes,undefined,[...ids,...candidates.map(c=>c.id)]);
}
