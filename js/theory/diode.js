// Diode circuits worked the way they are by hand: a conducting diode drops 0.7 V, a blocking one is open.
import { two, one, W } from '../analog/presets.js';
import { G } from '../analog/engine.js';

export const VD = 0.7;
const battery = (x, y1, y2, v) => (v ? two('V', x, y1, x, y2, { value: v }) : W(x, y1, x, y2)); // + end at y2
const source = (s, freq, wave) => two('AC', 4, 14, 4, 4, { amp: s.vm, freq, offset: 0, wave });

// ---------------------------------------------------------------- clipper
export const limits = (s) => ({ hi: s.top ? s.vTop + VD : Infinity, lo: s.bottom ? -(s.vBottom + VD) : -Infinity });
export const clip = (s, vi) => { const { hi, lo } = limits(s); return Math.min(hi, Math.max(lo, vi)); };
export const clipperCircuit = (s) => ({
  v: 1, dt: 5e-6, window: 3e-3, probes: [[4 * G, 4 * G], [22 * G, 4 * G]],
  els: [source(s, 1000, 'sine'), two('R', 4, 4, 11, 4, { value: s.r }), W(11, 4, 17, 4), W(17, 4, 22, 4),
    ...(s.top ? [two('D', 11, 4, 11, 9), battery(11, 14, 9, s.vTop)] : []), ...(s.bottom ? [two('D', 17, 9, 17, 4), battery(17, 9, 14, s.vBottom)] : []),
    W(4, 14, 11, 14), W(11, 14, 17, 14), W(17, 14, 22, 14), one('GND', 4, 14)],
});

// ---------------------------------------------------------------- clamper: C in series, then a diode (with a battery) and R to ground
/** Input, output and capacitor voltage over `periods` periods from switch-on, capacitor empty. */
export function clamp(s, periods = 4, per = 400) {
  const lim = s.up ? s.bias - VD : s.bias + VD, k = 1 - Math.exp(-1 / (s.rc * per)), out = [];
  let vc = 0;
  for (let n = 0; n <= periods * per; n++) {
    const ph = (n / per) % 1, vi = s.vm * (s.wave === 'square' ? (ph < 0.5 ? 1 : -1) : Math.sin(2 * Math.PI * ph));
    vc += (vi - vc) * k;
    if (s.up ? vi - vc < lim : vi - vc > lim) vc = vi - lim;
    out.push([n / per, vi, vi - vc, vc]);
  }
  return out;
}
export const clamperCircuit = (s) => ({
  v: 1, dt: 5e-6, window: 4e-3, probes: [[4 * G, 4 * G], [22 * G, 4 * G]],
  els: [source(s, 1000, s.wave), two('C', 4, 4, 11, 4, { value: 1e-6 }), W(11, 4, 17, 4), W(17, 4, 22, 4),
    s.up ? two('D', 11, 9, 11, 4) : two('D', 11, 4, 11, 9), battery(11, 14, 9, s.bias), two('R', 17, 4, 17, 14, { value: +(s.rc * 1e3).toPrecision(3) }),
    W(4, 14, 11, 14), W(11, 14, 17, 14), W(17, 14, 22, 14), one('GND', 4, 14)],
});

// ---------------------------------------------------------------- rectifier
/** One settled stretch of `periods` supply periods: [time in periods, source, output, diode current, on]. */
export function rectify(s, periods = 2, per = 1000) {
  const drop = s.full ? 2 * VD : VD, dt = 1 / (s.f * per), fall = s.cap ? Math.exp(-dt / (s.r * s.c)) : 0, out = [];
  let vo = 0;
  for (let n = 0; n <= (periods + 2) * per; n++) {
    const a = 2 * Math.PI * n / per, vi = s.vm * Math.sin(a), vs = (s.full ? Math.abs(vi) : vi) - drop, held = vo * fall, on = vs > 0 && vs >= held;
    const slope = s.vm * 2 * Math.PI * s.f * Math.cos(a) * (s.full && vi < 0 ? -1 : 1);
    vo = on ? vs : held;
    if (n >= 2 * per) out.push([n / per - 2, vi, vo, on ? Math.max(0, vo / s.r + (s.cap ? s.c * slope : 0)) : 0, on]);
  }
  return out;
}
/** The same by formula. */
export function rippleByHand(s) {
  const vp = Math.max(0, s.vm - (s.full ? 2 : 1) * VD), fr = s.full ? 2 * s.f : s.f;
  const vr = s.cap ? vp / (fr * s.r * s.c) : vp, vdc = s.cap ? vp - vr / 2 : vp * (s.full ? 2 : 1) / Math.PI;
  return { vp, fr, vr, vdc, factor: s.cap ? vr / (2 * Math.sqrt(3) * vdc) : s.full ? 0.483 : 1.21, piv: s.full ? s.vm - VD : s.cap ? 2 * s.vm - VD : s.vm };
}
export function rectifierCircuit(s) {
  const src = { amp: s.vm, freq: s.f, offset: 0, wave: 'sine' }, x = s.full ? 23 : 12, y = s.full ? 7 : 4, b = s.full ? 16 : 14;
  return {
    v: 1, dt: 1e-3 / s.f, window: 3 / s.f, probes: [[(x + 6) * G, y * G]],
    els: [...(s.full ? [two('AC', 2, 12, 2, 2, src), W(2, 2, 13, 2), W(2, 12, 13, 12), two('D', 13, 2, 17, 7), two('D', 13, 12, 17, 7), two('D', 9, 7, 13, 2), two('D', 9, 7, 13, 12), W(17, 7, x, y), W(x, b, 9, 16), W(9, 16, 9, 7), one('GND', 9, 16)]
      : [two('AC', 4, 14, 4, 4, src), two('D', 4, 4, x, y), W(x, b, 4, 14), one('GND', 4, 14)]),
    ...(s.cap ? [two('C', x, y, x, b, { value: s.c })] : []), W(x, y, x + 6, y), two('R', x + 6, y, x + 6, b, { value: s.r }), W(x + 6, b, x, b)],
  };
}

// ---------------------------------------------------------------- Zener regulator: R in series, the Zener across the load
// In breakdown the Zener is a source VZ0 with rz in series, and VZ is given at the current izt. Volts, ohms, amperes.
/** gl is the load as a conductance, il a load that takes a fixed current. */
export function regulate(s, { vi = s.vi, gl = s.load ? 1 / s.rl : 0, il = 0 } = {}) {
  const vz0 = s.vz - s.rz * s.izt, open = (vi / s.r - il) / (1 / s.r + gl), on = open > vz0;
  const vo = !on ? open : s.rz ? (vi / s.r - il + vz0 / s.rz) / (1 / s.r + gl + 1 / s.rz) : vz0, ir = (vi - vo) / s.r, load = il + vo * gl, iz = on ? ir - load : 0;
  return { vz0, on, open, vo, ir, il: load, iz, zone: !on || iz < s.izk * (1 - 1e-9) ? 'low' : iz > s.izm * (1 + 1e-9) ? 'high' : 'ok' };
}
/** The load and the supply for which the Zener current stays between izk and izm. */
export function zenerLimits(s) {
  const vz0 = s.vz - s.rz * s.izt, vk = vz0 + s.rz * s.izk, vm = vz0 + s.rz * s.izm, gl = s.load ? 1 / s.rl : 0, most = (s.vi - vk) / s.r - s.izk, least = (s.vi - vm) / s.r - s.izm, rp = 1 / (gl + 1 / (s.rz || 1e-12));
  return { ilMax: most, ilMin: Math.max(0, least), rlMin: most > 0 ? vk / most : Infinity, rlMax: least > 0 ? vm / least : Infinity, viMin: vk + s.r * (s.izk + vk * gl), viMax: vm + s.r * (s.izm + vm * gl), line: rp / (s.r + rp), reg: s.r * s.rz / (s.r + s.rz) };
}
export const zenerCircuit = (s) => ({
  v: 1, dt: 1e-4, window: 0.02, probes: [[18 * G, 4 * G]],
  els: [two('V', 4, 14, 4, 4, { value: s.vi }), two('R', 4, 4, 12, 4, { value: s.r }), two('Z', 12, 14, 12, 4, { vz: s.vz }), W(12, 4, 18, 4), ...(s.load ? [two('R', 18, 4, 18, 14, { value: s.rl })] : []),
    W(18, 4, 22, 4), W(4, 14, 12, 14), W(12, 14, 18, 14), W(18, 14, 22, 14), two('VM', 22, 14, 22, 4), one('GND', 4, 14)],
});
