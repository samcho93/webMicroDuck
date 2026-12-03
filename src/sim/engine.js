// Physics engine: official microDuck MJCF in MuJoCo WASM + BAM M6 servo models.
import { jsonMeshToSTL } from './meshio.js';
import { JOINTS, DEFAULT_POSE, XML_PD, PHYS_DT, DECIMATION } from './constants.js';
import { BamServoBank, CommandDelay } from './bam.js';
import { buildSceneXML, ROBOT_VARIANTS, spawnHeight } from './scenes.js';

export class Engine {
  constructor(mj) {
    this.mj = mj;
    this.model = null; this.data = null;
    this.variant = 'groundcontact'; this.scenario = 'flat';
    this.actuatorMode = 'bam'; // 'bam' | 'pd'
    this.bam = new BamServoBank(JOINTS);
    this.delay = new CommandDelay(JOINTS.length, 3, 6);
    this.q = new Float64Array(14); this.dq = new Float64Array(14);
    this.tauExt = new Float64Array(14); this.tauAct = new Float64Array(14); this.dqServo = new Float64Array(14);
    this.time = 0; this.physSteps = 0;
    this.perturb = { force: [0, 0, 0], torque: [0, 0, 0], until: 0 };
    this.quake = { amp: 0.01, freq: 1.5, vert: 0.004 };
    this.gravityScale = 1;
    this.payload = 0;
    this.listeners = new Set();
    this.lastBuild = null;
  }

  static async loadAssets(mj, fetchBytes) {
    const manifest = JSON.parse(new TextDecoder().decode(await fetchBytes('models.json')));
    try { mj.FS.mkdir('/duck'); } catch (e) { /* exists */ }
    try { mj.FS.mkdir('/duck/meshes'); } catch (e) { /* exists */ }
    const files = Object.values(ROBOT_VARIANTS).map(v => v.file);
    await Promise.all([
      ...files.map(async f => mj.FS.writeFile('/duck/' + f, await fetchBytes(f))),
      // meshes ship as indexed JSON (static hosts may refuse .stl); rebuild the binary STL in MEMFS
      ...manifest.meshes.map(async m => mj.FS.writeFile('/duck/meshes/' + m, jsonMeshToSTL(JSON.parse(new TextDecoder().decode(await fetchBytes('meshes/' + m.replace(/\.stl$/, '.json'))))))),
    ]);
    return manifest;
  }

  load(variant = this.variant, scenario = this.scenario, opts = {}) {
    const mj = this.mj;
    this.variant = variant; this.scenario = scenario;
    const xml = buildSceneXML(variant, scenario, opts);
    mj.FS.writeFile('/duck/scene.xml', xml);
    if (this.data) { this.data.delete(); this.data = null; }
    if (this.model) { this.model.delete(); this.model = null; }
    this.model = mj.MjModel.from_xml_path('/duck/scene.xml');
    this.data = new mj.MjData(this.model);
    const m = this.model;
    const id = (type, name) => mj.mj_name2id(m, mj.mjtObj[type].value, name);
    this.idx = {
      qpos: [], dof: [], act: [], jnt: [], blQpos: [], blDof: [],
      trunk: id('mjOBJ_BODY', 'trunk_base'),
      imuSite: id('mjOBJ_SITE', 'imu'),
      leftFootSite: id('mjOBJ_SITE', 'left_foot'), rightFootSite: id('mjOBJ_SITE', 'right_foot'),
      mouthTip: id('mjOBJ_SITE', 'mouth_tip'), headCam: id('mjOBJ_SITE', 'head_camera'),
      floor: id('mjOBJ_GEOM', 'floor'),
      leftFootGeom: id('mjOBJ_GEOM', 'left_foot_collision'), rightFootGeom: id('mjOBJ_GEOM', 'right_foot_collision'),
      ball: id('mjOBJ_BODY', 'ball'), platform: id('mjOBJ_BODY', 'platform'),
    };
    for (const j of JOINTS) {
      const jid = id('mjOBJ_JOINT', j);
      this.idx.jnt.push(jid);
      this.idx.qpos.push(m.jnt_qposadr[jid]);
      this.idx.dof.push(m.jnt_dofadr[jid]);
      this.idx.act.push(id('mjOBJ_ACTUATOR', j));
      const bl = id('mjOBJ_JOINT', `passive_${j}_backlash`);
      this.idx.blQpos.push(bl >= 0 ? m.jnt_qposadr[bl] : -1);
      this.idx.blDof.push(bl >= 0 ? m.jnt_dofadr[bl] : -1);
    }
    this.hasBacklash = this.idx.blQpos[0] >= 0;
    const sens = (name) => { const s = id('mjOBJ_SENSOR', name); return s >= 0 ? m.sensor_adr[s] : -1; };
    this.idx.gyro = sens('imu_ang_vel'); this.idx.accel = sens('imu_accel'); this.idx.vel = sens('imu_lin_vel');
    this.isRoller = variant.startsWith('rollers');
    this.wheelDofs = ['passive_LF_wheel', 'passive_LR_wheel', 'passive_RF_wheel', 'passive_RR_wheel']
      .map(n => id('mjOBJ_JOINT', n)).filter(x => x >= 0).map(j => m.jnt_dofadr[j]);
    this.baseMass = Array.from(m.body_mass);
    this.trunkBaseMass = m.body_mass[this.idx.trunk];
    this.defaultFriction = Array.from(m.geom_friction);
    this.lastBuild = { variant, scenario, opts };
    this.applyPayload(this.payload);
    this.setGravityScale(this.gravityScale);
    this.reset('stand');
    this.emit('load');
  }

  setGravityScale(s) { this.gravityScale = s; if (this.model) this.model.opt.gravity[2] = -9.81 * s; }
  applyPayload(kg) {
    this.payload = kg;
    if (!this.model) return;
    this.model.body_mass[this.idx.trunk] = this.trunkBaseMass + kg;
  }
  setFloorFriction(mu) {
    const m = this.model;
    const g = this.idx.floor;
    if (g >= 0) m.geom_friction[g * 3] = mu;
    const t = this.mj.mj_name2id(m, this.mj.mjtObj.mjOBJ_GEOM.value, 'terrain');
    if (t >= 0) m.geom_friction[t * 3] = mu;
  }

  /** pose: 'stand' | 'sit' | 'rest' | 'faceDown' | 'faceUp' | Array(14) */
  reset(pose = 'stand', opts = {}) {
    const mj = this.mj, m = this.model, d = this.data;
    mj.mj_resetData(m, d);
    let q = DEFAULT_POSE, z = 0.12, quat = [1, 0, 0, 0];
    if (pose === 'sit') { q = [0, 0, -0.5236, 1.0472, 0, 0.5, 1.6, 0, 0, 0, 0, 0.5236, -1.0472, 0]; z = 0.075; }
    else if (pose === 'rest') { q = [0.3129, 0.4050, -0.2338, 1.5493, 0.5522, 0.9572, 1.4787, -0.0129, -0.0522, 0.0353, -0.5660, 0.2853, -1.4696, -0.4096]; z = 0.08; }
    else if (pose === 'faceDown') { z = 0.07; quat = [Math.cos(Math.PI / 4), 0, Math.sin(Math.PI / 4), 0]; }
    else if (pose === 'faceUp') { z = 0.07; quat = [Math.cos(Math.PI / 4), 0, -Math.sin(Math.PI / 4), 0]; }
    else if (Array.isArray(pose)) q = pose;
    z += spawnHeight(this.scenario);
    d.qpos[0] = opts.x ?? 0; d.qpos[1] = opts.y ?? 0; d.qpos[2] = z;
    if (opts.yaw) { const c = Math.cos(opts.yaw / 2), s = Math.sin(opts.yaw / 2); quat = mulQ([c, 0, 0, s], quat); }
    d.qpos.set(quat, 3);
    for (let i = 0; i < 14; i++) d.qpos[this.idx.qpos[i]] = q[i];
    mj.mj_forward(m, d);
    // drop so the lowest collision point touches the ground
    this.settleHeight();
    this.bam.qTarget.set(q);
    this.bam.prevTorque.fill(0);
    this.delay.reset(q);
    this.time = 0; this.physSteps = 0;
    this.readJoints();
    this.emit('reset');
  }

  settleHeight() {
    const m = this.model, d = this.data, mj = this.mj;
    let minZ = Infinity;
    for (let g = 0; g < m.ngeom; g++) {
      if (m.geom_bodyid[g] === 0) continue;
      if (!(m.geom_contype[g] & 1) && !(m.geom_conaffinity[g] & 1)) continue;
      const b = m.geom_bodyid[g];
      if (!this.isRobotBody(b)) continue;
      const r = m.geom_rbound[g];
      const zc = d.geom_xpos[g * 3 + 2];
      if (m.geom_type[g] === 7) { // mesh: use vertices
        const mid = m.geom_dataid[g];
        const va = m.mesh_vertadr[mid], vn = m.mesh_vertnum[mid];
        const R = d.geom_xmat.subarray(g * 9, g * 9 + 9);
        for (let k = 0; k < vn; k += 3) {
          const x = m.mesh_vert[(va + k) * 3], y = m.mesh_vert[(va + k) * 3 + 1], zz = m.mesh_vert[(va + k) * 3 + 2];
          const wz = zc + R[6] * x + R[7] * y + R[8] * zz;
          if (wz < minZ) minZ = wz;
        }
      } else if (zc - r < minZ) minZ = zc - r;
    }
    if (isFinite(minZ)) { d.qpos[2] += (spawnHeight(this.scenario) - minZ) + 0.0005; mj.mj_forward(m, d); }
  }

  isRobotBody(b) {
    const m = this.model;
    let r = b; let guard = 0;
    while (m.body_parentid[r] !== 0 && guard++ < 64) r = m.body_parentid[r];
    return r === this.idx.trunk;
  }

  readJoints() {
    const d = this.data;
    for (let i = 0; i < 14; i++) {
      let q = d.qpos[this.idx.qpos[i]], v = d.qvel[this.idx.dof[i]];
      if (this.hasBacklash) { q += d.qpos[this.idx.blQpos[i]]; v += d.qvel[this.idx.blDof[i]]; }
      this.q[i] = q; this.dq[i] = v;
    }
  }

  setTargets(t) { this.delay.command.set(t); }

  /** One 5 ms physics step with the selected actuator model. */
  physicsStep() {
    const mj = this.mj, m = this.model, d = this.data;
    this.readJoints();
    if (this.actuatorMode === 'bam') {
      this.delay.apply(this.bam.qTarget);
      const tau = this.bam.computeTorques(this.q, this.dq);
      // external torque seen by each servo joint (gravity/coriolis + constraints - joint friction)
      const nefc = d.nefc;
      const fric = new Float64Array(14);
      if (nefc > 0) {
        const type = d.efc_type, eid = d.efc_id, force = d.efc_force;
        const FR = 1; // mjCNSTR_FRICTION_DOF
        for (let k = 0; k < nefc; k++) {
          if (type[k] !== FR) continue;
          const j = this.idx.dof.indexOf(eid[k]);
          if (j >= 0) fric[j] += force[k];
        }
      }
      for (let i = 0; i < 14; i++) {
        const dof = this.idx.dof[i];
        this.tauExt[i] = -d.qfrc_bias[dof] + d.qfrc_constraint[dof] - fric[i];
        this.tauAct[i] = d.qfrc_actuator[dof];
        this.dqServo[i] = d.qvel[dof];
      }
      this.bam.computeFrictions(this.tauAct, this.tauExt, this.dqServo);
      const lim = Math.max(...this.bam.params.map(p => this.bam.vinEff * p.kt / p.R));
      for (let i = 0; i < 14; i++) {
        const a = this.idx.act[i], dof = this.idx.dof[i];
        d.ctrl[a] = tau[i];
        m.actuator_forcerange[a * 2] = -lim; m.actuator_forcerange[a * 2 + 1] = lim;
        m.dof_frictionloss[dof] = this.bam.frictionloss[i];
        m.dof_damping[dof] = this.bam.damping[i];
      }
    } else {
      // MuJoCo position-actuator equivalent (legacy XML 'chosen_actuator')
      this.delay.apply(this.bam.qTarget);
      for (let i = 0; i < 14; i++) {
        const a = this.idx.act[i], dof = this.idx.dof[i];
        let u = XML_PD.kp * (this.bam.qTarget[i] - this.q[i]) - XML_PD.kv * this.dq[i];
        u = Math.max(-XML_PD.forcerange, Math.min(XML_PD.forcerange, u));
        if (!this.bam.torqueEnabled[i]) u = 0;
        d.ctrl[a] = u; this.bam.torque[i] = u;
        m.actuator_forcerange[a * 2] = -XML_PD.forcerange; m.actuator_forcerange[a * 2 + 1] = XML_PD.forcerange;
        m.dof_frictionloss[dof] = XML_PD.frictionloss; m.dof_damping[dof] = XML_PD.damping;
        // keep electrical estimates meaningful
        const p = this.bam.params[i];
        const I = u / p.kt; this.bam.phaseCurrent[i] = I;
        const V = I * p.R + p.kt * this.dq[i];
        this.bam.duty[i] = Math.max(-1, Math.min(1, V / this.bam.vinEff));
        this.bam.voltage[i] = V; this.bam.supplyCurrent[i] = this.bam.duty[i] * I;
      }
    }
    // perturbation (push / drag)
    const tb = this.idx.trunk;
    for (let k = 0; k < 6; k++) d.xfrc_applied[tb * 6 + k] = 0;
    if (this.time < this.perturb.until) {
      for (let k = 0; k < 3; k++) { d.xfrc_applied[tb * 6 + k] = this.perturb.force[k]; d.xfrc_applied[tb * 6 + 3 + k] = this.perturb.torque[k]; }
    }
    if (this.dragForce) for (let k = 0; k < 3; k++) d.xfrc_applied[this.dragForce.body * 6 + k] += this.dragForce.f[k];
    // shaking platform
    if (this.idx.platform >= 0) {
      const mid = m.body_mocapid[this.idx.platform];
      const w = 2 * Math.PI * this.quake.freq, t = this.time;
      d.mocap_pos[mid * 3] = this.quake.amp * Math.sin(w * t);
      d.mocap_pos[mid * 3 + 1] = this.quake.amp * 0.7 * Math.sin(w * 1.31 * t + 1);
      d.mocap_pos[mid * 3 + 2] = -0.01 + this.quake.vert * Math.sin(w * 2.1 * t);
    }
    mj.mj_step(m, d);
    this.time += m.opt.timestep;
    this.physSteps++;
  }

  /** velocity push like training's push_by_setting_velocity (m/s, added to base vel) */
  velocityPush(vx, vy) { this.data.qvel[0] += vx; this.data.qvel[1] += vy; }
  forcePush(fx, fy, fz = 0, dur = 0.1) { this.perturb = { force: [fx, fy, fz], torque: [0, 0, 0], until: this.time + dur }; }

  // ---- sensors -------------------------------------------------------------
  trunkQuat() { const q = this.data.xquat; const b = this.idx.trunk * 4; return [q[b], q[b + 1], q[b + 2], q[b + 3]]; }
  projectedGravity() { return quatRotateInverse(this.trunkQuat(), [0, 0, -1]); }
  gyro() { const s = this.data.sensordata, a = this.idx.gyro; return [s[a], s[a + 1], s[a + 2]]; }
  accel() { const s = this.data.sensordata, a = this.idx.accel; return [s[a], s[a + 1], s[a + 2]]; }
  trunkPos() { const x = this.data.xpos, b = this.idx.trunk * 3; return [x[b], x[b + 1], x[b + 2]]; }
  baseLinVelWorld() { return [this.data.qvel[0], this.data.qvel[1], this.data.qvel[2]]; }
  baseLinVelBody() { return quatRotateInverse(this.trunkQuat(), this.baseLinVelWorld()); }
  sitePos(sid) { const x = this.data.site_xpos; return [x[sid * 3], x[sid * 3 + 1], x[sid * 3 + 2]]; }

  footContacts() {
    const d = this.data, n = d.ncon;
    let left = 0, right = 0, other = 0;
    if (n === 0) return { left, right, other };
    const cv = d.contact;
    for (let k = 0; k < n; k++) {
      const c = cv.get(k);
      const g1 = c.geom1, g2 = c.geom2;
      if (g1 === this.idx.leftFootGeom || g2 === this.idx.leftFootGeom) left++;
      else if (g1 === this.idx.rightFootGeom || g2 === this.idx.rightFootGeom) right++;
      else other++;
      c.delete?.();
    }
    cv.delete();
    return { left, right, other };
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(ev) { for (const f of this.listeners) f(ev, this); }
}

export function quatRotateInverse(q, v) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  // t = 2 * cross(xyz, v)
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  // v - w*t + cross(xyz, t)
  return [
    v[0] - w * tx + (y * tz - z * ty),
    v[1] - w * ty + (z * tx - x * tz),
    v[2] - w * tz + (x * ty - y * tx),
  ];
}
export function mulQ(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}
export function quatToEuler(q) {
  const [w, x, y, z] = q;
  const roll = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y));
  const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x))));
  const yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
  return [roll, pitch, yaw];
}
export { PHYS_DT, DECIMATION };
