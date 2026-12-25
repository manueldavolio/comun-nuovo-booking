import assert from 'node:assert/strict';
import test from 'node:test';
import {bindStudio,renderStudio} from '../../public/centri/studio.mjs';

// Prova il flusso della finestra grafica senza browser, rete, file o invii reali.
function setup(t,patch={},demo=false){
  const row={id:'a',title:'Calcetto a 5',description:'Un’ora di gioco',type:'offer',date:'2027-01-07',start:'20:00',end:'21:00',
    resourceId:'pal',field:'Palazzetto',sport:'Calcetto',price:4000,capacity:1,status:'live',count:0,available:true,...patch};
  const calls=[],toasts=[],labels=[],outputs=[];
  const h={tab:'studio',isStaff:true,c:{id:'valle',name:'Centro Valle',city:'Bergamo',studio:[row]},u:{id:'user',role:'owner'},
    demo,channel:true,today:'2027-01-07',time:'19:59',icon:()=>'',esc:String,date:String,eur:String,
    toast:m=>toasts.push(m),publish:()=>outputs.push('publish'),network:async a=>{calls.push(a);return state}};
  const state=structuredClone({center:h.c,u:h.u,time:h.time,today:h.today,revision:1});
  const action={dataset:{stAction:'design'},closest:()=>({dataset:{stId:row.id}})};
  const root={querySelectorAll:s=>s==='[data-st-action]'?[action]:[]};
  const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}}),measureText:s=>({width:s.length*25}),fillText:s=>labels.push(s)},
    {get:(obj,key)=>obj[key]??(()=>{})});
  const canvas={getContext:()=>ctx,toBlob:cb=>cb(new Blob(['PNG'],{type:'image/png'}))};
  const field={shape:{value:1080},theme:{value:'club'},photo:{},logo:{},caption:{}};
  const buttons={},form={isConnected:true,elements:{namedItem:key=>field[key]},querySelector:()=>canvas,querySelectorAll:()=>Object.values(buttons)};
  h.modal=(_,html)=>{
    form.html=html;
    field.caption.value=html.match(/<textarea[^>]*>([^<]*)<\/textarea>/)[1];
    for(const [,cmd] of html.matchAll(/data-st-action="(\w+)"/g))buttons[cmd]={dataset:{stAction:cmd},innerHTML:cmd};
    return form;
  };
  const nav={clipboard:{writeText:s=>outputs.push(s)},share:async data=>outputs.push(data),canShare:()=>true};
  function replace(name,value){
    const original=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true});
    t.after(()=>{if(original)Object.defineProperty(globalThis,name,original);else delete globalThis[name]});
  }
  replace('navigator',nav);
  replace('document',{querySelector:()=>root,createElement:()=>{outputs.push('download');throw Error('download')}});
  bindStudio(h);
  return {h,state,item:state.center.studio[0],nav,form,field,buttons,labels,calls,outputs,toasts,
    open:()=>action.onclick(),click:key=>buttons[key].onclick()};
}

test('Lo staff può creare la grafica solo per fasce disponibili o bozze',t=>{
  const {h}=setup(t);
  const design=/data-st-action="design"/;
  assert.match(renderStudio(h),design);
  const row=h.c.studio[0];
  row.available=false;
  assert.doesNotMatch(renderStudio(h),design);
  row.available=true;h.time=row.start;
  assert.doesNotMatch(renderStudio(h),design);
  row.available=false;row.status='draft';
  assert.match(renderStudio(h),design);
});
test('Una fascia appena occupata impedisce anche l’apertura della locandina',async t=>{
  const v=setup(t);
  v.item.available=false;
  await v.open();
  assert.equal(v.form.html,undefined);
  assert.match(v.toasts[0],/non è più disponibile/);
});
test('Controlla nuovamente tutti gli invii e blocca disponibilità perse, dati modificati ed errori di rete',async t=>{
  const v=setup(t);
  await v.open();
  assert.ok(v.labels.includes('PRENOTA ORA'));
  v.item.available=false;
  for(const key of ['share','download','copy','publish'])await v.click(key);
  assert.equal(v.toasts.length,4);
  v.item.available=true;v.item.price=3000;
  await v.click('share');
  assert.match(v.toasts.at(-1),/modificata/);
  v.item.price=4000;v.state.time=v.item.start;
  await v.click('share');
  assert.match(v.toasts.at(-1),/non è più disponibile/);
  v.state.time='18:00';v.state.u.role='player';
  await v.click('share');
  assert.match(v.toasts.at(-1),/permessi/);
  v.h.network=async()=>{throw Error('Connessione assente')};
  v.nav.canShare=()=>false;
  await v.click('share');
  assert.equal(v.toasts.at(-1),'Connessione assente');
  assert.deepEqual(v.outputs,[]);
});
test('Un cambio di centro durante la verifica annulla la condivisione',async t=>{
  const v=setup(t);
  await v.open();
  v.h.network=async()=>{v.h.c.id='altro';return v.state};
  await v.click('share');
  assert.deepEqual(v.outputs,[]);
});
test('Bozze e prova hanno un contrassegno esplicito su testo e PNG, sia post che storia',async t=>{
  const v=setup(t,{status:'draft',available:false},true);
  await v.open();
  for(const height of [1080,1920]){
    v.labels.length=0;
    v.field.shape.value=height;v.field.shape.onchange();
    assert.ok(v.labels.includes('ANTEPRIMA')&&v.labels.includes('DATI DI PROVA · BOZZA'));
    assert.ok(!v.labels.includes('PRENOTA ORA'));
  }
  assert.equal(v.buttons.publish,undefined);
  await v.click('share');
  assert.match(v.outputs[0].text,/Anteprima · Dati di prova · Bozza/);
  assert.equal(v.calls.length,0);
});
test('Una locandina di prova pubblicata nella demo rimane riconoscibile e condivisibile',async t=>{
  const v=setup(t,{},true);
  await v.open();await v.click('share');
  assert.ok(v.labels.includes('DATI DI PROVA'));
  assert.equal(v.outputs[0].files[0].type,'image/png');
  assert.equal(v.buttons.publish,undefined);
  assert.deepEqual(v.calls,[{type:'get'},{type:'get'}]);
});
test('Una modifica non pertinente non impedisce l’invio. Il secondo tocco conserva il gesto nativo',async t=>{
  const v=setup(t);
  await v.open();
  v.state.revision++;v.nav.userActivation={isActive:false};
  await v.click('share');
  assert.equal(v.outputs.length,0);
  assert.equal(v.buttons.share.textContent,'Condividi ora');
  v.nav.userActivation.isActive=true;
  await v.click('share');
  assert.equal(v.outputs[0].files[0].type,'image/png');
  await v.click('copy');await v.click('publish');
  assert.equal(v.outputs[1],v.field.caption.value);
  assert.equal(v.outputs[2],'publish');
});
