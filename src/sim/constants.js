// microDuck constants — sourced from pollen-robotics/microduck (duck-ipc-proto, duck-control,
// robotd-params) and pollen-robotics/microduck_rl (microduck_constants.py, MJCF).

// Policy joint order (14, mouth excluded) == actuator order in the MJCF == ONNX metadata.
export const JOINTS = [
  'left_hip_yaw', 'left_hip_roll', 'left_hip_pitch', 'left_knee', 'left_ankle',
  'neck_pitch', 'head_pitch', 'head_yaw', 'head_roll',
  'right_hip_yaw', 'right_hip_roll', 'right_hip_pitch', 'right_knee', 'right_ankle',
];

// The 15 motor slots of the real robot (mouth at 9). legacy slot→joint: slot<9 ? slot : slot+1
export const MOTORS = [
  { name: 'left_hip_yaw', id: 20 }, { name: 'left_hip_roll', id: 21 }, { name: 'left_hip_pitch', id: 22 },
  { name: 'left_knee', id: 23 }, { name: 'left_ankle', id: 24 },
  { name: 'neck_pitch', id: 30 }, { name: 'head_pitch', id: 31 }, { name: 'head_yaw', id: 32 }, { name: 'head_roll', id: 33 },
  { name: 'mouth', id: 34 },
  { name: 'right_hip_yaw', id: 10 }, { name: 'right_hip_roll', id: 11 }, { name: 'right_hip_pitch', id: 12 },
  { name: 'right_knee', id: 13 }, { name: 'right_ankle', id: 14 },
];
export const IMU_DXL_ID = 200;
// Mouth servo (slot 9, ID 34): not a joint in the walking MJCF. Command range -5° (closed, pressing) .. 30° (open).
// The lower beak (jaw, jaw_soft meshes) turns about the STL-frame +x axis through this point (m);
// the servo sits at head-body (3, 25.5, -18) mm, i.e. STL (25.5, 0, 7.5) mm.
export const MOUTH_RANGE = [-5 * Math.PI / 180, 30 * Math.PI / 180];
export const JAW_PIVOT = [0, 0, 0.0075];

// HOME / STAND2 pose (rad) — duck-control DEFAULT_POSITION, ONNX default_joint_pos.
export const DEFAULT_POSE = [
  0.0, -0.0873, -0.4579, -0.0049, 0.4530,
  0.3491, 0.3491, 0.0, 0.0,
  0.0, 0.0873, 0.4579, 0.0049, -0.4530,
];
// Seated rest pose (torque off) from duck-control REST_POSITION (15 slots, mouth at 9)
export const REST_POSITION_15 = [0.3129, 0.4050, -0.2338, 1.5493, 0.5522, 0.9572, 1.4787, -0.0129, -0.0522, -0.0121, 0.0353, -0.5660, 0.2853, -1.4696, -0.4096];
export const REST_POSE = REST_POSITION_15.filter((_, i) => i !== 9);
// SIT keyframe of scene_walk.xml (ctrl), 14 joints
export const SIT_POSE = [0, 0, -0.5236, 1.0472, 0, 0.5, 1.6, 0, 0, 0, 0, 0.5236, -1.0472, 0];

export const METAL_GEAR = /(left|right)_hip_pitch|(left|right)_knee|neck_pitch/;
export const HEAD_IDX = [5, 6, 7, 8];
export const LEG_IDX = [0, 1, 2, 3, 4, 9, 10, 11, 12, 13];

// BAM M6 identified parameters (Rhoban/bam, branch xl330m288t-mg-rl)
export const BAM_PARAMS = {
  xl330: {
    kt: 0.36601349688984386, R: 2.8113923539223227, armature: 0.0018077432831600838,
    friction_base: 0.004771183165566, friction_stribeck: 0.004676345799486616,
    load_friction_motor: 0.2667860954283698, load_friction_external: 8.515871897059342e-06,
    load_friction_motor_stribeck: 1.0722918395099123e-05, load_friction_external_stribeck: 0.08077928978935671,
    load_friction_motor_quad: 0.009972471242139415, load_friction_external_quad: 0.004902565732332559,
    dtheta_stribeck: 2.890372094130307, alpha: 8.683259907618984, friction_viscous: 0.005359668274599504,
    current_limit: null,
  },
  'xl330m288t-MG': {
    kt: 0.3533070881646633, R: 2.5238319044545685, armature: 0.0016601102383208657,
    friction_base: 0.009835757281080295, friction_stribeck: 0.0026409653556522653,
    load_friction_motor: 0.16770020217190387, load_friction_external: 0.15707354877413618,
    load_friction_motor_stribeck: 0.2286663283910119, load_friction_external_stribeck: 0.08320882516682129,
    load_friction_motor_quad: 0.005397735405350035, load_friction_external_quad: 0.003456817566696208,
    dtheta_stribeck: 0.18269731212705315, alpha: 6.126070720597588, friction_viscous: 0.0051149371848746095,
    current_limit: 1.0,
  },
};
// XL330 firmware P-loop: duty = kp * error_gain * (q_target - q)
export const XL330_ENCODER_COUNTS = 4096;
export const XL330_KP_DIVISOR = 256;
export const XL330_PWM_LIMIT = 885;
export const XL330_ERROR_GAIN = (XL330_ENCODER_COUNTS / (2 * Math.PI)) / (XL330_KP_DIVISOR * XL330_PWM_LIMIT);
export const KP_FW = 200; // robotd [policy] gain

// Legacy XML position actuator ("chosen_actuator") for the ideal-PD comparison mode
export const XML_PD = { kp: 0.55, kv: 0.0, forcerange: 0.96, damping: 0.053, frictionloss: 0.0048, armature: 0.0018 };

// Runtime (robotd) tuning
export const CONTROL_HZ = 50;
export const PHYS_DT = 0.005;
export const DECIMATION = 4;
export const ACTION_LOW_PASS_HEAD_ALPHA = 0.5;
export const ACTION_LOW_PASS_LEG_ALPHA = 0.7;
export const CMD_ALPHA = 0.2;
export const HEAD_ALPHA = 0.2;
export const STANDING_THRESHOLD = 0.05;
export const PAD_LIMITS = { vxMin: -0.3, vxMax: 0.4, vy: 0.3, vyaw: 1.0 };
export const BODY_CMD_MAX_Z = 0.03;
export const BODY_CMD_MAX_ANGLE = 0.17; // ~10 deg (velstand v7: roll/pitch ±10°)

// Battery: NP-F550 2S Li-ion, servos fed directly
export const BATTERY = { fullV: 8.2, emptyV: 6.6, nominalV: 7.4, capacityAh: 2.0, internalR: 0.12 };

// Dynamixel XL330 control table (Protocol 2.0)
export const DXL = {
  BAUD: 1_000_000,
  ADDR_TORQUE_ENABLE: 64, ADDR_POSITION_P_GAIN: 84, ADDR_GOAL_CURRENT: 102, ADDR_GOAL_POSITION: 116,
  ADDR_PRESENT_PWM: 124, ADDR_PRESENT_CURRENT: 126, ADDR_PRESENT_VELOCITY: 128, ADDR_PRESENT_POSITION: 132,
  ADDR_PRESENT_INPUT_VOLTAGE: 144, ADDR_PRESENT_TEMPERATURE: 146,
  INST_SYNC_WRITE: 0x83, INST_FAST_SYNC_READ: 0x8A, INST_SYNC_READ: 0x82,
  CURRENT_LIMIT_MA: 1000,
  RAD_PER_SEC_PER_COUNT: 0.229 * 2 * Math.PI / 60,
  MA_PER_COUNT: 1.0,
};

export const POLICY_FILES = {
  velstand: { file: 'velstand.json', label: 'VelStand (기본 보행+정지)', kind: 'perpetual' },
  alpha_walking: { file: 'alpha_walking.json', label: 'Alpha Walking', kind: 'perpetual' },
  alpha_stand: { file: 'alpha_stand.json', label: 'Alpha Stand (body pose)', kind: 'perpetual' },
  sitstand: { file: 'alpha_sitstand.json', label: 'Sit ↔ Stand', kind: 'scripted' },
  ground_pick: { file: 'alpha_ground_pick.json', label: 'Ground Pick', kind: 'episodic', duration: 2.8, period: 4.0 },
  roulade: { file: 'roulade.json', label: 'Roulade (앞구르기)', kind: 'episodic', duration: 1.0 },
  kick_left: { file: 'ball_kick_left.json', label: 'Kick Left', kind: 'episodic', duration: 0.5 },
  kick_right: { file: 'ball_kick_right.json', label: 'Kick Right', kind: 'episodic', duration: 0.5 },
  roller: { file: 'roller.json', label: 'Roller (스케이트)', kind: 'perpetual', actionScale: 0.8 },
  crouch: { file: 'roller_crouch.json', label: 'Roller Crouch', kind: 'episodic', duration: 3.5, period: 5.0, actionScale: 0.8 },
};
