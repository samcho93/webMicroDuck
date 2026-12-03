// Rebuild a binary STL from the indexed JSON mesh written by tools/stl_to_json.mjs.
// MuJoCo then loads it from its virtual filesystem exactly as it would the original file.
export function jsonMeshToSTL(mesh) {
  const v = mesh.vertices, f = mesh.faces, n = f.length / 3;
  const buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  const header = new TextEncoder().encode((mesh.license || '').slice(0, 80));
  new Uint8Array(buf, 0, header.length).set(header);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    const o = 84 + t * 50;
    const a = f[3 * t] * 3, b = f[3 * t + 1] * 3, c = f[3 * t + 2] * 3;
    // facet normal (MuJoCo recomputes normals, but keep the file well-formed)
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
    dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
    for (const [k, idx] of [[0, a], [1, b], [2, c]]) {
      dv.setFloat32(o + 12 + k * 12, v[idx], true);
      dv.setFloat32(o + 16 + k * 12, v[idx + 1], true);
      dv.setFloat32(o + 20 + k * 12, v[idx + 2], true);
    }
  }
  return new Uint8Array(buf);
}
