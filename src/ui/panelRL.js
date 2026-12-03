// Reinforcement-learning tab: live reward decomposition of the running policy, the official
// training recipe, an in-browser PPO trainer (Web Worker) and custom ONNX / JSON policy deployment.
import { h, Chart, select, slider } from './dom.js';
import { REWARD_TERMS } from '../rl/rewards.js';
import { TASKS } from '../rl/env.js';
import { makeJsPolicy } from '../rl/ppo.js';

export function buildRLPanel(app) {
  const BASE = import.meta.env.BASE_URL;
  const el = h('div');
  const r = app.rewards, c = app.ctl;

  // ---------- 1. live reward monitor ----------
  const bars = REWARD_TERMS.map(t => {
    const fill = h('i'), val = h('output');
    const row = h('div', { class: 'rbar', title: t.desc }, h('label', {}, `${t.key} `, h('small', {}, `w=${t.w}`)), h('span', { class: 'track' }, fill), val);
    return { t, fill, val, row };
  });
  const retOut = h('b'), totOut = h('b');
  const rewChart = new Chart([{ name: 'step reward (×1/dt)', color: '#34c759', get: () => r.total / 0.02 }, { name: 'episode return', color: '#ff9f0a', get: () => r.episodeReturn }], { height: 90 });

  el.append(
    h('h2', {}, '실시간 보상 분해 (Velocity 태스크 보상항)'),
    h('div', { class: 'hint' }, 'microduck_rl 의 Mjlab-Velocity-Flat-MicroDuck 보상항을 지금 시뮬레이션 상태로 매 20 ms 계산합니다. 정책이 학습 중 무엇에 대해 "보상받았는지" 직접 확인할 수 있습니다. 막대 = 가중치 × 항 값.'),
    h('div', { class: 'rbars' }, ...bars.map(b => b.row)),
    h('div', { class: 'row' }, h('span', {}, '현재 step 보상 '), totOut, h('span', { style: { marginLeft: '12px' } }, '에피소드 누적 '), retOut,
      h('button', { onclick: () => r.reset(), style: { marginLeft: 'auto' } }, '누적 리셋')),
    rewChart.el,
  );

  // ---------- 2. official recipe ----------
  el.append(h('h2', {}, '공식 학습 레시피 (microduck_rl)'),
    h('table', { class: 't' },
      h('tr', {}, h('th', {}, '항목'), h('th', {}, '값')),
      ...[
        ['프레임워크', 'mjlab (MuJoCo Warp, GPU 병렬) + rsl_rl PPO'],
        ['병렬 환경', '4096 envs · 24 steps/env/iter'],
        ['네트워크', 'actor/critic MLP 512-256-128, ELU'],
        ['PPO', 'lr 1e-3 (adaptive, desired_kl 0.01) · clip 0.2 · γ 0.99 · λ 0.95 · 5 epochs · 4 mini-batches · entropy 0.01 · value loss coef 1.0 (clipped)'],
        ['관측 (61)', 'gyro 3 · projected gravity 3 · q−home 14 · q̇ 14 · last action 14 · command 13'],
        ['행동 (14)', 'target = home + scale·a (walk 0.9 / stand 1.0, gain 0.8)'],
        ['시뮬레이션', 'dt 5 ms × decimation 4 = 50 Hz, BAM M6 XL330 모델, 지령 지연 3–6 물리스텝'],
        ['도메인 랜덤화', 'kp ±15 % · 마찰 ×0.9–1.1 · 질량 ±5 % · 배터리 6.5–8.2 V · 전압강하 0–0.2 · 지연 3–6 step · 발 마찰 0.7–1.3 · IMU 장착오차 ≤6° · 엔코더 바이어스 ±0.015 rad · 초기 기울기 · push'],
        ['ONNX 내보내기', 'obs 정규화 포함 → actor 만 obs[1,61] → actions[1,14]'],
      ].map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b)))),
    h('div', { class: 'hint' }, '시나리오 탭의 "도메인 랜덤화" 버튼으로 같은 범위의 DR 을 지금 장면에 적용해 sim2sim 강건성을 시험할 수 있습니다.'));

  // ---------- 3. in-browser PPO ----------
  const opts = { task: 'balance', nEnvs: 16, steps: 24, iters: 300, cfg: { lr: 5e-4, hidden: [128, 64] }, snapEvery: 25 };
  const status = h('div', { class: 'hint mono' }, '대기 중');
  const prog = new Chart([{ name: '평균 에피소드 return', color: '#ff9f0a', get: () => last.meanReturn || 0 }], { height: 90, window: 400 });
  const prog2 = new Chart([{ name: '평균 에피소드 길이 (s)', color: '#34c759', get: () => last.meanLen || 0 }, { name: 'push 최대 (m/s ×10)', color: '#5ac8fa', get: () => (last.pushMax || 0) * 10 }], { height: 70, window: 400 });
  const prog3 = new Chart([{ name: 'policy std', color: '#af52de', get: () => last.std || 0 }, { name: 'KL ×10', color: '#ff453a', get: () => (last.kl || 0) * 10 }], { height: 70, window: 400 });
  let last = {}, worker = null, latest = null, t0 = 0;
  const startBtn = h('button', { class: 'primary', onclick: () => worker ? stopTrain() : startTrain() }, '▶ 학습 시작');
  const deployBtn = h('button', { onclick: () => latest && deploy(latest, '학습 중 스냅샷'), disabled: true }, '🚀 시뮬레이터에 배포');
  const dlBtn = h('button', { onclick: () => latest && download(latest), disabled: true }, '⬇ JSON 저장');
  const taskDesc = h('div', { class: 'hint' }, TASKS[opts.task].desc);

  function startTrain() {
    worker = new Worker(new URL('../rl/worker.js', import.meta.url), { type: 'module' });
    [prog, prog2, prog3].forEach(ch => ch.clear());
    t0 = performance.now(); status.textContent = '워커에서 MuJoCo WASM 초기화 중…';
    worker.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'ready') status.textContent = `환경 ${opts.nEnvs}개 생성 · 학습 시작`;
      else if (m.type === 'progress') {
        last = m.p; prog.push(); prog2.push(); prog3.push();
        const el = ((performance.now() - t0) / 1000).toFixed(0);
        status.textContent = `iter ${m.p.it + 1}/${opts.iters} · ${m.p.totalSteps.toLocaleString()} steps · ${m.p.sps.toFixed(0)} steps/s · return ${m.p.meanReturn.toFixed(2)} · len ${m.p.meanLen.toFixed(1)} s · KL ${m.p.kl.toFixed(4)} · ${el} s 경과`;
      } else if (m.type === 'snapshot') { latest = m.policy; deployBtn.disabled = dlBtn.disabled = false; }
      else if (m.type === 'done') { latest = m.policy; deployBtn.disabled = dlBtn.disabled = false; status.textContent += ' · 완료'; finish(); }
      else if (m.type === 'error') { status.textContent = '오류: ' + m.message; console.error(m.message); finish(); }
    };
    worker.onerror = (e) => { status.textContent = '워커 오류: ' + e.message; finish(); };
    worker.postMessage({ type: 'start', base: new URL(BASE, location.href).href, opts: { ...opts, cfg: { ...opts.cfg } } });
    startBtn.textContent = '■ 학습 중지';
  }
  function stopTrain() { worker?.postMessage({ type: 'stop' }); status.textContent += ' · 중지 요청'; }
  function finish() { worker?.terminate(); worker = null; startBtn.textContent = '▶ 학습 시작'; }

  function deploy(policy, label) {
    const name = 'js_' + (policy.task || opts.task);
    app.policies.addJs(name, makeJsPolicy(policy), { actionScale: policy.actionScale ?? 0.5, gainRatio: 1.0, lowPass: false, label });
    c.walkSlot = 'custom';
    if (c.state === 'off') c.startButton?.();
    app.resetScene('stand');
    app.toast(`사용자 정책 ${name} 배포 → walk 슬롯 (${label})`);
    deployed.textContent = `현재 walk 슬롯: ${name} (${label})`;
  }
  function download(policy) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...policy, task: opts.task, actionScale: 0.5 })], { type: 'application/json' }));
    a.download = `microduck_ppo_${opts.task}_${Date.now()}.json`; a.click();
  }
  const deployed = h('div', { class: 'hint' }, '현재 walk 슬롯: ' + c.walkSlot);

  const jsonIn = h('input', { type: 'file', accept: '.json', style: { display: 'none' } });
  jsonIn.onchange = async () => { const f = jsonIn.files[0]; if (!f) return; try { deploy(JSON.parse(await f.text()), f.name); } catch (e) { app.toast('JSON 정책 로드 실패: ' + e.message); } jsonIn.value = ''; };

  el.append(h('h2', {}, '브라우저 안에서 PPO 학습하기'),
    h('div', { class: 'hint' }, '동일한 시뮬레이터 스택(MJCF + BAM M6 + 지령 지연 + 61D 관측)을 Web Worker 안에 따로 띄우고, 순수 JavaScript PPO(GAE, clipped surrogate, Adam, 관측 정규화)로 정책을 학습합니다. GPU 4096 환경 대신 CPU 16 환경이라 보행까지는 어렵지만, 균형/머리 추종은 수 분 안에 학습 곡선이 올라가는 것을 볼 수 있습니다.'),
    h('div', { class: 'row' }, h('label', {}, '태스크'), select(Object.fromEntries(Object.entries(TASKS).map(([k, v]) => [k, v.label])), opts.task, (v) => { opts.task = v; taskDesc.textContent = TASKS[v].desc; })),
    taskDesc,
    slider('병렬 환경', { min: 4, max: 32, step: 4, value: opts.nEnvs, fmt: v => v.toFixed(0), oninput: v => { opts.nEnvs = v; } }),
    slider('iterations', { min: 50, max: 2000, step: 50, value: opts.iters, fmt: v => v.toFixed(0), oninput: v => { opts.iters = v; } }),
    slider('learning rate', { min: 1e-4, max: 2e-3, step: 1e-4, value: opts.cfg.lr, fmt: v => v.toExponential(1), oninput: v => { opts.cfg.lr = v; } }),
    h('div', { class: 'row' }, h('label', {}, '네트워크'), select({ '64,64': '64-64', '128,64': '128-64 (기본)', '256,128': '256-128', '512,256,128': '512-256-128 (공식, 느림)' }, '128,64', (v) => { opts.cfg.hidden = v.split(',').map(Number); })),
    h('div', { class: 'row' }, startBtn, deployBtn, dlBtn),
    status, prog.el, prog2.el, prog3.el,
    h('div', { class: 'row' },
      h('button', { onclick: async () => { try { const p = await (await fetch(`${BASE}rl/balance_demo.json`)).json(); deploy({ ...p, task: 'balance' }, '사전 학습 데모 (400 iter, 15만 step)'); } catch (e) { app.toast('데모 로드 실패 ' + e.message); } } }, '사전 학습된 균형 데모 배포'),
      h('button', { onclick: () => jsonIn.click() }, 'JSON 정책 불러오기'), jsonIn),
    deployed,
    h('div', { class: 'hint' }, '배포된 JS 정책은 walk 슬롯(조작 탭)에 들어가며 action scale 0.5, 저역통과 필터 없이 학습 때와 같은 조건으로 실행됩니다. 조작 탭에서 다시 velstand 를 고르면 공식 정책으로 돌아갑니다.'));

  // ---------- 4. custom ONNX ----------
  const onnxIn = h('input', { type: 'file', accept: '.onnx', style: { display: 'none' } });
  let onnxScale = 0.9;
  onnxIn.onchange = async () => {
    const f = onnxIn.files[0]; if (!f) return;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      await app.policies.addCustom('custom_onnx', bytes, f.name, { actionScale: onnxScale });
      c.walkSlot = 'custom';
      deployed.textContent = `현재 walk 슬롯: custom_onnx (${f.name})`;
      app.toast(`ONNX ${f.name} 로드 → walk 슬롯`);
    } catch (e) { app.toast('ONNX 로드 실패: ' + e.message); }
    onnxIn.value = '';
  };
  el.append(h('h2', {}, '직접 학습한 ONNX 정책 올리기'),
    h('div', { class: 'hint' }, 'microduck_rl 로 학습해 export 한 정책(obs[1,61] → actions[1,14])을 올리면 robotd 와 같은 방식(배터리 전압 보상, 지령 EMA, 낙상 감지 포함)으로 walk 슬롯에서 실행됩니다.'),
    slider('action scale', { min: 0.25, max: 1.2, step: 0.05, value: onnxScale, oninput: v => { onnxScale = v; } }),
    h('div', { class: 'row' }, h('button', { onclick: () => onnxIn.click() }, '.onnx 파일 선택'), onnxIn));

  return {
    el,
    tick() { rewChart.push(); },
    update() {
      for (const b of bars) {
        const v = b.t.w * (r.values[b.t.key] || 0);
        const pct = Math.min(100, Math.abs(v) / 3 * 100);
        b.fill.style.width = pct + '%'; b.fill.style.background = v >= 0 ? '#34c759' : '#ff453a';
        b.val.textContent = v.toFixed(3);
      }
      totOut.textContent = (r.total / 0.02).toFixed(2); retOut.textContent = r.episodeReturn.toFixed(2);
      rewChart.draw();
      if (worker || prog.data[0].length) { prog.draw(); prog2.draw(); prog3.draw(); }
    },
  };
}
