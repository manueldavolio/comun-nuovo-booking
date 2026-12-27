import {registerBgtVisit} from "./bgt-report.mjs";
import {groupAction,groupView} from "./club-bgt.mjs";
import {assigned,published} from "./venues.mjs";
import {seasonOf,attendance,attendanceRows,enterClub,points,prizeAction} from "./club-play.mjs";
import {leagueAction,leagueView,leaguePlayers} from "./club-league.mjs";
import {staseraAction,staseraView,staseraPlayers} from "./club-stasera.mjs";
import {studioAction,studioView} from "./club-studio.mjs";
import {clubExport,eraseClub,pruneClub} from "./club-privacy.mjs";
import {context} from "../centri/hub.mjs";

export const emptyClub=()=>({people:[],attendance:[],events:[],claims:[],rewards:[],notifications:[],league:{},stasera:{},studio:{}});
const linked=(ctx,c,b)=>[...leaguePlayers(ctx,c,b),...staseraPlayers(ctx,c,b)];
export function clubContext(db,account,centers,clock,strong=false){
  if(!account?.id||account.desk)throw Error("Usa il tuo profilo personale.");
  const list=centers.filter(published);
  const me=db.people.find(p=>p.uid===account.id&&!p.hidden)||null;
  const canManage=id=>strong&&["admin","owner","manager"].includes(assigned(list.find(c=>c.id===id),account));
  return {db,account:strong?account:{...account,role:"player"},me,clock,centers:list,canManage,
    season:seasonOf(clock.today),id:clock.id,
    notify(pid,text){
      if(!pid||!db.people.some(p=>p.id===pid))return;
      db.notifications.unshift({id:clock.id(),at:clock.now,pid,text});
    }};
}
export function clubView(ctx){
  const {me,clock,db,centers,season,canManage}=ctx;
  const roster=centers.map(c=>({id:c.id,name:c.name,city:c.city,manage:canManage(c.id)}));
  const common={me:me?{id:me.id,alias:me.alias,code:me.code}:null,admin:ctx.account.role==="admin",centers:roster,
    today:clock.today,time:clock.time,season};
  const find=id=>centers.find(c=>c.id===id)?.name;
  const bank=me?points(ctx,me.id):null;
  const studio=studioView(ctx);
  if(db.morning?.day===clock.today)for(const r of studio.reports)r.morning=db.morning.entries.find(x=>x.id===r.id);
  return {common,bgt:groupView(ctx),club:{count:bank?.count||0,games:bank?.games||0,earned:bank?.earned.map(({date,kind})=>({date,kind}))||[],
    rewards:db.rewards.filter(r=>r.active&&find(r.centerId)).map(({id,centerId,label,cost})=>({id,centerId,center:find(centerId),label,cost})),
    claims:me?db.claims.filter(x=>x.pid===me.id&&!x.usedAt).map(({code,label,centerId,cost})=>({code,label,center:find(centerId),cost})):[],
    notices:me?db.notifications.filter(n=>n.pid===me.id).slice(0,30).map(({id,at,text})=>({id,at,text})):[]},
    attendance:attendanceRows(ctx,linked),stasera:staseraView(ctx),league:leagueView(ctx),studio};
}
export function clubAction(ctx,input){
  const t=input.type;
  if(t.startsWith("bgt."))return groupAction(ctx,input);
  if(t==="club.enter")return enterClub(ctx,input);
  if(t==="club.erase")return eraseClub(ctx,input);
  if(t==="club.attend")return attendance(ctx,input,linked);
  if(t.startsWith("club."))return prizeAction(ctx,input);
  if(t.startsWith("stasera."))return staseraAction(ctx,input);
  if(t.startsWith("league."))return leagueAction(ctx,input);
  if(t.startsWith("studio."))return studioAction(ctx,input);
  throw Error("Richiesta non valida.");
}
const reply=(object,status=200)=>Response.json(object,{status,headers:{"Cache-Control":"private, no-store"}});
const check=r=>{if(r.error)throw Error("Servizio Club non disponibile.");return r.data};
const read=async client=>check(await client.from("tp_club").select("revision,data").eq("id",1).single());
const save=async(client,row,checks)=>check(await client.rpc("tp_save_club",{p_revision:row.revision,p_data:row.data,p_checks:checks}));
export async function maintainClub(client,store,clock=context()){
  const row=await read(client),db=row.data;
  let changed=pruneClub(db,clock.today);
  if(db.cleaned!==clock.today){
    // Remove a player orphaned by deletion of their authentication account.
    for(let i=0,all=db.people.slice();i<all.length;i+=100){
      const users=all.slice(i,i+100),existing=check(await client.from("tp_portal_accounts").select("user_id").in("user_id",users.map(p=>p.uid.slice(3))));
      const kept=new Set(existing.map(a=>"tp-"+a.user_id));
      for(const me of users)if(!kept.has(me.uid))eraseClub({account:{id:me.uid},me,db,clock},{confirm:true});
    }
    db.cleaned=clock.today;changed=true;
  }
  if(store&&clock.time>="07:00"&&db.morning?.day!==clock.today){
    const centers=[];
    for(const entry of (await store.all()).filter(published)){
      const c=(await store.load(entry.id))?.data;
      if(published(c))centers.push(c);
    }
    const reports=studioView({db,clock,centers,canManage:()=>true,me:null}).reports;
    db.morning={day:clock.today,entries:reports.map(({id,count,minutes,value})=>({id,count,minutes,value,time:clock.time}))};
    changed=true;
  }
  if(changed)await save(client,row,{});
}
export async function clubEndpoint(client,store,account,input,{clock=context(),strong=false,notify=()=>{},enabled=process.env.TAP_CLUB==="enabled"}={}){
  if(!enabled)return reply({error:"Il Club non è attivo."},503);
  if(!account?.id||account.desk)return reply({error:"Accedi con il tuo profilo personale."},403);
  const type=input?.type;
  if(typeof type!=="string"||!/^[a-zA-Z]+[.][a-zA-Z]+$/.test(type))return reply({error:"Richiesta non valida."},400);
  if(type==="studio.bgtVisit")return registerBgtVisit({client,store,account,input,clock,read,save});
  const row=await read(client),db=row.data;
  pruneClub(db,clock.today);
  const rows=[];
  for(const entry of (await store.all()).filter(published)){
    const row=await store.load(entry.id);
    if(published(row?.data))rows.push(row);
  }
  const ctx=clubContext(db,account,rows.map(r=>r.data),clock,strong);
  let result;
  const conflict=()=>reply({error:"Qualcuno ha aggiornato i dati. Aggiorna il Club e riprova."},409);
  if(type!=="club.view"){
    try{
      if(type==="club.export")return reply({archive:clubExport(ctx)});
      result=clubAction(ctx,input);
    }catch(error){return reply({error:error.constructor===Error?error.message:"Verifica i dati inseriti."},400)}
    if(result?.saveCenterId){
      const target=rows.find(r=>r.id===result.saveCenterId);
      if(!target||!ctx.canManage(target.id))return reply({error:"Accesso non disponibile."},403);
      if(!await store.save(target.data,target.revision))return conflict();
    }else if(!await save(client,row,Object.fromEntries(rows.map(x=>[x.id,x.revision]))))return conflict();
    if(type.startsWith("stasera.")||result?.saveCenterId){
      try{notify(rows.map(c=>c.id))}catch{ /* The existing sweep retries eligible alerts. */ }
    }
  }
  ctx.me=ctx.db.people.find(p=>p.uid===account.id&&!p.hidden)||null;
  return reply({data:clubView(ctx),message:result?.message||result||"",...(result?.handoff?{handoff:result.handoff}:{})});
}
