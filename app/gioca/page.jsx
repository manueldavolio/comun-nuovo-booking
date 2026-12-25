import Schermi from "./controllo";
import { readPortal } from "@/lib/portale/server";
import Portal from "./portal";
import { brand } from "./brand.mjs";
import "./portal.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = {
  title: brand.name + " | Prenota un campo e trova partite aperte",
  description: "Scegli lo sport, confronta gli orari dei centri e trova una partita vicino a te.",
  icons: { icon: brand.mark, apple: "/gioca/icon-180.png", shortcut: brand.mark },
  robots: { index: false, follow: false }
};
export default async function Page({searchParams}) {
  if(process.env.VERCEL_ENV === "preview" && (await searchParams)?.schermi === "1")return <Schermi/>;
  let data = null;
  try {
    data = await readPortal();
  } catch {
    // Let visitors retry without rendering implementation details or stale availability.
    console.warn("Portale: lettura calendario non riuscita");
  }
  return <Portal initial={data} preview={process.env.VERCEL_ENV !== "production"} />;
}
