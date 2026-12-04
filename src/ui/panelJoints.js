import { h, slider } from './dom.js';
import { JOINTS, DEFAULT_POSE, MOTORS, METAL_GEAR, SIT_POSE, MOUTH_RANGE } from '../sim/constants.js';

export function buildJointsPanel(app) {
  const e = app.engine, c = app.ctl, el = h('div');
  const tbody = h('tbody');
  const mouthCells = Array.from({ length: 7 }, () => h('td', { class: 'num' }));
  const mouthRow = h('tr', { title: '보행 MJCF에 입 관절이 없습니다: 목표각과 화면의 부리만 움직이고 속도·토크·발열은 시뮬레이션하지 않습니다 (상전류는 열림 상태에서 0.05 A 근사).' },
    h('td', {}, '34'), h('td', {}, 'mouth ✳'), ...mouthCells);
  const rows = JOINTS.map((j, i) => {
    const id = MOTORS.find(mo => mo.name === j).id;
    const cells = Array.from({ length: 7 }, () => h('td', { class: 'num' }));
    const tr = h('tr', {}, h('td', {}, `${id}`), h('td', { title: METAL_GEAR.test(j) ? 'XL330-M288-T 금속기어 (V4 fw, 1 A 공급전류 제한)' : 'XL330-M288-T 플라스틱 기어' }, j, METAL_GEAR.test(j) ? ' ⚙' : ''), ...cells);
    tbody.append(tr);
    if (i === 8) tbody.append(mouthRow);   // wire order: mouth is slot 9, right after head_roll
    return cells;
  });
  el.append(h('h2', {}, '서보 상태 (14 + 입 서보 ID 34)'),
    h('div', { class: 'hint' }, 'ID는 실물 Dynamixel ID. target = Goal Position, q = Present Position(엔코더 4096 cnt/rev, 백래시 모델에서는 출력측), τ = 모터 토크(BAM), I = 상전류, duty = PWM.'),
    h('div', { style: { maxHeight: '330px', overflow: 'auto' } },
      h('table', { class: 't' }, h('thead', {}, h('tr', {}, ...['ID', 'joint', 'target°', 'q°', 'q̇ r/s', 'τ N·m', 'I A', 'duty', 'T °C'].map(x => h('th', {}, x)))), tbody)));

  // manual mode sliders
  const sliders = JOINTS.map((j, i) => {
    const jid = e.idx.jnt[i];
    const lo = e.model.jnt_range[jid * 2], hi = e.model.jnt_range[jid * 2 + 1];
    return slider(j, { min: lo, max: hi, step: 0.005, value: DEFAULT_POSE[i], fmt: (v) => (v * 57.2958).toFixed(1) + '°', oninput: (v) => { if (c.state !== 'manual') c.enterManual(); c.manualTargets[i] = v; } });
  });
  const deg = (v) => (v * 57.2958).toFixed(1) + '°';
  const mouthSl = slider('mouth (ID 34) ✳', { min: MOUTH_RANGE[0], max: MOUTH_RANGE[1], step: 0.005, value: MOUTH_RANGE[0], fmt: deg,
    title: 'robot.mouth: 정책과 무관하게 언제든 움직입니다(수동 모드 불필요). 보행 MJCF에 관절이 없어 화면의 부리만 움직입니다.',
    oninput: (v) => c.setMouth((v - MOUTH_RANGE[0]) / (MOUTH_RANGE[1] - MOUTH_RANGE[0])) });
  const syncSliders = () => sliders.forEach((s, i) => s.set(c.manualTargets[i]));
  el.append(h('h2', {}, '수동 관절 제어 (Goal Position 직접 쓰기)'),
    h('div', { class: 'hint' }, '정책 없이 sync_write로 목표각을 직접 보내는 모드입니다(펌웨어 P 게인 200). 슬라이더 범위는 MJCF 관절 한계입니다.'),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: () => { c.enterManual(); syncSliders(); } }, '수동 모드 진입'),
      h('button', { onclick: () => { c.enterManual(); c.manualTargets.set(DEFAULT_POSE); syncSliders(); } }, '홈 자세'),
      h('button', { onclick: () => { c.enterManual(); c.manualTargets.set(SIT_POSE); syncSliders(); } }, 'SIT 키프레임'),
      h('button', { onclick: () => c.enablePolicy() }, '정책으로 복귀')),
    ...sliders.slice(0, 9), mouthSl, ...sliders.slice(9),
    h('div', { class: 'hint' }, '✳ mouth는 정책 관절이 아니라서 수동 모드 없이 바로 움직이고, 화면의 아래 부리만 돌아갑니다(물리 영향 없음).'));

  // leg IK
  const ik = { side: 'left', dx: 0, dy: 0, dz: 0 };
  const ikOut = h('pre', { class: 'hex' }, '-');
  const runIK = () => {
    c.enterManual();
    const base = Float64Array.from(DEFAULT_POSE);
    const f0 = app.kin.feet(base);
    const sides = ik.side === 'both' ? ['left', 'right'] : [ik.side];
    let q = base, txt = '';
    for (const s of sides) {
      const p0 = f0[s];
      const tgt = [p0[0] + ik.dx, p0[1] + ik.dy * (s === 'left' ? 1 : (ik.side === 'both' ? -1 : 1)), p0[2] + ik.dz];
      const r = app.kin.legIK(s, tgt, q);
      q = r.q;
      txt += `${s} foot target (trunk frame) = [${tgt.map(x => (x * 1000).toFixed(1)).join(', ')}] mm  err ${(r.err * 1000).toFixed(2)} mm\n`;
    }
    c.manualTargets.set(q); syncSliders();
    txt += 'q = [' + Array.from(q, x => (x * 57.3).toFixed(1)).join(', ') + ']°';
    ikOut.textContent = txt;
  };
  el.append(h('h2', {}, '다리 역기구학 (IK)'),
    h('div', { class: 'hint' }, 'MJCF로부터 MuJoCo mj_jacSite 야코비안을 구해 감쇠 최소자승(DLS)으로 발 site 위치를 맞추고, 발바닥 자세(orientation)는 홈 자세와 평행하게 유지합니다. 대상 관절: hip_yaw, hip_roll, hip_pitch, knee, ankle.'),
    h('div', { class: 'row' }, ...['left', 'right', 'both'].map(s => h('button', { onclick: () => { ik.side = s; runIK(); } }, s === 'both' ? '양발(대칭)' : s + ' 발'))),
    slider('Δx (전후)', { min: -0.04, max: 0.04, step: 0.001, value: 0, fmt: (v) => (v * 1000).toFixed(0) + ' mm', oninput: (v) => { ik.dx = v; runIK(); } }),
    slider('Δy (좌우)', { min: -0.03, max: 0.03, step: 0.001, value: 0, fmt: (v) => (v * 1000).toFixed(0) + ' mm', oninput: (v) => { ik.dy = v; runIK(); } }),
    slider('Δz (상하)', { min: -0.04, max: 0.03, step: 0.001, value: 0, fmt: (v) => (v * 1000).toFixed(0) + ' mm', oninput: (v) => { ik.dz = v; runIK(); } }),
    ikOut);

  // FK readout
  const fkOut = h('div', { class: 'kv' });
  el.append(h('h2', {}, '순기구학 (FK) · 질량 특성'), fkOut,
    h('div', { class: 'hint' }, '좌표는 trunk_base 원점·월드 정렬 기준(자세 무시), 단위 mm. 질량은 MJCF inertial 값입니다.'));
  const m = e.model;
  const totalMass = () => { let s = 0; for (let b = 1; b < m.nbody; b++) if (e.isRobotBody(b)) s += m.body_mass[b]; return s; };

  // ToF
  const tofGrid = h('div', { class: 'tofgrid' }, ...Array.from({ length: 64 }, () => h('div')));
  el.append(h('h2', {}, 'ToF 센서 (VL53L5CX/L8CX 8×8, 45°×45°)'),
    h('div', { class: 'row' }, h('button', { onclick: () => { app.tofEnabled = !app.tofEnabled; } }, 'ToF 스캔 ON/OFF'), h('span', { class: 'hint' }, 'tof site에서 mj_ray로 64개 존 거리 측정 (15 Hz 상당)')),
    tofGrid);

  let k = 0;
  return {
    el,
    show() { if (c.state === 'manual') syncSliders(); },
    update() {
      if (k++ % 3) return;
      const el2 = app.elec;
      for (let i = 0; i < 14; i++) {
        const r = rows[i];
        const slot = i < 9 ? i : i + 1;
        r[0].textContent = (c.targets[i] * 57.2958).toFixed(1);
        r[1].textContent = (e.q[i] * 57.2958).toFixed(1);
        r[2].textContent = e.dq[i].toFixed(2);
        r[3].textContent = e.bam.torque[i].toFixed(3);
        r[4].textContent = e.bam.phaseCurrent[i].toFixed(2);
        r[5].textContent = e.bam.duty[i].toFixed(2);
        r[6].textContent = el2.temp[slot].toFixed(1);
        r[3].style.color = Math.abs(e.bam.torque[i]) > 0.5 ? '#ff9f0a' : '';
        r[4].style.color = e.bam.currentLimited[i] ? '#ff453a' : '';
      }
      const mo = c.mouth, mc = mouthCells;
      mc[0].textContent = (mo * 57.2958).toFixed(1);
      mc[1].textContent = ((app.viewer.mouthShown ?? mo) * 57.2958).toFixed(1);
      mc[2].textContent = mc[3].textContent = mc[5].textContent = mc[6].textContent = '—';
      mc[4].textContent = el2.servoPhaseA[9].toFixed(2);
      if (document.activeElement !== mouthSl.input) mouthSl.set(mo);
      const f = app.kin.feet(e.q, app.viewer.mouthShown ?? mo);
      const mm = (p) => p.map(x => (x * 1000).toFixed(1)).join(', ');
      const d = e.data, tb = e.idx.trunk;
      fkOut.innerHTML = '';
      fkOut.append(
        h('span', {}, '왼발 site'), h('span', {}, mm(f.left)),
        h('span', {}, '오른발 site'), h('span', {}, mm(f.right)),
        h('span', {}, '부리 끝 (mouth_tip, 위)'), h('span', {}, mm(f.mouth)),
        h('span', {}, `아래 부리 끝 (입 ${(Math.max(0, app.viewer.mouthShown ?? mo) * 57.3).toFixed(0)}°)`), h('span', {}, mm(f.mouthLower)),
        h('span', {}, '부리 벌어짐'), h('span', {}, (Math.hypot(...f.mouth.map((v, i) => v - f.mouthLower[i])) * 1000).toFixed(1) + ' mm'),
        h('span', {}, '헤드 카메라'), h('span', {}, mm(f.cam)),
        h('span', {}, '보폭 폭 (y 간격)'), h('span', {}, ((f.left[1] - f.right[1]) * 1000).toFixed(1) + ' mm'),
        h('span', {}, '전체 질량'), h('span', {}, (totalMass() * 1000).toFixed(0) + ' g (+ 탑재물)'),
        h('span', {}, 'CoM (월드)'), h('span', {}, mm([d.subtree_com[tb * 3], d.subtree_com[tb * 3 + 1], d.subtree_com[tb * 3 + 2]])),
        h('span', {}, '지지다각형 꼭짓점'), h('span', {}, String(app.viewer.support?.length ?? 0)));
      if (app.tof) {
        Array.from(tofGrid.children).forEach((cell, z) => {
          const dd = app.tof.dist[z];
          const t = isNaN(dd) ? 0 : Math.max(0, Math.min(1, 1 - dd / 1.2));
          cell.style.background = isNaN(dd) ? '#222' : `hsl(${(1 - t) * 220}, 85%, ${35 + t * 30}%)`;
          cell.textContent = isNaN(dd) ? '' : (dd * 100).toFixed(0);
        });
      }
    },
  };
}
