import { notFound } from "next/navigation";
import { brand } from "../brand.mjs";
import Prova from "./prova";

export const dynamic = "force-dynamic";
export const metadata = { title: brand.name+" | Prova gestore",robots:{index:false,follow:false} };

export default function Page(){
  if (process.env.VERCEL_ENV !== "preview") notFound();
  return <Prova/>;
}
