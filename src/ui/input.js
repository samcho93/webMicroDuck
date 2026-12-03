// Keyboard + Gamepad (Web Gamepad API) input with the real microDuck pad mapping
// (docs/robot/cheatsheet.md): A sit↔stand, B ground pick, LB/RB yes/no (kicks in soccer),
// Y excited, RT/LT mouth, D-pad modes (left: move, up: head, right: head+move, down: body+head),
// Start: torque/ramp then policy toggle, Select: rest.
import { PAD_LIMITS } from '../sim/constants.js';

const DEAD = 0.1;
const dz = (v) => Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD);

export class Input {
  constructor(app) {
    this.app = app;
    this.keys = new Set();
    this.padMode = 'move';   // move | head | headmove | body
    this.virtual = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.prevButtons = [];
    this.soccer = false;
    this.headKbd = [0, 0, 0, 0];
    this.bodyKbd = [0, 0, 0];
    this.activeSource = 'keyboard';
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('gamepadconnected', (e) => app.toast?.(`게임패드 연결: ${e.gamepad.id}`));
  }

  onKey(e, down) {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (down) {
      if (this.keys.has(k)) return;
      this.keys.add(k);
      const a = this.app, c = a.ctl;
      const handled = {
        '1': () => c.toggleSit(), '2': () => c.do('ground_pick'), '3': () => c.do('kick_left'), '4': () => c.do('kick_right'),
        '5': () => c.do('roulade'), '6': () => a.playEmotion('excited'), '7': () => a.playEmotion('yes'), '8': () => a.playEmotion('no'),
        'enter': () => c.startButton(), 'backspace': () => c.torqueOff(), 'r': () => a.resetScene(), 'p': () => a.togglePause(),
        'f': () => a.engine.velocityPush(0.3, 0), 'g': () => { const th = Math.random() * 6.28; a.engine.velocityPush(0.3 * Math.cos(th), 0.3 * Math.sin(th)); },
        'c': () => { a.viewer.follow = !a.viewer.follow; }, 'v': () => a.togglePip(), 'm': () => c.setMouth(c.intent.mouth > 0.5 ? 0 : 1),
        ' ': () => { this.headKbd = [0, 0, 0, 0]; this.bodyKbd = [0, 0, 0]; },
      }[k];
      if (handled) { handled(); e.preventDefault(); }
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    } else this.keys.delete(k);
  }

  /** called every control tick */
  poll(dt) {
    const c = this.app.ctl, K = this.keys;
    let vx = 0, vy = 0, wz = 0;
    if (K.has('w') || K.has('arrowup')) vx += PAD_LIMITS.vxMax;
    if (K.has('s') || K.has('arrowdown')) vx += PAD_LIMITS.vxMin;
    if (K.has('a') || K.has('arrowleft')) wz += PAD_LIMITS.vyaw;
    if (K.has('d') || K.has('arrowright')) wz -= PAD_LIMITS.vyaw;
    if (K.has('q')) vy += PAD_LIMITS.vy;
    if (K.has('e')) vy -= PAD_LIMITS.vy;
    const hs = 1.2 * dt;
    if (K.has('i')) this.headKbd[1] -= hs; if (K.has('k')) this.headKbd[1] += hs;
    if (K.has('j')) this.headKbd[2] += hs; if (K.has('l')) this.headKbd[2] -= hs;
    if (K.has('u')) this.headKbd[3] -= hs * 0.3; if (K.has('o')) this.headKbd[3] += hs * 0.3;
    if (K.has('y')) this.headKbd[0] -= hs; if (K.has('h')) this.headKbd[0] += hs;
    if (K.has('t')) this.bodyKbd[0] = Math.min(0.03, this.bodyKbd[0] + 0.03 * dt); if (K.has('b')) this.bodyKbd[0] = Math.max(-0.03, this.bodyKbd[0] - 0.03 * dt);
    const kbdActive = vx || vy || wz || ['i', 'k', 'j', 'l', 'u', 'o', 'y', 'h', 't', 'b'].some(x => K.has(x));

    // ---- gamepad ----
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = Array.from(pads || []).find(p => p && p.connected);
    let padActive = false;
    let lx = this.virtual.lx, ly = this.virtual.ly, rx = this.virtual.rx, ry = this.virtual.ry;
    let rt = 0, lt = 0;
    if (gp) {
      this.padName = gp.id;
      lx = dz(gp.axes[0] || 0) || lx; ly = dz(gp.axes[1] || 0) || ly; rx = dz(gp.axes[2] || 0) || rx; ry = dz(gp.axes[3] || 0) || ry;
      const b = gp.buttons.map(x => x.pressed);
      lt = gp.buttons[6]?.value || 0; rt = gp.buttons[7]?.value || 0;
      const edge = (i) => b[i] && !this.prevButtons[i];
      if (edge(0)) c.toggleSit();
      if (edge(1)) c.do('ground_pick');
      if (edge(3)) this.app.playEmotion('excited');
      if (edge(4)) this.soccer ? c.do('kick_left') : this.app.playEmotion('yes');
      if (edge(5)) this.soccer ? c.do('kick_right') : this.app.playEmotion('no');
      if (edge(9)) c.startButton();
      if (edge(8)) c.rest();
      if (edge(14)) this.padMode = 'move';
      if (edge(12)) this.padMode = 'head';
      if (edge(15)) this.padMode = 'headmove';
      if (edge(13)) this.padMode = 'body';
      this.prevButtons = b;
      padActive = lx || ly || rx || ry || rt > 0.05 || lt > 0.05;
    }
    const stickActive = lx || ly || rx || ry;
    if (stickActive || padActive) {
      this.activeSource = gp ? 'gamepad' : 'virtual';
      const head = c.intent.head.slice(); let mv = [0, 0, 0]; const body = c.intent.body.slice();
      if (this.padMode === 'move') {
        mv = [-ly * (ly < 0 ? PAD_LIMITS.vxMax : -PAD_LIMITS.vxMin), -lx * PAD_LIMITS.vy, -rx * PAD_LIMITS.vyaw];
      } else if (this.padMode === 'head') {
        head[1] = ly * 1.0; head[2] = -lx * 1.25; head[0] = ry * 1.0; head[3] = -rx * 0.3;
      } else if (this.padMode === 'headmove') {
        mv = [-ly * (ly < 0 ? PAD_LIMITS.vxMax : -PAD_LIMITS.vxMin), 0, -lx * PAD_LIMITS.vyaw];
        head[1] = ry * 1.0; head[2] = -rx * 1.25;
      } else if (this.padMode === 'body') {
        body[0] = -ly * 0.03; body[2] = ry * 0.17; body[1] = rx * 0.17; head[2] = -lx * 1.25;
      }
      c.move(...mv); c.head(...head); c.pose(...body);
      if (gp) c.setMouth(Math.max(rt, lt));
      this.padWas = true;
    } else if (this.padWas) { c.move(0, 0, 0); this.padWas = false; }
    if (kbdActive) {
      this.activeSource = 'keyboard';
      c.move(vx, vy, wz);
      c.head(...this.headKbd); c.pose(...this.bodyKbd);
      this.kbdWas = true;
    } else if (this.kbdWas) { c.move(0, 0, 0); this.kbdWas = false; }
  }
}
