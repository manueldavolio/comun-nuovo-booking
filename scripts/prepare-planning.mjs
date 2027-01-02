import "./prepare-planning-ocr.mjs";
// The readers are loaded only by the import screen, never via a third-party host.
import {mkdirSync,copyFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname,join} from "node:path";
const require=createRequire(import.meta.url);
const dir="public/portale/planning-lib";
mkdirSync(dir,{recursive:true});
for(const [pkg,files] of [
  ["pdfjs-dist",{"legacy/build/pdf.min.mjs":"pdf-5.6.205.mjs","legacy/build/pdf.worker.min.mjs":"pdf-worker-5.6.205.mjs","LICENSE":"pdf-license.txt"}],
  ["xlsx",{"dist/xlsx.full.min.js":"excel-0.18.5.js","LICENSE":"excel-license.txt"}]
]){
  const root=dirname(require.resolve(pkg+"/package.json"));
  for(const [src,dest] of Object.entries(files))copyFileSync(join(root,src),join(dir,dest));
}
