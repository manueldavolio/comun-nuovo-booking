"use client";

import {useEffect,useState} from "react";
import {session,loginPage,logout,operatorAgenda} from "../gioca/account";
import dynamic from "next/dynamic";
import Centri from "./centri";
import Inbox from "./inbox.jsx";
import BookingAlerts from "./booking-alerts.jsx";
import {alertScope} from "./booking-alerts.mjs";
import Operatore from "./operatore";
import {practiceId,localClub,venueId} from "../../lib/portale/venues.mjs";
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
  const [opening,setOpening]=useState("");
  const [slow,setSlow]=useState(false);
  useEffect(()=>{
    let active=true;
    const tag=document.createElement("script");
    const params=new URLSearchParams(location.search);
    const view=params.get("vista");
    const staff=["admin","settings","finance","kitchen","assistant","studio","import","staff-profile"].includes(view);
    // Load only public code in parallel. No private request before session and MFA.
    let loading;
    function loadCalendar(){
      if(!loading)loading=new Promise(resolve=>{
        tag.type="module";
        tag.src="/centri/index.mjs";
        tag.onload=()=>resolve(true);
        tag.onerror=()=>resolve(false);
        document.head.appendChild(tag);
      });
      return loading;
    }
    const delayed=setTimeout(()=>{
      if(active&&document.querySelector("#courts .tap-opening"))setSlow(true);
    },8000);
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
    const checking=session();
    if(staff&&venueId(params.get("center"))&&params.get("centro")!=="nuovo")loadCalendar();
    checking.then(async account=>{
      if(!active)return;
      if(!account||account.mfa)return loginPage();
      if(view==="servizi"){
        setServices({account,initial:params.get("pannello"),center:account.desk?localClub:params.get("center"),
          counter:account.desk||params.get("da")==="banco",office:account.desk||["gestore","banco"].includes(params.get("da"))});
        return;
      }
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
      const practice=practiceId(params.get("center"))||params.get("pannello")==="demo";
      const scope=!practice&&alertScope(account,staff||view==="centri"||view==="operatore"||!view);
      if(scope&&params.get("sicurezza")!=="1"&&params.get("centro")!=="nuovo"){
        const show=params.get("pannello")==="avvisi";
        const focus=/^#tp-[a-f0-9]{24}$/.test(location.hash)?location.hash.slice(1):"";
        setAlerts({uid:account.id,scope,show,focus,managed:account.managed||account.role==="admin"});
        if(show)return;
      }
      if(view==="club"&&!account.desk){setClub(account);return}
      const initialNew=params.get("centro")==="nuovo";
      if(initialNew||view==="centri"||view==="operatore"||(!view&&account.managed)||(staff&&(personalOperator||!account.managed||!params.has("center")))){
        setDashboard({account,initialNew});
        return;
      }
      setOpening(staff&&view==="admin"?"Carico il calendario…":"Carico la tua area…");
      const loaded=await loadCalendar();
      if(!active)return;
      if(!loaded){setFailed(true);return}
      window.courtsAuth={single:true,staff,inbox:!!scope,practice:practiceId(params.get("center")),profile:account.id,managed:account.managed,director:account.role==="admin",logout,loginPage};
      window.dispatchEvent(new Event("start-centri"));
    }).catch(()=>{if(active)setFailed(true)});
    return ()=>{
      active=false;
      clearTimeout(delayed);
      window.removeEventListener("pageshow",onShow);
      window.removeEventListener("storage",onStorage);
      tag.onload=tag.onerror=null;
      tag.remove();
      reset();
    };
  },[]);
  if(alerts?.show)return <Inbox key={alerts.uid} {...alerts}/>;
  const banner=alerts?<BookingAlerts key={alerts.uid} {...alerts}/>:null;
  if(services)return <Services {...services}/>;
  if(club)return <>{banner}<Club account={club}/></>;
  if(operator)return <Operatore {...operator}/>;
  if(dashboard)return <>{banner}<Centri {...dashboard}/></>;
  return <>
    {banner}
    {styles.map(style=><link key={style} rel="stylesheet" href={"/centri/"+style+".css"}/>)}
    <div id="courts" data-single="" data-tap="">
      <main className="tap-opening">
        <header><a href="/"><img src="/portale/simbolo.svg" width="32" alt=""/>Tap&amp;Play</a></header>
        <section>
          <div className="tap-wait" role="status">
            {!failed&&<span className="tap-spin" aria-hidden="true"/>}
            <p>{failed?"Non riesco ad aprire la tua area.":opening||"Verifica dell’accesso…"}</p>
          </div>
          {(failed||slow)&&<div className="tap-retry">
            <p>{failed?"Controlla la connessione e riprova.":"Sta richiedendo più tempo del solito."}</p>
            <button type="button" onClick={()=>location.reload()}>Riprova</button>
          </div>}
          {!failed&&<div className="tap-placeholder" aria-hidden="true"><i/><i/><i/><i/></div>}
        </section>
      </main>
    </div>
  </>;
}
