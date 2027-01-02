import test from "node:test";
import assert from "node:assert/strict";
import {operatorAgenda,operatorDestination,operatorLogin,enter,loginPage} from "../../app/gioca/account.js";
const user={id:"tp-helper",role:"player",managed:true,operatorOnly:true,operatorCenter:"comun-nuovo"};
const query="?modo=operatore";
test("Operatore · rientro solo per una sessione operatore già verificata",()=>{
  for(const s of ["",query,"?modo=gestore","?vista=operatore","?modo=gestore&vista=centri"])
    assert.equal(operatorDestination(user,s),operatorAgenda);
  for(const profile of [null,{}, {mfa:{step:"mail"}},{...user,mfa:{step:"verify"}},{...user,role:"admin"},{...user,operatorOnly:false}])
    assert.equal(operatorDestination(profile,query),"");
  assert.equal(operatorDestination({id:"desk-test",desk:true},"?vista=operatore&center=other"),operatorAgenda);
});
test("Operatore · i link giocatore, la registrazione e le verifiche esplicite restano disponibili",()=>{
  for(const s of ["?modo=registrati","?modo=recupero","?modo=giocatore","?centro=nuovo","?sicurezza=1","?vista=book","?vista=mine","?vista=account","?vista=centri&pannello=avvisi"])
    assert.equal(operatorDestination(user,s),"");
});
test("Operatore · il link all’agenda torna alla stessa sede anche dopo il login",()=>{
  const original=globalThis.location;
  const visit=href=>{
    const location=new URL(href,"https://tapandplay.it");
    location.replace=target=>visit(target);
    globalThis.location=location;
  };
  try{
    for(const suffix of ["","&center=comun-nuovo"]){
      visit(operatorAgenda+suffix);
      loginPage();
      assert.equal(location.pathname,"/accedi");
      assert.equal(location.searchParams.get("modo"),"operatore");
      enter(user);
      assert.equal(location.pathname+location.search,operatorAgenda+suffix);
    }
    visit(operatorLogin);
    enter({id:"tp-invite",role:"player",managed:false});
    assert.equal(location.pathname+location.search,"/area?vista=centri");
    visit("/accedi?modo=giocatore");
    enter(user);
    assert.equal(location.pathname+location.search,"/area?vista=mine");
  }finally{
    if(original===undefined)delete globalThis.location;
    else globalThis.location=original;
  }
});
