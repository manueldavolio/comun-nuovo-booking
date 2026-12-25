export async function calendar(h){
  const api=async type=>{
    const token=await window.courtsAuth.token();
    const res=await fetch("/api/portale/agenda",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({type})});
    const result=await res.json();
    if(!res.ok)throw Error(result.error||"Impossibile aggiornare il calendario.");
    return result;
  };
  const {active}=await api("status");
  h.modal("Calendario personale",`<p>Abbonamento di sola lettura per gli impegni futuri dei centri approvati. Chiunque abbia il link e accesso all’anteprima può vedere luoghi e orari.</p>
    <p><b>Anteprima privata</b> · Google e Apple possono richiedere un indirizzo pubblico per gli aggiornamenti. Nel frattempo puoi importare il file ICS.</p>
    <button class="btn primary" name="type" value="activate">${active?"Sostituisci il link precedente":"Genera link riservato"}</button>
    ${active?'<button name="type" value="revoke" class="btn danger">Revoca abbonamento</button>':""}`,async(_,form,submit)=>{
      if(!submit)return false;
      const r=await api(submit.value);
      if(!r.path){h.toast("Abbonamento revocato.");return}
      const url=location.origin+r.path;
      const f=h.modal("Collegamento riservato",`<p>Salva l’indirizzo adesso. Puoi revocarlo o sostituirlo dal calendario.</p><input readonly aria-label="URL personale" value="${h.esc(url)}"><button type="button" class="btn primary">Copia indirizzo</button>`);
      f.querySelector("button").onclick=async()=>{try{await navigator.clipboard.writeText(url);h.toast("Copiato")}catch{f.querySelector("input").select()}};
    });
}
