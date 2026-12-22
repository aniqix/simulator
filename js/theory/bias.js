// BJT bias worked the way it is by hand: VBE = 0.7 V, VCE(sat) = 0.2 V, thermal voltage 26 mV.
import { two, one, W } from '../analog/presets.js';
import { G } from '../analog/engine.js';

export const VBE = 0.7, VSAT = 0.2, VT = 0.026;
export const par = (...r) => 1 / r.reduce((sum, x) => sum + 1 / x, 0);

// What the base sees: a voltage behind a resistor, and what is in the emitter.
const seen = (s) => (s.bias === 'divider' ? { vb: s.vcc * s.r2 / (s.r1 + s.r2), rb: par(s.r1, s.r2), re: s.re } : { vb: s.vcc, rb: s.rb, re: 0 });

/** Where the transistor settles for a given beta. */
export function qpoint(s, beta = s.beta) {
  const { vb, rb, re } = seen(s), feedback = s.bias === 'feedback';
  let ib = (vb - VBE) / (rb + (beta + 1) * (feedback ? s.rc : re));
  if (ib <= 0) return { region: 'cutoff', ib: 0, ic: 0, ie: 0, vce: s.vcc };
  let ic = beta * ib, vce = s.vcc - (feedback ? ic + ib : ic) * s.rc - (ic + ib) * re, region = 'active';
  if (vce < VSAT) {
    // both loops with VCE held at 0.2 V: base loop, then collector loop
    const a = rb + re, d = s.rc + re, p = vb - VBE, q = s.vcc - VSAT, det = a * d - re * re;
    ib = (p * d - q * re) / det; ic = (q * a - p * re) / det; vce = VSAT; region = 'saturation';
  }
  return { region, ib, ic, ie: ic + ib, vce };
}

/** Everything the picture and the table show. */
export function solve(s) {
  const q = qpoint(s), { vb, rb, re } = seen(s), b = s.beta, k = (b + 1) / b;
  const rdc = s.bias === 'fixed' ? s.rc : s.bias === 'feedback' ? s.rc * k : s.rc + re * k;
  const rout = s.bias === 'feedback' ? par(s.rc, s.rl, s.rb) : par(s.rc, s.rl), reAc = s.bias === 'divider' && !s.bypass ? s.re : 0;
  const rac = rout + reAc, small = q.ie > 0 ? VT / q.ie : Infinity, on = q.region === 'active';
  const S = s.bias === 'fixed' ? 1 + b : s.bias === 'feedback' ? (1 + b) / (1 + b * s.rc / (s.rc + s.rb)) : (1 + b) * (1 + rb / re) / (1 + b + rb / re);
  return {
    ...q, vb, rb, rdc, rac, rout, reAc, S, small,
    gain: on ? -rout / (small + reAc) : 0,
    ask: on ? s.vin / (small + reAc) * rac : 0,  // peak VCE swing the input calls for
    up: q.ic * rac, down: q.vce - VSAT,          // room before cut-off and before saturation
    best: (s.vcc - VSAT) / (rdc + rac),          // IC that leaves the same room on both sides
    lo: qpoint(s, 50), hi: qpoint(s, 300),
  };
}

/** The same circuit for the Schematic page. */
export function circuitOf(s) {
  const R = (label, value, ...xy) => two('R', ...xy, { value, label }), base = {
    divider: [W(18, 0, 12, 0), R('R1', s.r1, 12, 0, 12, 9), W(12, 9, 12, 10), R('R2', s.r2, 12, 11, 12, 18), R('RE', s.re, 18, 13, 18, 18), ...(s.bypass ? [W(18, 13, 24, 13), two('C', 24, 13, 24, 18, { value: 100e-6 })] : [])],
    fixed: [W(18, 0, 12, 0), R('RB', s.rb, 12, 0, 12, 9), W(12, 9, 12, 10), W(18, 13, 18, 18)],
    feedback: [R('RB', s.rb, 12, 7, 18, 7), W(12, 7, 12, 10), W(18, 13, 18, 18)],
  }[s.bias];
  return {
    v: 1, dt: 5e-6, window: 3e-3, probes: [[6 * G, 10 * G], [22 * G, 5 * G]],
    els: [two('V', 28, 18, 28, 0, { value: s.vcc }), W(28, 0, 18, 0), ...base, W(12, 10, 12, 11), W(12, 11, 16, 11), one('NPN', 16, 11, { beta: s.beta, flip: false }),
      R('RC', s.rc, 18, 0, 18, 7), W(18, 7, 18, 9), W(18, 7, 22, 7), two('C', 22, 7, 22, 5, { value: 10e-6 }), W(22, 5, 32, 5), R('RL', s.rl, 32, 5, 32, 18),
      two('AC', 2, 18, 2, 10, { amp: s.vin, freq: 1000, offset: 0, wave: 'sine' }), W(2, 10, 6, 10), two('C', 6, 10, 12, 10, { value: 10e-6 }),
      W(2, 18, 12, 18), W(12, 18, 18, 18), W(18, 18, 24, 18), W(24, 18, 28, 18), W(28, 18, 32, 18), one('GND', 2, 18)],
  };
}
