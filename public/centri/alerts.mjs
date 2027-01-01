/** La campanella raccoglie gli avvisi di più sedi. Il consenso di sistema è locale al dispositivo. */
let live=null;
const scope=h=>['ca-alerts-v1',h.office?'office':h.demo?'demo':'app',h.u?.id].join(':');
const saved=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}};
const active=s=>live===s&&scope(s.h)===s.id;
const system=()=>typeof Notification!=='undefined'&&typeof Notification.requestPermission==='function'&&window.isSecureContext;
const devices=s=>saved(s.id+':device',{});
const shortDate=at=>new Date(at).toLocaleString('it-IT',{timeZone:'Europe/Rome',dateStyle:'short',timeStyle:'short'});
const labels={games:'Partite aperte',bookings:'Le tue prenotazioni',staff:'Gestione centro'};
const historyKey=s=>s.id+':center:'+s.h.c.id;
function mark(s){
  if(!active(s))return;
  const h=s.h,old=h.c.notifications.at(-1)?.id;
  const inbox=h.tap&&window.courtsAuth?.inbox;
  h.alertUnread=!!((!inbox&&old&&old!==saved(historyKey(s),''))||
    s.data?.items.some(n=>!n.read&&(!inbox||(n.category==='staff')===h.staff)));
  document.querySelector('.quick .notification')?.classList.toggle('new',h.alertUnread);
}
export function alertBatch(items,device,now){
  if(!device?.enabled||!device.since)return [];
  const delivered=new Set(device.ids||[]);
  return items.filter(n=>!n.read&&!delivered.has(n.id)&&n.at>device.since&&n.at<=now&&Date.parse(now)-Date.parse(n.at)<86400000);
}
async function signal(s,data){
  if(s.h.tap||!active(s)||!system()||Notification.permission!=='granted')return;
  let registration;
  try{registration=await navigator.serviceWorker?.getRegistration(s.h.single?"/centri/apri":location.href)}catch{}
  if(!active(s)||s.data!==data)return;
  const device=devices(s);
  const items=alertBatch(data.items,device,data.now);
  if(!items.length)return;
  const old=device.ids||[];
  const stamp={...device,ids:[...items.map(i=>i.id),...old].slice(0,250)};
  if(!save(s.id+':device',stamp))return;
  // Evita di mostrare in blocco schermo dati di clienti, recapiti o dettagli delle prenotazioni.
  const body=items.every(x=>x.category==='games')?'Ci sono partite aperte nella tua zona.':
    items.length===1?'Un nuovo avviso per te.':items.length+' nuovi avvisi per te.';
  const title=s.h.demo?'Campi Aperti · Prova':'Campi Aperti',options={body,tag:'campi-aperti-avvisi'};
  try{
    if(registration?.showNotification)await registration.showNotification(title,options);
    else new Notification(title,options);
  }catch{
    if(active(s)&&!s.warned){s.warned=true;s.h.toast('Avvisi del dispositivo non disponibili. Consulta la campanella.')}
  }
}
async function refresh(s,action={type:'alerts.get'}){
  const n=++s.version;
  const data=await s.h.network(action);
  if(!active(s)||s.version!==n)return null;
  s.data=data;
  mark(s);
  if(action.type==='alerts.get')void signal(s,data);
  return data;
}
function poll(s){
  if(!active(s)||s.pending||document.hidden||s.saving||s.loading)return;
  s.pending=true;
  refresh(s).catch(()=>{}).finally(()=>{s.pending=false});
}
export function stopAlerts(){
  if(!live)return;
  clearInterval(live.timer);
  document.removeEventListener('visibilitychange',live.onVisible);
  live.h.alertUnread=false;
  live=null;
}
export function syncAlerts(h){
  if(!h.u?.id){stopAlerts();h.alertUnread=false;return}
  if(live?.id!==scope(h)){
    stopAlerts();
    const s={id:scope(h),h,version:0};
    live=s;
    if(h.tap)s.renew=import('./tap-push.mjs').then(m=>active(s)&&m.renewPush(h.u.id)).catch(()=>{});
    s.onVisible=()=>poll(s);
    s.timer=setInterval(s.onVisible,45000);
    document.addEventListener('visibilitychange',s.onVisible);
  }
  mark(live);poll(live);
}
const button=(id,label,primary=false)=>`<button type="button" class="btn ${primary?'primary':''}" data-al="${id}">${label}</button>`;
function show(s,form,data){
  const {h}=s,e=h.esc;
  const area=form.querySelector('[data-inbox]');
  const items=data.items;
  const retained=h.c.notifications.filter(n=>!items.some(i=>i.id===JSON.stringify([h.c.id,i.category,'notice/'+n.id]))).reverse();
  const summary=Object.keys(labels).filter(k=>data.prefs[k]).map(k=>labels[k]).join(' · ');
  area.innerHTML=`<small>${e(summary||'Attiva gli avvisi che ti interessano dalle preferenze.')}</small>`+
    (items.length?items.map((n,i)=>`<div class="notice stack"><div>
      <small>${n.read?'':'Nuovo · '}${e(labels[n.category])} · ${e(n.center)}</small>
      <b>${e(n.text)}</b><small>${shortDate(n.at)}</small></div>
      <div>${button('item'+i,n.tab==='games'?'Vedi le partite':n.tab==='admin'?'Apri agenda':n.tab==='board'?'Vai alla bacheca':'Vedi prenotazioni')}</div></div>`).join(''):
      '<p>Nessun nuovo avviso.</p>')+
    (retained.length?`<h3>Storico · ${e(h.c.name)}</h3>`+retained.map(n=>`<div class="notice"><b>${e(n.text)}</b><small>${shortDate(n.at)}</small></div>`).join(''):'');
  items.forEach((n,i)=>{
    area.querySelector('[data-al="item'+i+'"]').onclick=async()=>{
      try{await h.selectCenter(n.centerId,n.tab)}catch(err){h.toast(err.message)}
    };
  });
  save(historyKey(s),h.c.notifications.at(-1)?.id||'');
  mark(s);
}
export async function openAlerts(h){
  if(!h.u?.id)return h.login();
  if(h.tap&&window.courtsAuth?.inbox){
    location.assign('/area?vista='+(h.staff?'centri':'mine')+'&pannello=avvisi');
    return;
  }
  syncAlerts(h);
  const s=live;
  const form=h.modal('Avvisi e notifiche',`<div class="row">${button('prefs','Preferenze notifiche',true)}${button('reload','Aggiorna')}</div>
    <div data-inbox class="stack" role="status">Controllo gli avvisi…</div>`);
  form.querySelector('[data-al=prefs]').onclick=()=>alertSettings(h);
  form.querySelector('[data-al=reload]').onclick=()=>openAlerts(h);
  s.loading=true;
  try{
    const data=await refresh(s);
    if(!data||!form.isConnected)return;
    show(s,form,data);
    const ids=data.items.filter(x=>!x.read).map(x=>x.id);
    if(ids.length)await refresh(s,{type:'alerts.read',version:data.revision,ids});
  }catch(error){
    if(form.isConnected&&active(s)){
      if(form.querySelector('[data-inbox]').textContent==='Controllo gli avvisi…')show(s,form,{items:[],prefs:{}});
      h.toast(error.message||'Riprova tra poco.');
    }
  }finally{s.loading=false}
}
const unique=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'it'));
export async function alertSettings(h){
  if(!h.u?.id)return h.login();
  syncAlerts(h);
  const s=live,e=h.esc;
  const loading=h.modal('Preferenze notifiche','<p role="status">Carico le tue preferenze…</p>');
  let data,centers;s.loading=true;
  try{[data,centers]=await Promise.all([refresh(s),h.alertCenters?h.alertCenters():h.centers])}
  catch(error){if(loading.isConnected)loading.querySelector('p').textContent=error.message;return}
  finally{s.loading=false}
  if(!loading.isConnected||!active(s)||!data)return;
  const p=data.prefs,cities=unique([...centers.map(c=>c.city),...p.cities]);
  const sports=unique([...centers.flatMap(c=>c.sports||[]),p.sport]);
  const staff=centers.some(c=>['owner','manager','staff'].includes(c.role));
  const tick=(key,title,desc)=>`<div><label class="tick"><input type="checkbox" name="${key}" ${p[key]?'checked':''}>${title}</label><small>${desc}</small></div>`;
  let push,device=devices(s),allowed=system()&&Notification.permission!=='denied';
  if(h.tap){
    try{
      await s.renew;
      push=await import('./tap-push.mjs');
      device=await push.inspectPush(h.u.id);
    }catch{device={hint:'Avvisi sul dispositivo momentaneamente non disponibili. Riprova più tardi.'}}
    if(!active(s)||!loading.isConnected)return;
    allowed=!!device.available;
  }
  const f=h.modal('Preferenze notifiche',`
    <p>Ricevi gli avvisi nella campanella di ${h.tap?'Tap&amp;Play':'Campi Aperti'}. Lo storico del centro rimane disponibile.</p>
    ${staff?tick('staff','Centri che gestisco','Nuove prenotazioni, variazioni, disdette e richieste allo staff.'):''}
    ${tick('bookings','Le mie prenotazioni','Conferme, modifiche, promemoria e aggiornamenti sulle iscrizioni.')}
    ${tick('games','Partite aperte in zona','Quando manca un giocatore o si libera un posto.')}
    <div class="card stack" data-area>
      <b>Comuni di interesse</b>
      <div style="max-height:23vh;overflow:auto;display:grid;gap:8px">${cities.map(c=>`<label class="tick"><input type="checkbox" name="cities" value="${e(c)}" ${(p.cities.length?p.cities.includes(c):c===h.c.city)?'checked':''}>${e(c)}</label>`).join('')}</div>
      <label>Sport<select name="sport"><option value="">Tutti gli sport</option>${sports.map(s=>`<option value="${e(s)}" ${s===p.sport?'selected':''}>${e(s)}</option>`).join('')}</select></label>
    </div>
    <div><label class="tick"><input type="checkbox" name="device" ${allowed?'':'disabled'} ${allowed&&device.enabled&&Notification.permission==='granted'?'checked':''}> Avvisi su questo dispositivo</label>
    <small>${h.tap?e(device.hint):allowed?'Serve il permesso del browser. Gli avvisi funzionano con l’app aperta.':system()?'Consenso negato. Puoi riattivarlo nelle impostazioni del browser.':'Questo browser non supporta gli avvisi di sistema.'}</small></div>
    ${h.tap&&device.enabled?button("test","Invia una notifica di prova")+'<small data-test-result role="status"></small>':''}
    <button class="btn primary" type="submit">Salva preferenze</button>`,async (values,form)=>{
      if(!active(s))throw Error('Riapri le preferenze con il tuo account.');
      const prefs={staff:staff&&!!values.staff,bookings:!!values.bookings,games:!!values.games,
        cities:new FormData(form).getAll('cities'),sport:values.sport||''};
      if(prefs.games&&(!prefs.cities.length||prefs.cities.length>20))throw Error('Seleziona da 1 a 20 comuni.');
      if(values.device&&!prefs.staff&&!prefs.bookings&&!prefs.games&&!(h.tap&&!staff&&p.staff))throw Error('Seleziona almeno un tipo di avviso.');
      let enabled=false;
      s.saving=true;
      try{
        if(values.device&&allowed){
          try{enabled=Notification.permission==='granted'||await Notification.requestPermission()==='granted'}catch{}
        }
        if(!active(s)||!form.isConnected)return false;
        const result=await refresh(s,{type:'alerts.save',prefs,version:data.revision});
        if(!result||!form.isConnected)return false;
        if(h.tap){
          let message='Preferenze salvate';
          try{
            if(device.available){
              if(values.device&&!enabled)message='Avvisi in campanella salvati. Consenti le notifiche nel browser per riceverle anche a sito chiuso.';
              else {
                await push.setPush(h.u.id,device,enabled);
                if(enabled)message='Avvisi attivi anche a sito chiuso';
                else if(device.enabled)message='Notifiche disattivate su questo dispositivo';
              }
            }
          }catch(err){
            if(active(s)&&form.isConnected){
              h.close();
              h.modal('Avvisi del dispositivo',`<p>Le preferenze della campanella sono salvate.</p><p role="status">${e(err.name==='Error'?err.message:'Non riesco ad aggiornare questo dispositivo. Verifica le autorizzazioni del browser e riprova.')}</p>${button('retry','Riapri preferenze',true)}`).querySelector('[data-al=retry]').onclick=()=>alertSettings(h);
            }
            return false;
          }
          if(active(s)&&form.isConnected){h.close();h.toast(message)}
          return false;
        }
        const stored=save(s.id+':device',{enabled,since:result.now,ids:result.items.map(i=>i.id)});
        h.close();
        h.toast(values.device&&(!stored||!enabled)?'Preferenze salvate. Gli avvisi restano disponibili nella campanella.':'Preferenze salvate');
        return false;
      }finally{s.saving=false}
    });
  const test=f.querySelector('[data-al=test]');
  if(test)test.onclick=async()=>{
    if(!active(s))return;
    const result=f.querySelector('[data-test-result]');
    test.disabled=true;
    result.textContent='Prova in corso…';
    try{await push.testPush(h.u.id,device);result.textContent='Richiesta inviata. Controlla le notifiche su questo dispositivo.'}
    catch(err){result.textContent=err.message||'Riprova tra poco.'}
    finally{test.disabled=false}
  };
  const update=()=>{f.querySelector('[data-area]').hidden=!f.elements.namedItem('games').checked};
  f.elements.namedItem('games').onchange=update;update();
}
