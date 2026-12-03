import loadMujoco from '@mujoco/mujoco';
import fs from 'node:fs';
import { Engine } from '../src/sim/engine.js';
import { DuckEnv } from '../src/rl/env.js';
const mj = await loadMujoco();
await Engine.loadAssets(mj, async p => new Uint8Array(fs.readFileSync('public/assets/microduck/' + p)));
for (const [label, sd, dr] of [['zero',0,false],['zero+dr',0,true],['noise0.1',0.1,true],['noise0.37',0.37,true]]) {
  const env = new DuckEnv(mj, 'balance', {dr});
  let lens=[];
  for (let ep=0; ep<5; ep++) { env.reset(); let n=0; while(true){ const a=new Float32Array(14).map(()=>sd*(Math.random()*2-1)*1.7); const r=env.step(a); n++; if(r.done) break;} lens.push((n*0.02).toFixed(1)); }
  console.log(label, lens.join(' '));
}
