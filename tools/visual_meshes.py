"""Export the original-resolution microDuck meshes for rendering only (physics keeps the decimated ones).
Writes public/assets/microduck/visual/<name>.json: vertices float32 LE + faces uint32 LE, both base64.
The viewer maps them into MuJoCo's mesh frame with mesh_pos/mesh_quat (v' = R(q)^T (v - p)).
Usage: python tools/visual_meshes.py <microduck_rl robot assets dir>"""
import sys, os, json, base64
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from prepare_assets_io import read_stl

SRC = sys.argv[1]
OUT = 'public/assets/microduck/visual'
os.makedirs(OUT, exist_ok=True)
names = json.load(open('public/assets/microduck/models.json'))['meshes']
tot = 0
for n in names:
    v, f = read_stl(os.path.join(SRC, n))
    out = {'license': 'microduck mesh, CC BY-NC-SA 4.0 (c) Pollen Robotics - non-commercial use only',
           'name': n, 'vertexCount': int(len(v)), 'faceCount': int(len(f)),
           'vertices': base64.b64encode(v.astype('<f4').tobytes()).decode(),
           'faces': base64.b64encode(f.astype('<u4').tobytes()).decode()}
    dst = os.path.join(OUT, n[:-4] + '.json')
    json.dump(out, open(dst, 'w'), separators=(',', ':'))
    tot += os.path.getsize(dst)
    print(f'{n}: {len(f)} faces')
print(f'total {tot/1e6:.1f} MB')
