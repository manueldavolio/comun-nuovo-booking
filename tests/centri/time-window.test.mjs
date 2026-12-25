import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderAdmin,bindAdmin} from '../../public/centri/admin.mjs';

const today='2027-01-05';
let sequence=0;
function fixture(t,{mobile=false,closed=false,time='16:30'}={}){
  const row=(id,resourceId,name,start,end,status='confirmed')=>({
    id,resourceId,name,date:today,start,end,status,sport:status==='block'?'':'Calcetto',
    total:status==='block'?0:5500,paid:0
  });
  const c={
    id:'comun-nuovo',name:'Comun Nuovo',series:[],waitlist:[],payments:[],closings:[],audit:[],
    closures:closed?[{id:'chiusura',from:today,until:today,reason:'Chiusura di prova'}]:[],
    resources:[{id:'pal',name:'Palazzetto',active:true},{id:'ten',name:'Tendone',active:true}],
    bookings:[
      row('early','pal','Gruppo prima delle sedici','15:00','16:00'),
      row('first','pal','Gruppo delle sedici','16:00','17:00'),
      row('cross','ten','Gruppo a cavallo','14:00','17:00'),
      row('work','pal','Blocco serale','18:00','18:30','block'),
      row('school','ten','Blocco mattutino','10:00','11:00','block'),
      row('deleted','ten','Partita annullata','20:00','21:00','cancelled')
    ]
  };
  const nav={querySelector:()=>null},sheet={addEventListener(){},isConnected:true};
  let html;
  const root={querySelector:q=>q==='.a-tools'?nav:q==='.a-sheet'&&html.includes('class="a-sheet"')?sheet:null};
  globalThis.matchMedia=()=>({matches:mobile});
  globalThis.document={querySelector:q=>q==='#a-office'?root:null};
  t.after(()=>{delete globalThis.matchMedia;delete globalThis.document});
  const h={c,today,time,ctx:{now:today+'T15:30:00Z'},single:true,staff:true,isStaff:true,
    u:{id:'gestore-'+(++sequence),role:'owner'},esc:String,eur:String,icon:()=>'',
    render(){html=renderAdmin(h);bindAdmin(h)},toast(text){assert.fail(text)}};
  h.render();
  const click=async(a,id='')=>{
    assert.ok(buttons(html).some(b=>b.includes('data-a="'+a+'"')&&(!id||b.includes('data-id="'+id+'"'))),
      'Comando assente: '+a+' '+id);
    await root.onclick({target:{closest:()=>({dataset:{a,id}})},preventDefault(){}});
  };
  return {h,sheet,click,get html(){return html}};
}

const buttons=html=>html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)||[];
const style=(tag,key)=>Number(tag.match(new RegExp(key+':\\s*([\\d.]+)px'))?.[1]);
function event(html,id){
  const matches=buttons(html).filter(b=>b.includes('data-id="'+id+'"')&&b.includes('a-event'));
  assert.equal(matches.length,1,'Evento unico in griglia · '+id);
  return matches[0];
}
function checkRows(html,expanded){
  const toggle=buttons(html).filter(b=>b.includes('data-a="morning"'));
  assert.equal(toggle.length,1);
  assert.ok(toggle[0].includes('aria-expanded="'+expanded+'"'));
  assert.equal(html.includes('Gruppo prima delle sedici'),expanded);
  assert.equal(html.includes('Blocco mattutino'),expanded);
  assert.match(html,/Gruppo delle sedici/);
  assert.match(html,/Gruppo a cavallo/);
  assert.match(html,/Blocco serale/);
  assert.doesNotMatch(html,/Partita annullata/);
  assert.match(html,/Prenotazioni[^<]*<\/small>\s*<strong>3<\/strong>/);
  assert.match(html,/Ore prenotate[^<]*<\/small>\s*<strong>5<\/strong>/);
}
function checkGrid(html,expanded){
  checkRows(html,expanded);
  assert.match(html,/class="a-sheet"/);
  assert.match(html,/class="a-hour a-last">23:00</);
  const first=expanded?9:16;
  const times=Array.from({length:(23-first)*2},(_,i)=>
    String(first+Math.floor(i/2)).padStart(2,'0')+(i%2?':30':':00'));
  for(const field of ['pal','ten']){
    const cells=buttons(html).filter(b=>b.includes('class="a-cell"')&&b.includes('data-id="'+field+'"'));
    assert.deepEqual(cells.map(b=>b.match(/data-time="([^"]+)"/)?.[1]),times,field);
  }
  assert.match(event(html,'work'),/a-stop/);
  if(expanded)assert.match(event(html,'school'),/a-stop/);
  assert.match(event(html,'cross'),/>14:00\s*–\s*17:00</);
}

for(const mobile of [false,true])test('Giorno su '+(mobile?'mobile':'desktop')+' · griglia serale, estensione al mattino e ritorno',async t=>{
  const panel=fixture(t,{mobile});
  const compact=panel.html;
  checkGrid(compact,false);
  const step=style(compact,'--step');
  assert.ok(step>0);
  const first=event(compact,'first'),cross=event(compact,'cross');
  assert.equal(style(cross,'top'),style(first,'top'));
  assert.equal(style(cross,'height'),style(first,'height'));
  assert.ok(style(first,'top')>=0&&style(first,'top')<step);
  assert.equal(panel.sheet.scrollTop,0);
  await panel.click('morning');
  checkGrid(panel.html,true);
  const full=event(panel.html,'cross');
  assert.equal(style(full,'height')-style(cross,'height'),4*step);
  assert.equal(style(full,'top')-style(cross,'top'),10*step);
  assert.equal(style(event(panel.html,'first'),'top')-style(first,'top'),14*step);
  await panel.click('morning');
  checkGrid(panel.html,false);
  assert.equal(style(event(panel.html,'cross'),'height'),style(cross,'height'));
});

test('Agenda e settimana applicano il filtro del mattino e conservano i totali completi',async t=>{
  const panel=fixture(t,{mobile:true});
  for(const view of ['agenda','week']){
    await panel.click('view',view);
    checkRows(panel.html,false);
    assert.doesNotMatch(panel.html,/class="a-sheet"/);
    await panel.click('morning');
    checkRows(panel.html,true);
    await panel.click('morning');
    checkRows(panel.html,false);
  }
  await panel.click('day',today);
  checkGrid(panel.html,false);
});

test('Il giorno chiuso conserva impegni e blocchi senza consentire nuove prenotazioni',async t=>{
  const panel=fixture(t,{closed:true});
  for(const expanded of [false,true]){
    if(expanded)await panel.click('morning');
    checkGrid(panel.html,expanded);
    assert.match(panel.html,/Centro chiuso · Chiusura di prova/);
    assert.doesNotMatch(panel.html,/data-a="(?:slot|new)"|draggable="true"/);
    assert.ok(buttons(panel.html).filter(b=>b.includes('class="a-cell"')).every(b=>b.includes('disabled')));
  }
});

test('La linea dell’ora corrente si sposta con la griglia e sparisce fuori dalla finestra e sugli altri giorni',async t=>{
  const panel=fixture(t);
  const step=style(panel.html,'--step');
  const markers=()=>[...panel.html.matchAll(/<div class="a-now"[^>]*>/g)].map(([tag])=>style(tag,'top'));
  assert.deepEqual(markers(),[step,step]);
  panel.h.time='15:30';panel.h.render();
  assert.deepEqual(markers(),[]);
  await panel.click('morning');
  assert.deepEqual(markers(),[13*step,13*step]);
  await panel.click('next');
  assert.deepEqual(markers(),[]);
  panel.h.time='23:00';
  await panel.click('today');
  assert.deepEqual(markers(),[]);
});

test('Tap&Play · cinque campi, zoom e ritorno alla vista completa con il mattino aperto',async t=>{
  const panel=fixture(t,{mobile:true,closed:true});
  panel.h.tap=true;
  for(const name of ['Eventi','Saletta palestra','Spogliatoi']){
    panel.h.c.resources.push({id:name,name,active:true});
  }
  panel.h.render();
  checkGrid(panel.html,false);
  assert.match(panel.html,/data-overview/);
  assert.match(panel.html,/--scale:1;--n:5/);
  assert.match(event(panel.html,'first'),/Gruppo delle sedici.*5500/);
  assert.doesNotMatch(panel.html,/data-a="(?:slot|new)"|draggable="true"/);
  await panel.click('zoom','25');
  assert.match(panel.html,/--scale:1.25;--n:5/);
  await panel.click('morning');
  checkGrid(panel.html,true);
  panel.sheet.scrollLeft=50;
  panel.sheet.onscroll();
  await panel.click('zoom','fit');
  assert.match(panel.html,/--scale:1;--n:5/);
  assert.equal(panel.sheet.scrollLeft,0);
  checkGrid(panel.html,true);
  assert.doesNotMatch(panel.html,/data-a="(?:slot|new)"|draggable="true"/);
});
