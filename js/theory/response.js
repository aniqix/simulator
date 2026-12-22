// High-frequency gain of one inverting stage: a gate or base node and an output node, with a capacitor at each and one between them.
const TAU = 2 * Math.PI;
/** The three circuits as one: source resistance rs, load rl, transconductance gm, capacitors cin, cf (input to output) and cout. k is the share of the source that reaches the input. */
export function stage(kind, s) {
  if (kind === 'load') return { gm: s.gm, rl: s.rd, rs: 0, cin: 0, cf: 0, cout: s.cl, k: 1 };
  if (kind === 'miller') return { gm: s.gm, rl: s.rd, rs: s.rs, cin: 0, cf: s.cf, cout: 0, k: 1 };
  const gm = s.ic / 0.026, rpi = s.beta / gm;
  return { gm, rl: s.rl, rs: s.rs * rpi / (s.rs + rpi), cin: s.cpi, cf: s.cmu, cout: s.ccs, k: rpi / (s.rs + rpi), rpi };
}

/** Miller's two capacitors and their poles, next to the exact poles, zero and −3 dB frequency. Hz. */
export function analyse(q) {
  const { gm, rl, rs, cin, cf, cout } = q, a = gm * rl, a0 = a * q.k, cIn = cin + cf * (1 + a), cOut = cout + cf * (1 + 1 / a);
  const b1 = rs * cIn + rl * (cf + cout), b2 = rs * rl * (cin * cf + cin * cout + cf * cout), d = Math.sqrt(Math.max(0, b1 * b1 - 4 * b2)); // 1 + b1 s + b2 s²
  const p1 = 2 / (b1 + d) / TAU, p2 = b2 ? (b1 + d) / (2 * b2) / TAU : Infinity, zero = cf ? gm / cf / TAU : Infinity;
  const mag = (f) => a0 * Math.hypot(1, f / zero) / Math.hypot(1, f / p1) / Math.hypot(1, f / p2), phase = (f) => -(Math.atan(f / p1) + Math.atan(f / p2) + Math.atan(f / zero)) * 180 / Math.PI;
  const cross = (level) => { let lo = Math.log(p1 / 1e3), hi = Math.log(p1 * 1e9); if (mag(Math.exp(lo)) < level || mag(Math.exp(hi)) > level) return null; for (let n = 0; n < 60; n++) { const m = (lo + hi) / 2; if (mag(Math.exp(m)) > level) lo = m; else hi = m; } return Math.exp(lo); };
  const pin = rs ? 1 / (rs * cIn) / TAU : Infinity, pout = 1 / (rl * cOut) / TAU;
  return { a, a0, cIn, cOut, pin, pout, p1, p2, zero, mag, phase, f3: cross(a0 / Math.SQRT2), unity: cross(1), straight: (f) => a0 / Math.max(1, f / pin) / Math.max(1, f / pout) };
}

/** The load for which the output pole comes first, by Miller's estimate: { above }, { below }, 'always' or 'never'. */
export function outputFirst({ gm, rs, cin, cf, cout }) {
  const slope = cout + cf - gm * rs * cf, need = rs * (cin + cf) - cf / gm;
  return slope > 0 ? (need > 0 ? { above: need / slope } : 'always') : need < 0 ? { below: need / slope } : 'never';
}
