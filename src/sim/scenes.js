// Scenario builder: wraps an official microDuck MJCF variant in a world (terrain, props).

export const ROBOT_VARIANTS = {
  groundcontact: { file: 'robot_groundcontact.xml', label: 'Ground-contact (전신 충돌, 기본)' },
  walk: { file: 'robot_walk.xml', label: 'Walk (발바닥만 충돌, 학습용)' },
  groundcontact_backlash: { file: 'robot_groundcontact_backlash.xml', label: 'Ground-contact + 백래시 ±1°' },
  walk_backlash: { file: 'robot_walk_backlash.xml', label: 'Walk + 백래시 ±1°' },
  rollers: { file: 'robot_groundcontact_rollers.xml', label: 'Roller-skate (바퀴 장착)' },
  rollers_backlash: { file: 'robot_groundcontact_rollers_backlash.xml', label: 'Roller-skate + 백래시' },
};

export const SCENARIOS = {
  flat: { label: '평지 (체커 바닥)', desc: '학습(Velocity-Flat)과 동일한 평평한 바닥. 마찰 1.0.' },
  rough: { label: '거친 지형 (heightfield)', desc: '최대 약 12 mm 요철의 heightfield. Rough 태스크와 유사한 조건.' },
  slope: { label: '경사로 (오르막/내리막)', desc: '앞쪽에 8° 경사 플랫폼. 롤러 모드의 RollerSlope 태스크 확인용.' },
  steps: { label: '계단/턱 (5–15 mm)', desc: '높이가 점점 높아지는 턱. 발 들어올림(foot clearance) 한계 시험.' },
  ice: { label: '빙판 (저마찰 μ=0.15)', desc: '바닥 마찰 계수 0.15. 미끄러짐과 foot slip 관찰.' },
  soccer: { label: '축구 (공 70 mm / 15 g)', desc: 'BallKick 태스크와 같은 70 mm, 15 g 공. 킥 정책(LB/RB) 시험.' },
  obstacles: { label: '장애물 코스', desc: '상자·원기둥 장애물과 벽. 충돌과 회피 주행 연습.' },
  quake: { label: '흔들리는 바닥 (지진)', desc: '바닥 플랫폼이 수평·수직으로 진동. 균형 회복 능력 시험.' },
  seesaw: { label: '시소 (기울어지는 판)', desc: '중앙 힌지로 자유롭게 기울어지는 판 위에서 균형 잡기.' },
};

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function buildRoughElevation(n = 96, seed = 7) {
  const r = rng(seed);
  const e = new Float32Array(n * n);
  // sum of random smooth bumps + small noise, flat in the spawn area
  const bumps = [];
  for (let k = 0; k < 140; k++) bumps.push([r() * n, r() * n, 2 + r() * 5, r()]);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let h = 0;
    for (const [bx, by, rad, a] of bumps) {
      const d2 = ((i - bx) ** 2 + (j - by) ** 2) / (rad * rad);
      if (d2 < 9) h += a * Math.exp(-d2);
    }
    h = h * 0.5 + r() * 0.08;
    const cx = (i - n / 2) / n, cy = (j - n / 2) / n;
    const dc = Math.hypot(cx, cy);
    const flat = Math.min(1, Math.max(0, (dc - 0.04) / 0.06));
    e[i * n + j] = Math.min(1, h) * flat;
  }
  return e;
}

export function buildSceneXML(variantKey, scenarioKey, opts = {}) {
  const v = ROBOT_VARIANTS[variantKey];
  const floorFriction = scenarioKey === 'ice' ? 0.15 : (opts.floorFriction ?? 1.0);
  let assets = `
    <texture type="2d" name="grid" builtin="checker" mark="edge" rgb1="0.82 0.84 0.86" rgb2="0.74 0.77 0.80" markrgb="0.55 0.6 0.65" width="300" height="300"/>
    <material name="grid" texture="grid" texuniform="true" texrepeat="10 10" reflectance="0.05"/>
    <material name="ice" rgba="0.75 0.88 0.98 1" reflectance="0.3"/>
    <material name="prop" rgba="0.45 0.55 0.75 1"/>
    <material name="wood" rgba="0.72 0.55 0.36 1"/>`;
  let world = '';
  const floorMat = scenarioKey === 'ice' ? 'ice' : 'grid';
  let floor = `<geom name="floor" type="plane" size="0 0 0.05" material="${floorMat}" friction="${floorFriction} 0.005 0.0001" condim="3"/>`;

  if (scenarioKey === 'rough') {
    const n = 96;
    const elev = buildRoughElevation(n, opts.seed ?? 7);
    assets += `<hfield name="terrain" nrow="${n}" ncol="${n}" size="1.5 1.5 0.012 0.02" elevation="${Array.from(elev, x => x.toFixed(3)).join(' ')}"/>`;
    world += `<geom name="terrain" type="hfield" hfield="terrain" pos="0 0 0" material="grid" friction="1 0.005 0.0001"/>`;
    floor = `<geom name="floor" type="plane" size="0 0 0.05" pos="0 0 -0.001" material="grid"/>`;
  } else if (scenarioKey === 'slope') {
    const a = 8 * Math.PI / 180;
    const L = 0.6, H = Math.sin(a) * L;
    world += `
      <geom name="ramp_up" type="box" size="${(L / 2).toFixed(4)} 0.4 0.01" pos="${(0.35 + Math.cos(a) * L / 2).toFixed(4)} 0 ${(H / 2 - 0.01 * Math.cos(a)).toFixed(4)}" euler="0 ${(-a).toFixed(5)} 0" material="wood"/>
      <geom name="plateau" type="box" size="0.25 0.4 0.01" pos="${(0.35 + Math.cos(a) * L + 0.25).toFixed(4)} 0 ${(H - 0.01).toFixed(4)}" material="wood"/>
      <geom name="ramp_down" type="box" size="${(L / 2).toFixed(4)} 0.4 0.01" pos="${(0.35 + Math.cos(a) * L + 0.5 + Math.cos(a) * L / 2).toFixed(4)} 0 ${(H / 2 - 0.01 * Math.cos(a)).toFixed(4)}" euler="0 ${a.toFixed(5)} 0" material="wood"/>`;
  } else if (scenarioKey === 'steps') {
    const hs = [0.005, 0.008, 0.011, 0.015];
    hs.forEach((h, k) => {
      world += `<geom name="step${k}" type="box" size="0.03 0.35 ${(h / 2).toFixed(4)}" pos="${(0.25 + k * 0.22).toFixed(3)} 0 ${(h / 2).toFixed(4)}" material="wood"/>`;
    });
  } else if (scenarioKey === 'soccer') {
    world += `
      <body name="ball" pos="0.16 -0.035 0.035">
        <freejoint name="ball_free"/>
        <inertial pos="0 0 0" mass="0.015" diaginertia="1.225e-5 1.225e-5 1.225e-5"/>
        <geom type="sphere" name="ball_geom" size="0.035" rgba="1 0.55 0 1" friction="0.5 0.005 0.0001"/>
      </body>
      <geom name="goal_l" type="box" size="0.01 0.01 0.06" pos="1.2 -0.25 0.06" rgba="1 1 1 1"/>
      <geom name="goal_r" type="box" size="0.01 0.01 0.06" pos="1.2 0.25 0.06" rgba="1 1 1 1"/>
      <geom name="goal_t" type="box" size="0.01 0.26 0.01" pos="1.2 0 0.12" rgba="1 1 1 1"/>
      <geom name="goal_back" type="box" size="0.005 0.25 0.06" pos="1.32 0 0.06" rgba="0.9 0.9 0.9 0.4"/>`;
  } else if (scenarioKey === 'obstacles') {
    const r = rng(opts.seed ?? 3);
    for (let k = 0; k < 10; k++) {
      const ang = r() * Math.PI * 2, d = 0.35 + r() * 0.9;
      const x = Math.cos(ang) * d, y = Math.sin(ang) * d;
      if (k % 2) world += `<geom name="obs${k}" type="box" size="${(0.03 + r() * 0.05).toFixed(3)} ${(0.03 + r() * 0.05).toFixed(3)} ${(0.03 + r() * 0.05).toFixed(3)}" pos="${x.toFixed(3)} ${y.toFixed(3)} 0.04" euler="0 0 ${r().toFixed(2)}" material="prop"/>`;
      else world += `<geom name="obs${k}" type="cylinder" size="${(0.03 + r() * 0.03).toFixed(3)} 0.06" pos="${x.toFixed(3)} ${y.toFixed(3)} 0.06" rgba="0.85 0.4 0.4 1"/>`;
    }
    world += `<geom name="wall_n" type="box" size="1.6 0.02 0.08" pos="0 1.6 0.08" material="prop"/>
      <geom name="wall_s" type="box" size="1.6 0.02 0.08" pos="0 -1.6 0.08" material="prop"/>
      <geom name="wall_e" type="box" size="0.02 1.6 0.08" pos="1.6 0 0.08" material="prop"/>
      <geom name="wall_w" type="box" size="0.02 1.6 0.08" pos="-1.6 0 0.08" material="prop"/>
      <body name="pushbox" pos="0.4 0.25 0.03"><freejoint/><geom type="box" size="0.03 0.03 0.03" mass="0.05" rgba="0.3 0.7 0.4 1"/></body>`;
  } else if (scenarioKey === 'quake') {
    world += `<body name="platform" mocap="true" pos="0 0 -0.01"><geom name="platform_geom" type="box" size="0.6 0.6 0.01" material="wood" friction="1 0.005 0.0001"/></body>`;
  } else if (scenarioKey === 'seesaw') {
    world += `<body name="seesaw" pos="0 0 0.022">
        <joint name="seesaw_hinge" type="hinge" axis="0 1 0" range="-0.2 0.2" damping="0.02"/>
        <geom name="seesaw_board" type="box" size="0.35 0.25 0.006" pos="0 0 0" mass="0.4" material="wood" friction="1 0.005 0.0001"/>
      </body>
      <geom name="fulcrum" type="cylinder" size="0.012 0.25" pos="0 0 0.012" euler="1.5708 0 0" rgba="0.4 0.4 0.45 1"/>`;
  }

  return `<mujoco model="microduck_scene">
  <include file="${v.file}"/>
  <option timestep="0.005" iterations="30" ls_iterations="50"/>
  <visual><global offwidth="1280" offheight="720"/></visual>
  <asset>${assets}
  </asset>
  <worldbody>
    ${floor}
    ${world}
  </worldbody>
</mujoco>`;
}

/** height under (x,y) of static terrain, used to spawn the robot */
export function spawnHeight(scenarioKey) {
  if (scenarioKey === 'seesaw') return 0.028;
  if (scenarioKey === 'quake') return 0.0;
  return 0;
}
