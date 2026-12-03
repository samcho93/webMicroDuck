// PPO training loop over N parallel DuckEnv instances (runs in a Web Worker or in Node).
import { PPO } from './ppo.js';
import { DuckEnv } from './env.js';

export async function train(mj, opts, onProgress, shouldStop) {
  const { task = 'balance', nEnvs = 16, steps = 24, iters = 300, cfg = {} } = opts;
  const envs = Array.from({ length: nEnvs }, () => new DuckEnv(mj, task, opts));
  const ppo = new PPO(61, 14, cfg);
  let obs = envs.map(e => e.reset());
  const epRet = new Float64Array(nEnvs), epLen = new Float64Array(nEnvs);
  const doneRets = [], doneLens = [];
  const g = ppo.cfg.gamma, lam = ppo.cfg.lam;
  let totalSteps = 0;
  for (let it = 0; it < iters; it++) {
    if (shouldStop?.()) break;
    const t0 = performance.now();
    const B = { obs: [], act: [], logp: [], adv: [], ret: [] };
    const per = envs.map(() => ({ o: [], a: [], lp: [], v: [], r: [], d: [] }));
    for (let t = 0; t < steps; t++) {
      for (let k = 0; k < nEnvs; k++) {
        ppo.norm.update(obs[k]);
        const { a, logp, v, o } = ppo.act(obs[k]);
        const res = envs[k].step(a);
        let r = res.reward;
        if (res.timeout) r += g * ppo.critic.forward(ppo.norm.apply(res.obs))[0];
        const P = per[k];
        P.o.push(o); P.a.push(a); P.lp.push(logp); P.v.push(v); P.r.push(r); P.d.push(res.done ? 1 : 0);
        epRet[k] += res.reward; epLen[k]++;
        if (res.done) {
          doneRets.push(epRet[k]); doneLens.push(epLen[k]); if (doneRets.length > 100) { doneRets.shift(); doneLens.shift(); }
          epRet[k] = 0; epLen[k] = 0; obs[k] = envs[k].reset();
        } else obs[k] = res.obs;
      }
      totalSteps += nEnvs;
    }
    for (let k = 0; k < nEnvs; k++) {
      const P = per[k];
      let next = ppo.critic.forward(ppo.norm.apply(obs[k]))[0], gae = 0;
      const adv = new Array(steps);
      for (let t = steps - 1; t >= 0; t--) {
        const nv = t === steps - 1 ? next : P.v[t + 1];
        const nonterm = 1 - P.d[t];
        const delta = P.r[t] + g * nv * nonterm - P.v[t];
        gae = delta + g * lam * nonterm * gae;
        adv[t] = gae;
      }
      for (let t = 0; t < steps; t++) { B.obs.push(P.o[t]); B.act.push(P.a[t]); B.logp.push(P.lp[t]); B.adv.push(adv[t]); B.ret.push(adv[t] + P.v[t]); }
    }
    // push curriculum: grow the disturbance as episodes get longer
    const ml = doneLens.length ? doneLens.reduce((a, b) => a + b, 0) / doneLens.length * 0.02 : 0;
    for (const e of envs) e.pushMax = Math.min(0.4, 0.1 + 0.03 * ml);
    const tRoll = performance.now() - t0;
    const st = ppo.update(B);
    const dt = performance.now() - t0;
    const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    onProgress?.({ it, totalSteps, meanReturn: mean(doneRets), meanLen: mean(doneLens) * 0.02, sps: nEnvs * steps / (dt / 1000), pushMax: envs[0].pushMax, rollMs: tRoll, updMs: dt - tRoll, ...st }, ppo);
    await new Promise(r => setTimeout(r, 0));
  }
  return ppo;
}
