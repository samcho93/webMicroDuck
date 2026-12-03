import { h, slider, select, checkbox } from './dom.js';
import { SCENARIOS, ROBOT_VARIANTS } from '../sim/scenes.js';
import { JOINTS } from '../sim/constants.js';
import { ocvFromSoc } from '../sim/electrical.js';

export function buildScenarioPanel(app) {
  const e = app.engine, c = app.ctl, el = h('div');
  let variant = e.variant, scen = e.scenario;
  const desc = h('div', { class: 'hint' }, SCENARIOS[scen].desc);
  const vSel = select(Object.fromEntries(Object.entries(ROBOT_VARIANTS).map(([k, v]) => [k, v.label])), variant, (v) => { variant = v; });
  const sSel = select(Object.fromEntries(Object.entries(SCENARIOS).map(([k, v]) => [k, v.label])), scen, (v) => { scen = v; desc.textContent = SCENARIOS[v].desc; });

  el.append(h('h2', {}, '월드 · 로봇 모델'),
    h('div', { class: 'grid2' }, h('div', {}, h('div', { class: 'hint' }, '시나리오'), sSel), h('div', {}, h('div', { class: 'hint' }, 'MJCF 변형 (microduck_rl)'), vSel)),
    desc,
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { app.loadWorld(variant, scen); } }, '월드 다시 만들기')),
    h('div', { class: 'hint' }, 'groundcontact: 발·다리·몸통·머리 쉘이 바닥과 충돌(넘어짐/일어서기). walk: 발바닥만 충돌(보행 학습 모델). backlash: 각 서보에 ±1° 기어 유격 힌지 직렬 추가, 엔코더는 출력측(유격 통과) 값을 읽음. rollers: 발에 수동 바퀴 4개.'));

  el.append(h('h2', {}, '시작 자세 · 리셋'),
    h('div', { class: 'grid3' },
      h('button', { onclick: () => app.resetScene('stand') }, '서기 (STAND2)'),
      h('button', { onclick: () => app.resetScene('sit') }, '앉기 (SIT)'),
      h('button', { onclick: () => { app.resetScene('rest'); c.torqueOff(); } }, '휴식 (rest, 토크 OFF)'),
      h('button', { onclick: () => app.resetScene('faceDown') }, '엎어짐 (face-down)'),
      h('button', { onclick: () => app.resetScene('faceUp') }, '뒤집힘 (face-up)'),
      h('button', { onclick: () => { app.resetScene('stand'); c.torqueOff(); } }, '전원 OFF 상태')),
    h('div', { class: 'hint' }, 'velstand 정책은 보행 + 넘어짐 회복을 한 네트워크로 학습했으므로 엎어진 상태에서 스스로 일어섭니다.'));

  // ---- actuator ----
  el.append(h('h2', {}, '액추에이터 모델'),
    h('div', { class: 'grid2' },
      h('div', {}, h('div', { class: 'hint' }, '서보 모델'), select({ bam: 'BAM M6 (전압·역기전력·부하마찰)', pd: 'MuJoCo 이상적 PD (XML kp=0.55)' }, e.actuatorMode, (v) => { e.actuatorMode = v; })),
      h('div', {}, h('div', { class: 'hint' }, '기어'), select({ metal: '혼합: 금속 5개 (hip_pitch, knee, neck_pitch)', plastic: '전부 플라스틱 기어' }, 'metal', (v) => e.bam.setGears(v === 'plastic')))),
    checkbox('명령 지연 3–6 물리스텝 (15–30 ms) — 학습 설정', e.delay.enabled, (v) => { e.delay.enabled = v; }),
    slider('지연 min [step]', { min: 0, max: 8, step: 1, value: 3, fmt: (v) => `${v} (${v * 5} ms)`, oninput: (v) => { e.delay.minLag = v; e.delay.maxLag = Math.max(v, e.delay.maxLag); } }),
    slider('지연 max [step]', { min: 0, max: 8, step: 1, value: 6, fmt: (v) => `${v} (${v * 5} ms)`, oninput: (v) => { e.delay.maxLag = Math.max(v, e.delay.minLag); e.delay.reset(e.bam.qTarget); } }),
    slider('마찰 스케일', { min: 0.5, max: 2.0, value: 1, oninput: (v) => { e.bam.frictionScale = v; }, title: 'BAM friction budget 배율 (학습 DR 0.9–1.1)' }));

  // ---- power ----
  const socS = slider('배터리 SOC', { min: 0, max: 1, value: app.elec.soc, fmt: (v) => `${(v * 100).toFixed(0)}% (${ocvFromSoc(v).toFixed(2)} V)`, oninput: (v) => { app.elec.soc = v; } });
  el.append(h('h2', {}, '전원 (2S Li-ion NP-F550)'),
    checkbox('배터리 모델과 서보 전압 연동', app.batteryLinked, (v) => { app.batteryLinked = v; }),
    socS,
    slider('수동 Vin [V]', { min: 5.5, max: 8.4, value: 7.4, oninput: (v) => { app.batteryLinked = false; e.bam.vin = v; } }),
    slider('전압 강하 gain', { min: 0, max: 0.4, value: 0.1, fmt: (v) => v.toFixed(2) + ' V/N·m', oninput: (v) => { e.bam.vinDropGain = v; }, title: 'V = vin − gain·Σ|τ| (학습 DR 0–0.2)' }),
    slider('방전 가속', { min: 1, max: 200, step: 1, value: 1, fmt: (v) => v + '×', oninput: (v) => { app.elec.timeScaleDrain = v; } }),
    h('div', { class: 'hint' }, 'robotd는 6.6 V에서 앉은 뒤 전원을 끕니다(battery_empty_shutdown). 저전압에서는 XL330의 최대 토크(=Vin·kt/R)가 줄어 보행이 약해집니다 — voltage_adapt가 action scale을 7.4/V로 보정합니다.'));

  // ---- environment ----
  el.append(h('h2', {}, '환경 · 물성'),
    slider('바닥 마찰 μ', { min: 0.05, max: 1.5, value: 1.0, oninput: (v) => e.setFloorFriction(v) }),
    slider('중력 배율', { min: 0.15, max: 1.5, value: 1, fmt: (v) => `${v.toFixed(2)} g`, oninput: (v) => e.setGravityScale(v), title: '달 0.165 g, 화성 0.38 g' }),
    slider('탑재물 (trunk)', { min: 0, max: 0.3, step: 0.005, value: 0, fmt: (v) => `${(v * 1000).toFixed(0)} g`, oninput: (v) => e.applyPayload(v) }),
    slider('진동 진폭 (지진)', { min: 0, max: 0.03, step: 0.001, value: e.quake.amp, fmt: (v) => `${(v * 1000).toFixed(0)} mm`, oninput: (v) => { e.quake.amp = v; } }),
    slider('진동 주파수', { min: 0.2, max: 4, value: e.quake.freq, fmt: (v) => `${v.toFixed(1)} Hz`, oninput: (v) => { e.quake.freq = v; } }));

  // ---- disturbances ----
  el.append(h('h2', {}, '외란 (push)'),
    h('div', { class: 'grid4' },
      h('button', { onclick: () => e.velocityPush(0.3, 0) }, '앞 0.3'),
      h('button', { onclick: () => e.velocityPush(-0.3, 0) }, '뒤 0.3'),
      h('button', { onclick: () => e.velocityPush(0, 0.3) }, '좌 0.3'),
      h('button', { onclick: () => e.velocityPush(0, -0.3) }, '우 0.3'),
      h('button', { onclick: () => e.velocityPush(0.6, 0) }, '앞 0.6!'),
      h('button', { onclick: () => e.forcePush(0, 2.0, 0, 0.2) }, '옆 힘 2N·0.2s'),
      h('button', { onclick: () => e.forcePush(0, 0, -6, 0.5) }, '위에서 누름'),
      h('button', { onclick: () => { e.data.qvel[5] += 6; } }, '회전 kick')),
    checkbox('학습과 동일한 주기적 push (3–6 s 마다, ±0.3 m/s)', app.autoPush.enabled, (v) => { app.autoPush.enabled = v; app.autoPush.next = c.t + 2; }),
    slider('push 크기', { min: 0.05, max: 1.0, value: 0.3, fmt: (v) => `±${v.toFixed(2)} m/s`, oninput: (v) => { app.autoPush.range = v; } }));

  // ---- sensors ----
  el.append(h('h2', {}, '센서 노이즈 · 오차 (학습 관측 노이즈)'),
    checkbox('관측 노이즈 (gyro ±0.03, gravity ±0.01, q ±0.001, q̇ ±0.25)', c.noise.enabled, (v) => { c.noise.enabled = v; }),
    slider('노이즈 배율', { min: 0, max: 5, value: 1, oninput: (v) => { c.noise.scale = v; } }),
    slider('IMU 장착 기울기', { min: -10, max: 10, step: 0.5, value: 0, fmt: (v) => `${v.toFixed(1)}°`, oninput: (v) => { c.noise.imuTiltDeg = v; c.noise.enabled = true; }, title: '실제 보드의 ~5° pitch 오프셋 (런타임 imu-pitch-offset으로 보정)' }),
    h('div', { class: 'row' },
      h('button', { onclick: () => { for (let i = 0; i < 14; i++) c.noise.encoderBias[i] = (Math.random() * 2 - 1) * 0.015; c.noise.enabled = true; } }, '엔코더 바이어스 ±0.86° 랜덤'),
      h('button', { onclick: () => { c.noise.encoderBias.fill(0); c.noise.imuTiltDeg = 0; c.noise.enabled = false; } }, '오차 제거')));

  // ---- faults ----
  const faultGrid = h('div', { class: 'grid3' }, ...JOINTS.map((j, i) => checkbox(j, false, (v) => { e.bam.fault[i] = v ? 1 : 0; }, `${j} 서보 고장 (토크 0)`)));
  el.append(h('h2', {}, '고장 주입 (서보 고장 = 토크 0)'), faultGrid,
    h('div', { class: 'hint' }, '실물에서 기어 파손·과부하 셧다운(shutdown=52: overload/electrical/overheat)이 나면 해당 서보가 토크를 잃습니다. 어떤 관절이 고장나도 걸을 수 있는지 시험해 보세요.'));

  // ---- DR ----
  el.append(h('h2', {}, '도메인 랜덤화 (microduck_rl 학습 범위)'),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => applyDR(app) }, '🎲 DR 샘플 적용 후 리셋'), h('button', { onclick: () => clearDR(app) }, 'DR 해제')),
    h('div', { class: 'hint' }, 'kp ±15%, 마찰 0.9–1.1, 질량 ±5%, 배터리 6.5–8.2 V, 전압강하 0–0.2, 지연 3–6 step, 발 마찰 0.7–1.3, IMU 장착오차 ≤6°, 엔코더 바이어스 ±0.015 rad, 초기 기울기 pitch ±10°/roll ±5°.'),
    h('pre', { class: 'hex', id: 'drOut' }, '-'));
  return { el };
}

const U = (a, b) => a + Math.random() * (b - a);
export function applyDR(app) {
  const e = app.engine, c = app.ctl, m = e.model;
  for (let i = 0; i < 14; i++) e.bam.kpScale[i] = U(0.85, 1.15);
  e.bam.frictionScale = U(0.9, 1.1);
  const ms = U(0.95, 1.05);
  for (let b = 1; b < m.nbody; b++) if (e.isRobotBody(b)) m.body_mass[b] = e.baseMass[b] * ms;
  app.batteryLinked = false; e.bam.vin = U(6.5, 8.2); e.bam.vinDropGain = U(0, 0.2);
  e.delay.minLag = 3; e.delay.maxLag = 6; e.delay.enabled = true;
  const mu = U(0.7, 1.3);
  for (const g of [e.idx.leftFootGeom, e.idx.rightFootGeom]) if (g >= 0) m.geom_friction[g * 3] = mu;
  c.noise.enabled = true; c.noise.imuTiltDeg = U(-6, 6);
  for (let i = 0; i < 14; i++) c.noise.encoderBias[i] = U(-0.015, 0.015);
  app.resetScene('stand');
  const d = e.data, p = U(-10, 10) * Math.PI / 360, r = U(-5, 5) * Math.PI / 360;
  d.qpos[3] = Math.cos(p) * Math.cos(r); d.qpos[4] = Math.sin(r); d.qpos[5] = Math.sin(p); d.qpos[6] = 0;
  const n = Math.hypot(d.qpos[3], d.qpos[4], d.qpos[5]); for (let k = 3; k < 6; k++) d.qpos[k] /= n;
  app.mj.mj_forward(m, d);
  const out = document.getElementById('drOut');
  if (out) out.textContent = `kp scale: ${Array.from(e.bam.kpScale, x => x.toFixed(2)).join(' ')}\nfriction ×${e.bam.frictionScale.toFixed(2)}  mass ×${ms.toFixed(3)}  foot μ ${mu.toFixed(2)}\nVin ${e.bam.vin.toFixed(2)} V  sag ${e.bam.vinDropGain.toFixed(3)} V/Nm  IMU tilt ${c.noise.imuTiltDeg.toFixed(1)}°\ninit pitch ${(p * 360 / Math.PI).toFixed(1)}°  roll ${(r * 360 / Math.PI).toFixed(1)}°`;
}
export function clearDR(app) {
  const e = app.engine, c = app.ctl, m = e.model;
  e.bam.kpScale.fill(1); e.bam.frictionScale = 1;
  for (let b = 0; b < m.nbody; b++) m.body_mass[b] = e.baseMass[b];
  for (let k = 0; k < e.defaultFriction.length; k++) m.geom_friction[k] = e.defaultFriction[k];
  e.applyPayload(e.payload);
  app.batteryLinked = true; e.bam.vinDropGain = 0.1;
  c.noise.enabled = false; c.noise.imuTiltDeg = 0; c.noise.encoderBias.fill(0);
}
