// Live evaluation of the Mjlab-Velocity-*-MicroDuck reward terms (microduck_velocity_env_cfg.py),
// computed from the simulator state every 20 ms tick so you can watch what the policy was paid for.
import { DEFAULT_POSE } from '../sim/constants.js';

export const REWARD_TERMS = [
  { key: 'track_linear_velocity', w: 2.0, desc: 'exp(-‖v_cmd,xy − v_xy‖² / 0.1)' },
  { key: 'track_angular_velocity', w: 2.0, desc: 'exp(-(ω_cmd,z − ω_z)² / 0.5)' },
  { key: 'upright', w: 2.0, desc: 'exp(-‖g_xy‖² / 0.05) (trunk 기울기)' },
  { key: 'pose', w: 1.0, desc: 'exp(-Σ(q−q_home)²/σ²) 다리 관절만 (σ: 정지 시 좁게)' },
  { key: 'air_time', w: 3.0, desc: '발 체공시간 0.125–0.300 s 보상 (명령>0.01일 때)' },
  { key: 'foot_slip', w: -0.1, desc: '접촉 중 발 미끄럼 속도²' },
  { key: 'body_ang_vel', w: -0.05, desc: 'trunk roll/pitch 각속도²' },
  { key: 'action_rate', w: -0.1, desc: '‖a_t − a_{t−1}‖² (mjlab 기본항)' },
  { key: 'self_collisions', w: -1.0, desc: '자기충돌 접촉 수' },
];

export class RewardMonitor {
  constructor(engine, ctl) {
    this.engine = engine; this.ctl = ctl;
    this.values = {}; this.total = 0; this.episodeReturn = 0; this.prevAction = new Float32Array(14);
    this.air = { left: 0, right: 0, lastLeft: true, lastRight: true };
    this.prevFoot = { left: null, right: null };
    for (const t of REWARD_TERMS) this.values[t.key] = 0;
  }
  reset() { this.episodeReturn = 0; }

  step(dt = 0.02) {
    const e = this.engine, c = this.ctl;
    const cmd = c.cmd.twist;
    const v = e.baseLinVelBody();
    const w = e.gyro();
    const g = e.projectedGravity();
    const r = this.values;
    const cmdMag = Math.hypot(cmd[0], cmd[1], cmd[2]);
    r.track_linear_velocity = Math.exp(-((cmd[0] - v[0]) ** 2 + (cmd[1] - v[1]) ** 2) / 0.1);
    r.track_angular_velocity = Math.exp(-((cmd[2] - w[2]) ** 2) / 0.5);
    r.upright = Math.exp(-(g[0] ** 2 + g[1] ** 2) / 0.05);
    const legs = [0, 1, 2, 3, 4, 9, 10, 11, 12, 13];
    const std = cmdMag < 0.01 ? 0.1 : 0.3;
    let se = 0; for (const i of legs) se += (e.q[i] - DEFAULT_POSE[i]) ** 2;
    r.pose = Math.exp(-se / (legs.length * std * std));
    const fc = e.footContacts();
    const L = fc.left > 0, R = fc.right > 0;
    let air = 0;
    for (const [side, contact] of [['left', L], ['right', R]]) {
      const last = side === 'left' ? 'lastLeft' : 'lastRight';
      if (!contact) this.air[side] += dt;
      if (contact && !this.air[last]) { // touchdown
        const t = this.air[side];
        if (cmdMag > 0.01 && t > 0.125 && t < 0.3) air += 1;
        this.air[side] = 0;
      }
      this.air[last] = contact;
    }
    r.air_time = air;
    let slip = 0;
    for (const [side, sid, contact] of [['left', e.idx.leftFootSite, L], ['right', e.idx.rightFootSite, R]]) {
      const p = e.sitePos(sid);
      const prev = this.prevFoot[side];
      if (prev && contact && cmdMag > 0.01) slip += ((p[0] - prev[0]) / dt) ** 2 + ((p[1] - prev[1]) / dt) ** 2;
      this.prevFoot[side] = p;
    }
    r.foot_slip = slip;
    r.body_ang_vel = w[0] ** 2 + w[1] ** 2;
    let ar = 0; for (let i = 0; i < 14; i++) ar += (c.lastAction[i] - this.prevAction[i]) ** 2;
    this.prevAction.set(c.lastAction);
    r.action_rate = ar;
    r.self_collisions = 0;
    let tot = 0;
    for (const t of REWARD_TERMS) tot += t.w * r[t.key];
    this.total = tot * dt;
    this.episodeReturn += this.total;
    this.contacts = { L, R };
    return this.total;
  }
}
