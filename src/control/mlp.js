// Plain-JS runner for the official policies converted by tools/onnx_to_json.py:
// actions = Gemm_L(... ELU(Gemm_1((obs - mean) / div)) ...), weights float32 (base64 LE).
function f32(b64) {
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Float32Array(u8.buffer);
}

export class JsonMLP {
  constructor(j) {
    this.mean = f32(j.mean); this.div = f32(j.div);
    this.layers = j.layers.map(l => ({ out: l.out, in: l.in, W: f32(l.W), b: f32(l.b), elu: l.elu }));
    this.metadata = j.metadata || {};
    this.obsLen = this.mean.length; this.actLen = this.layers[this.layers.length - 1].out;
    const maxW = Math.max(...this.layers.map(l => l.out), this.obsLen);
    this.bufA = new Float32Array(maxW); this.bufB = new Float32Array(maxW);
  }
  run(obs) {
    let x = this.bufA, y = this.bufB;
    for (let i = 0; i < this.obsLen; i++) x[i] = (obs[i] - this.mean[i]) / this.div[i];
    for (const L of this.layers) {
      const { W, b } = L, nin = L.in;
      for (let o = 0; o < L.out; o++) {
        let s = b[o]; const off = o * nin;
        for (let i = 0; i < nin; i++) s += W[off + i] * x[i];
        y[o] = L.elu ? (s > 0 ? s : Math.expm1(s)) : s;
      }
      const t = x; x = y; y = t;
    }
    return Float32Array.from(x.subarray(0, this.actLen));
  }
}
