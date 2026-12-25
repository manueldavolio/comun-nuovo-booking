import {notFound} from "next/navigation";
import Access from "./access";
export const dynamic="force-dynamic";
export const metadata={title:"Il tuo account | Tap&Play",robots:{index:false,follow:false}};
export default function Area(){
  if(process.env.VERCEL_ENV!=="preview")notFound();
  return <Access/>;
}
