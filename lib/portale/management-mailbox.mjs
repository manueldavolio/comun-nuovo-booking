// Server-side delivery only. The caller supplies the identity read from Auth
// and the database, never an address, role or user ID from a submitted form.
export function managementMailbox(uid,login,role,env=process.env){
  const valid=value=>typeof value==="string"&&value.length<=254&&/^[^\s@,;<>\x00-\x1f]+@[^\s@,;<>\x00-\x1f]+\.[^\s@,;<>\x00-\x1f]+$/.test(value);
  if(!valid(login))throw Error("Casella non disponibile");
  if(role!=="admin"||env.VERCEL_ENV!=="production"||!env.TAP_ADMIN_OTP_ROUTE)return login;
  let cfg;
  try{cfg=JSON.parse(env.TAP_ADMIN_OTP_ROUTE)}catch{throw Error("Configurazione casella non valida")}
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(cfg?.uid)||!valid(cfg.login)||!valid(cfg.to))
    throw Error("Configurazione casella non valida");
  if(uid!==cfg.uid)return login;
  if(login.toLowerCase()!==cfg.login.toLowerCase())throw Error("Riconfermare la casella della direzione");
  return cfg.to;
}
