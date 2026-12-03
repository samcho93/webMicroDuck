// Convert the decimated binary STL meshes into indexed JSON meshes ({vertices, faces}) so they can
// be served by static hosts that refuse .stl. The simulator rebuilds a binary STL in MuJoCo's
// virtual filesystem from this JSON (src/sim/meshio.js), so the MJCF keeps referencing *.stl.
// Usage: node tools/stl_to_json.mjs [--delete-stl]
import fs from 'node:fs';
import path from 'node:path';

const DIR = 'public/assets/microduck/meshes';
const LICENSE = 'microduck mesh (decimated, modified), CC BY-NC-SA 4.0 (c) Pollen Robotics - non-commercial use only';
const del = process.argv.includes('--delete-stl');

function readBinarySTL(buf) {
  const n = buf.readUInt32LE(80);
  if (84 + n * 50 !== buf.length) throw new Error('not a binary STL');
  const map = new Map(), verts = [], faces = [];
  for (let t = 0; t < n; t++) {
    const off = 84 + t * 50 + 12; // skip normal
    const tri = [];
    for (let k = 0; k < 3; k++) {
      const x = buf.readFloatLE(off + k * 12), y = buf.readFloatLE(off + k * 12 + 4), z = buf.readFloatLE(off + k * 12 + 8);
      const key = `${x},${y},${z}`;
      let id = map.get(key);
      if (id === undefined) { id = verts.length / 3; map.set(key, id); verts.push(x, y, z); }
      tri.push(id);
    }
    faces.push(...tri);
  }
  return { verts, faces, n };
}

const files = fs.readdirSync(DIR).filter(f => f.endsWith('.stl'));
let inBytes = 0, outBytes = 0;
for (const f of files) {
  const buf = fs.readFileSync(path.join(DIR, f));
  const { verts, faces, n } = readBinarySTL(buf);
  // float32 values written with 9 significant digits round-trip exactly
  const json = JSON.stringify({ license: LICENSE, name: f, triangles: n, vertices: verts.map(v => +v.toPrecision(9)), faces });
  const out = path.join(DIR, f.replace(/\.stl$/, '.json'));
  fs.writeFileSync(out, json);
  inBytes += buf.length; outBytes += json.length;
  if (del) fs.unlinkSync(path.join(DIR, f));
}
console.log(`${files.length} meshes: ${(inBytes / 1e6).toFixed(2)} MB STL -> ${(outBytes / 1e6).toFixed(2)} MB JSON${del ? ' (STL deleted)' : ''}`);
