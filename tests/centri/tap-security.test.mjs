import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {protection} from '../../lib/portale/security-core.mjs';
const actor=randomUUID(),sid=randomUUID(),req=new Request('https://local.invalid',{headers:{'x-real-ip':'192.0.2.1','user-agent':'Mozilla Android Chrome/127 token-not-to-store'}});
const env={TAP_SECURITY_SECRET:randomBytes(32).toString('hex')};
function fake(){
  const data={tp_live_sessions:[],tp_security_events:[],tp_security_alerts:[],tp_operator_sessions:[],tp_backup_health:[],tp_backup_runs:[],tp_portal_accounts:[],tp_push_devices:[]};
  const metrics={};
  const db={
    async rpc(name,input){
      if(name==='tp_security_count'){
        assert.match(input.p_label,/^[a-f0-9]{64}$/);
        return {data:metrics[input.p_label]=(metrics[input.p_label]||0)+1};
      }
      return {data:!data.tp_live_sessions.some(x=>x.sid===input.p_sid&&x.revoked_at)};
    },
    from(name){
      let filter=[],method=null,value=null,single=false;
      const q={
        select(){return q},insert(v){value=v;method='insert';return q},update(v){value=v;method='update';return q},delete(){method='delete';return q},
        eq(k,v){filter.push(i=>i[k]===v);return q},neq(k,v){filter.push(i=>i[k]!==v);return q},is(k,v){filter.push(i=>i[k]==v);return q},
        gt(k,v){filter.push(i=>i[k]>v);return q},lte(k,v){filter.push(i=>i[k]<=v);return q},in(k,v){filter.push(i=>v.includes(i[k]));return q},
        maybeSingle(){single=true;return q},single(){single=true;return q},order(){return q},limit(){return q},
        then(ok){
          let rows=data[name].filter(x=>filter.every(f=>f(x)));
          if(method==='insert'){
            if(rows.some(x=>value.sid&&x.sid===value.sid||value.bucket&&x.bucket===value.bucket))return ok({error:{code:'23505'}});
            const item={id:randomUUID(),lease_until:new Date(1).toISOString(),...value};
            data[name].push(item);rows=[item];
          }
          if(method==='delete')data[name]=data[name].filter(x=>!rows.includes(x));
          if(method==='update')rows.forEach(x=>Object.assign(x,value));
          ok({data:single?rows[0]||null:rows,count:rows.length});
        }
      };return q;
    }
  };return {data,db,metrics};
}
test('Limite distribuito sui codici, nessuna email o rete salvata in chiaro; avviso unico',async()=>{
  const {db,data,metrics}=fake();let sent=0;
  const guard=protection(db,{env,notify:async()=>{sent++;return true}});
  const args={action:'send',email:'persona@example.invalid'};
  for(let n=0;n<3;n++)assert.equal(await guard.beforeAccess(req,args),null);
  for(let n=0;n<5;n++)assert.equal((await guard.beforeAccess(req,args)).status,429);
  assert.equal(sent,1);assert.equal(data.tp_security_alerts.length,1);
  assert.doesNotMatch(JSON.stringify({data,metrics}),/example.invalid|192.0.2.1|token-not-to-store/);
});
test('Cinque accessi falliti, avviso e registri minimizzati',async()=>{
  const {db,data}=fake();const guard=protection(db,{env});
  for(let i=0;i<6;i++)await guard.audit(req,null,'login',false,{});
  assert.equal(data.tp_security_events.length,6);
  assert.equal(data.tp_security_alerts[0].category,'attempts');
  assert.equal(data.tp_security_events[0].device,'Android · Chrome');
  assert.doesNotMatch(JSON.stringify(data),/192.0.2.1|token-not-to-store/);
});
test('Direzione e secondo fattore obbligatori, revoca selettiva e blocco al refresh',async()=>{
  const {db,data}=fake(),guard=protection(db,{env});
  const now=new Date(Date.now()+3600000).toISOString(),other=randomUUID(),outsider=randomUUID();
  data.tp_live_sessions.push(...[sid,other,outsider].map(id=>({sid:id,user_id:id===outsider?randomUUID():actor,expires_at:now})));
  const ctx={user:{id:actor},claims:{session_id:sid,aal:'aal2'}},profile={id:'tp-'+actor,role:'admin'};
  const action=(type,id)=>guard.securityEndpoint(profile,{type,id},req,ctx);
  const call=async()=>guard.checkSession(req,{id:actor},'x.'+Buffer.from(JSON.stringify({sub:actor,session_id:other})).toString('base64url')+'.x');
  assert.equal(await call(),null);
  for(const role of ['operator','player','manager'])assert.equal((await guard.securityEndpoint({...profile,role},{type:'overview'},req,ctx)).status,403);
  ctx.claims.aal='aal1';assert.equal((await action('overview')).status,403);ctx.claims.aal='aal2';
  assert.equal((await action('revoke',sid)).status,400);
  assert.equal((await action('revokeOthers')).status,200);
  assert.equal((await call()).status,401);
  assert.equal(data.tp_live_sessions.filter(r=>!r.revoked_at).length,2);
  assert.equal((await (await action('overview')).json()).sessions.length,2);
  assert.equal((await action('revoke',outsider)).status,200);
  assert.equal(data.tp_live_sessions.filter(r=>!r.revoked_at).length,1);
});
test('Postazione comune e gestionale storico, chiusura mirata e codice monouso',async()=>{
  const {db,data}=fake(),guard=protection(db,{env});
  const other=randomUUID(),desk=randomUUID();
  assert.ok(await guard.openLegacy(req,other));assert.ok(await guard.revokeLegacy(other));
  assert.equal(await guard.openLegacy(req,other),false);
  data.tp_operator_sessions.push({public_id:desk},{public_id:randomUUID()});
  const res=await guard.securityEndpoint({id:'tp-'+actor,role:'admin'},{type:'revoke',id:desk},req,{user:{id:actor},claims:{session_id:sid,aal:'aal2'}});
  assert.ok(res.ok);assert.equal(data.tp_operator_sessions.length,1);
});
