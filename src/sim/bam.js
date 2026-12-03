// JavaScript port of the BAM M6 actuator model (Rhoban/bam) for the Dynamixel XL330
// family, as used by microduck_rl (FrictionDRBamActuator / bam.mujoco.MujocoController).
//
//  firmware P-loop:  duty = clip(kp_fw * error_gain * (q_target - q), ±max_pwm)
//  MG servo (V4 fw): duty clipped to the supply-current window
//                    [(kt dq - S)/(2 vin), (kt dq + S)/(2 vin)],  S = sqrt((kt dq)^2 + 4 vin R I_lim)
//  DC motor:         V = vin*duty ;  tau = kt V / R - kt^2 dq / R
//  friction budget:  frictionloss / damping written into the MuJoCo dof every physics step.
import { BAM_PARAMS, METAL_GEAR, XL330_ERROR_GAIN, KP_FW } from './constants.js';

export class BamServoBank {
  constructor(jointNames, opts = {}) {
    this.names = jointNames;
    this.n = jointNames.length;
    this.plasticOnly = !!opts.plasticOnly;
    this.kp = new Float64Array(this.n).fill(opts.kp ?? KP_FW);
    this.vin = opts.vin ?? 7.4;          // battery voltage before sag
    this.vinDropGain = opts.vinDropGain ?? 0.1; // V per N·m of total |tau|
    this.vinMin = 6.0;
    this.frictionScale = 1.0;
    this.params = [];
    this.setGears(this.plasticOnly);
    this.qTarget = new Float64Array(this.n);
    this.torque = new Float64Array(this.n);
    this.prevTorque = new Float64Array(this.n);
    this.duty = new Float64Array(this.n);
    this.voltage = new Float64Array(this.n);
    this.phaseCurrent = new Float64Array(this.n);
    this.supplyCurrent = new Float64Array(this.n);
    this.frictionloss = new Float64Array(this.n);
    this.damping = new Float64Array(this.n);
    this.currentLimited = new Uint8Array(this.n);
    this.vinEff = this.vin;
    this.torqueEnabled = new Uint8Array(this.n).fill(1);
    this.fault = new Uint8Array(this.n);          // fault injection: 1 = servo dead (no torque)
    this.kpScale = new Float64Array(this.n).fill(1); // per-servo gain spread (domain randomisation)
  }

  setGears(plasticOnly) {
    this.plasticOnly = plasticOnly;
    this.params = this.names.map(n => ({ ...BAM_PARAMS[(!plasticOnly && METAL_GEAR.test(n)) ? 'xl330m288t-MG' : 'xl330'] }));
    this.motorType = this.names.map(n => (!plasticOnly && METAL_GEAR.test(n)) ? 'XL330-M288-T (metal, V4 fw)' : 'XL330-M288-T (plastic)');
  }

  maxTorque(i) { const p = this.params[i]; return this.vinEff * p.kt / p.R; }

  /** One physics-step update. q, dq: servo-side (encoder) position/velocity.
   *  tauMotorPrev: actuator torque actually applied last step; tauExt: external torque on the joint. */
  computeTorques(q, dq) {
    // battery sag from the previous step's motor torques
    let load = 0;
    for (let i = 0; i < this.n; i++) load += Math.abs(this.prevTorque[i]);
    this.vinEff = Math.max(this.vinMin, this.vin - this.vinDropGain * load);
    const vin = this.vinEff;
    for (let i = 0; i < this.n; i++) {
      const p = this.params[i];
      if (!this.torqueEnabled[i] || this.fault[i]) {
        // torque off: H-bridge open → back-EMF braking negligible, only friction
        this.duty[i] = 0; this.voltage[i] = 0; this.torque[i] = 0; this.phaseCurrent[i] = 0; this.supplyCurrent[i] = 0;
        continue;
      }
      let duty = (this.qTarget[i] - q[i]) * this.kp[i] * this.kpScale[i] * XL330_ERROR_GAIN;
      this.currentLimited[i] = 0;
      if (p.current_limit) {
        const bemf = p.kt * dq[i];
        const span = Math.sqrt(bemf * bemf + 4 * vin * p.R * p.current_limit);
        const lo = (bemf - span) / (2 * vin), hi = (bemf + span) / (2 * vin);
        if (duty < lo) { duty = lo; this.currentLimited[i] = 1; }
        if (duty > hi) { duty = hi; this.currentLimited[i] = 1; }
      }
      if (duty > 1) duty = 1; else if (duty < -1) duty = -1;
      const V = vin * duty;
      const I = (V - p.kt * dq[i]) / p.R;           // motor phase current
      const tau = p.kt * I;                            // = kt V/R - kt^2 dq/R
      this.duty[i] = duty; this.voltage[i] = V;
      this.phaseCurrent[i] = I;
      this.supplyCurrent[i] = Math.abs(duty) * I * Math.sign(duty || 1); // power balance (supply side)
      this.torque[i] = tau;
    }
    this.prevTorque.set(this.torque);
    return this.torque;
  }

  /** BAM M6 friction budget (directional, Stribeck, load-dependent, quadratic). */
  computeFrictions(tauMotor, tauExt, dq) {
    for (let i = 0; i < this.n; i++) {
      const p = this.params[i];
      const gb = Math.abs(tauExt[i] * p.load_friction_external - tauMotor[i] * p.load_friction_motor);
      const gbS = Math.abs(tauExt[i] * p.load_friction_external_stribeck - tauMotor[i] * p.load_friction_motor_stribeck);
      const s = Math.exp(-Math.pow(Math.abs(dq[i] / p.dtheta_stribeck), p.alpha));
      let fl = p.friction_base + gb + s * p.friction_stribeck + gbS * s;
      if (Math.sign(tauExt[i]) !== Math.sign(tauMotor[i])) {
        const aE = Math.abs(tauExt[i]), aM = Math.abs(tauMotor[i]);
        const dirMotor = aE < aM ? 1 : 0, dirExt = aE > aM ? 1 : 0;
        fl += s * (dirMotor * p.load_friction_external_quad * aE * aE + dirExt * p.load_friction_motor_quad * aM * aM);
      }
      this.frictionloss[i] = fl * this.frictionScale;
      this.damping[i] = p.friction_viscous;
    }
  }
}

/** Position-command delay in front of the firmware (3–6 physics steps, like training). */
export class CommandDelay {
  constructor(n, minLag = 3, maxLag = 6) {
    this.n = n; this.minLag = minLag; this.maxLag = maxLag; this.enabled = true;
    this.hist = []; this.command = new Float64Array(n); this.lag = minLag;
  }
  reset(target) {
    this.command = Float64Array.from(target);
    this.hist = Array.from({ length: this.maxLag + 1 }, () => Float64Array.from(target));
  }
  apply(out) {
    this.hist.shift(); this.hist.push(Float64Array.from(this.command));
    if (!this.enabled) { out.set(this.command); this.lag = 0; return; }
    this.lag = this.minLag + Math.floor(Math.random() * (this.maxLag - this.minLag + 1));
    out.set(this.hist[this.hist.length - 1 - this.lag]);
  }
}
