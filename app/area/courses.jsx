"use client";
import {useState} from "react";

const dateLabel = iso => new Date(iso+"T12:00:00Z").toLocaleDateString("it-IT",{
  weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"Europe/Rome"
});
const euro = n => new Intl.NumberFormat("it-IT",{style:"currency",currency:"EUR"}).format(n/100);
const fee = n => n ? euro(n) : "Gratis";

function CoachForm({coach,run,busy}) {
  async function submit(event) {
    event.preventDefault();
    const form=event.currentTarget;
    const values=Object.fromEntries(new FormData(form));
    if (await run({type:"course.coach",id:coach?.id,...values})) {
      if (!coach) form.reset();
      form.closest("details")?.removeAttribute("open");
    }
  }
  return <form onSubmit={submit}>
    <label>Nome pubblico<input name="name" required maxLength={60} defaultValue={coach?.name}/></label>
    <label>Qualifiche e specialità<textarea name="bio" maxLength={220} rows={3} defaultValue={coach?.bio}/></label>
    <button disabled={busy}>{coach?"Salva profilo":"Aggiungi istruttore"}</button>
  </form>;
}

function LessonForm({coaches,fields,today,run,busy,listed}) {
  const [field,setField]=useState("");
  const venue=fields.find(r=>r.id===field)||fields[0];
  if (!venue || !coaches.length)
    return <p className="muted">Per programmare una lezione servono un istruttore attivo e un campo pubblico con uno sport.</p>;
  async function submit(event) {
    event.preventDefault();
    const form=event.currentTarget;
    const values=Object.fromEntries(new FormData(form));
    const {weeks,price,capacity}=values;
    if (!window.confirm("Riservare "+venue.name+" in agenda per "+weeks+" lezione/i dalle "+values.start+
      " alle "+values.end+" a partire dal "+dateLabel(values.date)+"? "+(listed?"Le iscrizioni saranno aperte.":"Il centro resterà privato."))) return;
    if (await run({type:"course.create",...values,weeks:Number(weeks),
      price:Math.round(Number(price)*100),capacity:Number(capacity)})) {
      form.reset();
      setField("");
      form.closest("details")?.removeAttribute("open");
    }
  }
  return <details>
    <summary>Programma lezioni</summary>
    <form onSubmit={submit}>
      <label>Titolo<input name="title" required maxLength={65} placeholder="Es. Tecnica individuale"/></label>
      <label>Istruttore<select name="coachId" required>{coaches.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
      <div className="row">
        <label>Campo<select name="resourceId" value={venue.id} onChange={e=>setField(e.target.value)}>
          {fields.map(r=><option value={r.id} key={r.id}>{r.name}</option>)}
        </select></label>
        <label>Sport<select key={venue.id} name="sport" required>
          {venue.sports.map(s=><option key={s}>{s}</option>)}
        </select></label>
      </div>
      <div className="row">
        <label>Prima data<input type="date" name="date" required min={today}/></label>
        <label>Settimane<input type="number" name="weeks" required min={1} max={16} defaultValue={1}/></label>
      </div>
      <div className="row">
        <label>Inizio<input type="time" name="start" step={1800} required defaultValue="17:00"/></label>
        <label>Fine<input type="time" name="end" step={1800} required defaultValue="18:00"/></label>
      </div>
      <div className="row">
        <label>Posti per lezione<input type="number" name="capacity" required min={1} max={100} defaultValue={1}/></label>
        <label>€ a persona per lezione<input type="number" name="price" step="0.01" required min={0} max={10000}/></label>
      </div>
      <p className="muted">Un posto per la lezione individuale. Le date si ripetono ogni sette giorni e si possono prenotare anche singolarmente.</p>
      <button disabled={busy}>Riserva in agenda</button>
    </form>
  </details>;
}

function Roster({lesson:l,run,busy}) {
  async function payment(e,member) {
    e.preventDefault();
    const method=new FormData(e.currentTarget).get("method");
    if (window.confirm("Confermi di aver ricevuto "+euro(l.price)+" da "+member.name+" "+(method==="cash"?"in contanti":"con carta")+"?"))
      await run({type:"course.pay",id:l.id,seatId:member.seatId,method,expectedTotal:l.price});
  }
  return <>
    {!!l.members.length && <details>
      <summary>Iscritti ({l.members.length})</summary>
      {l.members.map(m=><div key={m.seatId}>
        <strong>{m.name}{m.attended?" · Presente":""}</strong>
        {m.paid>0 ? <p>Pagato · {euro(m.paid)}</p> : l.price>0 && !l.cancelled &&
          <form onSubmit={e=>payment(e,m)}>
            <label>Incasso al centro<select name="method" required defaultValue="">
              <option value="" disabled>Metodo</option><option value="cash">Contanti</option><option value="card">Carta</option>
            </select></label>
            <button className="secondary" disabled={busy}>Registra {euro(l.price)}</button>
          </form>}
      </div>)}
    </details>}
    {!l.cancelled && l.upcoming && (l.members.some(m=>m.paid || m.attended)
      ? <p className="muted">Sono presenti incassi o ingressi. Per annullare contatta l’amministrazione.</p>
      : <button type="button" className="secondary" disabled={busy} onClick={()=>{
        if (window.confirm("Annullare la lezione del "+dateLabel(l.date)+" e liberare il campo? Riceveranno un avviso in app "+l.members.length+" iscritti."))
          run({type:"course.cancel",id:l.id,expectedCount:l.members.length});
      }}>Annulla lezione</button>)}
  </>;
}

function Enrollment({lesson:l,bundle,run,busy}) {
  function join(all) {
    const dates=all?bundle:[l];
    const expectedTotal=dates.reduce((sum,d)=>sum+d.price,0);
    const recap=dates.map(d=>dateLabel(d.date)+" · "+d.start+"–"+d.end).join("\n");
    if (window.confirm(l.title+"\n"+recap+"\n"+(expectedTotal?"Totale da pagare in sede "+euro(expectedTotal):"Gratis")+"\nConfermi l’iscrizione?"))
      run({type:"course.join",id:l.id,all,expectedCount:dates.length,expectedTotal});
  }
  if (l.cancelled) return null;
  if (l.mine) return <>
    <strong>Iscrizione confermata{l.price>0 && (l.paid ? " · Pagata":" · Pagamento al centro")}</strong>
    {l.upcoming && !l.paid && !l.attended && <button className="secondary" disabled={busy} onClick={()=>{
      if (window.confirm("Rinunci alla lezione del "+dateLabel(l.date)+" alle "+l.start+"?"))
        run({type:"course.leave",id:l.id});
    }}>Rinuncia al posto</button>}
  </>;
  if (!l.open || !l.free || !l.upcoming) return null;
  return <>
    <button disabled={busy} onClick={()=>join(false)}>Prenota lezione</button>
    {bundle.length>1 && bundle[0].id===l.id && bundle.every(x=>x.open && x.free>0) &&
      <button disabled={busy} className="secondary" onClick={()=>join(true)}>Prenota {bundle.length} lezioni · {fee(bundle.length*l.price)}</button>}
  </>;
}

export default function Courses({data,run,busy}) {
  const {courses:{coaches,lessons,listed},manager,fields,today}=data;
  const [coach,setCoach]=useState("");
  const [sport,setSport]=useState("");
  const [filter,setFilter]=useState("next");
  const sports=[...new Set(lessons.map(l=>l.sport))];
  const visible=lessons.filter(l=>(!coach || coach===l.coachId) && (!sport || sport===l.sport) &&
    (filter==="mine" ? l.mine : filter==="next" ? l.upcoming && !l.cancelled : !l.upcoming || l.cancelled));
  const active=coaches.filter(i=>!i.archived);
  return <>
    {manager && <article>
      <h2>Istruttori e disponibilità</h2>
      <a href={"/area?vista=centri&pannello="+(data.id?.startsWith("tp-venue-d3e00000-")?"demo":"rete")+"&center="+encodeURIComponent(data.id)+"#planning"}>Importa corsi da PDF o Excel</a>
      {!listed && <p>Agenda privata. Le lezioni saranno prenotabili solo dopo l’apertura del centro.</p>}
      {coaches.map(i=><details key={i.id}>
        <summary>{i.name}{i.archived?" · Archiviato":""}</summary>
        <CoachForm coach={i} run={run} busy={busy}/>
        <button className="secondary" disabled={busy} onClick={()=>run({type:"course.archive",id:i.id,archived:!i.archived})}>
          {i.archived?"Riattiva istruttore":"Archivia istruttore"}
        </button>
      </details>)}
      <details><summary>Aggiungi istruttore</summary><CoachForm run={run} busy={busy}/></details>
      <LessonForm {...{today,run,busy,listed}} fields={fields.filter(f=>f.active!==false && f.public!==false && f.sports?.length)} coaches={active}/>
    </article>}
    <article>
      <h2>Lezioni e corsi</h2>
      <div className="row">
        <label>Quando<select value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="next">In programma</option>
          {!manager && <option value="mine">Le mie iscrizioni</option>}
          <option value="past">Iniziate o annullate</option>
        </select></label>
        <label>Istruttore<select value={coach} onChange={e=>setCoach(e.target.value)}>
          <option value="">Tutti</option>{coaches.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
        </select></label>
        <label>Sport<select value={sport} onChange={e=>setSport(e.target.value)}>
          <option value="">Tutti</option>{sports.map(s=><option key={s}>{s}</option>)}
        </select></label>
      </div>
      {!visible.length && <p className="muted">Nessuna lezione per questa selezione.</p>}
    </article>
    <div className="cards">{visible.map(l=>{
      const instructor=coaches.find(i=>i.id===l.coachId);
      const bundle=lessons.filter(x=>x.groupId===l.groupId && x.upcoming && !x.cancelled && !x.mine);
      return <article key={l.id}>
        <small>{dateLabel(l.date)} · {l.start}–{l.end}</small>
        <h3>{l.title}</h3>
        <p>{l.sport} · {fields.find(r=>r.id===l.resourceId)?.name||"Campo"} · {l.capacity===1?"Individuale":"Gruppo"}</p>
        <strong>{instructor?.name}</strong>
        {instructor?.bio && <p className="muted">{instructor.bio}</p>}
        <p>{fee(l.price)} a persona · {l.cancelled?"Annullata":!l.upcoming?"Iniziata o conclusa":!l.open?"Sospesa":l.free?l.free+" posti liberi su "+l.capacity:"Completa"}</p>
        {manager?<Roster {...{run,busy}} lesson={l}/>:<Enrollment {...{run,busy,bundle}} lesson={l}/>}
      </article>;
    })}</div>
  </>;
}
