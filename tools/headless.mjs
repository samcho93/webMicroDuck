import loadMujoco from '@mujoco/mujoco';
import * as ort from 'onnxruntime-web';
import fs from 'node:fs';
import { Engine, quatToEuler } from '../src/sim/engine.js';
import { PolicyBank } from '../src/control/policy.js';
import { Controller } from '../src/control/controller.js';
ort.env.wasm.numThreads = 1;
const mj = await loadMujoco();
const root = 'public/assets/microduck/';
await Engine.loadAssets(mj, async p => new Uint8Array(fs.readFileSync(root + p)));
const args = Object.fromEntries(process.argv.slice(2).map(a => a.split('=')));
const eng = new Engine(mj);
eng.actuatorMode = args.act || 'bam';
eng.load(args.variant || 'groundcontact', args.scen || 'flat');
const pol = new PolicyBank(ort, '', async f => new Uint8Array(fs.readFileSync('public/policies/' + f)));
const ctl = new Controller(eng, pol);
ctl.profile = args.profile || 'robotd';
if (args.slot) ctl.walkSlot = args.slot;
if (args.mode) { ctl.mode = args.mode; }
for (const n of ['velstand','alpha_walking','alpha_stand','sitstand','ground_pick','roulade','kick_left','kick_right','roller','crouch']) await pol.load(n);
const plan = JSON.parse(args.plan || '[[3,0,0,0],[8,0.3,0,0],[5,0,0,1.0],[4,-0.2,0.2,0]]');
const t0 = performance.now();
let T = 0;
for (const [dur, vx, vy, wz, act] of plan) {
  ctl.move(vx, vy, wz);
  if (act) { if (act === 'sit') ctl.toggleSit(); else if (act === 'push') eng.velocityPush(0.4, 0); else ctl.do(act); }
  const p0 = eng.trunkPos();
  let minz = 9, falls = 0;
  for (let k = 0; k < dur * 50; k++) {
    await ctl.step();
    for (let s = 0; s < 4; s++) eng.physicsStep();
    const p = eng.trunkPos(); minz = Math.min(minz, p[2]);
  }
  const p = eng.trunkPos(), g = eng.projectedGravity(), v = eng.baseLinVelBody();
  T += dur;
  console.log(`t=${T.toFixed(1)} cmd=(${vx},${vy},${wz}${act?','+act:''}) net=${ctl.netName} pos=(${p.map(x=>x.toFixed(3)).join(',')}) dxy=(${(p[0]-p0[0]).toFixed(2)},${(p[1]-p0[1]).toFixed(2)}) vb=(${v.map(x=>x.toFixed(2)).join(',')}) gz=${g[2].toFixed(2)} yaw=${(quatToEuler(eng.trunkQuat())[2]*57.3).toFixed(0)} minz=${minz.toFixed(3)} fallen=${ctl.fallen} state=${ctl.state} vin=${eng.bam.vinEff.toFixed(2)}`);
}
console.log('wall s', ((performance.now()-t0)/1000).toFixed(1), 'events', ctl.events.map(e=>e.t.toFixed(1)+':'+e.msg).join(' | '));
