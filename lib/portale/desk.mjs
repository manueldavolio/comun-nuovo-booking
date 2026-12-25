import {deskIdleMs} from "../../public/centri/desk-time.mjs";
import {createHash,randomBytes,scrypt,timingSafeEqual} from "node:crypto";
import {promisify} from "node:util";
import {deskLogin,localClub} from "./venues.mjs";

const derive=promisify(scrypt);
const digest=value=>createHash("sha256").update(value).digest("hex");
const validToken=t=>typeof t==="string"&&/^[a-f0-9]{64}$/.test(t);
const identity=d=>({id:"desk-"+d.id,name:"Bar Comun Nuovo",email:d.login,desk:true,
  role:"operator",managed:true,operatorOnly:true});
function checked({data,error}){
  if(error)throw Error("Registro operatori non disponibile");
  return data;
}
const encode=(value,salt)=>derive(value,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024});

// Only server-generated, high-entropy passwords. Neither the password nor a usable
// session token is persisted. Replacing the password also changes the session version.
export function deskService(client){
  const desks=()=>client.from("tp_operator_desks");
  const sessions=()=>client.from("tp_operator_sessions");
  async function get(){
    const row=checked(await desks().select("id,login,secret_hash,version").eq("venue_id",localClub).maybeSingle());
    return row?.login===deskLogin?row:null;
  }
  return {
    async read(){
      const d=await get();
      return d?{email:d.login,version:d.version,active:!!d.secret_hash}:null;
    },
    async change(account,input){
      if(account?.role!=="admin"||account.desk||input.id!==localClub||
        !["desk.rotate","desk.disable"].includes(input.type)||!Number.isSafeInteger(input.version))return null;
      const password=input.type==="desk.rotate"?randomBytes(18).toString("base64url"):null;
      const salt=randomBytes(16).toString("hex");
      const secret_hash=password?salt+":"+(await encode(password,salt)).toString("hex"):null;
      const version=input.version+1;
      const result=checked(await desks().update({secret_hash,version,changed_by:account.id,updated_at:new Date().toISOString()})
        .eq("venue_id",localClub).eq("login",deskLogin).eq("version",input.version).select("id"));
      if(result?.length!==1)return null;
      // Previous versions are invalid even if a cleanup request fails.
      try{await sessions().delete().eq("desk_id",result[0].id).lt("version",version)}catch{}
      return password?{ok:true,password}:{ok:true};
    },
    async login(password){
      if(typeof password!=="string"||!/^[\w-]{24}$/.test(password))return null;
      const d=await get();
      if(!d?.secret_hash)return null;
      const [salt,hash]=d.secret_hash.split(":");
      const bytes=Buffer.from(hash,"hex");
      if(bytes.length!==32||!timingSafeEqual(bytes,await encode(password,salt)))return null;
      const token=randomBytes(32).toString("hex");
      const expires_at=new Date(Date.now()+12*3600*1000).toISOString();
      checked(await sessions().insert({token_hash:digest(token),desk_id:d.id,version:d.version,expires_at,last_active_at:new Date().toISOString()}));
      try{await sessions().delete().lt("expires_at",new Date().toISOString())}catch{}
      return {account:identity(d),token};
    },
    async resolve(token,active=false){
      if(!validToken(token))return null;
      const s=checked(await sessions().select("desk_id,version,expires_at,last_active_at").eq("token_hash",digest(token)).maybeSingle());
      const now=Date.now();
      if(!s||!(Date.parse(s.expires_at)>now&&Date.parse(s.last_active_at)>now-deskIdleMs))return null;
      const d=await get();
      if(!d?.secret_hash||d.id!==s.desk_id||d.version!==s.version)return null;
      // Background refresh and session checks never count as a user gesture.
      if(active){
        const changed=checked(await sessions().update({last_active_at:new Date(now).toISOString()})
          .eq("token_hash",digest(token)).eq("version",s.version).eq("last_active_at",s.last_active_at)
          .gt("expires_at",new Date(now).toISOString()).select("desk_id"));
        // Another tab may already have renewed it. Never recreate a revoked login.
        if(!changed.length)return this.resolve(token,false);
      }
      return identity(d);
    },
    async logout(token){
      if(validToken(token))checked(await sessions().delete().eq("token_hash",digest(token)));
    }
  };
}
