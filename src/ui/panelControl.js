import { h, slider, select, checkbox } from './dom.js';
import { PAD_LIMITS } from '../sim/constants.js';

export function buildControlPanel(app) {
  const c = app.ctl, el = h('div');
  const stateBadge = h('span', { class: 'badge' });

  // ---- power / state machine (robotd Start button semantics) ----
  el.append(h('h2', {}, '전원 · 정책 (robotd 상태 머신)'),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: () => c.startButton(), title: '실물과 동일: 꺼짐→토크 ON+2초 홈 램프, 다시 누르면 정책 ON/OFF' }, '▶ Start'),
      h('button', { onclick: () => c.torqueOff(), title: '모든 서보 Torque Enable=0' }, 'Torque OFF'),
      h('button', { onclick: () => c.rest(), title: 'Select 2초: rest 자세로 램프 후 토크 OFF' }, 'Rest'),
      h('button', { onclick: () => c.enablePolicy() }, 'Policy ON'),
      h('button', { onclick: () => { c.enterManual(); app.activateTab('joints'); } }, '수동 관절 모드'),
      stateBadge),
    h('div', { class: 'hint' }, '실물 로봇처럼 robotd는 시작 시 움직이지 않습니다. Start 1회: 토크 ON + 2초 램프로 홈 자세, Start 2회: 정책 ON. 넘어짐 예측 시 limp-fall(게인 50)로 힘을 빼고 착지 후 서기 자세로 복귀합니다.'));

  // ---- mode / policy slot ----
  el.append(h('h2', {}, '모드 · 정책 슬롯'),
    h('div', { class: 'grid2' },
      h('div', {}, h('div', { class: 'hint' }, '이동 모드'), select({ walk: '걷기 (walk)', roller: '롤러스케이트 (roller)' }, c.mode, (v) => {
        app.loadWorld(v === 'roller' ? 'rollers' : 'groundcontact', app.engine.scenario);
      })),
      h('div', {}, h('div', { class: 'hint' }, 'walk 슬롯 네트워크'), select({ velstand: 'velstand.onnx (기본, v5~)', pair: 'alpha_walking + alpha_stand', custom: '사용자 정책 (강화학습 탭)' }, c.walkSlot, (v) => { c.walkSlot = v; })),
      h('div', {}, h('div', { class: 'hint' }, '런타임 튜닝'), select({ robotd: 'robotd (실물: scale 0.9, LPF, 전압보상)', training: 'training (scale 1.0, 필터 없음)' }, c.profile, (v) => { c.profile = v; })),
      h('div', {}, h('div', { class: 'hint' }, 'limp-fall 보호'), checkbox('넘어짐 시 힘 빼기 (기본 ON)', c.limpFall, (v) => { c.limpFall = v; }))));

  // ---- virtual gamepad ----
  const mkStick = (key) => {
    const knob = h('div', { class: 'knob' });
    const s = h('div', { class: 'stick' }, knob);
    let active = false;
    const set = (ev) => {
      const r = s.getBoundingClientRect();
      let x = (ev.clientX - r.left - r.width / 2) / (r.width / 2 - 22), y = (ev.clientY - r.top - r.height / 2) / (r.height / 2 - 22);
      const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; }
      knob.style.left = `${38 + x * 38}px`; knob.style.top = `${38 + y * 38}px`;
      app.input.virtual[key + 'x'] = x; app.input.virtual[key + 'y'] = y;
    };
    s.addEventListener('pointerdown', (ev) => { active = true; s.setPointerCapture(ev.pointerId); set(ev); });
    s.addEventListener('pointermove', (ev) => { if (active) set(ev); });
    const end = () => { active = false; knob.style.left = knob.style.top = '38px'; app.input.virtual[key + 'x'] = 0; app.input.virtual[key + 'y'] = 0; };
    s.addEventListener('pointerup', end); s.addEventListener('pointercancel', end);
    return s;
  };
  let padMouth;
  const mouthFmt = (v) => `${(-5 + 35 * v).toFixed(0)}°`;
  const setMouth = (v) => c.setMouth(v), playMouth = (steps) => c.playMouth(steps);
  const modeBtns = {};
  const padMode = h('div', { class: 'row' }, ...[['move', '◀ 이동'], ['head', '▲ 머리'], ['headmove', '▶ 머리+이동'], ['body', '▼ 몸+머리']].map(([k, l]) => (modeBtns[k] = h('button', { onclick: () => { app.input.padMode = k; } }, l))));
  const lbl = { move: ['왼쪽: vx / vy', '오른쪽: 회전 ωz'], head: ['왼쪽: head pitch / yaw', '오른쪽: neck pitch / roll'], headmove: ['왼쪽: vx / ωz', '오른쪽: head pitch / yaw'], body: ['왼쪽: 높이 z / head yaw', '오른쪽: 몸 pitch / roll'] };
  const l1 = h('div', { class: 'stick-label' }), l2 = h('div', { class: 'stick-label' });
  el.append(h('h2', {}, '가상 게임패드 (실물 패드 매핑 동일)'),
    h('div', { class: 'hint' }, 'D-pad로 스틱 기능을 전환합니다. 실제 USB/블루투스 게임패드를 연결하면 Web Gamepad API로 그대로 동작합니다 (Xbox 배열).'),
    padMode,
    h('div', { class: 'pad' }, h('div', {}, mkStick('l'), l1), h('div', {}, mkStick('r'), l2)),
    h('div', { class: 'grid4', style: { marginTop: '8px' } },
      h('button', { onclick: () => c.toggleSit(), title: 'A: 앉기↔서기 (alpha_sitstand)' }, 'A 앉기/서기'),
      h('button', { onclick: () => c.do('ground_pick'), title: 'B: 바닥 집기 (롤러: crouch)' }, 'B 줍기'),
      h('button', { onclick: () => app.input.soccer ? c.do('kick_left') : app.playEmotion('yes'), title: 'LB: yes (축구모드: 왼발 킥)' }, 'LB'),
      h('button', { onclick: () => app.input.soccer ? c.do('kick_right') : app.playEmotion('no'), title: 'RB: no (축구모드: 오른발 킥)' }, 'RB'),
      h('button', { onclick: () => app.playEmotion('excited'), title: 'Y: excited' }, 'Y 신남'),
      h('button', { onclick: () => c.startButton(), title: 'Start' }, 'Start'),
      h('button', { onclick: () => c.rest(), title: 'Select (2초 유지) → rest' }, 'Select'),
      checkbox('축구 모드', app.input.soccer, (v) => { app.input.soccer = v; }, 'robot.soccer: LB/RB가 킥으로 바뀝니다')),
    (padMouth = slider('입 (RT/LT)', { min: 0, max: 1, step: 0.01, value: 0, oninput: (v) => setMouth(v), fmt: mouthFmt })));

  // ---- mouth (beak) ----
  // timed patterns run in the controller on simulation time (follow pause / speed, keep going on other tabs)
  const mouthSl = slider('열림 0–1', { min: 0, max: 1, step: 0.01, value: 0, oninput: (v) => setMouth(v), fmt: mouthFmt });
  const snap = () => [0, 0.15, 0.3, 0.45, 0.6, 0.75].map((dt, k) => [dt, k % 2 ? 0 : 1]);
  const talk = () => { const s = []; for (let dt = 0; dt < 3; dt += 0.12) s.push([dt, Math.random() < 0.7 ? 0.3 + 0.7 * Math.random() : 0]); s.push([3, 0]); return s; };
  el.append(h('h2', {}, '입 (부리) · robot.mouth'),
    h('div', { class: 'hint' }, '15번째 서보(ID 34)가 아래 부리를 엽니다. 0 = −5°(살짝 꽉 묾) … 1 = 30°. 보행 MJCF에 입 관절이 없어 시뮬레이터에서는 화면에만 보이고 물리에는 영향이 없습니다. 키보드 M: 열기/닫기.'),
    h('div', { class: 'grid3' },
      h('button', { onclick: () => setMouth(1), title: 'robot.mouth(1) → 30°' }, '👄 열기'),
      h('button', { onclick: () => setMouth(0.5), title: 'robot.mouth(0.5) → 12.5°' }, '반쯤 열기'),
      h('button', { onclick: () => setMouth(0), title: 'robot.mouth(0) → −5°' }, '닫기'),
      h('button', { onclick: () => playMouth(snap()), title: '0.15초 간격으로 3번 여닫기' }, '딱딱 ×3'),
      h('button', { onclick: () => playMouth(talk()), title: '3초 동안 0.12초마다 열림 정도를 무작위로' }, '🗣 말하기 3초'),
      h('button', { onclick: () => playMouth([[0, 1], [1, 0]]), title: '1초 활짝 열었다 닫기' }, '꽥!')),
    mouthSl);

  // ---- skills ----
  el.append(h('h2', {}, '스킬 (one-shot 정책)'),
    h('div', { class: 'grid3' },
      h('button', { onclick: () => c.toggleSit() }, '🪑 앉기/서기'),
      h('button', { onclick: () => c.do('ground_pick') }, '🫳 바닥 집기 2.8s'),
      h('button', { onclick: () => c.do('roulade') }, '🔄 앞구르기 1.0s'),
      h('button', { onclick: () => c.do('kick_left') }, '🦶 왼발 킥 0.5s'),
      h('button', { onclick: () => c.do('kick_right') }, '🦶 오른발 킥 0.5s'),
      h('button', { onclick: () => c.do('crouch') }, '⬇ 롤러 crouch 3.5s')),
    checkbox('구르기 연속 (버튼 홀드 = chain)', false, (v) => { c.heldSkill = v ? 'roulade' : null; }));

  // ---- emotions ----
  el.append(h('h2', {}, '감정 표현 (robotd/emotions 키프레임 + 사운드)'),
    h('div', { class: 'grid4' }, ...Object.keys(app.emotions).map(n => h('button', { onclick: () => app.playEmotion(n) }, n))),
    checkbox('사운드 재생', true, (v) => { app.sound = v; }));

  // ---- direct command sliders ----
  const sv = {
    vx: slider('vx [m/s]', { min: PAD_LIMITS.vxMin, max: PAD_LIMITS.vxMax, value: 0, oninput: (v) => { c.intent.vx = v; } }),
    vy: slider('vy [m/s]', { min: -0.3, max: 0.3, value: 0, oninput: (v) => { c.intent.vy = v; } }),
    wz: slider('ωz [rad/s]', { min: -1, max: 1, value: 0, oninput: (v) => { c.intent.vyaw = v; } }),
  };
  const hs = ['neck_pitch', 'head_pitch', 'head_yaw', 'head_roll'].map((n, k) => slider(n, { min: [-1.1, -1.1, -1.4, -0.31][k], max: [1.1, 1.1, 1.4, 0.31][k], value: 0, oninput: (v) => { c.intent.head[k] = v; }, fmt: (v) => (v * 57.3).toFixed(0) + '°' }));
  const bs = [['body z', -0.03, 0.03, (v) => (v * 1000).toFixed(0) + ' mm'], ['body roll', -0.17, 0.17, (v) => (v * 57.3).toFixed(0) + '°'], ['body pitch', -0.17, 0.17, (v) => (v * 57.3).toFixed(0) + '°']]
    .map(([n, a, b, f], k) => slider(n, { min: a, max: b, value: 0, oninput: (v) => { c.intent.body[k] = v; }, fmt: f }));
  el.append(h('h2', {}, '명령 직접 입력 (robot.move / robot.head / robot.pose)'),
    h('div', { class: 'hint' }, '명령은 robotd와 같이 매 틱 EMA(α=0.2)로 평활화된 뒤 관측 벡터의 command 블록(13D)으로 정책에 들어갑니다.'),
    sv.vx, sv.vy, sv.wz, ...hs, ...bs,
    h('div', { class: 'row' }, h('button', { onclick: () => { Object.values(sv).forEach(s => s.set(0, false)); hs.forEach(s => s.set(0, false)); bs.forEach(s => s.set(0, false)); } }, '모두 0으로'),
      h('button', { onclick: () => {
        const tgt = app.kin.feet(app.engine.q).cam; const t = [tgt[0] + 0.25, tgt[1] + (Math.random() - 0.5) * 0.3, 0.0];
        const head = app.kin.lookAt(t, c.intent.head); head.forEach((v, k) => { hs[k].set(v, false); });
        c.log(`look_at IK → 바닥 점 (${t.map(x => x.toFixed(2)).join(', ')})`);
      }, title: 'kinematics crate의 look_at (damped Gauss-Newton)으로 바닥 임의 점 응시' }, '👀 바닥 응시 IK')));

  // ---- view ----
  const v = app.viewer;
  el.append(h('h2', {}, '보기'),
    h('div', { class: 'grid2' },
      checkbox('카메라 추적 (C)', v.follow, (x) => { v.follow = x; }),
      checkbox('헤드 카메라 PiP (V)', v.pip.enabled, () => app.togglePip()),
      checkbox('충돌 형상 표시', v.showCollision, (x) => v.setCollisionVisible(x)),
      checkbox('무게중심(CoM) 투영', v.showCom, (x) => { v.showCom = x; }),
      checkbox('접촉점 · 지지다각형', v.showContacts, (x) => { v.showContacts = x; }),
      checkbox('이동 궤적', v.showTrail, (x) => { v.showTrail = x; }),
      checkbox('ToF 8×8 레이', false, (x) => { v.showTof = x; app.tofEnabled = x || app.tofEnabled; })));

  el.append(h('h2', {}, '키보드'),
    h('div', { class: 'hint', html: `
      <span class="kbd">W/S</span> 전후 · <span class="kbd">A/D</span> 회전 · <span class="kbd">Q/E</span> 옆걸음 ·
      <span class="kbd">I/K</span> 머리 pitch · <span class="kbd">J/L</span> 머리 yaw · <span class="kbd">U/O</span> roll · <span class="kbd">Y/H</span> neck ·
      <span class="kbd">T/B</span> 몸 높이 · <span class="kbd">Space</span> 머리 리셋<br>
      <span class="kbd">1</span> 앉기/서기 · <span class="kbd">2</span> 줍기 · <span class="kbd">3/4</span> 킥 L/R · <span class="kbd">5</span> 구르기 · <span class="kbd">6/7/8</span> excited/yes/no · <span class="kbd">M</span> 입<br>
      <span class="kbd">Enter</span> Start · <span class="kbd">Backspace</span> Torque OFF · <span class="kbd">F</span> 앞으로 밀기 · <span class="kbd">G</span> 랜덤 밀기 · <span class="kbd">R</span> 리셋 · <span class="kbd">P</span> 일시정지 · <span class="kbd">Shift+드래그</span> 손으로 밀기` }));

  const evlog = h('div', { class: 'console', style: { height: '120px' } });
  el.append(h('h2', {}, '이벤트 로그'), evlog);
  let lastN = 0;

  return {
    el,
    update() {
      stateBadge.textContent = c.state;
      stateBadge.className = 'badge ' + (c.state === 'policy' ? 'ok' : c.state === 'off' ? 'bad' : 'warn');
      for (const [k, b] of Object.entries(modeBtns)) b.classList.toggle('on', app.input.padMode === k);
      [l1.textContent, l2.textContent] = lbl[app.input.padMode];
      for (const sl of [mouthSl, padMouth]) if (document.activeElement !== sl.input) sl.set(c.intent.mouth);
      if (c.events.length !== lastN || c.events.length === 200) {
        lastN = c.events.length;
        evlog.innerHTML = c.events.slice(-60).map(e => `<div>[${e.t.toFixed(2)}s] ${e.msg}</div>`).join('');
        evlog.scrollTop = 1e9;
      }
    },
  };
}
