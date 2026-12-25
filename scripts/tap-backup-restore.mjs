// Offline only. Provide TAP_BACKUP_KEY in the process environment.
// node scripts/tap-backup-restore.mjs local-copy.tpbk [--output new-private-file.json]
import {open} from "node:fs/promises";
import {readBackup} from "../lib/portale/backup.mjs";

const args=process.argv.slice(2);
if(!(args.length===1||args.length===3&&args[1]==="--output")||!args[0]||args.some(a=>a.includes("://"))){
  console.error("Uso: node scripts/tap-backup-restore.mjs copia.tpbk [--output nuovo-file.json]");
  process.exitCode=2;
}else{
  try{
    const file=await open(args[0],"r");
    let bytes;
    try{
      const meta=await file.stat();
      if(!meta.isFile()||meta.size>129*1024*1024)throw Error();
      bytes=await file.readFile();
    }finally{await file.close()}
    const archive=await readBackup(bytes,process.env.TAP_BACKUP_KEY);
    if(args.length===3){
      // A new private regular file is mandatory. Never overwrite an earlier restore.
      const out=await open(args[2],"wx",0o600);
      try{await out.writeFile(JSON.stringify(archive));await out.sync()}finally{await out.close()}
    }
    console.log(args.length===3?"Copia verificata ed esportata in locale.":"Copia verificata.");
  }catch{
    console.error("Operazione non riuscita. Controlla la chiave, la copia e l’eventuale destinazione.");
    process.exitCode=1;
  }
}
