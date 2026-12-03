// Minimal PPO (rsl_rl-style) in plain JavaScript: MLP actor/critic, diagonal Gaussian policy,
// GAE(λ), clipped surrogate, empirical observation normalisation, Adam.

export class MLP {
  constructor(sizes, act = 'elu', seed = 1, outScale = 1) {
    this.sizes = sizes; this.act = act;
    let s = seed;
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    this.W = []; this.b = [];
    for (let l = 0; l < sizes.length - 1; l++) {
      const nin = sizes[l], nout = sizes[l + 1];
      const g = (l === sizes.length - 2 ? outScale : Math.SQRT2) / Math.sqrt(nin);
      this.W.push(Float32Array.from({ length: nin * nout }, () => gauss() * g));
      this.b.push(new Float32Array(nout));
    }
    this.gW = this.W.map(w => new Float32Array(w.length)); this.gb = this.b.map(b => new Float32Array(b.length));
  }
  f(x) { return this.act === 'tanh' ? Math.tanh(x) : (x > 0 ? x : Math.exp(x) - 1); }
  df(y) { return this.act === 'tanh' ? 1 - y * y : (y > 0 ? 1 : y + 1); } // derivative from output
  /** forward one sample, keeping activations if cache given */
  forward(x, cache) {
    let a = x;
    if (cache) cache.length = 0, cache.push(a);
    for (let l = 0; l < this.W.length; l++) {
      const nin = this.sizes[l], nout = this.sizes[l + 1], W = this.W[l], b = this.b[l];
      const y = new Float32Array(nout);
      for (let o = 0; o < nout; o++) { let s = b[o]; const off = o * nin; for (let i = 0; i < nin; i++) s += W[off + i] * a[i]; y[o] = l < this.W.length - 1 ? this.f(s) : s; }
      a = y; if (cache) cache.push(a);
    }
    return a;
  }
  backward(cache, gout) {
    let g = gout;
    for (let l = this.W.length - 1; l >= 0; l--) {
      const nin = this.sizes[l], nout = this.sizes[l + 1], W = this.W[l], a = cache[l];
      const gW = this.gW[l], gb = this.gb[l];
      const gin = new Float32Array(nin);
      for (let o = 0; o < nout; o++) {
        const go = g[o]; if (go === 0) continue;
        gb[o] += go; const off = o * nin;
        for (let i = 0; i < nin; i++) { gW[off + i] += go * a[i]; gin[i] += go * W[off + i]; }
      }
      if (l > 0) for (let i = 0; i < nin; i++) gin[i] *= this.df(a[i]);
      g = gin;
    }
  }
  zeroGrad() { this.gW.forEach(g => g.fill(0)); this.gb.forEach(g => g.fill(0)); }
  params() { return [...this.W, ...this.b]; }
  grads() { return [...this.gW, ...this.gb]; }
  toJSON() { return { sizes: this.sizes, act: this.act, W: this.W.map(w => Array.from(w)), b: this.b.map(b => Array.from(b)) }; }
  static fromJSON(j) { const m = new MLP(j.sizes, j.act); m.W = j.W.map(w => Float32Array.from(w)); m.b = j.b.map(b => Float32Array.from(b)); return m; }
}

export class Adam {
  constructor(params, lr = 3e-4) {
    this.p = params; this.lr = lr; this.t = 0;
    this.m = params.map(p => new Float32Array(p.length)); this.v = params.map(p => new Float32Array(p.length));
  }
  step(grads, maxNorm = 1.0) {
    let n2 = 0; for (const g of grads) for (let i = 0; i < g.length; i++) n2 += g[i] * g[i];
    const sc = Math.sqrt(n2) > maxNorm ? maxNorm / Math.sqrt(n2) : 1;
    this.t++;
    const b1 = 0.9, b2 = 0.999, eps = 1e-8, c1 = 1 - b1 ** this.t, c2 = 1 - b2 ** this.t;
    this.p.forEach((p, k) => {
      const g = grads[k], m = this.m[k], v = this.v[k];
      for (let i = 0; i < p.length; i++) {
        const gi = g[i] * sc;
        m[i] = b1 * m[i] + (1 - b1) * gi; v[i] = b2 * v[i] + (1 - b2) * gi * gi;
        p[i] -= this.lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + eps);
      }
    });
    return Math.sqrt(n2);
  }
}

export class RunningNorm {
  constructor(n) { this.n = n; this.mean = new Float64Array(n); this.var = new Float64Array(n).fill(1); this.count = 1e-4; }
  update(x) {
    const c = this.count + 1;
    for (let i = 0; i < this.n; i++) { const d = x[i] - this.mean[i]; this.mean[i] += d / c; this.var[i] += (d * (x[i] - this.mean[i]) - this.var[i]) / c; }
    this.count = c;
  }
  apply(x) { const y = new Float32Array(this.n); for (let i = 0; i < this.n; i++) y[i] = Math.max(-5, Math.min(5, (x[i] - this.mean[i]) / Math.sqrt(this.var[i] + 1e-8))); return y; }
  toJSON() { return { mean: Array.from(this.mean), var: Array.from(this.var) }; }
}

export class PPO {
  constructor(obsDim, actDim, cfg = {}) {
    this.cfg = { hidden: [128, 64], lr: 5e-4, clip: 0.2, gamma: 0.99, lam: 0.95, epochs: 4, minibatches: 4, entropy: 0.002, vcoef: 1.0, initLogStd: -1.6, ...cfg };
    this.actor = new MLP([obsDim, ...this.cfg.hidden, actDim], 'elu', 7, 0.01);
    this.critic = new MLP([obsDim, ...this.cfg.hidden, 1], 'elu', 11, 1.0);
    this.logStd = new Float32Array(actDim).fill(this.cfg.initLogStd); this.gLogStd = new Float32Array(actDim);
    this.optA = new Adam([...this.actor.params(), this.logStd], this.cfg.lr);
    this.optC = new Adam(this.critic.params(), this.cfg.lr);
    this.norm = new RunningNorm(obsDim);
    this.actDim = actDim;
  }
  act(obsRaw, deterministic = false) {
    const o = this.norm.apply(obsRaw);
    const mu = this.actor.forward(o);
    const a = new Float32Array(this.actDim); let logp = 0;
    for (let j = 0; j < this.actDim; j++) {
      const sd = Math.exp(this.logStd[j]);
      const eps = deterministic ? 0 : gauss();
      a[j] = mu[j] + sd * eps;
      logp += -0.5 * eps * eps - this.logStd[j] - 0.9189385;
    }
    const v = this.critic.forward(o)[0];
    return { a, logp, v, o, mu };
  }
  /** batch: {obs[], act[], logp[], adv[], ret[]} */
  update(batch) {
    const N = batch.obs.length, mb = Math.floor(N / this.cfg.minibatches);
    const idx = Array.from({ length: N }, (_, i) => i);
    // normalise advantages
    let m = 0, s = 0; for (const a of batch.adv) m += a; m /= N; for (const a of batch.adv) s += (a - m) ** 2; s = Math.sqrt(s / N) + 1e-8;
    const adv = batch.adv.map(a => (a - m) / s);
    let piLoss = 0, vLoss = 0, kl = 0, clipFrac = 0;
    for (let ep = 0; ep < this.cfg.epochs; ep++) {
      shuffle(idx);
      for (let k = 0; k < this.cfg.minibatches; k++) {
        this.actor.zeroGrad(); this.critic.zeroGrad(); this.gLogStd.fill(0);
        for (let q = k * mb; q < (k + 1) * mb; q++) {
          const i = idx[q], o = batch.obs[i], a = batch.act[i];
          const ca = [], cc = [];
          const mu = this.actor.forward(o, ca);
          let logp = 0;
          for (let j = 0; j < this.actDim; j++) { const sd = Math.exp(this.logStd[j]), z = (a[j] - mu[j]) / sd; logp += -0.5 * z * z - this.logStd[j] - 0.9189385; }
          const ratio = Math.exp(Math.min(20, logp - batch.logp[i]));
          const A = adv[i];
          const unclipped = ratio * A, clipped = Math.max(1 - this.cfg.clip, Math.min(1 + this.cfg.clip, ratio)) * A;
          piLoss += -Math.min(unclipped, clipped) / (mb * this.cfg.minibatches * this.cfg.epochs);
          kl += (batch.logp[i] - logp) / (N * this.cfg.epochs);
          const active = unclipped <= clipped; // gradient flows through the unclipped branch
          if (!active) clipFrac += 1 / (N * this.cfg.epochs);
          const dLdLogp = active ? -A * ratio / mb : 0;
          const gmu = new Float32Array(this.actDim);
          for (let j = 0; j < this.actDim; j++) {
            const sd2 = Math.exp(2 * this.logStd[j]), d = a[j] - mu[j];
            gmu[j] = dLdLogp * d / sd2;
            this.gLogStd[j] += dLdLogp * (d * d / sd2 - 1) - this.cfg.entropy / mb;
          }
          this.actor.backward(ca, gmu);
          const v = this.critic.forward(o, cc)[0];
          const dv = this.cfg.vcoef * (v - batch.ret[i]) / mb;
          vLoss += (v - batch.ret[i]) ** 2 / (N * this.cfg.epochs);
          this.critic.backward(cc, [dv]);
        }
        this.optA.step([...this.actor.grads(), this.gLogStd]);
        this.optC.step(this.critic.grads());
        for (let j = 0; j < this.actDim; j++) this.logStd[j] = Math.max(-3, Math.min(0.5, this.logStd[j]));
      }
      if (kl > 0.03) break;
    }
    return { piLoss, vLoss, kl, clipFrac, std: Math.exp(this.logStd.reduce((a, b) => a + b, 0) / this.actDim) };
  }
  export() { return { actor: this.actor.toJSON(), norm: this.norm.toJSON(), logStd: Array.from(this.logStd) }; }
}

export function gauss() { let u = 0, v = 0; while (u === 0) u = Math.random(); v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }

/** Deterministic inference from an exported policy (used to deploy into the simulator) */
export function makeJsPolicy(exp) {
  const net = MLP.fromJSON(exp.actor);
  const mean = Float64Array.from(exp.norm.mean), vr = Float64Array.from(exp.norm.var);
  return (obs) => {
    const o = new Float32Array(obs.length);
    for (let i = 0; i < obs.length; i++) o[i] = Math.max(-5, Math.min(5, (obs[i] - mean[i]) / Math.sqrt(vr[i] + 1e-8)));
    return net.forward(o);
  };
}
