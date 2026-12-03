"""Prepare microDuck assets for the web simulator.

Source: pollen-robotics/microduck_rl (MJCF: Apache-2.0, STL meshes: CC BY-NC-SA 4.0
(c) Pollen Robotics). This script MODIFIES the meshes (decimation) and the MJCF
(BAM-ready motor actuators), see public/assets/microduck/ATTRIBUTION.md.

Usage:  python tools/prepare_assets.py <microduck_rl/src/mjlab_microduck/robot/microduck> <out_dir>
"""
import json
import os
import re
import shutil
import struct
import sys

import numpy as np
import mujoco
import fast_simplification

SRC = sys.argv[1]
OUT = sys.argv[2]
MESH_OUT = os.path.join(OUT, "meshes")
os.makedirs(MESH_OUT, exist_ok=True)

VARIANTS = [
    "robot_walk",
    "robot_groundcontact",
    "robot_groundcontact_rollers",
    "robot_walk_backlash",
    "robot_groundcontact_backlash",
    "robot_groundcontact_rollers_backlash",
]

# BAM armature per servo family (bam/params/*/m6.json)
ARMATURE = {"xl330": 0.0018077432831600838, "xl330m288t-MG": 0.0016601102383208657}
METAL = re.compile(r"(left|right)_hip_pitch|(left|right)_knee|neck_pitch")
STIFF_SOLREF_FRICTION = (-5.0e4, -2.0e2)
STIFF_SOLIMP_FRICTION = (0.99, 0.9999, 0.001, 0.5, 2.0)


def read_stl(path):
    with open(path, "rb") as f:
        data = f.read()
    if data[:5] == b"solid" and b"facet" in data[:400]:
        verts = re.findall(rb"vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)", data)
        tri = np.array(verts, dtype=np.float64).reshape(-1, 3, 3)
    else:
        n = struct.unpack("<I", data[80:84])[0]
        rec = np.frombuffer(data[84:84 + n * 50], dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]))
        tri = rec["v"].astype(np.float64)
    pts = tri.reshape(-1, 3)
    # weld duplicate vertices
    q = np.round(pts / 1e-7).astype(np.int64)
    _, idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    verts = pts[idx]
    faces = inv.reshape(-1, 3)
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    return verts, faces


def write_stl(path, verts, faces):
    tri = verts[faces].astype(np.float32)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    n = (n / np.where(ln > 0, ln, 1)).astype(np.float32)
    rec = np.zeros(len(faces), dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]))
    rec["n"] = n
    rec["v"] = tri
    with open(path, "wb") as f:
        f.write(b"microduck mesh (decimated, CC BY-NC-SA 4.0 Pollen Robotics)".ljust(80, b" "))
        f.write(struct.pack("<I", len(faces)))
        f.write(rec.tobytes())


def decimate(name):
    src = os.path.join(SRC, "assets", name)
    dst = os.path.join(MESH_OUT, name)
    if os.path.exists(dst):
        return
    v, f = read_stl(src)
    target_faces = 2400
    if name.startswith(("sole_", "tire", "rim")):
        target_faces = 1500
    if len(f) > target_faces:
        reduction = 1.0 - target_faces / len(f)
        v2, f2 = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int64), target_reduction=reduction)
    else:
        v2, f2 = v, f
    write_stl(dst, np.asarray(v2, dtype=np.float64), np.asarray(f2))
    print(f"  {name}: {len(f)} -> {len(f2)} faces")


meshes = set()
manifest = {}
for var in VARIANTS:
    path = os.path.join(SRC, var + ".xml")
    spec = mujoco.MjSpec.from_file(path)
    for m in spec.meshes:
        decimate(os.path.basename(m.file))
    spec.meshdir = os.path.abspath(MESH_OUT).replace("\\", "/")
    servo_joints = []
    for act in spec.actuators:
        jn = act.target
        if jn.startswith("passive_"):
            continue
        servo_joints.append(jn)
        act.set_to_motor()
        act.forcelimited = True
        act.forcerange = (-1.2, 1.2)  # replaced at runtime by the BAM voltage bound
        act.ctrllimited = False
        act.gear = [1.0, 0, 0, 0, 0, 0]
    for j in spec.joints:
        if j.name in servo_joints:
            j.damping = np.zeros((3, 1))
            j.frictionloss = 0.0
            j.solref_friction = STIFF_SOLREF_FRICTION
            j.solimp_friction = STIFF_SOLIMP_FRICTION
            j.armature = ARMATURE["xl330m288t-MG" if METAL.fullmatch(j.name) else "xl330"]
    for m in spec.meshes:
        meshes.add(os.path.basename(m.file))
    # sim settings used by microduck_rl (infer_policy.py / mjlab velocity cfg)
    spec.option.timestep = 0.005
    spec.option.iterations = 30
    spec.option.ls_iterations = 50
    xml = spec.to_xml().replace(spec.meshdir, "meshes")
    with open(os.path.join(OUT, var + ".xml"), "w", encoding="utf-8") as f:
        f.write(xml)
    model = spec.compile()
    manifest[var] = {
        "nq": model.nq, "nv": model.nv, "nu": model.nu, "nbody": model.nbody, "ngeom": model.ngeom,
        "actuators": [model.actuator(i).name for i in range(model.nu)],
        "joints": [model.joint(i).name for i in range(model.njnt)],
    }
    print(var, "nq", model.nq, "nu", model.nu, "ngeom", model.ngeom)


shutil.copy(os.path.join(SRC, "ball.xml"), os.path.join(OUT, "ball.xml"))
with open(os.path.join(OUT, "models.json"), "w") as f:
    json.dump({"variants": manifest, "meshes": sorted(meshes)}, f, indent=1)
print("done:", len(meshes), "meshes")
print("next: node tools/stl_to_json.mjs --delete-stl  (the web app loads meshes as indexed JSON)")
