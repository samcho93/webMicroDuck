import { h, select } from './dom.js';
import { quatToEuler } from '../sim/engine.js';
import { JOINTS } from '../sim/constants.js';

const EXAMPLES = {
  square: { label: '사각형 걷기', code: `// 1 m 사각형 경로: robot.move(vx, vy, vyaw) 는 robotd의 robot.move 와 같습니다
for (let i = 0; i < 4; i++) {
  robot.move(0.35, 0, 0);
  await sleep(4.0);          // 시뮬레이션 시간 기준 대기
  robot.move(0, 0, 0.8);
  await waitUntil(() => Math.abs(angleDiff(robot.state().yaw, (i + 1) * 90)) < 8, 6);
  robot.stop();
  await sleep(0.5);
}
log('완료! 위치 =', robot.state().pos);` },
  head: { label: '머리 춤 + 감정', code: `// 머리 명령은 정책 관측의 command 블록으로 들어갑니다 (후처리 덧셈 아님)
robot.emotion('curious');
await sleep(3);
for (let t = 0; t < 6; t += 0.05) {
  robot.head(0, 0.3 * Math.sin(t * 3), 0.8 * Math.sin(t * 1.5), 0.2 * Math.sin(t * 4));
  robot.mouth(Math.max(0, Math.sin(t * 6)));
  await sleep(0.05);
}
robot.head(0, 0, 0, 0); robot.mouth(0);
robot.emotion('yes');` },
  goto: { label: '목표점으로 이동 (P 제어)', code: `// 오도메트리 대신 시뮬레이터의 참값 위치를 사용한 단순 목표점 추종
const goal = [1.0, 0.6];
while (true) {
  const s = robot.state();
  const dx = goal[0] - s.pos[0], dy = goal[1] - s.pos[1];
  const dist = Math.hypot(dx, dy);
  if (dist < 0.05) break;
  const heading = Math.atan2(dy, dx) * 180 / Math.PI;
  const err = angleDiff(heading, s.yaw) * Math.PI / 180;
  robot.move(Math.abs(err) < 0.5 ? Math.min(0.35, dist) : 0, 0, Math.max(-1, Math.min(1, 1.5 * err)));
  await sleep(0.1);
}
robot.stop();
log('도착:', robot.state().pos.map(v => v.toFixed(2)));` },
  tof: { label: 'ToF 장애물 회피', code: `// '장애물 코스' 시나리오에서 실행해 보세요. ToF 8x8 중앙 영역 거리로 회피
sim.tof(true);
for (let k = 0; k < 400; k++) {
  const z = robot.tof();            // 64개 거리[m], NaN = 측정 없음
  if (!z) { await sleep(0.1); continue; }
  const center = [];
  for (let r = 2; r < 6; r++) for (let c = 2; c < 6; c++) if (!isNaN(z[r*8+c])) center.push(z[r*8+c]);
  const near = center.length ? Math.min(...center) : 9;
  if (near < 0.25) robot.move(0, 0, 0.9); else robot.move(0.3, 0, 0);
  await sleep(0.05);
}
robot.stop();` },
  skills: { label: '스킬 쇼', code: `robot.do('ground_pick'); await sleep(3.5);
robot.sit(); await sleep(3);
robot.head(0, -0.3, 0.6, 0); await sleep(1.5);
robot.head(0, 0, 0, 0);
robot.stand(); await sleep(2.5);
robot.do('kick_left'); await sleep(1.5);
robot.do('roulade'); await sleep(3);
robot.emotion('excited');` },
  pushtest: { label: '외란 강건성 시험', code: `// 점점 강하게 밀면서 넘어지는 한계를 측정
for (let v = 0.1; v <= 1.0; v += 0.1) {
  sim.reset('stand'); await sleep(1.5);
  sim.push(v, 0);
  await sleep(2.0);
  const s = robot.state();
  log(\`push \${v.toFixed(1)} m/s → \${s.fallen ? '넘어짐 ✗' : '버팀 ✓'}  (gz=\${s.gravity[2].toFixed(2)})\`);
  if (s.fallen) break;
}` },
  manual: { label: '수동 관절 (Goal Position)', code: `// 정책 없이 직접 목표각 쓰기 — 실물의 sync_write 와 같음
robot.manual();
const home = robot.joints().map(j => j.target);
for (let t = 0; t < 4; t += 0.02) {
  const q = home.slice();
  q[7] = 0.8 * Math.sin(t * 2);   // head_yaw
  q[6] = 0.35 + 0.3 * Math.sin(t * 3); // head_pitch
  robot.setTargets(q);
  await sleep(0.02);
}
robot.policy();` },
};

export function buildProgramPanel(app) {
  const c = app.ctl, e = app.engine, el = h('div');
  const ta = h('textarea', { class: 'code', spellcheck: 'false' });
  ta.value = EXAMPLES.square.code;
  const con = h('div', { class: 'console' });
  const print = (cls, ...a) => {
    const line = h('div', { class: cls }, a.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' '));
    con.append(line); con.scrollTop = 1e9;
    while (con.children.length > 400) con.firstChild.remove();
  };
  let running = null;

  const api = makeApi(app, print);
  const runBtn = h('button', { class: 'primary', onclick: async () => {
    if (running) return;
    const token = { stop: false }; running = token; api._token = token;
    runBtn.disabled = true; stopBtn.disabled = false;
    print('in', '▶ 스크립트 시작');
    try {
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      const fn = new AsyncFunction('robot', 'sim', 'sleep', 'waitUntil', 'log', 'angleDiff', 'JOINTS', ta.value);
      await fn(api.robot, api.sim, api.sleep, api.waitUntil, (...a) => print('', ...a), angleDiff, JOINTS);
      print('ok', '✓ 완료');
    } catch (err) {
      print('err', err.message === '__stopped__' ? '■ 중지됨' : '✗ ' + err.message);
    } finally { running = null; runBtn.disabled = false; stopBtn.disabled = true; c.move(0, 0, 0); }
  } }, '▶ 실행');
  const stopBtn = h('button', { disabled: true, onclick: () => { if (running) running.stop = true; } }, '■ 중지');

  el.append(h('h2', {}, '스크립트 (JavaScript, robotd API 형태)'),
    h('div', { class: 'row' }, h('label', {}, '예제'), select(Object.fromEntries(Object.entries(EXAMPLES).map(([k, v]) => [k, v.label])), 'square', (k) => { ta.value = EXAMPLES[k].code; }), runBtn, stopBtn),
    ta,
    h('details', {}, h('summary', { class: 'hint', style: { cursor: 'pointer' } }, 'API 레퍼런스'), h('pre', { class: 'hex', style: { color: '#e6edf3', maxHeight: '320px' } }, `robot.move(vx, vy, vyaw)     // m/s, m/s, rad/s  (패드 한계 vx −0.3..0.4, vy ±0.3, ωz ±1.0)
robot.stop()
robot.head(neck, pitch, yaw, roll)   // rad, 홈 기준 (head_pitch>0 = 부리 아래)
robot.pose(z, roll, pitch)   // body pose: m, rad, rad (velstand/alpha_stand)
robot.mouth(0..1)            // −5°(닫힘) .. 30°(열림)
robot.do(name)               // 'ground_pick' | 'kick_left' | 'kick_right' | 'roulade' | 'crouch'
robot.sit() / robot.stand()  // alpha_sitstand (posture flag)
robot.emotion(name)          // angry curious defiant devastated excited impatient laugh mmh mock no sad yes yes_fast
robot.start() / robot.torqueOff() / robot.rest()
robot.manual() / robot.policy() / robot.setTargets(q[14])
robot.state()  → { t, pos[3], yaw°, rpy°, vel[3], gravity[3], gyro[3], battery V, soc, fallen, net, state }
robot.joints() → [{ name, q, dq, target, torque, current, temp }]
robot.tof()    → Float32Array(64) | null  (sim.tof(true) 필요)
sim.reset(pose) // 'stand' | 'sit' | 'faceDown' | 'faceUp'
sim.push(vx, vy) / sim.speed(x) / sim.scenario(name) / sim.tof(on)
await sleep(s)  // 시뮬레이션 시간 / await waitUntil(fn, timeout_s)
log(...)        // 아래 콘솔
angleDiff(a°, b°)`)),
    h('h2', {}, '콘솔'), con,
    h('h2', {}, 'JSON-RPC (robotd /run/robotd.sock 형식)'),
    h('div', { class: 'hint' }, '실물 robotd와 같은 메서드 이름·파라미터를 받습니다. 예: {"jsonrpc":"2.0","method":"robot.move","params":{"vx":0.2,"vy":0,"vyaw":0}}  ·  간단히 robot.do kick_left / robot.state 처럼 써도 됩니다.'));
  const rpcIn = h('input', { type: 'text', style: { width: '100%' }, placeholder: '{"jsonrpc":"2.0","id":1,"method":"robot.state"}' });
  rpcIn.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const line = rpcIn.value.trim(); if (!line) return;
    print('in', '→ ' + line);
    try { print('ok', '← ' + JSON.stringify(handleRpc(app, api, line))); } catch (err) { print('err', '← ' + JSON.stringify({ jsonrpc: '2.0', error: { code: -32601, message: err.message } })); }
    rpcIn.value = '';
  });
  el.append(rpcIn, h('div', { class: 'row', style: { marginTop: '6px' } }, ...['robot.state', 'robot.health', 'robot.do roulade', 'robot.sit', 'robot.move 0.3 0 0', 'robot.move 0 0 0'].map(s => h('button', { onclick: () => { rpcIn.value = s; rpcIn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); } }, s))));
  return { el };
}

export function angleDiff(a, b) { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; }

function makeApi(app, print) {
  const c = app.ctl, e = app.engine;
  const api = { _token: null };
  const check = () => { if (api._token?.stop) throw new Error('__stopped__'); };
  api.sleep = (s) => new Promise((res, rej) => {
    const t0 = c.t;
    const poll = () => { if (api._token?.stop) return rej(new Error('__stopped__')); if (c.t - t0 >= s - 1e-9) res(); else setTimeout(poll, 5); };
    poll();
  });
  api.waitUntil = async (fn, timeout = 10) => { const t0 = c.t; while (!fn()) { check(); if (c.t - t0 > timeout) return false; await api.sleep(0.02); } return true; };
  api.robot = {
    move: (vx = 0, vy = 0, vyaw = 0) => { check(); c.move(vx, vy, vyaw); },
    stop: () => c.move(0, 0, 0),
    head: (a = 0, b = 0, y = 0, r = 0) => { check(); c.head(a, b, y, r); },
    pose: (z = 0, r = 0, p = 0) => c.pose(z, r, p),
    mouth: (x) => c.setMouth(x),
    do: (n) => c.do(n),
    sit: () => { if (c.sit === 'standing') c.toggleSit(); },
    stand: () => { if (c.sit !== 'standing' && c.sit !== 'rising') c.toggleSit(); },
    emotion: (n) => app.playEmotion(n),
    start: () => c.startButton(), torqueOff: () => c.torqueOff(), rest: () => c.rest(),
    manual: () => c.enterManual(), policy: () => c.enablePolicy(),
    setTargets: (q) => { if (c.state !== 'manual') c.enterManual(); for (let i = 0; i < 14; i++) if (Number.isFinite(q[i])) c.manualTargets[i] = q[i]; },
    state: () => {
      const rpy = quatToEuler(e.trunkQuat()).map(x => x * 180 / Math.PI);
      return { t: c.t, pos: e.trunkPos(), yaw: rpy[2], rpy, vel: e.baseLinVelBody(), gravity: e.projectedGravity(), gyro: e.gyro(), battery: app.elec.packV, soc: app.elec.soc, fallen: c.fallen, net: c.netName, state: c.state, sit: c.sit };
    },
    joints: () => JOINTS.map((n, i) => ({ name: n, q: e.q[i], dq: e.dq[i], target: c.targets[i], torque: e.bam.torque[i], current: e.bam.phaseCurrent[i], temp: app.elec.temp[i < 9 ? i : i + 1] })),
    tof: () => app.tof ? app.tof.dist : null,
  };
  api.sim = {
    reset: (p = 'stand') => app.resetScene(p),
    push: (vx, vy) => e.velocityPush(vx, vy),
    speed: (x) => { app.speed = x; },
    scenario: (s) => app.loadWorld(e.variant, s),
    tof: (on = true) => { app.tofEnabled = on; },
  };
  return api;
}

function handleRpc(app, api, line) {
  let req;
  if (line.startsWith('{')) req = JSON.parse(line);
  else { const [method, ...args] = line.split(/\s+/); req = { jsonrpc: '2.0', id: 0, method, params: args.map(a => isNaN(+a) ? a : +a) }; }
  const p = req.params ?? {};
  const arr = (keys) => Array.isArray(p) ? p : keys.map(k => p[k]);
  const r = api.robot, c = app.ctl;
  let result;
  switch (req.method) {
    case 'robot.move': { const [vx, vy, vyaw] = arr(['vx', 'vy', 'vyaw']); r.move(vx || 0, vy || 0, vyaw || 0); result = 'ok'; break; }
    case 'robot.head': { const a = arr(['neck_pitch', 'head_pitch', 'head_yaw', 'head_roll']); r.head(...a.map(x => x || 0)); result = 'ok'; break; }
    case 'robot.pose': { const a = arr(['z', 'roll', 'pitch']); r.pose(...a.map(x => x || 0)); result = 'ok'; break; }
    case 'robot.mouth': { const [o] = arr(['open']); r.mouth(o || 0); result = 'ok'; break; }
    case 'robot.do': { const [n] = arr(['skill']); result = c.do(n) ? 'started' : 'refused'; if (app.emotions[n]) { app.playEmotion(n); result = 'emotion'; } break; }
    case 'robot.sit': r.sit(); result = 'ok'; break;
    case 'robot.stand': r.stand(); result = 'ok'; break;
    case 'robot.enable': case 'robot.init': c.startButton(); result = c.state; break;
    case 'robot.rest': r.rest(); result = 'ok'; break;
    case 'robot.setMode': { const [m] = arr(['mode']); app.loadWorld(m === 'roller' ? 'rollers' : 'groundcontact', app.engine.scenario); result = m; break; }
    case 'robot.state': result = r.state(); break;
    case 'robot.health': result = { control_hz: app.rtf * 50, battery_v: +app.elec.packV.toFixed(2), fallen: c.fallen, policy: c.netName, servos_ok: 15 - app.engine.bam.fault.reduce((a, b) => a + b, 0), max_temp_c: +Math.max(...app.elec.temp).toFixed(1) }; break;
    case 'robot.joints': result = r.joints(); break;
    default: throw new Error('Method not found: ' + req.method);
  }
  return { jsonrpc: '2.0', id: req.id ?? null, result };
}
