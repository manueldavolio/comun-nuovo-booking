"use client";
import {useState} from "react";

const euro = n => (n/100).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
const date = str => str.split("-").reverse().join("/");
const title = p => (p.kind==="gift" ? "Gift card" : "Carnet") + " · " + p.serial;
const balance = p => p.kind==="gift" ? euro(p.remaining) : p.remaining + (p.remaining===1?" ingresso":" ingressi");
const cents = v => Math.round(Number(v)*100);
const codeText = text => text.replace(/(.{4})(?=.)/g,"$1-");
const generate = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();

function CodeInput() {
  return <label>Codice del buono<input name="code" type="text" required autoComplete="off" spellCheck={false}
    autoCapitalize="characters" maxLength={60} placeholder="32 caratteri, anche con trattini"/></label>;
}

function Credit({card}) {
  return <>
    <h3>{title(card)}</h3>
    <p><strong>{balance(card)}</strong>{card.kind==="carnet" && " · fino a "+euro(card.limit)+" per ingresso"}</p>
    <p className="muted">{card.remaining===0?"Esaurito":!card.active?"Scaduto":card.until?"Valido fino al "+date(card.until):"Senza scadenza"}</p>
    {!!card.uses.length && <details><summary>Movimenti · {card.uses.length}</summary>
      {card.uses.map(x=><p key={x.seatId||x.bookingId}>{date(x.date)} · {euro(x.amount)}<br/>{x.description}</p>)}
    </details>}
  </>;
}

function UseForm({card,bookings,busy,run}) {
  const [picked,setPicked] = useState("");
  const counter = !card;
  const options = bookings.filter(b=>counter || ((!card.until || b.date<=card.until) &&
    (!b.course || (card.kind==="gift"?card.remaining:card.limit)>=b.due) &&
    !card.uses.some(x=>(x.seatId?"seat:"+x.seatId:x.bookingId)===b.id)));
  const selected = options.find(b=>b.id===picked);
  if (!options.length) return <p className="muted">{counter?"Oggi non ci sono prenotazioni da saldare.":"Non hai prenotazioni da saldare con questo buono."}</p>;
  const ticket = card?.kind==="carnet";
  const amount = selected && !counter ? Math.min(selected.due,ticket ? card.limit : card.remaining) : 0;
  async function submit(e) {
    e.preventDefault();
    if (!selected || busy) return;
    const form=e.currentTarget;
    const action = counter ? {type:"pass.counter",code:new FormData(form).get("code")} : {type:"pass.use",id:card.id};
    if(await run({...action,bookingId:selected.id,expectedDue:selected.due,confirmed:true})) {
      setPicked("");
      form.reset();
    }
  }
  return <form onSubmit={submit}>
    {counter && <CodeInput/>}
    <label>Prenotazione<select value={selected?.id||""} required onChange={e=>setPicked(e.target.value)}>
      <option value="">Scegli una prenotazione</option>
      {options.map(b=><option key={b.id} value={b.id}>{b.label}{counter?" · "+b.name:""} · {euro(b.due)}</option>)}
    </select></label>
    {selected && <div key={selected.id+":"+selected.due}>
      {counter ? <p>Verrà usato il credito disponibile fino a {euro(selected.due)} oppure un ingresso del carnet. {selected.course?"La quota della lezione deve essere coperta per intero.":"L’eventuale differenza resta da pagare."}</p> :
        <p>Coperti {euro(amount)}{ticket?" con un ingresso":""} · Restano da pagare {euro(selected.due-amount)}.</p>}
      <p className="muted">Ogni buono si usa una volta per prenotazione. Il valore inutilizzato di un singolo ingresso non è recuperabile. Dopo un incasso la disdetta è bloccata.</p>
      <label className="row"><input type="checkbox" required/>{counter?"Il cliente autorizza l’utilizzo del buono":"Confermo di usare il buono"}</label>
    </div>}
    <button disabled={busy || !selected}>{counter?"Scala dal buono":ticket?"Usa un ingresso":"Usa la gift card"}</button>
  </form>;
}

function Issue({run,busy,today}) {
  const [kind,setKind] = useState("gift");
  const carnet = kind==="carnet";
  async function issue(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if(await run({type:"pass.issue",kind,price:cents(f.get("price")),count:Number(f.get("count")),limit:cents(f.get("limit")),
      until:f.get("until"),method:f.get("method"),confirmed:true})) {
      form.reset();
      setKind("gift");
    }
  }
  return <article>
    <h3>Emetti al banco</h3>
    <form onSubmit={issue}>
      <label>Tipo di buono<select value={kind} onChange={e=>setKind(e.target.value)}>
        <option value="gift">Gift card in euro</option><option value="carnet">Carnet ingressi</option>
      </select></label>
      <label>Prezzo incassato (€)<input name="price" type="number" step="0.01" min="0.01" max="100000" required inputMode="decimal"/></label>
      {carnet && <>
        <label>Numero di ingressi<input name="count" type="number" min="1" max="500" required inputMode="numeric"/></label>
        <label>Valore massimo per ingresso (€)<input name="limit" type="number" step="0.01" min="0.01" max="100000" required inputMode="decimal"/></label>
        <p className="muted">Un ingresso copre una prenotazione fino al valore indicato, anche su date diverse. L’eccedenza di un singolo ingresso non viene conservata.</p>
      </>}
      <label>Scadenza facoltativa<input name="until" type="date" min={today}/></label>
      <label>Metodo di pagamento<select name="method" required defaultValue=""><option value="">Seleziona</option>
        <option value="cash">Contanti</option><option value="card">Carta</option></select></label>
      <label className="row"><input type="checkbox" required/>Ho ricevuto il pagamento e lo registro ora in cassa</label>
      <button disabled={busy}>Registra la vendita e genera il codice</button>
    </form>
  </article>;
}

function Office({sales,today,busy,run}) {
  const [issued,setIssued] = useState(null);
  const [copied,setCopied] = useState("");
  const [filter,setFilter] = useState("");
  async function issue(action) {
    if (busy) return false;
    const code = generate();
    const existing = sales.find(p=>p.id===action.id);
    if(await run({...action,code})) {
      const serial=(action.kind==="gift"?"G":"C")+String(sales.length+1).padStart(5,"0");
      setIssued({code:codeText(code),title:title(existing||{kind:action.kind,serial})});
      setCopied("");
      return true;
    }
    return false;
  }
  const matching = sales.filter(p=>title(p).toLowerCase().includes(filter.trim().toLowerCase()));
  return <>
    {issued ? <article role="status">
      <h3>{issued.title}</h3>
      <p>Copia il codice e consegnalo al destinatario. Dopo la chiusura non sarà più visibile.</p>
      <p style={{overflowWrap:"anywhere",fontFamily:"monospace",fontSize:"1.15em",userSelect:"all"}}>{issued.code}</p>
      <div className="row"><button onClick={async()=>{
        try { await navigator.clipboard.writeText(issued.code); setCopied("Codice copiato."); }
        catch {setCopied("Seleziona il codice e copialo manualmente.");}
      }}>Copia codice</button><button className="secondary" onClick={()=>setIssued(null)}>Ho consegnato il codice</button></div>
      {copied && <p>{copied}</p>}
    </article> : <Issue run={issue} today={today} busy={busy}/>}
    <article>
      <h3>Registro vendite · {sales.length}</h3>
      {!!sales.length && <label>Cerca nel registro<input type="search" value={filter} placeholder="Numero o tipo di buono" onChange={e=>setFilter(e.target.value)}/></label>}
      {!matching.length && <p>Nessun buono trovato.</p>}
      {matching.slice(0,40).map(p=><details key={p.id}>
        <summary>{title(p)} · {date(p.issued)} · {euro(p.price)}</summary>
        <p>{p.method==="cash"?"Contanti":"Carta"} · {p.claimed?"Associato a un account":"Non associato"}</p>
        <Credit card={p}/>
        {!issued && p.active && !p.claimed && p.used===0 && <button className="secondary" disabled={busy} onClick={()=>{
          if(window.confirm("Sostituire il codice di "+title(p)+"? Il precedente smetterà subito di funzionare."))issue({type:"pass.rotate",id:p.id,confirmed:true});
        }}>Sostituisci codice smarrito</button>}
      </details>)}
      {matching.length>40 && <p className="muted">Visualizzati i primi 40 risultati. Cerca per numero per trovare quelli precedenti.</p>}
    </article>
  </>;
}

export default function Passes({data,run,busy}) {
  const {passes,today,desk} = data;
  if (!passes.enabled) return <article>Gift card e carnet saranno disponibili quando il centro sarà attivo.</article>;
  return <div className="cards">
    {passes.office && <Office sales={passes.sales} today={today} run={run} busy={busy}/>}
    {passes.counter && <article><h3>Utilizza al banco</h3>
      <p className="muted">Solo per oggi. Il riscatto aggiorna il saldo della prenotazione senza registrare un secondo incasso.</p>
      <UseForm bookings={passes.today} busy={busy} run={run}/>
    </article>}
    {!desk && <>
      <article><h3>Aggiungi al portafoglio</h3>
        <p>Associa il buono acquistato in sede o ricevuto in regalo. Vale solo in questo centro per i campi e per le lezioni di cui copre l’intera quota.</p>
        <form onSubmit={async e=>{
          e.preventDefault();
          const form=e.currentTarget;
          if(await run({type:"pass.claim",code:new FormData(form).get("code")}))form.reset();
        }}>
          <CodeInput/>
          <button disabled={busy}>Associa al mio account</button>
        </form>
      </article>
      {passes.mine.map(p=><article key={p.id}><Credit card={p}/>
        {p.active && <UseForm card={p} bookings={passes.bookings} busy={busy} run={run}/>}
      </article>)}
    </>}
  </div>;
}
