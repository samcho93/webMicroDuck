// Electrical & bus simulation: 2S Li-ion pack, per-servo currents, winding temperature
// estimate, and the real Dynamixel Protocol 2.0 packets robotd exchanges every 20 ms tick.
import { MOTORS, IMU_DXL_ID, DXL, BATTERY, JOINTS } from './constants.js';

// ---------------------------------------------------------------------------------------------
// Battery (NP-F550 2S Li-ion). Open-circuit voltage vs state of charge (per 2S pack), typical
// Li-ion NMC curve scaled to the robot's 8.2 V (full) / 6.6 V (empty) mapping.
const OCV = [[0, 6.6], [0.05, 6.9], [0.1, 7.05], [0.2, 7.2], [0.3, 7.32], [0.4, 7.4], [0.5, 7.48],
  [0.6, 7.58], [0.7, 7.7], [0.8, 7.84], [0.9, 8.0], [1.0, 8.2]];
export function ocvFromSoc(soc) {
  soc = Math.max(0, Math.min(1, soc));
  for (let i = 1; i < OCV.length; i++) if (soc <= OCV[i][0]) {
    const [s0, v0] = OCV[i - 1], [s1, v1] = OCV[i];
    return v0 + (v1 - v0) * (soc - s0) / (s1 - s0);
  }
  return 8.2;
}
export function socFromVoltage(v) { // robotd's linear gauge: 8.2 V = 100 %, 6.6 V = 0 %
  return Math.max(0, Math.min(1, (v - BATTERY.emptyV) / (BATTERY.fullV - BATTERY.emptyV)));
}

export class Electrical {
  constructor(n = 14) {
    this.n = n;
    this.soc = 0.85;
    this.capacityAh = BATTERY.capacityAh; // NP-F550 class pack
    this.rInt = 0.12;             // pack internal resistance [ohm] (estimate)
    this.idleServoA = 0.017;      // XL330 standby current per servo (estimate)
    this.computeA = 0.30;         // RK3566 SBC + IMU + sensors at pack voltage (estimate)
    this.ambient = 25;
    this.temp = new Float64Array(15).fill(32);   // winding temperature [°C] estimate, 15 servos
    this.rth = 18; this.cth = 6;  // thermal resistance [K/W], capacity [J/K] (estimate)
    this.energyJ = 0;
    this.packI = 0; this.packV = 8.0; this.power = 0; this.peakI = 0;
    this.servoSupplyA = new Float64Array(15);
    this.servoPhaseA = new Float64Array(15);
    this.drainEnabled = true;
    this.timeScaleDrain = 1;      // accelerate discharge for demonstrations
    this.history = [];
  }

  /** called every physics step with the BAM bank state */
  update(bam, dt, mouthCurrent = 0) {
    let iServos = 0;
    for (let k = 0; k < 15; k++) {
      let sup = 0, ph = 0;
      if (k === 9) { ph = mouthCurrent; sup = mouthCurrent * 0.3; }
      else {
        const i = k < 9 ? k : k - 1;
        ph = bam.phaseCurrent[i];
        sup = bam.duty[i] * bam.phaseCurrent[i];
        const R = bam.params[i].R;
        const heat = ph * ph * R;
        this.temp[k] += dt * (heat - (this.temp[k] - this.ambient) / this.rth) / this.cth;
      }
      this.servoPhaseA[k] = ph;
      this.servoSupplyA[k] = sup + this.idleServoA;
      iServos += sup + this.idleServoA;
    }
    if (iServos < 0) iServos *= 0.5; // regeneration is partly absorbed by the H-bridge/bulk caps
    const I = iServos + this.computeA;
    const ocv = ocvFromSoc(this.soc);
    this.packV = ocv - I * this.rInt;
    this.packI = I; this.power = this.packV * I;
    this.peakI = Math.max(this.peakI * 0.999, I);
    this.energyJ += this.power * dt;
    if (this.drainEnabled) this.soc = Math.max(0, this.soc - I * dt * this.timeScaleDrain / (this.capacityAh * 3600));
    return ocv;
  }
}

// ---------------------------------------------------------------------------------------------
// Dynamixel Protocol 2.0
const CRC_TABLE = (() => {
  const t = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i << 8;
    for (let j = 0; j < 8; j++) c = (c & 0x8000) ? ((c << 1) ^ 0x8005) & 0xffff : (c << 1) & 0xffff;
    t[i] = c;
  }
  return t;
})();
export function crc16(bytes, len = bytes.length) {
  let crc = 0;
  for (let j = 0; j < len; j++) crc = ((crc << 8) ^ CRC_TABLE[((crc >> 8) ^ bytes[j]) & 0xff]) & 0xffff;
  return crc;
}
function stuff(params) { // byte stuffing: FF FF FD -> FF FF FD FD inside the payload
  const out = [];
  for (let i = 0; i < params.length; i++) {
    out.push(params[i]);
    if (i >= 2 && params[i] === 0xfd && params[i - 1] === 0xff && params[i - 2] === 0xff) out.push(0xfd);
  }
  return out;
}
export function packet(id, inst, params) {
  const p = stuff(params);
  const len = p.length + 3;
  const b = [0xff, 0xff, 0xfd, 0x00, id, len & 0xff, (len >> 8) & 0xff, inst, ...p];
  const c = crc16(b);
  b.push(c & 0xff, (c >> 8) & 0xff);
  return Uint8Array.from(b);
}
const u16 = (v) => [v & 0xff, (v >> 8) & 0xff];
const u32 = (v) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];

export const radToCount = (q) => Math.round((q + Math.PI) * 4096 / (2 * Math.PI));
export const countToRad = (c) => 2 * Math.PI * c / 4096 - Math.PI;

/** Sync Write of Goal Position (addr 116, 4 bytes) to all 15 servos */
export function syncWriteGoal(targets14, mouthRad) {
  const params = [...u16(DXL.ADDR_GOAL_POSITION), ...u16(4)];
  MOTORS.forEach((mo, slot) => {
    const q = slot === 9 ? mouthRad : targets14[slot < 9 ? slot : slot - 1];
    params.push(mo.id, ...u32(radToCount(q)));
  });
  return packet(0xfe, DXL.INST_SYNC_WRITE, params);
}

/** Fast Sync Read of 12 bytes at addr 124 (pwm, current, velocity, position) for IMU + 15 servos */
export function fastSyncReadRequest() {
  const ids = [IMU_DXL_ID, ...MOTORS.map(m => m.id)];
  return packet(0xfe, DXL.INST_FAST_SYNC_READ, [...u16(DXL.ADDR_PRESENT_PWM), ...u16(12), ...ids]);
}

function f16(x) { // float -> IEEE half
  const f = new Float32Array(1), i = new Uint32Array(f.buffer); f[0] = x;
  const b = i[0], s = (b >>> 16) & 0x8000; let e = ((b >>> 23) & 0xff) - 112, m = b & 0x7fffff;
  if (e <= 0) return s; if (e >= 31) return s | 0x7c00;
  return s | (e << 10) | (m >>> 13);
}

/** The status reply the bus would return (one fast-sync-read status packet) */
export function fastSyncReadStatus(state) {
  // state: { q[14], dq[14], duty[14], current[14] (A), gyro[3], quat[w,x,y,z], mouth }
  const body = [0x55];
  const blocks = [];
  // IMU board block: gyro i16 (0.0175 dps/LSB) x3, quaternion x,y,z as half-floats
  const g = state.gyro.map(w => Math.max(-32768, Math.min(32767, Math.round(w * 180 / Math.PI / 0.0175))));
  blocks.push([IMU_DXL_ID, ...g.flatMap(v => u16(v & 0xffff)), ...[state.quat[1], state.quat[2], state.quat[3]].flatMap(v => u16(f16(v)))]);
  MOTORS.forEach((mo, slot) => {
    let q, dq, duty, cur;
    if (slot === 9) { q = state.mouth; dq = 0; duty = 0; cur = 0; }
    else { const i = slot < 9 ? slot : slot - 1; q = state.q[i]; dq = state.dq[i]; duty = state.duty[i]; cur = state.current[i]; }
    const pwm = Math.round(duty * 885) & 0xffff;
    const ma = Math.round(cur * 1000) & 0xffff;
    const vel = Math.round(dq / DXL.RAD_PER_SEC_PER_COUNT) | 0;
    blocks.push([mo.id, ...u16(pwm), ...u16(ma), ...u32(vel >>> 0), ...u32(radToCount(q))]);
  });
  blocks.forEach((blk) => { body.push(0x00, ...blk, 0x00, 0x00); });
  body.splice(body.length - 2, 2);
  return packet(0xfe, 0x55, body.slice(1)).map((x, i) => (i === 7 ? 0x55 : x));
}

export function busTiming(writeLen, readReqLen, readRespLen, baud = DXL.BAUD) {
  const byteUs = 10 / baud * 1e6; // 8N1
  const write = writeLen * byteUs, req = readReqLen * byteUs, resp = readRespLen * byteUs;
  const total = write + req + resp;
  return { byteUs, write, req, resp, total, utilization: total / 20000 };
}

export function hex(bytes, max = 400) {
  const a = Array.from(bytes.slice(0, max), b => b.toString(16).padStart(2, '0').toUpperCase());
  return a.join(' ') + (bytes.length > max ? ' …' : '');
}
export { JOINTS };
