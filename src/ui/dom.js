// Tiny DOM helpers + canvas line chart.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

export function slider(label, { min, max, step = 0.01, value = 0, fmt = (v) => v.toFixed(2), oninput, title } = {}) {
  const out = h('output', {}, fmt(value));
  const inp = h('input', { type: 'range', min, max, step, value });
  inp.addEventListener('input', () => { const v = parseFloat(inp.value); out.textContent = fmt(v); oninput?.(v); });
  const wrap = h('div', { class: 'slider', title: title || '' }, h('label', {}, label), inp, out);
  wrap.set = (v, silent = true) => { inp.value = v; out.textContent = fmt(+v); if (!silent) oninput?.(+v); };
  wrap.input = inp;
  return wrap;
}

export function select(options, value, onchange) {
  const s = h('select', {}, ...Object.entries(options).map(([k, v]) => h('option', { value: k, selected: k === value }, typeof v === 'string' ? v : v.label)));
  s.addEventListener('change', () => onchange(s.value));
  return s;
}

export function checkbox(label, checked, onchange, title) {
  const c = h('input', { type: 'checkbox' }); c.checked = checked;
  c.addEventListener('change', () => onchange(c.checked));
  return h('label', { class: 'row', style: { gap: '6px', cursor: 'pointer' }, title: title || '' }, c, label);
}

export class Chart {
  constructor(series, { height = 120, min = null, max = null, window = 500 } = {}) {
    this.series = series; // [{name, color, get: ()=>number}]
    this.canvas = h('canvas', { class: 'chart' });
    this.canvas.style.height = height + 'px';
    this.data = series.map(() => []);
    this.window = window; this.min = min; this.max = max;
    this.legend = h('div', { class: 'legend' }, ...series.map(s => h('span', {}, h('i', { style: { background: s.color } }), s.name)));
    this.el = h('div', {}, this.legend, this.canvas);
  }
  push() {
    this.series.forEach((s, i) => { const d = this.data[i]; d.push(s.get()); if (d.length > this.window) d.shift(); });
  }
  clear() { this.data = this.series.map(() => []); }
  draw() {
    const c = this.canvas, dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    if (!W) return;
    if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    let lo = this.min, hi = this.max;
    if (lo == null || hi == null) {
      let a = Infinity, b = -Infinity;
      for (const d of this.data) for (const v of d) { if (v < a) a = v; if (v > b) b = v; }
      if (!isFinite(a)) { a = -1; b = 1; }
      if (b - a < 1e-6) { a -= 0.5; b += 0.5; }
      const pad = (b - a) * 0.08; lo = lo ?? a - pad; hi = hi ?? b + pad;
    }
    g.strokeStyle = '#1f2933'; g.lineWidth = 1; g.font = '10px monospace'; g.fillStyle = '#6b7885';
    for (let k = 0; k <= 4; k++) { const y = 4 + (H - 8) * k / 4; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.fillText((hi - (hi - lo) * k / 4).toPrecision(3), 3, y - 2 < 9 ? 10 : y - 2); }
    if (lo < 0 && hi > 0) { const y = 4 + (H - 8) * (hi / (hi - lo)); g.strokeStyle = '#3a4653'; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    this.data.forEach((d, i) => {
      g.strokeStyle = this.series[i].color; g.lineWidth = 1.4; g.beginPath();
      d.forEach((v, k) => { const x = W * k / (this.window - 1), y = 4 + (H - 8) * (hi - v) / (hi - lo); k ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke();
    });
  }
}

export const fmtDeg = (v) => (v * 180 / Math.PI).toFixed(1) + '°';
