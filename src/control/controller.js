// robotd emulation: the 50 Hz control loop of the real microDuck (duck-control / robotd),
// driving the simulated servos through exactly the same observation/command contract.
import {
  JOINTS, DEFAULT_POSE, HEAD_IDX, CMD_ALPHA, HEAD_ALPHA, ACTION_LOW_PASS_HEAD_ALPHA, ACTION_LOW_PASS_LEG_ALPHA,
  STANDING_THRESHOLD, POLICY_FILES, KP_FW, BATTERY, PAD_LIMITS, BODY_CMD_MAX_Z, BODY_CMD_MAX_ANGLE,
} from '../sim/constants.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export const TUNING = {
  robotd: { walkScale: 0.9, standScale: 1.0, standGainRatio: 0.8, rollerScale: 0.8, voltageAdapt: true, lowPass: true },
  training: { walkScale: 1.0, standScale: 1.0, standGainRatio: 1.0, rollerScale: 0.8, voltageAdapt: false, lowPass: false },
};

export class Controller {
  constructor(engine, policies) {
    this.engine = engine; this.policies = policies;
    this.profile = 'robotd';
    this.walkSlot = 'velstand';     // 'velstand' | 'pair' (alpha_walking + alpha_stand)
    this.mode = 'walk';             // 'walk' | 'roller'
    this.state = 'policy';          // off | homing | hold | policy | limp | recover | manual
    this.intent = { vx: 0, vy: 0, vyaw: 0, head: [0, 0, 0, 0], body: [0, 0, 0], mouth: 0 }; // body: z, roll, pitch
    this.cmd = { twist: [0, 0, 0], head: [0, 0, 0, 0], body: [0, 0, 0] };
    this.lastAction = new Float32Array(14);
    this.prevTargets = Float64Array.from(DEFAULT_POSE);
    this.targets = Float64Array.from(DEFAULT_POSE);
    this.manualTargets = Float64Array.from(DEFAULT_POSE);
    this.obs = new Float32Array(61);
    this.skill = null;              // { name, t, duration, encoding, period, endPhase }
    this.sit = 'standing';          // standing | sitting | seated | rising
    this.sitT = 0;
    this.emotion = null;            // { name, keys, t }
    this.netName = '-';
    this.tick = 0; this.t = 0;
    this.fallen = false; this.fallTimer = 0; this.uprightTimer = 0;
    this.limpFall = true; this.limp = null;
    this.ramp = null;
    this.noise = { enabled: false, scale: 1.0, imuTiltDeg: 0, encoderBias: new Float64Array(14) };
    this.mouth = -5 * Math.PI / 180;
    this.batteryEma = 7.4;
    this.events = [];
    this.busy = false;
    this.rewardLog = null;
    this.onTick = null;
  }

  get tuning() { return TUNING[this.profile]; }
  log(msg) { this.events.push({ t: this.t, msg }); if (this.events.length > 200) this.events.shift(); }

  // ---------------- high-level API (mirrors robotd JSON-RPC) -----------------
  move(vx, vy, vyaw) {
    this.intent.vx = clamp(vx, PAD_LIMITS.vxMin, PAD_LIMITS.vxMax);
    this.intent.vy = clamp(vy, -PAD_LIMITS.vy, PAD_LIMITS.vy);
    this.intent.vyaw = clamp(vyaw, -PAD_LIMITS.vyaw, PAD_LIMITS.vyaw);
  }
  head(np, hp, hy, hr) { this.intent.head = [clamp(np, -1.1, 1.1), clamp(hp, -1.1, 1.1), clamp(hy, -1.4, 1.4), clamp(hr, -0.31, 0.31)]; }
  pose(z, roll, pitch) { this.intent.body = [clamp(z, -BODY_CMD_MAX_Z, BODY_CMD_MAX_Z), clamp(roll, -BODY_CMD_MAX_ANGLE, BODY_CMD_MAX_ANGLE), clamp(pitch, -BODY_CMD_MAX_ANGLE, BODY_CMD_MAX_ANGLE)]; }
  setMouth(open01) { this.mouthSeq = null; this.intent.mouth = clamp(open01, 0, 1); }
  /** timed beak pattern [[dt s, open 0..1], ...] on simulation time; any setMouth cancels it */
  playMouth(steps) { this.mouthSeq = steps.map(([dt, v]) => [this.t + dt, clamp(v, 0, 1)]); }

  do(name) {
    if (this.state !== 'policy') { this.log(`skill ${name} 거부: 정책이 꺼져 있음`); return false; }
    if (this.sit !== 'standing') { this.log(`skill ${name} 거부: 앉아 있음`); return false; }
    if (this.skill) { this.log(`skill ${name} 거부: ${this.skill.name} 실행 중`); return false; }
    const info = POLICY_FILES[name];
    if (!info) return false;
    if ((name === 'crouch') !== (this.mode === 'roller') && (name === 'crouch' || name === 'ground_pick')) {
      if (name === 'crouch' && this.mode !== 'roller') { this.log('crouch는 roller 모드 전용'); return false; }
    }
    if (name === 'ground_pick' && this.mode === 'roller') name = 'crouch';
    const I = POLICY_FILES[name];
    this.skill = {
      name, t: 0, duration: I.duration ?? 1.0,
      encoding: I.period ? 'phase' : 'constant', period: I.period, endPhase: 0.7, actionScale: I.actionScale,
    };
    this.policies.load(name);
    this.log(`skill: ${name} (${this.skill.duration}s)`);
    return true;
  }
  toggleSit() {
    if (this.mode === 'roller') return;
    if (this.sit === 'standing') { this.sit = 'sitting'; this.sitT = 0; this.log('sit'); this.policies.load('sitstand'); }
    else if (this.sit === 'seated' || this.sit === 'sitting') { this.sit = 'rising'; this.sitT = 0; this.log('stand up'); }
  }
  playEmotion(name, keys) { this.emotion = { name, keys, t: 0 }; this.log(`emotion: ${name}`); }

  /** Start button semantics: off → homing ramp (2 s) → (press again) policy */
  startButton() {
    if (this.state === 'off') { this.beginRamp(DEFAULT_POSE, 2.0, KP_FW, 'hold'); this.log('torque on, 2 s ramp to home'); }
    else if (this.state === 'hold' || this.state === 'homing') { this.enablePolicy(); }
    else if (this.state === 'policy') { this.state = 'hold'; this.prevTargets.set(this.targets); this.log('policy off (hold)'); }
    else if (this.state === 'manual') this.enablePolicy();
  }
  torqueOff() { this.state = 'off'; this.engine.bam.torqueEnabled.fill(0); this.skill = null; this.log('torque off (limp)'); }
  rest() { this.skill = null; this.beginRamp(REST(), 2.0, KP_FW, 'off_after'); this.log('rest pose (2 s) → torque off'); }
  enablePolicy() {
    this.engine.bam.torqueEnabled.fill(1);
    this.state = 'policy'; this.lastAction.fill(0); this.prevTargets.set(this.engine.q);
    this.log('policy on');
  }
  enterManual() {
    this.engine.bam.torqueEnabled.fill(1);
    this.manualTargets.set(this.engine.q); this.state = 'manual'; this.skill = null; this.log('manual joint mode');
  }
  beginRamp(target, dur, gain, then) {
    this.engine.bam.torqueEnabled.fill(1);
    this.engine.bam.kp.fill(gain);
    this.ramp = { from: Float64Array.from(this.engine.q), to: Float64Array.from(target), t: 0, dur, then };
    this.state = 'homing';
  }
  setMode(mode) { this.mode = mode; this.skill = null; this.sit = 'standing'; this.log(`mode: ${mode}`); }

  // ---------------- observation (duck-control obs.rs, legacy 61) -------------
  buildObservation(gyro, grav, q, dq, command13) {
    const o = this.obs;
    o[0] = gyro[0]; o[1] = gyro[1]; o[2] = gyro[2];
    o[3] = grav[0]; o[4] = grav[1]; o[5] = grav[2];
    for (let i = 0; i < 14; i++) {
      o[6 + i] = q[i] - DEFAULT_POSE[i];
      o[20 + i] = dq[i];
      o[34 + i] = this.lastAction[i];
    }
    for (let k = 0; k < 13; k++) o[48 + k] = command13[k];
    return o;
  }

  readSensors() {
    const e = this.engine;
    let gyro = e.gyro(), grav = e.projectedGravity();
    const q = Array.from(e.q), dq = Array.from(e.dq);
    if (this.noise.enabled) {
      const s = this.noise.scale, u = (a) => (Math.random() * 2 - 1) * a * s;
      gyro = gyro.map(g => g + u(0.03)); grav = grav.map(g => g + u(0.01));
      for (let i = 0; i < 14; i++) { q[i] += u(0.001) + this.noise.encoderBias[i]; dq[i] += u(0.25); }
      if (this.noise.imuTiltDeg) {
        const a = this.noise.imuTiltDeg * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
        grav = [c * grav[0] + sn * grav[2], grav[1], -sn * grav[0] + c * grav[2]];
      }
    }
    // encoder quantisation: 4096 counts/rev
    const LSB = 2 * Math.PI / 4096;
    for (let i = 0; i < 14; i++) q[i] = Math.round(q[i] / LSB) * LSB;
    return { gyro, grav, q, dq };
  }

  // ---------------- one 50 Hz tick --------------------------------------------
  async step() {
    const e = this.engine, dt = 0.02;
    this.t += dt; this.tick++;
    const sens = this.readSensors();
    const { gyro, grav } = sens;

    // battery EMA (servo reported input voltage, 0.1 V resolution)
    const vbat = Math.round(e.bam.vinEff * 10) / 10;
    this.batteryEma += 0.1 * (vbat - this.batteryEma);

    // fall verdict: gravity z > -0.5 for 200 ms
    if (grav[2] > -0.5) this.fallTimer += dt; else this.fallTimer = 0;
    const wasFallen = this.fallen;
    this.fallen = this.fallTimer >= 0.2;
    if (this.fallen && !wasFallen) this.log('FALL 감지 (gravity z > -0.5, 200 ms)');
    if (grav[2] < -0.9) this.uprightTimer += dt; else this.uprightTimer = 0;

    // command EMA smoothing
    const it = this.intent;
    let twistT = [it.vx, it.vy, it.vyaw], headT = it.head.slice(), bodyT = it.body.slice();
    if (this.emotion) {
      const f = sampleEmotion(this.emotion.keys, this.emotion.t);
      this.emotion.t += dt;
      if (!f) { this.emotion = null; }
      else { twistT = [0, 0, 0]; headT = f.head; bodyT = [f.body_z, 0, f.body_pitch]; this.intent.mouth = f.mouth; if (f.skill === 'sit' && this.sit === 'standing') this.toggleSit(); }
    }
    for (let k = 0; k < 3; k++) this.cmd.twist[k] += CMD_ALPHA * (twistT[k] - this.cmd.twist[k]);
    if (this.mode === 'roller') { // accel limit 1.0 m/s^2 on vx
      const maxDv = 1.0 * dt;
      if (this.prevVx !== undefined) this.cmd.twist[0] = this.prevVx + clamp(this.cmd.twist[0] - this.prevVx, -maxDv, maxDv);
    }
    this.prevVx = this.cmd.twist[0];
    for (let k = 0; k < 4; k++) this.cmd.head[k] += HEAD_ALPHA * (headT[k] - this.cmd.head[k]);
    for (let k = 0; k < 3; k++) this.cmd.body[k] += HEAD_ALPHA * (bodyT[k] - this.cmd.body[k]);
    if (this.mouthSeq) {
      while (this.mouthSeq.length && this.mouthSeq[0][0] <= this.t) this.intent.mouth = this.mouthSeq.shift()[1];
      if (!this.mouthSeq.length) this.mouthSeq = null;
    }
    // mouth: closed -5° .. open 30°
    this.mouth = (-5 + 35 * this.intent.mouth) * Math.PI / 180;

    let targets = null;
    const tun = this.tuning;

    if (this.state === 'off') {
      e.bam.torqueEnabled.fill(0);
      this.netName = 'torque off';
    } else if (this.state === 'homing' && this.ramp) {
      const r = this.ramp; r.t += dt;
      const a = Math.min(1, r.t / r.dur), s = a * a * (3 - 2 * a);
      targets = new Float64Array(14);
      for (let i = 0; i < 14; i++) targets[i] = r.from[i] + (r.to[i] - r.from[i]) * s;
      this.netName = `ramp ${Math.round(a * 100)}%`;
      if (a >= 1) {
        this.ramp = null;
        if (r.then === 'policy') this.enablePolicy();
        else if (r.then === 'off_after') this.torqueOff();
        else this.state = 'hold';
      }
    } else if (this.state === 'hold') {
      targets = this.prevTargets; this.netName = 'hold';
    } else if (this.state === 'manual') {
      e.bam.kp.fill(KP_FW);
      targets = this.manualTargets; this.netName = 'manual (goal position)';
    } else if (this.state === 'limp') {
      this.limp.t += dt;
      e.bam.kp.fill(50);
      targets = this.limp.hold;
      this.netName = 'limp-fall';
      const still = Math.hypot(...gyro) < 1.0;
      this.limp.stillT = still ? this.limp.stillT + dt : 0;
      if ((this.limp.stillT >= 0.2 && this.limp.t > 0.3) || this.limp.t > 1.5) {
        this.beginRamp(DEFAULT_POSE, 0.6, 160, 'policy');
        this.log('limp → 서기 자세로 600 ms 램프 (gain 160)');
      }
    } else if (this.state === 'policy') {
      // limp-fall predictor: gz' = -(wx*gy - wy*gx), extrapolate 300 ms
      if (this.limpFall && !this.skill && this.sit === 'standing') {
        const gdot = -(gyro[0] * grav[1] - gyro[1] * grav[0]);
        const pred = grav[2] + gdot * 0.3;
        if (this.armed === undefined) this.armed = 0;
        this.armed = grav[2] < -0.95 ? this.armed + dt : this.armed;
        if (grav[2] > -0.90 && gdot > 0 && pred > -0.5 && this.armed > 0.2) this.limpDeb = (this.limpDeb || 0) + dt; else this.limpDeb = 0;
        if (this.limpDeb >= 0.06) {
          this.state = 'limp'; this.limp = { t: 0, stillT: 0, hold: Float64Array.from(e.q) }; this.armed = 0; this.limpDeb = 0;
          this.log('limp-fall: 넘어짐 예측 → gain 50으로 힘 빼기');
        }
      }
      if (this.state === 'policy') targets = await this.policyTick(sens, tun);
    }

    if (targets) {
      // safety: reject NaN, clamp to [-pi, pi]
      for (let i = 0; i < 14; i++) {
        if (!Number.isFinite(targets[i])) targets[i] = this.prevTargets[i];
        targets[i] = clamp(targets[i], -Math.PI, Math.PI);
      }
      this.targets.set(targets);
      e.setTargets(targets);
    }
    this.onTick?.(this);
  }

  async policyTick(sens, tun) {
    const e = this.engine, dt = 0.02;
    let net, command = new Float32Array(13), scale, gainRatio = 1, noLpf = false;
    const twist = this.cmd.twist, mag = Math.hypot(twist[0], twist[1], twist[2]);
    if (this.skill) {
      const s = this.skill; s.t += dt;
      net = s.name;
      if (s.encoding === 'phase') {
        const ph = s.t / s.period;
        command[0] = Math.cos(2 * Math.PI * ph); command[1] = Math.sin(2 * Math.PI * ph);
        if (ph >= s.endPhase) this.endSkill();
      } else if (s.t >= s.duration) this.endSkill();
      scale = s.actionScale ?? (s.name.startsWith('kick') ? tun.standScale : 1.0);
      gainRatio = s.name.startsWith('kick') ? tun.standGainRatio : 1.0;
    } else if (this.sit !== 'standing') {
      net = 'sitstand';
      this.sitT += dt;
      command[0] = (this.sit === 'rising') ? 0.0 : 1.0;
      for (let k = 0; k < 4; k++) command[3 + k] = this.cmd.head[k];
      scale = 1.0; gainRatio = this.sit === 'rising' ? tun.standGainRatio : 1.0;
      if (this.sit === 'sitting' && this.sitT > 2.0) this.sit = 'seated';
      if (this.sit === 'rising' && this.sitT > 1.0 && (sens.grav[2] < -0.93 || this.sitT > 3.0)) { this.sit = 'standing'; this.log('standing'); }
    } else if (this.mode === 'roller') {
      net = 'roller';
      command[0] = twist[0]; command[1] = twist[1]; command[2] = twist[2];
      for (let k = 0; k < 4; k++) command[3 + k] = this.cmd.head[k];
      scale = tun.rollerScale;
    } else {
      const standing = mag < STANDING_THRESHOLD;
      const custom = this.walkSlot === 'custom' && this.policies.customActive;
      net = custom ? this.policies.customActive : this.walkSlot === 'pair' ? (standing ? 'alpha_stand' : 'alpha_walking') : 'velstand';
      command[0] = twist[0]; command[1] = twist[1]; command[2] = twist[2];
      for (let k = 0; k < 4; k++) command[3 + k] = this.cmd.head[k];
      // body block: x, y (0), z, roll, pitch, yaw (0)
      command[9] = this.cmd.body[0]; command[10] = this.cmd.body[1]; command[11] = this.cmd.body[2];
      scale = standing ? tun.standScale : tun.walkScale;
      gainRatio = standing ? tun.standGainRatio : 1.0;
      const cm = custom && this.policies.meta[net];
      if (cm) { if (cm.actionScale != null) scale = cm.actionScale; if (cm.gainRatio != null) gainRatio = cm.gainRatio; noLpf = cm.lowPass === false; }
    }
    if (!this.policies.isLoaded(net)) {
      this.policies.load(net);
      this.netName = `${net} (로딩 중)`;
      return this.prevTargets;
    }
    const obs = this.buildObservation(sens.gyro, sens.grav, sens.q, sens.dq, command);
    const act = await this.policies.run(net, obs);
    this.lastAction.set(act);
    this.lastCommand = command;
    let mult = 1;
    if (tun.voltageAdapt) mult = 7.4 / clamp(this.batteryEma, 6.0, 9.5);
    e.bam.kp.fill(KP_FW * gainRatio);
    const t = new Float64Array(14);
    for (let i = 0; i < 14; i++) t[i] = DEFAULT_POSE[i] + scale * mult * act[i];
    if (tun.lowPass && !noLpf) {
      for (let i = 0; i < 14; i++) {
        const a = HEAD_IDX.includes(i) ? ACTION_LOW_PASS_HEAD_ALPHA : ACTION_LOW_PASS_LEG_ALPHA;
        t[i] = a * t[i] + (1 - a) * this.prevTargets[i];
      }
    }
    this.prevTargets.set(t);
    this.netName = net; this.actionScale = scale * mult; this.gain = KP_FW * gainRatio;
    return t;
  }

  endSkill() {
    if (!this.skill) return;
    this.log(`skill ${this.skill.name} 종료 → 보행 정책으로 복귀`);
    this.skill = null;
    if (this.heldSkill) this.do(this.heldSkill);
  }
}

function REST() { return [0.3129, 0.4050, -0.2338, 1.5493, 0.5522, 0.9572, 1.4787, -0.0129, -0.0522, 0.0353, -0.5660, 0.2853, -1.4696, -0.4096]; }

export function sampleEmotion(keys, t) {
  if (!keys.length || t > keys[keys.length - 1].t) return null;
  let k = 0;
  while (k < keys.length - 2 && keys[k + 1].t <= t) k++;
  const a = keys[k], b = keys[Math.min(k + 1, keys.length - 1)];
  const w = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
  const l = (f) => (a[f] ?? 0) + ((b[f] ?? 0) - (a[f] ?? 0)) * w;
  return {
    head: [l('neck'), l('head_pitch'), l('head_yaw'), l('head_roll')],
    body_z: l('body_z'), body_pitch: l('body_pitch'), mouth: clamp(l('mouth'), 0, 1),
    skill: (w < 0.5 ? a.skill : b.skill) || null,
  };
}
export { JOINTS, BATTERY };
