// A sequence detector as a Moore or a Mealy machine, and its synthesis with flip-flops.
import { solveFunction } from '../shared/boolean.js';

/** s: { pattern: '101', overlap, mealy }. State k means "the last k inputs match the start of the pattern". */
export function machine({ pattern: p, overlap, mealy }) {
  const m = p.length, longest = (str, max) => { let L = Math.min(max, str.length); while (!str.endsWith(p.slice(0, L))) L--; return L; };
  const count = mealy ? m : m + 1, next = [], out = [];
  for (let k = 0; k < count; k++) {
    const seen = k < m ? p.slice(0, k) : overlap ? p : '', go = ['0', '1'].map(b => {
      const str = seen + b, hit = k < m && str === p;
      return mealy ? (hit && !overlap ? 0 : longest(str, m - 1)) : longest(str, m);
    });
    next.push(go); out.push(mealy ? ['0', '1'].map(b => +(seen + b === p)) : +(k === m));
  }
  return { count, next, out, mealy, seen: Array.from({ length: count }, (_, k) => p.slice(0, k)) };
}
export const nameOf = (k) => 'ABCDE'[k];
/** States and outputs clock by clock for the inputs w. */
export function run(mc, w) {
  let k = 0; const states = [], z = [];
  for (const b of w) { states.push(k); z.push(mc.mealy ? mc.out[k][b] : mc.out[k]); k = mc.next[k][b]; }
  return { states, z };
}

/** Code table and minimised equations. ff: 'D' | 'T' | 'JK'. Codes that no state uses are don't-cares. */
export function synth(mc, ff, gray) {
  const n = Math.max(1, Math.ceil(Math.log2(mc.count))), code = (k) => (gray ? k ^ k >> 1 : k), y = Array.from({ length: n }, (_, i) => 'y' + (n - 1 - i)), used = new Set(Array.from({ length: mc.count }, (_, k) => code(k)));
  const free = []; for (let c = 0; c < 2 ** n; c++) if (!used.has(c)) free.push(c);
  const pins = ff === 'JK' ? ['J', 'K'] : [ff], rows = [], want = {}; // want[pin] = [ones, don't-cares]
  const put = (pin, i, v) => { const e = want[pin] ||= [[], free.flatMap(c => [2 * c, 2 * c + 1])]; if (v === null) e[1].push(i); else if (v) e[0].push(i); return v; };
  for (let k = 0; k < mc.count; k++) for (const b of [0, 1]) {
    const from = code(k), to = code(mc.next[k][b]), i = 2 * from + b, feed = [];
    for (let j = n - 1; j >= 0; j--) {
      const q = from >> j & 1, d = to >> j & 1;
      feed.push(pins.map(p => put(p + j, i, p === 'D' ? d : p === 'T' ? q ^ d : p === 'J' ? (q ? null : d) : q ? 1 - d : null)));
    }
    rows.push({ k, b, from, to, feed, z: mc.mealy ? mc.out[k][b] : mc.out[k] });
  }
  const eqs = Object.entries(want).map(([pin, [ones, dcs]]) => [pin, solveFunction(n + 1, ones, dcs, [...y, 'w']).sopText[0]]);
  const zOnes = mc.mealy ? rows.filter(r => r.z).map(r => 2 * r.from + r.b) : Array.from({ length: mc.count }, (_, k) => k).filter(k => mc.out[k]).map(code);
  eqs.push(['z', mc.mealy ? solveFunction(n + 1, zOnes, free.flatMap(c => [2 * c, 2 * c + 1]), [...y, 'w']).sopText[0] : solveFunction(n, zOnes, free, y).sopText[0]]);
  return { n, code, rows, eqs, pins };
}
