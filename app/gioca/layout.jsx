import {brand} from "./brand.mjs";
import Installa from "./installa";
import "./installa.css";

export const metadata={
  applicationName:brand.name,
  manifest:"/gioca/manifest.webmanifest",
  appleWebApp:{capable:true,title:brand.name,statusBarStyle:"default"},
  icons:{icon:brand.mark,apple:"/gioca/icon-180.png",shortcut:brand.mark}
};
export const viewport={themeColor:"#07142d"};

export default function Layout({children}){
  return <><Installa/>{children}</>;
}
