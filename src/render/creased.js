// Fast crease-angle normals for an indexed mesh (O(faces × valence)); three.js' toCreasedNormals is
// super-linear and takes ~1 s on a 21k-face shell. Returns a non-indexed BufferGeometry.
import * as THREE from 'three';

export function creasedGeometry(v, f, creaseAngle = Math.PI / 6) {
  const nf = f.length / 3, nv = v.length / 3, cosT = Math.cos(creaseAngle);
  const fn = new Float32Array(nf * 3); // area-weighted face normals
  for (let t = 0; t < nf; t++) {
    const a = f[3 * t] * 3, b = f[3 * t + 1] * 3, c = f[3 * t + 2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    fn[3 * t] = uy * wz - uz * wy; fn[3 * t + 1] = uz * wx - ux * wz; fn[3 * t + 2] = ux * wy - uy * wx;
  }
  // vertex -> incident faces (CSR)
  const cnt = new Uint32Array(nv + 1);
  for (let i = 0; i < f.length; i++) cnt[f[i] + 1]++;
  for (let i = 0; i < nv; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, nv), inc = new Uint32Array(f.length);
  for (let i = 0; i < f.length; i++) inc[fill[f[i]]++] = (i / 3) | 0;
  const unit = (t) => { const x = fn[3 * t], y = fn[3 * t + 1], z = fn[3 * t + 2], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  const un = new Float32Array(nf * 3);
  for (let t = 0; t < nf; t++) { const u = unit(t); un[3 * t] = u[0]; un[3 * t + 1] = u[1]; un[3 * t + 2] = u[2]; }
  const pos = new Float32Array(nf * 9), nor = new Float32Array(nf * 9);
  for (let t = 0; t < nf; t++) for (let k = 0; k < 3; k++) {
    const vi = f[3 * t + k], o = 9 * t + 3 * k;
    pos[o] = v[3 * vi]; pos[o + 1] = v[3 * vi + 1]; pos[o + 2] = v[3 * vi + 2];
    let x = 0, y = 0, z = 0;
    for (let j = cnt[vi]; j < cnt[vi + 1]; j++) {
      const s = inc[j];
      if (un[3 * s] * un[3 * t] + un[3 * s + 1] * un[3 * t + 1] + un[3 * s + 2] * un[3 * t + 2] >= cosT) { x += fn[3 * s]; y += fn[3 * s + 1]; z += fn[3 * s + 2]; }
    }
    const l = Math.hypot(x, y, z) || 1;
    nor[o] = x / l; nor[o + 1] = y / l; nor[o + 2] = z / l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}
