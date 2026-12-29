// Four-state Verilog values { a, b, w, s }: bit by bit 0 = (0,0), 1 = (1,0), z = (0,1), x = (1,1).

export const ones = (w) => (1n << BigInt(w)) - 1n;
export const val = (a, w = 32, s = false, b = 0n) => ({ a: BigInt.asUintN(w, BigInt(a)), b, w, s });
export const allX = (w, s = false) => ({ a: ones(w), b: ones(w), w, s });
/** The number a value stands for, or null when a bit is x or z. */
export const num = (v) => (v.b ? null : v.s ? BigInt.asIntN(v.w, v.a) : v.a);
/** True, false or null for unknown. */
export const truth = (v) => (v.real !== undefined ? v.real !== 0 : v.a & ~v.b ? true : v.b ? null : false);

/** A real number to the nearest whole one, halves away from zero. */
export const nearest = (x) => (Number.isFinite(x) ? BigInt(x < 0 ? -Math.round(-x) : Math.round(x)) : 0n);

export function resize(v, w, signed) {
  if (w === v.w) return { ...v, s: signed };
  if (w < v.w || !signed) return { a: BigInt.asUintN(w, v.a), b: BigInt.asUintN(w, v.b), w, s: signed };
  return { a: BigInt.asUintN(w, BigInt.asIntN(v.w, v.a)), b: BigInt.asUintN(w, BigInt.asIntN(v.w, v.b)), w, s: signed };
}

const bit = (t) => (t === null ? allX(1) : val(t ? 1n : 0n, 1));
/** Operands already have the width and sign of the result. */
export function binary(op, x, y, w, s) {
  const m = ones(w);
  switch (op) {
    case '&': { const z = (~x.a & ~x.b) | (~y.a & ~y.b), o = x.a & ~x.b & y.a & ~y.b, u = m & ~z & ~o; return { a: (o | u) & m, b: u, w, s }; }
    case '|': { const o = (x.a & ~x.b) | (y.a & ~y.b), z = ~x.a & ~x.b & ~y.a & ~y.b, u = m & ~z & ~o; return { a: (o | u) & m, b: u, w, s }; }
    case '^': case '~^': { const u = x.b | y.b, r = op === '^' ? x.a ^ y.a : ~(x.a ^ y.a); return { a: ((r & ~u) | u) & m, b: u, w, s }; }
  }
  if (x.b || y.b) return allX(w, s);
  const p = num({ ...x, s }), q = num({ ...y, s });
  switch (op) {
    case '+': return val(p + q, w, s); case '-': return val(p - q, w, s); case '*': return val(p * q, w, s);
    case '/': return q === 0n ? allX(w, s) : val(p / q, w, s); case '%': return q === 0n ? allX(w, s) : val(p % q, w, s);
  }
  throw new Error(op);
}
export function power(x, y, w, s) {
  if (x.b || y.b) return allX(w, s); let p = num({ ...x, s }), n = num(y), r = 1n;
  if (n < 0n) return p === 0n ? allX(w, s) : p === 1n ? val(1n, w, s) : p === -1n ? val(n % 2n ? -1n : 1n, w, s) : val(0n, w, s);
  for (; n; n >>= 1n) { if (n & 1n) r = BigInt.asUintN(w, r * p); p = BigInt.asUintN(w, p * p); } return val(r, w, s);
}
export function shift(op, x, y) {
  if (y.b) return allX(x.w, x.s); const n = y.a > BigInt(x.w) ? BigInt(x.w) : y.a, { w, s } = x;
  if (op === '<<' || op === '<<<') return { a: BigInt.asUintN(w, x.a << n), b: BigInt.asUintN(w, x.b << n), w, s };
  if (op === '>>' || !s) return { a: x.a >> n, b: x.b >> n, w, s };
  return { a: BigInt.asUintN(w, BigInt.asIntN(w, x.a) >> n), b: BigInt.asUintN(w, BigInt.asIntN(w, x.b) >> n), w, s };
}
export function compare(op, x, y, s) {
  if (op === '===' || op === '!==') return bit((x.a === y.a && x.b === y.b) === (op === '==='));
  if (op === '==' || op === '!=') { const known = ~(x.b | y.b); if ((x.a ^ y.a) & known & ones(x.w)) return bit(op === '!='); return bit(x.b || y.b ? null : op === '=='); }
  if (x.b || y.b) return bit(null); const p = num({ ...x, s }), q = num({ ...y, s });
  return bit(op === '<' ? p < q : op === '<=' ? p <= q : op === '>' ? p > q : p >= q);
}
export function logic(op, x, y) { const p = truth(x), q = truth(y); return bit(op === '&&' ? (p === false || q === false ? false : p && q ? true : null) : p || q ? true : p === false && q === false ? false : null); }
/** & | ^ and their inverses over all bits of one value, and !. */
export function reduce(op, x) {
  const m = ones(x.w), zero = m & ~x.a & ~x.b, one = x.a & ~x.b; let r;
  if (op === '&' || op === '~&') r = zero ? false : x.b ? null : true; else if (op === '|' || op === '~|' || op === '!') r = one ? true : x.b ? null : false;
  else if (x.b) r = null; else { r = false; for (let v = x.a; v; v &= v - 1n) r = !r; }
  return bit(r === null ? null : op[0] === '~' || op === '!' ? !r : r);
}
export const invert = (x) => ({ a: (~x.a | x.b) & ones(x.w), b: x.b, w: x.w, s: x.s });
export const slice = (x, lo, w) => {
  if (lo < 0) { const n = -lo; if (n >= w) return allX(w); const r = slice(x, 0, w - n); return { a: (r.a << BigInt(n)) | ones(n), b: (r.b << BigInt(n)) | ones(n), w, s: false }; }
  const past = lo + w - x.w, fill = past > 0 ? ones(Math.min(past, w)) << BigInt(w - Math.min(past, w)) : 0n, L = BigInt(lo); return { a: BigInt.asUintN(w, x.a >> L) | fill, b: BigInt.asUintN(w, x.b >> L) | fill, w, s: false };
};
export const join = (l) => l.reduce((r, x) => ({ a: (r.a << BigInt(x.w)) | x.a, b: (r.b << BigInt(x.w)) | x.b, w: r.w + x.w, s: false }), { a: 0n, b: 0n, w: 0, s: false });
/** cond ? x : y with an unknown condition keeps the bits both sides agree on. */
export const merge = (x, y) => { const same = ~(x.a ^ y.a) & ~(x.b ^ y.b) & ~x.b, u = ones(x.w) & ~same; return { a: (x.a & same) | u, b: u, w: x.w, s: x.s }; };
export const text = (s) => { const n = Math.max(1, s.length); let a = 0n; for (const c of s) a = (a << 8n) | BigInt(c.charCodeAt(0) & 255); return val(a, 8 * n); };

// ---- how a value is written, the same for $display and for the waves
export const decimal = (v) => (!v.b ? String(num(v)) : v.b === ones(v.w) && (v.a === v.b || !v.a) ? (v.a ? 'x' : 'z') : v.a & v.b ? 'X' : 'Z');
/** Digits of n bits each: 4 for hexadecimal, 1 for binary. */
export function digits(v, n) { let s = ''; for (let i = 0; i < v.w; i += n) { const d = slice(v, i, Math.min(n, v.w - i)), all = ones(d.w); s = (!d.b ? d.a.toString(16) : d.b === all && d.a === all ? 'x' : d.b === all && !d.a ? 'z' : d.a & d.b ? 'X' : 'Z') + s; } return s; }
/** A time in ticks of 10 to the power of prec seconds, as text: 1250 ps is "1.25 ns". */
export function time(t, prec, places = 15) { if (!t) return '0'; const k = Math.max(-5, Math.min(0, Math.floor((prec + Math.floor(Math.log10(Math.abs(t)) + 1e-9)) / 3))); return `${Number((t * 10 ** (prec - 3 * k)).toPrecision(places))} ${['s', 'ms', 'µs', 'ns', 'ps', 'fs'][-k]}`; }
