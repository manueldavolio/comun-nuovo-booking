import test from "node:test";
import assert from "node:assert/strict";
import {deskService} from "../../lib/portale/desk.mjs";
import {deskLogin,localClub} from "../../lib/portale/venues.mjs";

// Exercise the production adapter against an ephemeral store, without external services.
function createStore(){
  const desks=[{id:"test",login:deskLogin,venue_id:localClub,version:1,secret_hash:null}],sessions=[];
  const from=table=>{
    const rows=table==="tp_operator_desks"?desks:sessions;
    const filters=[];
    let apply=items=>items;
    return {
      select(){return this},
      insert(value){rows.push(value);return {data:null}},
      eq(key,value){filters.push(row=>row[key]===value);return this},
      lt(key,value){filters.push(row=>row[key]<value);return this},
      update(patch){apply=items=>items.map(row=>Object.assign(row,patch));return this},
      delete(){apply=items=>items.forEach(row=>rows.splice(rows.indexOf(row),1));return this},
      async maybeSingle(){const {data}=await this;return {data:data[0]??null}},
      then(done){done({data:structuredClone(apply(rows.filter(row=>filters.every(filter=>filter(row)))))})}
    };
  };
  return {desks,sessions,from};
}
test("L’account del bar richiede l’attivazione e una nuova password invalida ogni sessione precedente",async()=>{
  const db=createStore(),service=deskService(db);
  const admin={id:"test",role:"admin"};
  const change=(version,type="desk.rotate")=>service.change(admin,{id:localClub,version,type});
  assert.deepEqual(await service.read(),{email:deskLogin,active:false,version:1});
  assert.equal(await service.login("x".repeat(24)),null);
  const first=await change(1);
  assert.ok(first.ok&&first.password);
  assert.ok(!JSON.stringify(db).includes(first.password));
  assert.equal(await change(1),null);
  assert.equal(await service.login("x".repeat(24)),null);
  const a=await service.login(first.password),b=await service.login(first.password);
  assert.ok(!JSON.stringify(db).includes(a.token));
  assert.ok(a.account.desk&&a.account.role==="operator"&&a.token!==b.token);
  assert.deepEqual(await service.resolve(a.token),a.account);
  await service.logout(a.token);
  assert.equal(await service.resolve(a.token),null);
  assert.deepEqual(await service.resolve(b.token),a.account);
  const stale=db.sessions[0];
  const second=await change(2);
  db.sessions.push(stale);
  assert.equal(await service.resolve(b.token),null);
  assert.equal(await service.login(first.password),null);
  const c=await service.login(second.password);
  assert.ok(c.token);
  db.sessions.find(s=>s.version===3).expires_at="2001-01-01T00:00:00Z";
  assert.equal(await service.resolve(c.token),null);
  const d=await service.login(second.password);
  assert.deepEqual(await change(3,"desk.disable"),{ok:true});
  assert.equal(await service.resolve(d.token),null);
  assert.equal(await service.login(second.password),null);
  assert.deepEqual(await service.read(),{email:deskLogin,active:false,version:4});
});
