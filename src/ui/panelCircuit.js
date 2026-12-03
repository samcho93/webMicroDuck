import { h, Chart } from './dom.js';
import { MOTORS, DXL } from '../sim/constants.js';
import { syncWriteGoal, fastSyncReadRequest, fastSyncReadStatus, busTiming, hex, ocvFromSoc } from '../sim/electrical.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };

export function buildCircuitPanel(app) {
  const el = h('div', { class: 'circuit' });
  const svg = s('svg', { viewBox: '0 0 460 520' });
  const boxes = {};
  // --- static schematic ---
  const g = s('g', { 'font-size': '9', fill: '#e6edf3' });
  svg.append(g);
  const rect = (x, y, w, hh, fill, stroke = '#3a4653') => s('rect', { x, y, width: w, height: hh, rx: 5, fill, stroke });
  const line = (pts, color, w = 2, dash) => s('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: color, 'stroke-width': w, ...(dash ? { 'stroke-dasharray': dash } : {}) });
  // battery
  g.append(rect(10, 10, 120, 62, '#1d2a1f', '#34c759'), s('text', { x: 18, y: 26, 'font-weight': 700 }, '🔋 NP-F550 2S Li-ion'));
  boxes.batV = s('text', { x: 18, y: 42 }, ''); boxes.batI = s('text', { x: 18, y: 55 }, ''); boxes.batS = s('text', { x: 18, y: 67 }, '');
  g.append(boxes.batV, boxes.batI, boxes.batS);
  // SBC
  g.append(rect(300, 10, 150, 78, '#1b2230', '#0a84ff'), s('text', { x: 308, y: 26, 'font-weight': 700 }, 'Radxa Zero 3W (RK3566)'),
    s('text', { x: 308, y: 40, fill: '#8b98a5' }, 'robotd 50 Hz · ONNX'), s('text', { x: 308, y: 53, fill: '#8b98a5' }, 'UART /dev/ttyS2 → TTL'));
  boxes.sbc = s('text', { x: 308, y: 67 }, ''); boxes.sbc2 = s('text', { x: 308, y: 80, fill: '#8b98a5' }, '');
  g.append(boxes.sbc, boxes.sbc2);
  // regulator
  g.append(rect(160, 22, 110, 36, '#262019', '#f4af23'), s('text', { x: 168, y: 37 }, 'Buck 5 V (HAT)'), s('text', { x: 168, y: 50, fill: '#8b98a5' }, 'SBC·센서 전원'));
  g.append(line([[130, 40], [160, 40]], '#ff453a', 2.5), line([[270, 40], [300, 40]], '#ff9f0a', 2));
  // VBAT rail
  g.append(line([[70, 72], [70, 110], [440, 110]], '#ff453a', 3), s('text', { x: 78, y: 104, fill: '#ff453a' }, 'VBAT 6.6–8.2 V → 서보 직결 (레귤레이터 없음)'));
  // data bus
  g.append(line([[375, 88], [375, 124], [20, 124]], '#0a84ff', 2, '4 2'), s('text', { x: 200, y: 136, fill: '#0a84ff' }, 'TTL half-duplex 1 Mbps · Protocol 2.0'));
  // servo chains
  const chains = [
    { name: '왼다리', ids: [20, 21, 22, 23, 24], x: 14 },
    { name: '머리·목·입', ids: [30, 31, 32, 33, 34], x: 167 },
    { name: '오른다리', ids: [10, 11, 12, 13, 14], x: 320 },
  ];
  for (const ch of chains) {
    g.append(s('text', { x: ch.x, y: 154, 'font-weight': 700, fill: '#f4af23' }, ch.name));
    g.append(line([[ch.x + 60, 110], [ch.x + 60, 160]], '#ff453a', 2), line([[ch.x + 50, 124], [ch.x + 50, 160]], '#0a84ff', 1.5, '3 2'));
    ch.ids.forEach((id, k) => {
      const y = 162 + k * 56;
      const mo = MOTORS.find(m => m.id === id);
      const r = rect(ch.x, y, 126, 48, '#1d252e');
      const t1 = s('text', { x: ch.x + 6, y: y + 13, 'font-weight': 700 }, `ID ${id} ${mo.name}`);
      const t2 = s('text', { x: ch.x + 6, y: y + 26 }, '');
      const t3 = s('text', { x: ch.x + 6, y: y + 38, fill: '#8b98a5' }, '');
      const bar = s('rect', { x: ch.x + 4, y: y + 42, width: 0, height: 3, fill: '#34c759' });
      g.append(r, t1, t2, t3, bar);
      if (k < 4) g.append(line([[ch.x + 63, y + 48], [ch.x + 63, y + 56]], '#8b98a5', 1.5));
      boxes[id] = { r, t2, t3, bar, slot: MOTORS.indexOf(mo) };
    });
  }
  // IMU board + sensors
  g.append(rect(10, 446, 140, 64, '#221a2c', '#af52de'), s('text', { x: 18, y: 461, 'font-weight': 700 }, 'imu_to_dxl v2 (ID 200)'), s('text', { x: 18, y: 474, fill: '#8b98a5' }, 'LSM6DSV16X ±500 dps'));
  boxes.imu = s('text', { x: 18, y: 488 }, ''); boxes.imu2 = s('text', { x: 18, y: 501 }, '');
  g.append(boxes.imu, boxes.imu2);
  g.append(rect(160, 446, 290, 64, '#1b2230'), s('text', { x: 168, y: 461, 'font-weight': 700 }, '센서 (SBC 직결)'),
    s('text', { x: 168, y: 474, fill: '#8b98a5' }, 'ToF VL53L5CX/L8CX 8×8 (I²C/SPI) · Cam IMX219/GC2093 (CSI)'),
    s('text', { x: 168, y: 487, fill: '#8b98a5' }, 'Codec TLV320AIC3104 + Speaker/Mic (I²S) · NFC ST25R100'));
  boxes.tof = s('text', { x: 168, y: 501 }, ''); g.append(boxes.tof);

  el.append(h('h2', {}, '전원·통신 회로 (실시간)'), svg,
    h('div', { class: 'hint' }, '서보 박스 색 = 상전류 크기, 막대 = |duty|. 빨간 테두리 = 금속기어 서보의 1 A 공급전류 제한(V4 펌웨어) 동작 중. 전류·온도는 BAM 모델 전류(I=(V−kt·q̇)/R)와 1차 열모델(추정)로 계산합니다.'));

  // --- battery & power charts ---
  const E = app.elec;
  const chartP = new Chart([
    { name: '팩 전압 V', color: '#34c759', get: () => E.packV },
    { name: 'BAM Vin(sag)', color: '#f4af23', get: () => app.engine.bam.vinEff },
  ], { height: 90 });
  const chartI = new Chart([
    { name: '팩 전류 A', color: '#ff453a', get: () => E.packI },
    { name: '전력/10 W', color: '#0a84ff', get: () => E.power / 10 },
  ], { height: 90 });
  const kv = h('div', { class: 'kv' });
  el.append(h('h2', {}, '배터리 · 전력'), kv, chartP.el, chartI.el);

  // --- bus inspector ---
  const preW = h('pre', { class: 'hex' }), preR = h('pre', { class: 'hex' }), preS = h('pre', { class: 'hex' });
  const timing = h('div', { class: 'kv' });
  const tl = h('canvas', { class: 'chart', style: { height: '46px' } });
  el.append(h('h2', {}, 'Dynamixel 버스 패킷 (매 20 ms 틱)'),
    h('div', { class: 'hint' }, 'robotd가 실제로 보내는 바이트열을 생성합니다. 헤더 FF FF FD 00, ID, 길이(LE), 명령, 파라미터, CRC-16(다항식 0x8005). 위치 = (q+π)·4096/2π.'),
    h('h3', {}, '① Sync Write 0x83 — Goal Position (addr 116, 4 B) × 15'), preW,
    h('h3', {}, '② Fast Sync Read 0x8A 요청 — addr 124, 12 B (PWM·전류·속도·위치) × IMU+15'), preR,
    h('h3', {}, '③ 상태 응답 (inst 0x55) — 장치별 [ERR][ID][12 B][CRC 슬롯]'), preS,
    h('h3', {}, '버스 타이밍 (8N1, 10 µs/byte @ 1 Mbps)'), timing, tl);

  let k = 0;
  return {
    el,
    tick() { if (app.ticks % 2 === 0) { chartP.push(); chartI.push(); } },
    update() {
      if (k++ % 4) return;
      const e = app.engine, c = app.ctl;
      boxes.batV.textContent = `OCV ${ocvFromSoc(E.soc).toFixed(2)} V · 단자 ${E.packV.toFixed(2)} V`;
      boxes.batI.textContent = `I ${E.packI.toFixed(2)} A · P ${E.power.toFixed(1)} W`;
      boxes.batS.textContent = `SOC ${(E.soc * 100).toFixed(1)} % · robotd ${(Math.max(0, Math.min(1, (c.batteryEma - 6.6) / 1.6)) * 100).toFixed(0)} %`;
      boxes.sbc.textContent = `정책 ${c.netName}`;
      boxes.sbc2.textContent = `추론 ${app.policies.lastInferMs.toFixed(2)} ms · tick ${app.ticks}`;
      for (const [id, b] of Object.entries(boxes)) {
        if (!b || !b.slot && b.slot !== 0) continue;
        const slot = b.slot;
        const I = E.servoPhaseA[slot], T = E.temp[slot];
        const j = slot === 9 ? -1 : (slot < 9 ? slot : slot - 1);
        const duty = j >= 0 ? e.bam.duty[j] : 0;
        b.t2.textContent = j >= 0 ? `τ ${e.bam.torque[j].toFixed(2)} N·m  I ${I.toFixed(2)} A` : `입 ${(c.mouth * 57.3).toFixed(0)}°`;
        b.t3.textContent = `${T.toFixed(1)} °C  ${j >= 0 && e.bam.fault[j] ? '고장!' : (j >= 0 && !e.bam.torqueEnabled[j] ? 'torque off' : '')}`;
        const heat = Math.min(1, Math.abs(I) / 1.2);
        b.r.setAttribute('fill', `rgb(${29 + heat * 150}, ${37 + heat * 20}, ${46 - heat * 20})`);
        b.r.setAttribute('stroke', j >= 0 && e.bam.currentLimited[j] ? '#ff453a' : (j >= 0 && e.bam.fault[j] ? '#ff453a' : '#3a4653'));
        b.bar.setAttribute('width', Math.abs(duty) * 118);
        b.bar.setAttribute('fill', Math.abs(duty) > 0.9 ? '#ff453a' : '#34c759');
      }
      const gy = e.gyro();
      boxes.imu.textContent = `ω ${gy.map(x => x.toFixed(2)).join(' ')} rad/s`;
      const gr = e.projectedGravity();
      boxes.imu2.textContent = `g ${gr.map(x => x.toFixed(2)).join(' ')}`;
      boxes.tof.textContent = app.tof ? `ToF 중앙 존 ${(app.tof.dist[27] * 100 || 0).toFixed(0)} cm` : 'ToF: 꺼짐 (관절 탭에서 ON)';

      const elapsed = c.t;
      const avgI = elapsed > 0 ? E.energyJ / Math.max(1e-6, elapsed) / Math.max(6, E.packV) : 0;
      const remainH = E.soc * E.capacityAh / Math.max(0.05, avgI);
      kv.innerHTML = '';
      kv.append(h('span', {}, '누적 에너지'), h('span', {}, `${(E.energyJ).toFixed(1)} J (${(E.energyJ / 3600).toFixed(3)} Wh)`),
        h('span', {}, '평균 전류'), h('span', {}, `${avgI.toFixed(2)} A`),
        h('span', {}, '피크 전류'), h('span', {}, `${E.peakI.toFixed(2)} A`),
        h('span', {}, '예상 잔여 동작'), h('span', {}, `${(remainH * 60).toFixed(0)} 분 (추정)`),
        h('span', {}, '서보 최대 토크'), h('span', {}, `${(e.bam.vinEff * e.bam.params[0].kt / e.bam.params[0].R).toFixed(2)} N·m (Vin·kt/R, plastic)`),
        h('span', {}, '최고 권선 온도'), h('span', {}, `${Math.max(...E.temp).toFixed(1)} °C (1차 RC 모델, 추정)`));
      chartP.draw(); chartI.draw();

      // packets
      const w = syncWriteGoal(c.targets, c.mouth);
      const rq = fastSyncReadRequest();
      const st = fastSyncReadStatus({ q: e.q, dq: e.dq, duty: e.bam.duty, current: e.bam.phaseCurrent, gyro: gy, quat: e.trunkQuat(), mouth: c.mouth });
      preW.textContent = `[${w.length} B] ` + hex(w);
      preR.textContent = `[${rq.length} B] ` + hex(rq);
      preS.textContent = `[${st.length} B] ` + hex(st, 140);
      const bt = busTiming(w.length, rq.length, st.length, DXL.BAUD);
      timing.innerHTML = '';
      timing.append(h('span', {}, 'Sync Write'), h('span', {}, `${bt.write.toFixed(0)} µs`),
        h('span', {}, 'Fast Sync Read 요청'), h('span', {}, `${bt.req.toFixed(0)} µs`),
        h('span', {}, '응답 (return delay 0)'), h('span', {}, `${bt.resp.toFixed(0)} µs`),
        h('span', {}, '합계 / 20 ms'), h('span', {}, `${(bt.total / 1000).toFixed(2)} ms (${(bt.utilization * 100).toFixed(1)} % 버스 점유)`),
        h('span', {}, 'factory return delay 250 시'), h('span', {}, `+${(16 * 0.5).toFixed(1)} ms/틱 → robotd가 0으로 강제`));
      const cv = tl, dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
      if (W) {
        cv.width = W * dpr; cv.height = H * dpr;
        const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.fillStyle = '#0b0f13'; x.fillRect(0, 0, W, H);
        const sc = W / 20000;
        const segs = [['read req', bt.req, '#0a84ff'], ['status', bt.resp, '#5ac8fa'], ['obs+ONNX', app.policies.lastInferMs * 1000 + 300, '#f4af23'], ['sync write', bt.write, '#ff6a1f']];
        let t = 0;
        x.font = '10px monospace';
        for (const [n, d, col] of segs) { x.fillStyle = col; x.fillRect(t * sc, 8, Math.max(2, d * sc), 18); x.fillStyle = '#e6edf3'; if (d * sc > 30) x.fillText(n, t * sc + 3, 21); t += d; }
        x.fillStyle = '#8b98a5'; x.fillText('0', 2, 40); x.fillText('20 ms (다음 틱)', W - 90, 40);
      }
    },
  };
}
