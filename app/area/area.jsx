"use client";

import {useEffect,useState} from "react";
import {session,loginPage,logout} from "../gioca/account";
import "./area.css";

const styles=["base","admin","games","team","manage","network","onboard","food","studio","finance"];
export default function Area(){
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true;
    const tag=document.createElement("script");
    function reset(){
      window.dispatchEvent(new Event("stop-centri"));
      delete window.courtsAuth;
    }
    function onStorage(e){
      if(e.key==="tap-session-changed"){
        reset();
        location.reload();
      }
    }
    window.addEventListener("storage",onStorage);
    session().then(account=>{
      if(!active)return;
      if(!account)return loginPage();
      window.courtsAuth={single:true,staff:account.role!=="player",profile:account.id,logout,loginPage};
      tag.type="module";
      tag.src="/centri/index.mjs";
      tag.onload=()=>window.dispatchEvent(new Event("start-centri"));
      tag.onerror=()=>setFailed(true);
      document.head.appendChild(tag);
    }).catch(()=>{if(active)setFailed(true)});
    return ()=>{
      active=false;
      window.removeEventListener("storage",onStorage);
      tag.onload=tag.onerror=null;
      tag.remove();
      reset();
    };
  },[]);
  return <>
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
