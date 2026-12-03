// Web Worker: runs PPO training on its own MuJoCo WASM instance so the main simulator keeps 60 fps.
// Messages in : {type:'start', base, opts} | {type:'stop'} | {type:'snapshot'}
// Messages out: {type:'ready'} | {type:'progress', p} | {type:'snapshot', policy} | {type:'done', policy} | {type:'error', message}
import loadMujoco from '@mujoco/mujoco';
import mujocoWasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import { Engine } from '../sim/engine.js';
import { train } from './trainer.js';

let stop = false, wantSnap = false, running = false;

self.onmessage = async (ev) => {
  const m = ev.data;
  if (m.type === 'stop') { stop = true; return; }
  if (m.type === 'snapshot') { wantSnap = true; return; }
  if (m.type !== 'start' || running) return;
  running = true; stop = false;
  try {
    const mj = await loadMujoco({ locateFile: (p) => p.endsWith('.wasm') ? mujocoWasmUrl : p });
    const fetchBytes = (p) => fetch(`${m.base}assets/microduck/${p}`).then(r => { if (!r.ok) throw new Error(`${r.status} ${p}`); return r.arrayBuffer(); }).then(b => new Uint8Array(b));
    await Engine.loadAssets(mj, fetchBytes);
    self.postMessage({ type: 'ready' });
    const ppo = await train(mj, m.opts, (p, ppo) => {
      self.postMessage({ type: 'progress', p });
      if (wantSnap || (m.opts.snapEvery && p.it > 0 && p.it % m.opts.snapEvery === 0)) {
        wantSnap = false;
        self.postMessage({ type: 'snapshot', policy: ppo.export(), it: p.it });
      }
    }, () => stop);
    self.postMessage({ type: 'done', policy: ppo.export() });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err?.stack || err) });
  }
  running = false;
};
