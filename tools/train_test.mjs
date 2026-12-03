import loadMujoco from '@mujoco/mujoco';
import fs from 'node:fs';
import { Engine } from '../src/sim/engine.js';
import { train } from '../src/rl/trainer.js';
const mj = await loadMujoco();
await Engine.loadAssets(mj, async p => new Uint8Array(fs.readFileSync('public/assets/microduck/' + p)));
const task = process.argv[2] || 'balance', iters = +(process.argv[3] || 60);
const ppo = await train(mj, { task, nEnvs: 16, steps: 24, iters }, (p) => {
  if (p.it % 5 === 0) console.log(`it ${p.it} steps ${p.totalSteps} ret ${p.meanReturn.toFixed(2)} len ${p.meanLen.toFixed(1)}s sps ${p.sps.toFixed(0)} roll ${p.rollMs.toFixed(0)}ms upd ${p.updMs.toFixed(0)}ms pi ${p.piLoss.toFixed(3)} v ${p.vLoss.toFixed(3)} kl ${p.kl.toFixed(4)} std ${p.std.toFixed(3)}`);
});
fs.writeFileSync('tools/policy_'+task+'.json', JSON.stringify(ppo.export()));
