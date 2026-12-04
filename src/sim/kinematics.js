// Kinematics on the official MJCF: forward kinematics (MuJoCo mj_kinematics on a scratch MjData),
// leg inverse kinematics (damped least squares with mj_jacSite, foot kept flat), head look-at IK
// (port of microduck/kinematics head.rs: damped Gauss-Newton, finite-difference Jacobian),
// and the VL53L5CX/L8CX 8x8 ToF emulation by ray casting.
import { JOINTS, DEFAULT_POSE, JAW_PIVOT } from './constants.js';

export class Kinematics {
  constructor(engine) {
    this.e = engine;
    this.rebuild();
  }
  rebuild() {
    const mj = this.e.mj, m = this.e.model;
    if (this.scratch) this.scratch.delete();
    this.scratch = new mj.MjData(m);
    this.jacp = new mj.DoubleBuffer(3 * m.nv); this.jacr = new mj.DoubleBuffer(3 * m.nv);
    this.gid = new mj.IntBuffer(1); this.nrm = new mj.DoubleBuffer(3);
    this.tofSite = mj.mj_name2id(m, mj.mjtObj.mjOBJ_SITE.value, 'tof');
    const mt = mj.mjtObj.mjOBJ_MESH, jawMesh = mj.mj_name2id(m, mt?.value ?? mt, 'jaw');
    this.jawGeom = -1;
    for (let g = 0; g < m.ngeom && jawMesh >= 0; g++) if (m.geom_type[g] === 7 && m.geom_dataid[g] === jawMesh) { this.jawGeom = g; break; }
    this.jawMesh = jawMesh;
    this.tofBody = this.tofSite >= 0 ? m.site_bodyid[this.tofSite] : -1;
  }

  /** FK of a joint vector on a trunk fixed at the origin (identity orientation). */
  fk(q14) {
    const mj = this.e.mj, m = this.e.model, d = this.scratch;
    d.qpos.fill(0); d.qpos[3] = 1;
    for (let i = 0; i < 14; i++) d.qpos[this.e.idx.qpos[i]] = q14[i];
    mj.mj_kinematics(m, d);
    mj.mj_comPos(m, d);
    return d;
  }
  site(d, sid) { return [d.site_xpos[sid * 3], d.site_xpos[sid * 3 + 1], d.site_xpos[sid * 3 + 2]]; }
  siteMat(d, sid) { return Array.from(d.site_xmat.subarray(sid * 9, sid * 9 + 9)); }

  /** foot positions (trunk frame) for the current joint state; with mouthRad also the lower beak tip */
  feet(q14, mouthRad) {
    const d = this.fk(q14), I = this.e.idx;
    const r = { left: this.site(d, I.leftFootSite), right: this.site(d, I.rightFootSite), mouth: this.site(d, I.mouthTip), cam: this.site(d, I.headCam) };
    if (mouthRad !== undefined) r.mouthLower = this.jawCarry(d, r.mouth, Math.max(0, mouthRad));
    return r;
  }

  /** A point on the closed lower beak, carried by the jaw opening `a` rad about the mouth servo axis
   *  (the same visual model as the viewer: STL +x axis through JAW_PIVOT). The walking MJCF has no
   *  mouth joint, so this is geometry only. */
  jawCarry(d, p, a) {
    const m = this.e.model, g = this.jawGeom, mid = this.jawMesh;
    if (g < 0 || !a) return p.slice();
    const R = d.geom_xmat.subarray(g * 9, g * 9 + 9), x = d.geom_xpos.subarray(g * 3, g * 3 + 3);
    // geom-local = Rm^T (stl - pm); world = R local + x
    const [w, qx, qy, qz] = m.mesh_quat.subarray(mid * 4, mid * 4 + 4);
    const Rm = [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - w * qz), 2 * (qx * qz + w * qy),
      2 * (qx * qy + w * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - w * qx),
      2 * (qx * qz - w * qy), 2 * (qy * qz + w * qx), 1 - 2 * (qx * qx + qy * qy)];
    const pm = m.mesh_pos.subarray(mid * 3, mid * 3 + 3);
    const toLocal = (v) => [0, 1, 2].map(i => Rm[i] * v[0] + Rm[3 + i] * v[1] + Rm[6 + i] * v[2]); // Rm^T v
    const toWorld = (v) => [0, 1, 2].map(i => R[i * 3] * v[0] + R[i * 3 + 1] * v[1] + R[i * 3 + 2] * v[2]);
    const axis = toWorld(toLocal([1, 0, 0]));
    const pl = toLocal([JAW_PIVOT[0] - pm[0], JAW_PIVOT[1] - pm[1], JAW_PIVOT[2] - pm[2]]);
    const piv = toWorld(pl).map((v, i) => v + x[i]);
    const v = p.map((c, i) => c - piv[i]), c = Math.cos(a), s = Math.sin(a);
    const kv = axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2];
    const kx = [axis[1] * v[2] - axis[2] * v[1], axis[2] * v[0] - axis[0] * v[2], axis[0] * v[1] - axis[1] * v[0]];
    return v.map((vi, i) => piv[i] + vi * c + kx[i] * s + axis[i] * kv * (1 - c)); // Rodrigues
  }

  /** Leg IK: move the foot site to `target` (trunk frame) keeping its orientation as at q0.
   *  side: 'left' | 'right'. Returns the 14-joint vector. DLS on [hip_yaw..ankle]. */
  legIK(side, target, q0 = DEFAULT_POSE, iters = 60) {
    const mj = this.e.mj, m = this.e.model, I = this.e.idx;
    const q = Float64Array.from(q0);
    const sid = side === 'left' ? I.leftFootSite : I.rightFootSite;
    const js = side === 'left' ? [0, 1, 2, 3, 4] : [9, 10, 11, 12, 13];
    let d = this.fk(q);
    const R0 = this.siteMat(d, sid);
    const lambda = 1e-4;
    let err = 0;
    for (let it = 0; it < iters; it++) {
      d = this.fk(q);
      const p = this.site(d, sid), R = this.siteMat(d, sid);
      const ep = [target[0] - p[0], target[1] - p[1], target[2] - p[2]];
      // orientation error (axis-angle of R0 * R^T), small-angle approx
      const er = rotErr(R0, R);
      err = Math.hypot(...ep);
      if (err < 2e-5 && Math.hypot(...er) < 1e-3) break;
      mj.mj_jacSite(m, d, this.jacp, this.jacr, sid);
      const Jp = this.jacp.GetView(), Jr = this.jacr.GetView();
      const nv = m.nv;
      // 6 x 5 jacobian (orientation rows weighted 0.05 m/rad)
      const wr = 0.05;
      const J = [];
      for (let r = 0; r < 3; r++) J.push(js.map(j => Jp[r * nv + I.dof[j]]));
      for (let r = 0; r < 3; r++) J.push(js.map(j => wr * Jr[r * nv + I.dof[j]]));
      const e6 = [...ep, ...er.map(x => wr * x)];
      const dq = dls(J, e6, lambda);
      js.forEach((j, k) => {
        const jid = I.jnt[j];
        q[j] = clampRange(q[j] + Math.max(-0.3, Math.min(0.3, dq[k])), m.jnt_range[jid * 2], m.jnt_range[jid * 2 + 1]);
      });
    }
    return { q, err };
  }

  /** look-at IK for head_pitch/head_yaw (kinematics crate HeadFk::look_at) */
  lookAt(targetTrunk, head4) {
    const I = this.e.idx;
    const q = Float64Array.from(this.e.q);
    q[5] = DEFAULT_POSE[5] + head4[0]; q[8] = DEFAULT_POSE[8] + head4[3];
    let x = [DEFAULT_POSE[6] + head4[1], DEFAULT_POSE[7] + head4[2]];
    const TOL = 1e-4, H = 1e-5, LAMBDA = 1e-3, MAX_STEP = 0.7;
    const resid = (xv) => {
      q[6] = xv[0]; q[7] = xv[1];
      const d = this.fk(q);
      const p = this.site(d, I.headCam), R = this.siteMat(d, I.headCam);
      const v = [targetTrunk[0] - p[0], targetTrunk[1] - p[1], targetTrunk[2] - p[2]];
      const n = Math.hypot(...v) || 1;
      // express desired direction in the camera site frame; optical axis = site +x
      const lx = (R[0] * v[0] + R[3] * v[1] + R[6] * v[2]) / n;
      const ly = (R[1] * v[0] + R[4] * v[1] + R[7] * v[2]) / n;
      const lz = (R[2] * v[0] + R[5] * v[1] + R[8] * v[2]) / n;
      return [Math.atan2(ly, lx), Math.atan2(lz, lx)];
    };
    for (let it = 0; it < 30; it++) {
      const r = resid(x);
      if (Math.hypot(...r) < TOL) break;
      const J = [[0, 0], [0, 0]];
      for (let k = 0; k < 2; k++) {
        const xp = x.slice(); xp[k] += H;
        const rp = resid(xp);
        J[0][k] = (rp[0] - r[0]) / H; J[1][k] = (rp[1] - r[1]) / H;
      }
      const dx = dls(J, r.map(v => -v), LAMBDA);
      const n = Math.hypot(...dx);
      if (n > MAX_STEP) { dx[0] *= MAX_STEP / n; dx[1] *= MAX_STEP / n; }
      x = [clampRange(x[0] + dx[0], -1.5708, 1.5708), clampRange(x[1] + dx[1], -2.967, 2.967)];
    }
    return [head4[0], x[0] - DEFAULT_POSE[6], x[1] - DEFAULT_POSE[7], head4[3]];
  }

  /** 8x8 ToF zones over a 45°x45° FoV from the `tof` site (VL53L5CX/L8CX), range in m (NaN = no target) */
  tof(maxRange = 4.0) {
    const mj = this.e.mj, m = this.e.model, d = this.e.data, s = this.tofSite;
    if (s < 0) return null;
    const p = [d.site_xpos[s * 3], d.site_xpos[s * 3 + 1], d.site_xpos[s * 3 + 2]];
    const R = d.site_xmat.subarray(s * 9, s * 9 + 9);
    const out = new Float32Array(64), rays = [];
    const half = 22.5 * Math.PI / 180;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const ay = half - (c + 0.5) * (2 * half / 8), az = half - (r + 0.5) * (2 * half / 8);
      const l = [1, Math.tan(ay), Math.tan(az)];
      const n = Math.hypot(...l);
      const v = [(R[0] * l[0] + R[1] * l[1] + R[2] * l[2]) / n, (R[3] * l[0] + R[4] * l[1] + R[5] * l[2]) / n, (R[6] * l[0] + R[7] * l[1] + R[8] * l[2]) / n];
      const dist = mj.mj_ray(m, d, p, v, [1, 1, 1, 0, 1, 1], true, this.tofBody, this.gid, this.nrm);
      const ok = dist >= 0.02 && dist <= maxRange;
      out[r * 8 + c] = ok ? dist : NaN;
      const L = ok ? dist : 0.4;
      rays.push([p, [p[0] + v[0] * L, p[1] + v[1] * L, p[2] + v[2] * L]]);
    }
    return { dist: out, rays };
  }
}

function clampRange(x, lo, hi) { return lo < hi ? Math.max(lo, Math.min(hi, x)) : x; }
function rotErr(R0, R) {
  // E = R0 * R^T ; vee of skew part
  const a = (i, j) => R0[i * 3] * R[j * 3] + R0[i * 3 + 1] * R[j * 3 + 1] + R0[i * 3 + 2] * R[j * 3 + 2];
  return [0.5 * (a(2, 1) - a(1, 2)), 0.5 * (a(0, 2) - a(2, 0)), 0.5 * (a(1, 0) - a(0, 1))];
}
/** damped least squares: dq = J^T (J J^T + λI)^-1 e */
function dls(J, e, lambda) {
  const m = J.length, n = J[0].length;
  const A = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => {
    let s = 0; for (let k = 0; k < n; k++) s += J[i][k] * J[j][k]; return s + (i === j ? lambda : 0);
  }));
  const y = solve(A, e.slice());
  return Array.from({ length: n }, (_, k) => { let s = 0; for (let i = 0; i < m; i++) s += J[i][k] * y[i]; return s; });
}
function solve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    const piv = A[i][i] || 1e-12;
    for (let r = i + 1; r < n; r++) { const f = A[r][i] / piv; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / (A[i][i] || 1e-12); }
  return x;
}
export { JOINTS };
