// RL environment on the real simulator stack (MuJoCo MJCF + BAM M6 + command delay),
// exposing the same 61-D observation / 14-D action contract as the official policies,
// so a policy trained here can be dropped into the walk slot of the simulated robotd.
import { Engine } from '../sim/engine.js';
import { DEFAULT_POSE } from '../sim/constants.js';
import { gauss } from './ppo.js';

export const TASKS = {
  balance: { label: '서기 균형 + 외란 회복', desc: '명령 0에서 서 있기. 1.5–3 s마다 최대 ±0.15 m/s push (커리큘럼으로 증가). 생존·upright·높이 보상, 액션 변화율 벌점.' },
  head: { label: '머리 자세 추종 + 균형', desc: 'head command(4D)를 랜덤 샘플, 머리 관절이 명령을 따라가도록 보상. 빠르게 학습되는 데모 태스크.' },
  walk: { label: '전진 보행 (vx 0.1–0.3)', desc: 'Velocity 태스크 축소판: 선속도 추종 + upright + air-time. 수백만 스텝이 필요하므로 브라우저에선 초기 학습만 관찰.' },
};

export class DuckEnv {
  constructor(mj, task = 'balance', opts = {}) {
    this.task = task;
    this.e = new Engine(mj);
    this.e.load(opts.variant || 'walk', 'flat');
    this.actionScale = opts.actionScale ?? 0.5;
    this.maxT = opts.episodeS ?? 10;
    this.dr = opts.dr ?? true;
    this.pushMax = opts.pushMax ?? 0.15;
    this.lastAction = new Float32Array(14);
    this.prevAction = new Float32Array(14);
    this.cmd = new Float32Array(13);
    this.reset();
  }
  reset() {
    const e = this.e;
    e.reset('stand');
    const d = e.data;
    if (this.dr) {
      const p = (Math.random() * 2 - 1) * 4 * Math.PI / 360, r = (Math.random() * 2 - 1) * 3 * Math.PI / 360;
      d.qpos[3] = Math.cos(p) * Math.cos(r); d.qpos[4] = Math.sin(r); d.qpos[5] = Math.sin(p); d.qpos[6] = 0;
      for (let i = 0; i < 14; i++) d.qpos[e.idx.qpos[i]] += (Math.random() * 2 - 1) * 0.03;
      e.bam.vin = 6.8 + Math.random() * 1.2;
      for (let i = 0; i < 14; i++) e.bam.kpScale[i] = 0.9 + Math.random() * 0.2;
      e.mj.mj_forward(e.model, d);
    }
    this.t = 0; this.nextPush = 2 + Math.random() * 2;
    this.lastAction.fill(0); this.prevAction.fill(0); this.cmd.fill(0);
    this.z0 = e.trunkPos()[2];
    if (this.task === 'walk') this.cmd[0] = 0.1 + Math.random() * 0.2;
    if (this.task === 'head') this.sampleHead();
    this.air = [0, 0]; this.lastContact = [true, true];
    e.readJoints();
    return this.obs();
  }
  sampleHead() { this.cmd[3] = (Math.random() * 2 - 1) * 0.5; this.cmd[4] = (Math.random() * 2 - 1) * 0.5; this.cmd[5] = (Math.random() * 2 - 1) * 0.8; this.cmd[6] = (Math.random() * 2 - 1) * 0.2; this.nextHead = this.t + 2 + Math.random() * 2; }
  obs() {
    const e = this.e, o = new Float32Array(61);
    const g = e.gyro(), gr = e.projectedGravity();
    o.set(g.map(x => x + (Math.random() * 2 - 1) * 0.03), 0); o.set(gr.map(x => x + (Math.random() * 2 - 1) * 0.01), 3);
    for (let i = 0; i < 14; i++) { o[6 + i] = e.q[i] - DEFAULT_POSE[i]; o[20 + i] = e.dq[i] + (Math.random() * 2 - 1) * 0.1; o[34 + i] = this.lastAction[i]; }
    o.set(this.cmd, 48);
    return o;
  }
  step(action) {
    const e = this.e;
    const t = new Float64Array(14);
    for (let i = 0; i < 14; i++) { const a = Math.max(-3, Math.min(3, action[i])); this.lastAction[i] = a; t[i] = DEFAULT_POSE[i] + this.actionScale * a; }
    e.setTargets(t);
    for (let s = 0; s < 4; s++) e.physicsStep();
    e.readJoints();
    this.t += 0.02;
    if (this.t >= this.nextPush && this.task !== 'head') {
      const th = Math.random() * 6.283, v = this.pushMax * Math.random();
      e.velocityPush(v * Math.cos(th), v * Math.sin(th)); this.nextPush = this.t + 1.5 + Math.random() * 1.5;
    }
    if (this.task === 'head' && this.t >= this.nextHead) this.sampleHead();
    const g = e.projectedGravity(), z = e.trunkPos()[2], w = e.gyro();
    const upright = Math.exp(-(g[0] ** 2 + g[1] ** 2) / 0.05);
    let ar = 0; for (let i = 0; i < 14; i++) ar += (this.lastAction[i] - this.prevAction[i]) ** 2;
    this.prevAction.set(this.lastAction);
    let r = 0.5 + 1.0 * upright - 0.02 * ar - 0.01 * (w[0] ** 2 + w[1] ** 2);
    if (this.task === 'balance' || this.task === 'head') r += 0.5 * Math.exp(-(((z - this.z0) / 0.015) ** 2));
    if (this.task === 'head') {
      let he = 0; for (let k = 0; k < 4; k++) he += (e.q[5 + k] - DEFAULT_POSE[5 + k] - this.cmd[3 + k]) ** 2;
      r += 1.5 * Math.exp(-he / 0.05);
    }
    if (this.task === 'walk') {
      const v = e.baseLinVelBody();
      r += 2.0 * Math.exp(-((this.cmd[0] - v[0]) ** 2 + v[1] ** 2) / 0.1) + 1.0 * Math.exp(-(w[2] ** 2) / 0.5);
    }
    const fallen = g[2] > -0.6 || z < 0.06;
    const timeout = this.t >= this.maxT;
    if (fallen) r -= 5;
    return { obs: this.obs(), reward: r * 0.02 * 5, done: fallen || timeout, timeout: timeout && !fallen };
  }
}
export { gauss };
