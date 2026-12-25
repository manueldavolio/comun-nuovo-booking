// I suggerimenti restano locali fino alla conferma nel modulo dell’iniziativa.
import {slots,quote} from "./quotes.mjs";
import {dayWindows} from "./schedule.mjs";
const time=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const ms=t=>Number(t.slice(0,2))*60+Number(t.slice(-2));
const durations=c=>[60,90,120].filter(n=>!Array.isArray(c.publicMinutes)||c.publicMinutes.includes(n));
export function suggestions(h,date,percent,minutes,period){
  if(!date||!Number.isInteger(percent)||percent<0||percent>100||!durations(h.c).includes(minutes))return [];
  const {c}=h,player={role:'player',id:''},items=[];
  const days=['giornata','mattina','pomeriggio','sera'];
  if(!days.includes(period))return items;
  for(const r of c.resources.filter(r=>r.active&&r.public!==false)){
    const times=slots(c,player,{date,minutes,resourceId:r.id},h.ctx)
      .filter(start=>period==='giornata'||period===(start<'12:00'?'mattina':start<'17:00'?'pomeriggio':'sera'));
    for(const sport of r.sports){
      const windows=[];
      for(const start of times){
        const end=time(ms(start)+minutes);
        if(c.studio.some(i=>i.type==='offer'&&i.status==='live'&&i.date===date&&i.start===start&&i.end===end&&i.resourceId===r.id&&i.sport===sport))continue;
        const row={start,end,date,resourceId:r.id,sport};
        const {base}=quote(c,player,row,h.ctx);
        if(!base)continue;
        const before=c.bookings.some(b=>b.resourceId===r.id&&b.date===date&&b.status!=="cancelled"&&start===b.end);
        const after=c.bookings.some(b=>b.resourceId===r.id&&b.date===date&&b.status!=="cancelled"&&end===b.start);
        windows.push({...row,type:'offer',field:r.name,regular:base,price:Math.round(base*(100-percent)/100),priority:Number(before)+Number(after),
          title:(sport+" · "+r.name).slice(0,65),description:minutes+" minuti per la tua squadra. Prenota la fascia disponibile al prezzo indicato."});
      }
      items.push(...windows.sort((a,b)=>b.priority-a.priority||a.start.localeCompare(b.start)).slice(0,3));
    }
  }
  return items.sort((a,b)=>b.priority-a.priority||a.start.localeCompare(b.start));
}
export function generate(h,open){
  const next=new Date(Date.parse(h.today)+86400000).toISOString().slice(0,10);
  const f=h.modal("Genera offerte",`<p>Trova fasce libere fra le partite o crea una promozione dai prezzi del menu. Potrai modificare la proposta prima di pubblicarla.</p>
    <label>Origine<select name="source"><option value="offer">Disponibilità campi</option>${h.c.food.enabled?'<option value="bar">Menu del locale</option>':''}</select></label>
    <div class="fields"><label>Giorno<input type="date" name="date" min="${h.today}" value="${next}" required></label>
    <label>Sconto (%)<input type="number" name="discount" min="0" max="100" step="1" value="15" required></label></div>
    <div class="fields" data-options><label>Fascia<select name="period"><option value="sera">Serata</option><option value="pomeriggio">Pomeriggio</option><option value="mattina">Mattina</option><option value="giornata">Tutto il giorno</option></select></label>
    <label>Durata<select name="minutes">${durations(h.c).map(n=>`<option value="${n}">${n} minuti</option>`).join("")}</select></label></div>
    <div data-menu hidden class="stack">${h.c.food.menu.filter(p=>p.active).map(p=>`<label class="tick"><input type="checkbox" name="dish" value="${h.esc(p.id)}"> ${h.esc(p.name)} · ${h.eur(p.price)}</label>`).join("")||"Inserisci prima una voce nel menu."}</div>
    <div class="stack" id="st-suggestions" aria-live="polite"></div>`);
  const box=f.querySelector('#st-suggestions');
  function refresh(){
    const data=new FormData(f),bar=data.get('source')==='bar',date=data.get('date'),percent=Number(data.get('discount'));
    f.querySelector('[data-options]').hidden=bar;f.querySelector('[data-menu]').hidden=!bar;
    if(!date||date<h.today||!data.get('discount')||percent<0||percent>100||!Number.isInteger(percent)){
      box.textContent="Controlla la data e lo sconto.";return;
    }
    const windows=dayWindows(h.c,date);
    if(!windows.length||h.c.closures?.some(x=>x.from<=date&&date<=x.until)){box.textContent='Centro chiuso in questa data.';return}
    let list=[];
    if(bar){
      const dishes=h.c.food.menu.filter(p=>p.active&&data.getAll('dish').includes(p.id));
      if(!dishes.length){box.textContent="Scegli una o più voci per comporre il menu.";return}
      const regular=dishes.reduce((n,p)=>n+p.price,0),price=Math.round(regular*(100-percent)/100);
      const description=dishes.map(p=>p.name).join(' + ');
      if(description.length>440||price>1000000){box.textContent="Riduci il numero di voci.";return}
      const food=h.c.food;
      if(!food.days.includes(new Date(date+'T12:00Z').getUTCDay())){box.textContent="Il locale è chiuso il giorno selezionato.";return}
      const options=windows.map(w=>({
        begin:Math.ceil(Math.max(ms(w.start),ms(food.opening),date===h.today?Math.floor(ms(h.time)/30)*30+30:0)/30)*30,
        stop:Math.floor(Math.min(ms(w.end),ms(food.closing))/30)*30
      })).filter(w=>w.stop>w.begin);
      if(!options.length){box.textContent="Nessuna fascia utile per questa giornata.";return}
      const {begin,stop}=options.find(w=>w.begin<=1200&&w.stop>1200)||options.at(-1);
      const start=Math.max(begin,Math.min(1200,stop-60));
      list=[{type:'bar',title:'Menu squadra',description,date,start:time(start),end:time(Math.min(start+120,stop)),price,regular,capacity:Math.min(food.capacity,500)}];
    }else{
      try{list=suggestions(h,date,percent,Number(data.get('minutes')),data.get('period'))}catch{box.textContent="Verifica la data.";return}
    }
    box.innerHTML=list.length?`<small>${bar?"Quota promozionale a persona. La prenotazione del tavolo rimane separata.":"Fino a tre proposte per campo e sport. Le fasce fra due impegni hanno la precedenza."}</small>`+list.map((i,n)=>`<button type="button" class="btn" data-open="${n}"><span>${h.esc(i.title)} · ${i.start}–${i.end}<br><s>${h.eur(i.regular)}</s> → ${h.eur(i.price)} ${i.priority===2?' · Fra partite':''}</span>${h.icon('chevronRight')}</button>`).join(""):"Nessuna disponibilità. Prova un’altra data o fascia.";
    box.querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>open(list[+el.dataset.open]));
  }
  f.oninput=refresh;refresh();
}
