import {published,practiceId} from "../portale/venues.mjs";

// Only derived while the consenting player opens their inbox. No contact list,
// outbound delivery, external task or campaign on behalf of unlisted venues.
export function campaignFor(c,uid,prefs,clock){
  if(!uid||!prefs?.promoSince||!published(c)||practiceId(c.id))return;
  const rules=c.returnCampaigns;
  if(!rules?.inactive&&!rules?.regular)return;
  const fields=new Set(c.resources.filter(r=>r.active&&r.public!==false).map(r=>r.id));
  const dates=new Set();
  for(const b of c.bookings){
    if(b.userId!==uid||!fields.has(b.resourceId)||b.status!=="confirmed"||b.noShowAt||b.paused||
        c.closures?.some(x=>x.from<=b.date&&x.until>=b.date))continue;
    if(b.date>=clock.today)return;
    dates.add(b.date);
  }
  if(!dates.size)return;
  const list=[...dates].sort(),last=list.at(-1),ms=86400000;
  const diff=(Date.parse(clock.today)-Date.parse(last))/ms;
  const inactive=diff>=30;
  if(inactive?!rules.inactive:!rules.regular||list.length<3||Date.parse(clock.today)-Date.parse(list.at(-3))>30*ms)return;
  // A return invitation is tied to the last visit. Regulars see at most one
  // invitation per venue and calendar month. Read receipts keep the same key.
  const key=inactive?"back/"+last:"regular/"+clock.today.slice(0,7);
  const at=Math.max(Date.parse(last)+(inactive?30:1)*ms,Date.parse(prefs.promoSince),Date.parse(rules.since));
  if(!Number.isFinite(at)||at>Date.parse(clock.now)||Date.parse(clock.now)-at>7*ms)return;
  return {key,at:new Date(at).toISOString(),text:inactive?
    "È passato un po’ dall’ultima partita. Vuoi tornare a giocare? Guarda i prossimi orari disponibili.":
    "Organizzi già la prossima partita? Scegli il giorno e verifica se il tuo campo è libero."};
}
