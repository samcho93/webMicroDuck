// Check that the JSON policies (public/policies/*.json) match the original ONNX files (policies_onnx/) under ONNX Runtime.
import fs from 'node:fs';
import * as ort from 'onnxruntime-web';
import { JsonMLP } from '../src/control/mlp.js';
ort.env.wasm.numThreads = 1;
const D = 'policies_onnx/', J = 'public/policies/';
for (const f of fs.readdirSync(D).filter(f => f.endsWith('.onnx'))) {
  const s = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(D + f)));
  const net = new JsonMLP(JSON.parse(fs.readFileSync(J + f.replace('.onnx', '.json'), 'utf8')));
  let maxd = 0, maxa = 0;
  for (let k = 0; k < 2000; k++) {
    const obs = Float32Array.from({ length: 61 }, () => (Math.random() * 2 - 1) * (k % 2 ? 3 : 0.5));
    const a = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', obs, [1, 61]) }))[s.outputNames[0]].data;
    const b = net.run(obs);
    for (let i = 0; i < 14; i++) { maxd = Math.max(maxd, Math.abs(a[i] - b[i])); maxa = Math.max(maxa, Math.abs(a[i])); }
  }
  console.log(f.padEnd(24), 'max |Δ|', maxd.toExponential(2), ' max |a|', maxa.toFixed(2));
}
