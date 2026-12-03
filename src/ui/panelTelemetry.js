import { h, Chart, select } from './dom.js';
import { JOINTS } from '../sim/constants.js';
import { quatToEuler } from '../sim/engine.js';

export function buildTelemetryPanel(app) {
  const e = app.engine, c = app.ctl, el = h('div');
  let joint = 3;
  const charts = {
    vx: new Chart([{ name: 'cmd vx', color: '#34c759', get: () => c.cmd.twist[0] }, { name: '실제 vx (body)', color: '#ff9f0a', get: () => e.baseLinVelBody()[0] },
      { name: 'cmd vy', color: '#5ac8fa', get: () => c.cmd.twist[1] }, { name: '실제 vy', color: '#af52de', get: () => e.baseLinVelBody()[1] }]),
    wz: new Chart([{ name: 'cmd ωz', color: '#34c759', get: () => c.cmd.twist[2] }, { name: 'gyro z', color: '#ff9f0a', get: () => e.gyro()[2] }]),
    rp: new Chart([{ name: 'roll°', color: '#ff453a', get: () => quatToEuler(e.trunkQuat())[0] * 57.3 }, { name: 'pitch°', color: '#0a84ff', get: () => quatToEuler(e.trunkQuat())[1] * 57.3 }, { name: 'z cm', color: '#8b98a5', get: () => e.trunkPos()[2] * 100 }]),
    jt: new Chart([{ name: 'target°', color: '#34c759', get: () => c.targets[joint] * 57.3 }, { name: 'q°', color: '#ff9f0a', get: () => e.q[joint] * 57.3 }]),
    tq: new Chart([{ name: 'τ N·m', color: '#ff453a', get: () => e.bam.torque[joint] }, { name: '마찰 budget', color: '#8b98a5', get: () => e.bam.frictionloss[joint] }, { name: 'duty', color: '#0a84ff', get: () => e.bam.duty[joint] }]),
  };
  const gait = h('canvas', { class: 'chart', style: { height: '50px' } });
  const gaitHist = [];
  const obsGrid = h('div', { class: 'obsgrid' }, ...Array.from({ length: 61 }, () => h('span')));
  const actGrid = h('div', { class: 'obsgrid', style: { gridTemplateColumns: 'repeat(14,1fr)' } }, ...Array.from({ length: 14 }, () => h('span')));
  let rec = null;
  const recBtn = h('button', { onclick: () => {
    if (!rec) { rec = []; recBtn.textContent = '■ 기록 중지 · CSV 저장'; recBtn.classList.add('on'); }
    else { saveCSV(rec); rec = null; recBtn.textContent = '● 기록 시작'; recBtn.classList.remove('on'); }
  } }, '● 기록 시작');

  el.append(h('h2', {}, '속도 추종 (명령 vs 실제)'), charts.vx.el, charts.wz.el,
    h('h2', {}, '몸통 자세'), charts.rp.el,
    h('h2', {}, '관절 응답'),
    h('div', { class: 'row' }, h('label', {}, '관절'), select(Object.fromEntries(JOINTS.map((j, i) => [i, j])), String(joint), (v) => { joint = +v; charts.jt.clear(); charts.tq.clear(); })),
    charts.jt.el, charts.tq.el,
    h('h2', {}, '보행 패턴 (gait diagram: 발 접촉)'), gait, h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: '#ff6a1f' } }), '왼발'), h('span', {}, h('i', { style: { background: '#0a84ff' } }), '오른발')),
    h('h2', {}, '정책 입력 관측 벡터 obs[61]'),
    h('div', { class: 'hint' }, '[0:3] gyro · [3:6] projected gravity · [6:20] q−home · [20:34] q̇ · [34:48] 이전 action · [48:61] command (vx,vy,ωz, neck,head p/y/r, body x,y,z,roll,pitch,yaw)'),
    obsGrid, h('h2', {}, '정책 출력 action[14] (target = home + scale·action)'), actGrid,
    h('h2', {}, '데이터 기록'), h('div', { class: 'row' }, recBtn, h('span', { class: 'hint' }, '50 Hz로 obs/action/관절/전원 값을 기록해 CSV로 저장 (sim2real 비교용)')));

  let k = 0;
  return {
    el,
    tick() {
      for (const ch of Object.values(charts)) ch.push();
      const fc = app.rewards.contacts || { L: false, R: false };
      gaitHist.push([fc.L, fc.R]); if (gaitHist.length > 500) gaitHist.shift();
      if (rec) {
        const row = { t: c.t.toFixed(3), net: c.netName };
        c.obs.forEach((v, i) => { row['obs_' + i] = v.toFixed(5); });
        c.lastAction.forEach((v, i) => { row['act_' + i] = v.toFixed(5); });
        JOINTS.forEach((j, i) => { row['q_' + j] = e.q[i].toFixed(5); row['tau_' + j] = e.bam.torque[i].toFixed(4); });
        row.vbat = app.elec.packV.toFixed(3); row.ibat = app.elec.packI.toFixed(3);
        const p = e.trunkPos(); row.x = p[0].toFixed(4); row.y = p[1].toFixed(4); row.z = p[2].toFixed(4);
        rec.push(row);
      }
    },
    update() {
      if (k++ % 2) return;
      for (const ch of Object.values(charts)) ch.draw();
      const cv = gait, dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
      if (W) {
        cv.width = W * dpr; cv.height = H * dpr;
        const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.fillStyle = '#0b0f13'; x.fillRect(0, 0, W, H);
        const bw = W / 500;
        gaitHist.forEach(([L, R], i) => {
          if (L) { x.fillStyle = '#ff6a1f'; x.fillRect(i * bw, 6, bw + 0.5, 16); }
          if (R) { x.fillStyle = '#0a84ff'; x.fillRect(i * bw, 28, bw + 0.5, 16); }
        });
      }
      const ob = c.obs;
      Array.from(obsGrid.children).forEach((s, i) => {
        const v = ob[i]; const n = Math.min(1, Math.abs(v) / (i < 6 ? 1.5 : i < 20 ? 0.8 : i < 34 ? 6 : i < 48 ? 1.5 : 1));
        s.style.height = (2 + n * 46) + 'px';
        s.style.background = i < 3 ? '#ff453a' : i < 6 ? '#af52de' : i < 20 ? '#34c759' : i < 34 ? '#5ac8fa' : i < 48 ? '#f4af23' : '#ff6a1f';
        s.style.opacity = v < 0 ? 0.55 : 1; s.title = `obs[${i}] = ${v.toFixed(4)}`;
      });
      Array.from(actGrid.children).forEach((s, i) => {
        const v = c.lastAction[i]; s.style.height = (2 + Math.min(1, Math.abs(v)) * 46) + 'px';
        s.style.background = v >= 0 ? '#ff6a1f' : '#0a84ff'; s.title = `${JOINTS[i]}: ${v.toFixed(4)}`;
      });
    },
  };
}

function saveCSV(rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const csv = [cols.join(','), ...rows.map(r => cols.map(k => r[k]).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `microduck_sim_${Date.now()}.csv`;
  a.click();
}
