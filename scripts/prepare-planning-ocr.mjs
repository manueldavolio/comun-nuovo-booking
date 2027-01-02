// Self-host the Italian model, browser worker and its three LSTM variants.
// The worker selects only one core according to the device's SIMD support.
import {mkdirSync,copyFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url);
const dir=fileURLToPath(new URL("../public/portale/planning-lib/ocr-7.0.0/",import.meta.url));
mkdirSync(dir,{recursive:true});
function copy(pkg,src,name=src.split("/").at(-1)){
  const root=dirname(require.resolve(pkg+"/package.json"));
  copyFileSync(join(root,src),join(dir,name));
}
copy("tesseract.js","dist/tesseract.min.js");
copy("tesseract.js","dist/worker.min.js");
copy("tesseract.js","dist/worker.min.js.LICENSE.txt");
copy("tesseract.js","dist/tesseract.min.js.LICENSE.txt");
copy("tesseract.js","LICENSE.md","tesseract-license.txt");
for(const mode of ["","simd-","relaxedsimd-"]){
  copy("tesseract.js-core","tesseract-core-"+mode+"lstm.wasm.js");
}
copy("tesseract.js-core","LICENSE","tesseract-core-license.txt");
copy("@tesseract.js-data/ita","4.0.0_best_int/ita.traineddata.gz");
copy("@tesseract.js-data/ita","README.md","ita-model.txt");
