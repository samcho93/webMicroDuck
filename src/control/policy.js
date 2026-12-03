// ONNX policy runner (official microDuck policy set, obs[1,61] -> actions[1,14]).
import { POLICY_FILES } from '../sim/constants.js';
import { JsonMLP } from './mlp.js';

export class PolicyBank {
  constructor(ort, baseUrl, fetchBytes) {
    this.ort = ort; this.baseUrl = baseUrl; this.fetchBytes = fetchBytes;
    this.sessions = {}; this.nets = {}; this.meta = {}; this.loading = {};
    this.custom = {}; this.js = {}; this.customActive = null;
    this.lastInferMs = 0;
  }
  async load(name) {
    if (this.sessions[name] || this.nets[name]) return this.sessions[name] || this.nets[name];
    if (this.loading[name]) return this.loading[name];
    const info = POLICY_FILES[name] || this.custom[name];
    if (!info) throw new Error('unknown policy ' + name);
    this.loading[name] = (async () => {
      if (!info.bytes) {
        // official policies ship as JSON weights (converted from ONNX by tools/onnx_to_json.py) and run in plain JS
        const net = new JsonMLP(JSON.parse(new TextDecoder().decode(await this.fetchBytes(info.file))));
        this.nets[name] = net;
        this.meta[name] = { obsLen: net.obsLen, actLen: net.actLen, onnxMeta: net.metadata };
        return net;
      }
      const bytes = info.bytes;
      const s = await this.ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      const inName = s.inputNames[0], outName = s.outputNames[0];
      this.meta[name] = { inName, outName, obsLen: info.obsLen ?? 61, actLen: info.actLen ?? 14 };
      this.sessions[name] = s;
      return s;
    })();
    return this.loading[name];
  }
  isLoaded(name) { return !!this.sessions[name] || !!this.nets[name] || !!this.js[name]; }
  /** register a plain-JS policy (trained in the browser by the PPO worker) */
  addJs(name, fn, meta = {}) { this.js[name] = fn; this.meta[name] = { obsLen: 61, actLen: 14, ...meta }; this.customActive = name; }
  addCustom(name, bytes, label, meta = {}) { this.custom[name] = { bytes, label, kind: 'perpetual', file: name + '.onnx' }; delete this.sessions[name]; delete this.nets[name]; delete this.loading[name]; delete this.js[name]; this.customMeta = { ...(this.customMeta || {}), [name]: meta }; this.customActive = name; return this.load(name).then(s => { Object.assign(this.meta[name], meta); return s; }); }
  async run(name, obs) {
    const t0 = performance.now();
    if (this.js[name]) { const a = this.js[name](obs); this.lastInferMs = performance.now() - t0; return a; }
    if (!this.nets[name] && !this.sessions[name]) await this.load(name);
    if (this.nets[name]) { const a = this.nets[name].run(obs); this.lastInferMs = performance.now() - t0; return a; }
    const s = this.sessions[name] || await this.load(name);
    const m = this.meta[name];
    const feeds = { [m.inName]: new this.ort.Tensor('float32', obs, [1, obs.length]) };
    const out = await s.run(feeds);
    this.lastInferMs = performance.now() - t0;
    return out[m.outName].data;
  }
}
