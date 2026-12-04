import './style.css';
import loadMujoco from '@mujoco/mujoco';
import mujocoWasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import * as ort from 'onnxruntime-web/wasm';
import { Engine, quatToEuler } from './sim/engine.js';
import { Electrical, ocvFromSoc } from './sim/electrical.js';
import { Kinematics } from './sim/kinematics.js';
import { PolicyBank } from './control/policy.js';
import { Controller } from './control/controller.js';
import { Viewer } from './render/viewer.js';
import { Input } from './ui/input.js';
import { RewardMonitor } from './rl/rewards.js';
import { h } from './ui/dom.js';
import { buildControlPanel } from './ui/panelControl.js';
import { buildScenarioPanel } from './ui/panelScenario.js';
import { buildJointsPanel } from './ui/panelJoints.js';
import { buildCircuitPanel } from './ui/panelCircuit.js';
import { buildTelemetryPanel } from './ui/panelTelemetry.js';
import { buildProgramPanel } from './ui/panelProgram.js';
import { buildRLPanel } from './ui/panelRL.js';
import { buildDocsPanel } from './ui/panelDocs.js';

const BASE = import.meta.env.BASE_URL;
const fetchBytes = (url) => fetch(url).then(r => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.arrayBuffer(); }).then(b => new Uint8Array(b));
const setLoading = (t) => { document.getElementById('loadingText').textContent = t; };

const app = {
  running: true, speed: 1, ticks: 0, uiDriving: false,
  emotions: {}, autoPush: { enabled: false, next: 4, range: 0.3 },
  batteryLinked: true, tofEnabled: false, tof: null, fps: 0, rtf: 1,
  panels: [], toastTimer: null,
};
window.microduck = app; // for the console / debugging

async function boot() {
  setLoading('MuJoCo WASM 로딩 중…');
  const mj = await loadMujoco({ locateFile: (p) => p.endsWith('.wasm') ? mujocoWasmUrl : p });
  app.mj = mj;
  setLoading('microDuck MJCF · STL 메시 로딩 중…');
  await Engine.loadAssets(mj, (p) => fetchBytes(`${BASE}assets/microduck/${p}`));
  const engine = app.engine = new Engine(mj);
  engine.load('groundcontact', 'flat');
  app.elec = new Electrical();
  app.kin = new Kinematics(engine);

  setLoading('ONNX Runtime · 정책 로딩 중…');
  ort.env.wasm.numThreads = 1;
  app.ort = ort;
  app.policies = new PolicyBank(ort, BASE, (f) => fetchBytes(`${BASE}policies/${f}`));
  await app.policies.load('velstand');
  app.ctl = new Controller(engine, app.policies);
  app.rewards = new RewardMonitor(engine, app.ctl);
  ['sitstand', 'ground_pick', 'kick_left', 'kick_right', 'roulade', 'alpha_walking', 'alpha_stand'].forEach(n => app.policies.load(n).catch(console.error));

  const vp = document.getElementById('viewport');
  app.viewer = new Viewer(vp, engine);
  app.viewer.build();
  // original-resolution visual meshes stream in after start-up (physics keeps the decimated set)
  app.viewer.loadHiRes((n) => fetch(`${BASE}assets/microduck/visual/${n.replace(/\.stl$/, '.json')}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    JSON.parse(new TextDecoder().decode(await fetchBytes(`${BASE}assets/microduck/models.json`))).meshes)
    .then(n => console.log(`hi-res visual meshes: ${n}`));
  app.input = new Input(app);
  engine.on((ev) => { if (ev === 'load') { app.viewer.build(); app.kin.rebuild(); } });

  setLoading('감정 표현(emotions) 로딩 중…');
  const EMO = ['angry', 'curious', 'defiant', 'devastated', 'excited', 'impatient', 'laugh', 'mmh', 'mock', 'no', 'sad', 'yes', 'yes_fast'];
  await Promise.all(EMO.map(async n => {
    try { app.emotions[n] = (await (await fetch(`${BASE}emotions/${n}.json`)).json()).keyframes; } catch (e) { console.warn(e); }
  }));

  buildPanels();
  document.getElementById('loading').classList.add('hidden');
  wireTopbar();
  loop();
}

app.playEmotion = (name) => {
  const keys = app.emotions[name];
  if (!keys) return;
  app.ctl.playEmotion(name, keys);
  if (app.sound !== false) { try { const a = new Audio(`${BASE}emotions/${name}.wav`); a.volume = 0.6; a.play().catch(() => {}); } catch (e) { /* ignore */ } }
};

app.resetScene = (pose = 'stand') => {
  app.engine.reset(pose);
  const c = app.ctl;
  c.lastAction.fill(0); c.prevTargets.set(app.engine.q); c.skill = null; c.emotion = null;
  c.sit = pose === 'sit' ? 'seated' : 'standing'; c.fallTimer = 0; c.fallen = false; c.armed = 0;
  if (c.state !== 'off' && c.state !== 'manual') c.state = 'policy';
  if (c.state === 'manual') c.manualTargets.set(app.engine.q);
  app.engine.bam.torqueEnabled.fill(c.state === 'off' ? 0 : 1);
  app.rewards.reset();
  app.viewer.trail = [];
};
app.loadWorld = (variant, scenario, opts) => {
  app.engine.load(variant, scenario, opts);
  app.ctl.mode = variant.startsWith('rollers') ? 'roller' : 'walk';
  if (app.ctl.mode === 'roller') app.policies.load('roller'), app.policies.load('crouch');
  app.resetScene('stand');
};
app.togglePause = () => { app.running = !app.running; document.getElementById('btnPlay').textContent = app.running ? '⏸' : '▶'; };
app.togglePip = () => { app.viewer.pip.enabled = !app.viewer.pip.enabled; document.getElementById('pipLabel').classList.toggle('hidden', !app.viewer.pip.enabled); };
app.toast = (msg) => { console.log(msg); app.ctl?.log(msg); };

/** one 20 ms control tick + 4 physics substeps */
app.tick = async () => {
  const e = app.engine, c = app.ctl;
  app.input.poll(0.02);
  if (app.autoPush.enabled && c.t >= app.autoPush.next) {
    const th = Math.random() * Math.PI * 2, r = app.autoPush.range;
    e.velocityPush(r * Math.cos(th) * Math.random(), r * Math.sin(th) * Math.random());
    app.autoPush.next = c.t + 3 + Math.random() * 3;
    c.log(`외란 push (±${r} m/s)`);
  }
  if (app.scriptHook) app.scriptHook();
  await c.step();
  for (let s = 0; s < 4; s++) {
    app.viewer.applyDrag();
    e.physicsStep();
    const ocv = app.elec.update(e.bam, 0.005, Math.abs(c.mouth + 0.087) > 0.01 ? 0.05 : 0.0);
    if (app.batteryLinked) e.bam.vin = ocv;
  }
  app.rewards.step(0.02);
  if (app.tofEnabled && app.ticks % 3 === 0) app.tof = app.kin.tof();
  app.ticks++;
  for (const p of app.panels) p.tick?.();
};

function buildPanels() {
  const defs = [
    ['control', '🎮 조작', buildControlPanel],
    ['scenario', '🌍 시나리오', buildScenarioPanel],
    ['joints', '🦿 관절·기구학', buildJointsPanel],
    ['circuit', '⚡ 회로·버스', buildCircuitPanel],
    ['telemetry', '📈 텔레메트리', buildTelemetryPanel],
    ['program', '💻 프로그래밍', buildProgramPanel],
    ['rl', '🧠 강화학습', buildRLPanel],
    ['docs', '📖 기술 문서', buildDocsPanel],
  ];
  const tabs = document.getElementById('tabs'), body = document.getElementById('tabBody');
  for (const [id, label, fn] of defs) {
    const p = fn(app); p.id = id;
    p.el.classList.add('hidden');
    body.append(p.el);
    const b = h('button', { onclick: () => activate(id) }, label);
    p.button = b; tabs.append(b);
    app.panels.push(p);
  }
  function activate(id) {
    for (const p of app.panels) { const on = p.id === id; p.el.classList.toggle('hidden', !on); p.button.classList.toggle('active', on); p.visible = on; if (on) p.show?.(); }
    app.activePanel = id;
  }
  app.activateTab = activate;
  activate('control');
}

function wireTopbar() {
  document.getElementById('btnPlay').onclick = app.togglePause;
  document.getElementById('btnStep').onclick = async () => { if (app.running) app.togglePause(); await app.tick(); };
  document.getElementById('btnReset').onclick = () => app.resetScene();
  document.getElementById('speed').onchange = (ev) => { app.speed = parseFloat(ev.target.value); };
}

function loop() {
  let last = performance.now(), debt = 0, busy = false, frames = 0, fpsT = last, simAcc = 0;
  const frame = async (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    frames++;
    if (now - fpsT > 500) { app.fps = frames * 1000 / (now - fpsT); app.rtf = simAcc / ((now - fpsT) / 1000); frames = 0; simAcc = 0; fpsT = now; }
    if (!busy && app.running) {
      busy = true;
      debt += dt * app.speed;
      let n = 0;
      const t0 = performance.now();
      while (debt >= 0.02 && n < 25 && performance.now() - t0 < 30) { await app.tick(); debt -= 0.02; n++; simAcc += 0.02; }
      if (debt > 0.2) debt = 0;
      busy = false;
    }
    const v = app.viewer;
    v.mouth = app.ctl.mouth;
    v.update();
    v.updateCommandArrows(app.ctl.cmd.twist, quatToEuler(app.engine.trunkQuat())[2]);
    v.drawTof(app.tofEnabled && app.tof ? app.tof.rays : null);
    v.render();
    updateHud();
    for (const p of app.panels) if (p.visible) p.update?.(now);
  };
  requestAnimationFrame(frame);
}

function updateHud() {
  const e = app.engine, c = app.ctl, el = app.elec;
  const [roll, pitch, yaw] = quatToEuler(e.trunkQuat()).map(x => x * 180 / Math.PI);
  const v = e.baseLinVelBody();
  const p = e.trunkPos();
  const deg = (x) => x.toFixed(0) + '°';
  document.getElementById('hud').innerHTML = `
    <div><span class="k">policy </span><span class="net">${c.netName}</span> <span class="k">state</span> <span class="v">${c.state}${c.sit !== 'standing' ? ' / ' + c.sit : ''}${c.skill ? ' / ' + c.skill.name : ''}${c.emotion ? ' / ' + c.emotion.name : ''}</span></div>
    <div><span class="k">cmd </span><span class="v">vx ${c.cmd.twist[0].toFixed(2)} vy ${c.cmd.twist[1].toFixed(2)} ωz ${c.cmd.twist[2].toFixed(2)}</span></div>
    <div><span class="k">vel </span><span class="v">vx ${v[0].toFixed(2)} vy ${v[1].toFixed(2)} ωz ${e.gyro()[2].toFixed(2)}</span></div>
    <div><span class="k">rpy </span><span class="v">${deg(roll)} ${deg(pitch)} ${deg(yaw)}</span> <span class="k">z</span> <span class="v">${(p[2] * 100).toFixed(1)} cm</span></div>
    <div><span class="k">batt </span><span class="v">${el.packV.toFixed(2)} V ${(el.soc * 100).toFixed(0)}% ${el.packI.toFixed(2)} A</span> <span class="k">pad</span> <span class="v">${app.input.padMode}</span></div>
    ${c.fallen ? '<div style="color:#ff453a;font-weight:700">⚠ FALLEN</div>' : ''}`;
  const st = document.getElementById('status');
  st.innerHTML = `<span>t <b>${c.t.toFixed(1)} s</b></span><span>RTF <b class="${app.rtf < 0.9 * app.speed ? 'warn' : 'ok'}">${app.rtf.toFixed(2)}×</b></span><span>FPS <b>${app.fps.toFixed(0)}</b></span><span>infer <b>${app.policies.lastInferMs.toFixed(2)} ms</b></span><span>${e.actuatorMode === 'bam' ? 'BAM M6' : 'ideal PD'}</span><span>${e.variant} / ${e.scenario}</span>`;
}

boot().catch((err) => {
  console.error(err);
  setLoading('로딩 실패: ' + err.message);
});
