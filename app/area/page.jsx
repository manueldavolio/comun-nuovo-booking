import {brand} from "../gioca/brand.mjs";
import Area from "./area";

export const metadata={
  title:"La mia area · "+brand.name,robots:{index:false,follow:false},
  manifest:"/gioca/manifest.webmanifest",
  icons:{icon:brand.mark,apple:"/gioca/icon-180.png",shortcut:brand.mark}
};
export const viewport={themeColor:"#07142d"};
export default function Page(){return <Area/>}
