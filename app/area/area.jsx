"use client";

import {useEffect,useState} from "react";
import {session,loginPage,logout,operatorAgenda} from "../gioca/account";
import dynamic from "next/dynamic";
import Centri from "./centri";
import BookingAlerts from "./booking-alerts.jsx";
import {alertScope} from "./booking-alerts.mjs";
import Operatore from "./operatore";
import {localClub,venueId} from "../../lib/portale/venues.mjs";
import "./area.css";

const Services=dynamic(()=>import("./services"),{loading:()=> <p role="status">Apro i servizi…</p>});
const Club=dynamic(()=>import("./club"),{loading:()=> <p role="status">Apro il Club…</p>});
const styles=["base","admin","games","team","manage","network","onboard","food","studio","finance"];
export default function Area(){
  const [services,setServices]=useState(null);
  const [dashboard,setDashboard]=useState(null);
  const [club,setClub]=useState(null);
  const [operator,setOperator]=useState(null);
  const [alerts,setAlerts]=useState(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true;
    const tag=document.createElement("script");
    function reset(){
      window.dispatchEvent(new Event("stop-centri"));
      delete window.courtsAuth;
    }
    function reload(){
      active=false;
      reset();
      setAlerts(null);
      setOperator(null);
      setDashboard(null);
      setServices(null);
      setClub(null);
      location.reload();
    }
    function onStorage(e){if(e.key==="tap-session-changed")reload()}
    function onShow(e){if(e.persisted)reload()}
    window.addEventListener("pageshow",onShow);
    window.addEventListener("storage",onStorage);
    session().then(account=>{
      if(!active)return;
      if(!account||account.mfa)return loginPage();
      const params=new URLSearchParams(location.search);
      const view=params.get("vista");
      if(view==="servizi"){
        setServices({account,initial:params.get("pannello"),center:account.desk?localClub:params.get("center"),
          counter:account.desk||params.get("da")==="banco",office:account.desk||["gestore","banco"].includes(params.get("da"))});
        return;
      }
      const staff=["admin","settings","finance","kitchen","assistant","studio","import","staff-profile"].includes(view);
      const personalOperator=account.role!=="admin"&&account.operatorOnly===true;
      const requested=view==="operatore"?params.get("center"):null;
      const centerId=account.desk?localClub:requested||account.operatorCenter;
      if(venueId(centerId)&&(account.desk||personalOperator&&(staff||!view)||
        view==="operatore"&&(account.managed||account.role==="admin"))){
        const destination=operatorAgenda+"&center="+encodeURIComponent(centerId);
        if(location.pathname+location.search+location.hash!==destination)
          history.replaceState(history.state,"",destination);
        setOperator({account,centerId});
        return;
      }
      const scope=alertScope(account,staff||view==="centri"||view==="operatore"||!view);
      if(scope&&params.get("sicurezza")!=="1"&&params.get("centro")!=="nuovo"){
        setAlerts({uid:account.id,scope,show:params.get("pannello")==="avvisi"});
      }
      if(view==="club"&&!account.desk){setClub(account);return}
      const initialNew=params.get("centro")==="nuovo";
      if(initialNew||view==="centri"||view==="operatore"||(!view&&account.managed)||(staff&&(personalOperator||!account.managed||!params.has("center")))){
        setDashboard({account,initialNew});
        return;
      }
      window.courtsAuth={single:true,staff,profile:account.id,managed:account.managed,director:account.role==="admin",logout,loginPage};
      tag.type="module";
      tag.src="/centri/index.mjs";
      tag.onload=()=>window.dispatchEvent(new Event("start-centri"));
      tag.onerror=()=>setFailed(true);
      document.head.appendChild(tag);
    }).catch(()=>{if(active)setFailed(true)});
    return ()=>{
      active=false;
      window.removeEventListener("pageshow",onShow);
      window.removeEventListener("storage",onStorage);
      tag.onload=tag.onerror=null;
      tag.remove();
      reset();
    };
  },[]);
  const banner=alerts?<BookingAlerts key={alerts.uid} {...alerts}/>:null;
  if(services)return <Services {...services}/>;
  if(club)return <>{banner}<Club account={club}/></>;
  if(operator)return <Operatore {...operator}/>;
  if(dashboard)return <>{banner}<Centri {...dashboard}/></>;
  return <>
    {banner}
    {styles.map(style=><link key={style} rel="stylesheet" href={"/centri/"+style+".css"}/>)}
    <div id="courts" data-single="" data-tap="">
      <main className="tap-opening" role="status">
        <a href="/"><img src="/portale/simbolo.svg" width="38" alt=""/>Tap&amp;Play</a>
        {failed?<><p>Non riesco ad aprire la tua area. Controlla la connessione.</p>
          <button type="button" onClick={()=>location.reload()}>Riprova</button></>:<p>Verifica dell’accesso…</p>}
      </main>
    </div>
  </>;
}
