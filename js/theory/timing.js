// Flip-flops and counters over time.

// ---------------------------------------------------------------- flip-flop
// The clock rises at 2, 6, 10... and falls at 4, 8, 12... Inputs may change at odd times only, never at an edge.
export const CLOCKS = 8, CELLS = 17, cellAt = (t) => Math.floor((t + 1) / 2);
export const clockAt = (t) => (t % 4 >= 2 ? 1 : 0);

/** What the inputs ask for: [next Q (null when not allowed), in words]. */
export function rule(type, x, y, q) {
  if (type === 'D') return [x, x ? 'Q becomes 1' : 'Q becomes 0'];
  if (type === 'T') return x ? [q === null ? null : 1 - q, 'Q toggles'] : [q, 'Q stays'];
  if (x && y) return type === 'JK' ? [q === null ? null : 1 - q, 'Q toggles'] : [null, 'not allowed'];
  return x ? [1, 'set, Q is 1'] : y ? [0, 'reset, Q is 0'] : [q, 'Q stays'];
}
/** s: { type, trigger: 'rise' | 'fall' | 'level', x, y, async, pre, clr }. Q for each unit of time, and what happened at each edge. */
export function flipflop(s) {
  const q = [], notes = []; let now = 0;
  for (let t = 0; t < CLOCKS * 4; t++) {
    const c = cellAt(t), edge = s.trigger === 'rise' ? t % 4 === 2 : s.trigger === 'fall' ? t % 4 === 0 && t > 0 : false;
    if (edge || (s.trigger === 'level' && clockAt(t))) { const [next, words] = rule(s.type, s.x[c], s.y[c], now); now = next; if (edge) notes.push({ t, x: s.x[c], y: s.y[c], words }); }
    if (s.async) { // PRE and CLR are active low and do not wait for the clock
      const pre = !s.pre[c], clr = !s.clr[c]; if (pre || clr) { now = pre && clr ? null : pre ? 1 : 0; if (edge) notes.at(-1).words = pre && clr ? 'PRE and CLR together' : pre ? 'PRE holds Q at 1' : 'CLR holds Q at 0'; }
    }
    q.push(now);
  }
  return { q, notes };
}

// ---------------------------------------------------------------- counters
export const GATE = 20; // ns, the gates between the flip-flops of a synchronous counter
/** c: { kind: 'ripple' | 'sync' | 'ring' | 'johnson', n, mod, down, f (MHz), tp (ns) }. Every flip-flop acts on the falling edge. */
export const modulus = (c) => ({ ring: c.n, johnson: 2 * c.n }[c.kind] ?? (c.kind === 'ripple' && c.down ? 2 ** c.n : c.mod));
export function sequence(c, len) {
  const m = modulus(c), out = [c.kind === 'ring' ? 1 : 0];
  while (out.length < len) {
    const v = out.at(-1), top = v >> (c.n - 1) & 1, mask = 2 ** c.n - 1;
    out.push(c.kind === 'ring' ? (v << 1 & mask) | top : c.kind === 'johnson' ? (v << 1 & mask) | (1 - top) : (v + (c.down ? m - 1 : 1)) % m);
  }
  return out;
}
/** Outputs over `clocks` pulses: [{ t, v, wrong }], times in ns. wrong: a value that is neither the old count nor the new one. */
export function count(c, clocks) {
  const T = 1000 / c.f, edge = (k) => (k + 0.5) * T, exp = sequence(c, clocks + 1), out = [{ t: 0, v: exp[0] }];
  if (c.kind !== 'ripple') for (let k = 0; k < clocks; k++) out.push({ t: edge(k) + c.tp, v: exp[k + 1] });
  else {
    let v = 0, todo = Array.from({ length: clocks }, (_, k) => ({ t: edge(k) + c.tp, i: 0 }));
    while (todo.length) {
      todo.sort((a, b) => a.t - b.t); const { t, i } = todo.shift(); if (t > clocks * T) break;
      if (i < 0) { v = 0; todo = todo.filter(e => e.i === 0); } // the NAND gate clears every flip-flop
      else { v ^= 1 << i; const q = v >> i & 1; if (i + 1 < c.n && q === (c.down ? 1 : 0)) todo.push({ t: t + c.tp, i: i + 1 }); if (!c.down && v === c.mod && c.mod < 2 ** c.n) todo.push({ t: t + c.tp, i: -1 }); }
      if (out.at(-1).t === t) out.at(-1).v = v; else out.push({ t, v });
    }
  }
  return out.map(s => { const k = Math.min(clocks, Math.max(0, Math.floor(s.t / T + 0.5 + 1e-9))); return { ...s, k, wrong: s.v !== exp[k] && s.v !== exp[Math.max(0, k - 1)] }; });
}
export const fmax = (c) => 1000 / (c.kind === 'ripple' ? c.n * c.tp : c.kind === 'sync' ? c.tp + GATE : c.tp); // MHz
