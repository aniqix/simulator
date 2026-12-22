// DAC and ADC: the 4-bit resistor converters and the three ways of finding a code.
import { two, one, W } from '../analog/presets.js';
import { G } from '../analog/engine.js';

export const VSUP = 13.5; // where the op-amp output stops

/** Size of the DAC output for a code 0..15 (the op-amp turns the sign over). err: error of the MSB resistor, 0.1 = 10 %. */
export function dac(s, code) {
  const per = s.vref / 8, msb = s.ladder ? 1 : 1 / (1 + s.err);
  return Math.min(VSUP, per * ((code & 7) + (code & 8) * msb));
}
export function dacCircuit(s) {
  const bit = (i) => (s.code >> i & 1 ? s.vref : 0), src = (x, y0, y1, i) => two('V', x, y0, x, y1, { value: bit(i), label: 'D' + i });
  const els = s.ladder ? [
    W(0, 4, 4, 4), two('R', 0, 4, 0, 9, { value: 2000 }), W(0, 9, 0, 14),
    ...[0, 1, 2, 3].flatMap(i => [two('R', 4 + 6 * i, 4, 4 + 6 * i, 9, { value: 2000 }), src(4 + 6 * i, 14, 9, i), W(i ? 6 * i - 2 : 0, 14, 4 + 6 * i, 14), ...(i < 3 ? [two('R', 4 + 6 * i, 4, 10 + 6 * i, 4, { value: 1000 })] : [])]),
    W(22, 4, 26, 4), one('OA', 26, 5, { vsat: VSUP, flip: false }), W(26, 6, 26, 14), W(22, 14, 26, 14),
    W(26, 4, 26, 1), two('R', 26, 1, 32, 1, { value: 2000 }), W(32, 1, 32, 5), W(30, 5, 32, 5), W(32, 5, 35, 5), one('GND', 0, 14),
  ] : [
    ...[3, 2, 1, 0].flatMap((i, k) => [src(4 * k, 18, 15, i), W(4 * k, 15, 4 * k, 2 + 4 * k), W(4 * k, 2 + 4 * k, 14, 2 + 4 * k), two('R', 14, 2 + 4 * k, 19, 2 + 4 * k, { value: Math.round(1000 * 2 ** k * (k ? 1 : 1 + s.err)) }), W(4 * k, 18, k < 3 ? 4 * k + 4 : 23, 18)]),
    W(19, 2, 19, 6), W(19, 6, 19, 8), W(19, 8, 19, 10), W(19, 10, 19, 14), W(19, 8, 23, 8), one('OA', 23, 9, { vsat: VSUP, flip: false }), W(23, 10, 23, 18),
    W(23, 8, 23, 4), two('R', 23, 4, 29, 4, { value: 1000 }), W(29, 4, 29, 9), W(27, 9, 29, 9), W(29, 9, 32, 9), one('GND', 0, 18),
  ];
  return { v: 1, dt: 5e-6, window: 1e-3, probes: [s.ladder ? [35 * G, 5 * G] : [32 * G, 9 * G]], els };
}

export const stepOf = (a) => a.vref / 2 ** a.n;
/** Digital ramp: clocks counted until the staircase reaches the input. */
export const ramp = (a) => Math.min(2 ** a.n - 1, Math.ceil(a.va / stepOf(a) - 1e-9));
/** Successive approximation: one trial per clock, from the top bit down. */
export function sar(a) {
  let code = 0; const trials = [];
  for (let b = a.n - 1; b >= 0; b--) { const trial = code | 1 << b, keep = trial * stepOf(a) <= a.va + 1e-9; if (keep) code = trial; trials.push({ trial, keep, code }); }
  return trials;
}
/** Flash: how many comparators see an input above their level. */
export const flash = (a) => Math.min(2 ** a.n - 1, Math.floor(a.va / stepOf(a) + 1e-9));
