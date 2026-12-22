// Curves for the graph, asked for the way Probe does it: V(2), V(R1:1), IC(Q1), VDB(out), RMS(V(2)), V(2)/V(1).
import { parseExpr, MATH } from './expr.js';

const PRE = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
/** 0.0123, 'A' → "12.3 mA". dB, degrees and plain numbers carry no prefix. */
export function eng(v, unit = '', digits = 4) {
  if (!Number.isFinite(v)) return '—';
  const minus = (s) => s.replace('-', '−'), a = Math.abs(v);
  if (unit === 'dB' || unit === '°') return minus(String(+v.toFixed(2) + 0)) + (unit === '°' ? '°' : ' dB');
  if (a < 1e-18) return '0' + (unit && ' ' + unit);
  if (!unit && a >= 1e-3 && a < 1e4 || /[²³⁰-⁹⁻·]/.test(unit)) return minus(String(+v.toPrecision(digits))) + (unit && ' ' + unit); // mV² would read as (mV)²
  const [f, p] = PRE.find(([x]) => a >= x * 0.99995) || PRE.at(-1);
  return minus(String(+(v / f).toPrecision(digits))) + (p || unit ? ' ' : '') + p + unit;
}

// a unit is [volts, amperes, seconds], or 'dB' or '°'; null for a plain number
const NAMES = { '0,0,0': '', '1,0,0': 'V', '0,1,0': 'A', '1,1,0': 'W', '1,-1,0': 'Ω', '-1,1,0': 'S', '0,0,1': 's', '0,0,-1': 'Hz', '1,1,1': 'J', '0,1,1': 'C', '1,-1,1': 'H', '-1,1,1': 'F', '1,0,-1': 'V/s', '0,1,-1': 'A/s' };
const unitName = (u) => (typeof u === 'string' ? u : !u ? '' : NAMES[u.join()] ?? u.map((p, k) => (p ? 'VAs'[k] + (p === 1 ? '' : [...String(p)].map(c => ({ '-': '⁻', '.': '·' }[c] || '⁰¹²³⁴⁵⁶⁷⁸⁹'[c])).join('')) : '')).filter(Boolean).join('·'));
const UNIT = { V: [1, 0, 0], A: [0, 1, 0], s: [0, 0, 1], Hz: [0, 0, -1] };
const list = (u) => (Array.isArray(u) ? u : [0, 0, 0]), join = (a, b, s) => (a === null && b === null ? null : typeof (a ?? b) === 'string' ? a ?? b : list(a).map((v, k) => v + s * list(b)[k]));

const SUFFIX = /^(|m|db|p|r|i|g)$/;
const raw = (f) => f === 'w' || (/^[vi](\d{1,2}|[a-z]{0,4})$/.test(f) && f !== 'int' && f !== 'img');

/** The curves of one analysis. get(text) gives { text, unit, run(k) → { x, y } } or throws a sentence that says what is wrong. */
export function reader(r, kind, { unwrap = true } = {}) {
  const A = r.results[kind], ac = kind === 'ac', col = new Map(r.cols.map((c, j) => [c.node !== undefined ? 'n ' + c.node : `d ${c.dev} ${c.q}`, j]));
  const nodes = new Map(r.nodes), devs = new Map(r.devices.map(d => [d.name.toLowerCase(), d])), fail = (m) => { throw new Error(m); };
  const some = (names) => names.slice(0, 12).join(', ') + (names.length > 12 ? ' …' : '');
  const clean = (s) => s.replace(/^\[|\]$/g, '').trim().toLowerCase();
  // Schematics writes R1 as R_R1
  const device = (s) => devs.get(s) ?? devs.get(`${(/[a-z]/.exec(s) || [''])[0]}_${s}`);
  const X = (k) => ({ re: A.runs[k].x, im: null, u: UNIT[A.xUnit] ?? null });

  const node = (s) => { // a node name to a function of the run
    const m = /^(.+):([^:]+)$/.exec(s), d = m && device(m[1]); if (m) { if (!d) fail(`There is no part ${m[1].toUpperCase()}.`); if (!d.pins[m[2]]) fail(`${d.name} has the pins ${Object.keys(d.pins).join(', ')}.`); s = d.pins[m[2]].toLowerCase(); }
    if (s === '0') return (k) => { const n = A.runs[k].x.length; return { re: new Float64Array(n), im: ac ? new Float64Array(n) : null, u: UNIT.V }; };
    const j = col.get('n ' + s); if (j === undefined) fail(`There is no node ${s.toUpperCase()}. The nodes are ${some([...nodes.values()])}.`);
    return (k) => { const c = A.runs[k].cols[j]; return ac ? { re: c.re, im: c.im, u: UNIT.V } : { re: c, im: null, u: UNIT.V }; };
  };
  const minus = (a, b) => (k) => { const p = a(k), q = b(k); return { re: p.re.map((v, i) => v - q.re[i]), im: ac ? p.im.map((v, i) => v - q.im[i]) : null, u: p.u }; };
  const current = (d, q) => { const j = col.get(`d ${d.name.toLowerCase()} ${q}`); return (k) => { const c = A.runs[k].cols[j]; return ac ? { re: c.re, im: c.im, u: UNIT.A } : { re: c, im: null, u: UNIT.A }; }; };
  const pin = (d, q) => node(clean(d.pins[q]));

  /** VBE(Q1), I(R1), VDB(2): the letters after V or I name pins first, then the part of an AC value. */
  function signal(f, args) {
    const s = args.map(clean), rest = f.slice(1); if (!s[0]) fail(`${f.toUpperCase()}( ) is empty.`);
    if (f === 'w') { const d = device(s[0]) || fail(`There is no part ${s[0].toUpperCase()}.`); if (ac) fail('W( ) works with .DC and .TRAN only.'); const parts = Object.keys(d.pins).includes('1') ? [[minus(pin(d, '1'), pin(d, '2')), current(d, 'i')]] : d.meter.map(q => [pin(d, q[1]), current(d, q)]); return (k) => { const v = parts.map(([a, b]) => [a(k).re, b(k).re]); return { re: v[0][0].map((_, i) => v.reduce((p, [a, b]) => p + a[i] * b[i], 0)), im: null, u: [1, 1, 0] }; }; }
    if (f[0] === 'v') {
      const d = s.length === 1 && !nodes.has(s[0]) && s[0] !== '0' && !s[0].includes(':') && device(s[0]);
      if (d) {
        for (let cut = rest.length; cut >= 0; cut--) { const p = [...rest.slice(0, cut)], tail = rest.slice(cut); if (p.length > 2 || !p.every(q => d.pins[q]) || !SUFFIX.test(tail)) continue; if (!p.length && !d.pins[2]) continue; return part(tail, p.length === 1 ? pin(d, p[0]) : minus(pin(d, p[0] || '1'), pin(d, p[1] || '2'))); }
        fail(`Say which pins of ${d.name}, for example ${d.pins.c ? `VCE(${d.name})` : d.pins.d ? `VDS(${d.name})` : `V(${d.name})`}.`);
      }
      if (!SUFFIX.test(rest)) fail(s.length === 1 && rest.length < 3 ? `There is no part ${s[0].toUpperCase()}.` : `${f.toUpperCase()} is not a voltage.`); if (s.length > 2) fail('V( ) takes one node or two.');
      return part(rest, s.length === 2 ? minus(node(s[0]), node(s[1])) : node(s[0]));
    }
    const [name, p1] = s[0].split(':'), d = device(name) || fail(`There is no part ${name.toUpperCase()}.`); if (p1 && d.meter.includes('i' + p1)) return part(rest, current(d, 'i' + p1));
    for (let cut = rest.length; cut >= 0; cut--) if (d.meter.includes('i' + rest.slice(0, cut)) && SUFFIX.test(rest.slice(cut))) return part(rest.slice(cut), current(d, 'i' + rest.slice(0, cut)));
    return fail(`${d.name} has ${d.meter.map(q => `${q.toUpperCase()}(${d.name})`).join(', ')}.`);
  }

  const real = (z) => (z.im ? z.re.map((v, i) => Math.hypot(v, z.im[i])) : z.re);
  /** One part of a complex value: size, dB, phase, real, imaginary, group delay. */
  function part(p, z) {
    if (!p) return z;
    return (k) => {
      const a = z(k), out = (re, u = a.u) => ({ re, im: null, u });
      if (p === 'm') return out(a.im ? real(a) : a.re.map(Math.abs)); if (p === 'r') return out(a.re); if (p === 'i') return out(a.im || a.re.map(() => 0));
      if (p === 'db') return out(real(a).map(v => 20 * Math.log10(Math.abs(v))), 'dB');
      const deg = a.re.map((v, i) => Math.atan2(a.im ? a.im[i] : 0, v) * 180 / Math.PI); if (unwrap || p === 'g') for (let i = 1; i < deg.length; i++) deg[i] -= 360 * Math.round((deg[i] - deg[i - 1]) / 360);
      if (p === 'p') return out(deg, '°'); const x = X(k).re; return out(slope(deg, x).map(v => -v / 360), UNIT.s);
    };
  }
  const slope = (y, x) => y.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(y.length - 1, i + 1); return x[b] === x[a] ? 0 : (y[b] - y[a]) / (x[b] - x[a]); });
  const area = (y, x) => { let s = 0; return y.map((v, i) => (i ? (s += (v + y[i - 1]) / 2 * (x[i] - x[i - 1])) : 0)); };

  const same = (z, n) => (typeof z === 'number' ? { re: new Float64Array(n).fill(z), im: null, u: null } : z);
  function call(f, args) {
    const g = args.map(tree); if (!g.length) fail(`${f.toUpperCase()}( ) is empty.`);
    const one = (fn) => (k) => { const n = A.runs[k].x.length, a = same(g[0](k), n); return fn(a, X(k)); }, out = (re, u) => ({ re, im: null, u });
    if (/^(m|db|p|r|img|g)$/.test(f)) return part(f === 'img' ? 'i' : f, (k) => same(g[0](k), A.runs[k].x.length));
    if (f === 'd') return one((a, x) => out(slope(real(a), x.re), join(a.u, x.u, -1))); if (f === 's') return one((a, x) => out(area(real(a), x.re), join(a.u, x.u, 1)));
    if (f === 'avg' || f === 'rms') return one((a, x) => { const y = real(a), s = area(f === 'rms' ? y.map(v => v * v) : y, x.re), z = s.map((v, i) => (i ? v / (x.re[i] - x.re[0]) : f === 'rms' ? y[0] ** 2 : y[0])); return out(f === 'rms' ? z.map(v => Math.sqrt(Math.max(0, v))) : z, a.u); });
    if ((f === 'min' || f === 'max') && g.length === 1) return one((a) => { const y = real(a); let v = y[0]; for (const q of y) v = f === 'min' ? Math.min(v, q) : Math.max(v, q); return out(y.map(() => v), a.u); });
    if (!Object.hasOwn(MATH, f)) fail(`There is no function ${f.toUpperCase()}.`);
    return (k) => { const n = A.runs[k].x.length, a = g.map(h => same(h(k), n)), y = a.map(real), u = a[0].u; return out(y[0].map((_, i) => MATH[f](...y.map(q => q[i]))), /^(abs|min|max|limit)$/.test(f) ? u : f === 'sqrt' && Array.isArray(u) ? u.map(v => v / 2) : null); };
  }
  function tree(t) {
    if (typeof t === 'number') return () => t; const [op, a, b] = t;
    if (op === 'name') { const n = a.toLowerCase(); if (n === 'pi') return () => Math.PI; if (n === A.xName.toLowerCase() || n === { ac: 'f', tran: 't' }[kind]) return X; return fail(devs.has(n) || nodes.has(n) ? `Write V(${a}) or I(${a}).` : `There is nothing called ${a}.`); }
    if (op === 'call') return raw(a) ? signal(a, b) : call(a, b);
    const p = tree(a), q = tree(b);
    return (k) => {
      const n = A.runs[k].x.length, l = p(k), r = q(k); if (typeof l === 'number' && typeof r === 'number') return op === '+' ? l + r : op === '-' ? l - r : op === '*' ? l * r : op === '/' ? l / r : l ** r;
      const x = same(l, n), y = same(r, n), cx = !!(x.im || y.im), xi = x.im || (cx && new Float64Array(n)), yi = y.im || (cx && new Float64Array(n));
      if (op === '+' || op === '-') { const s = op === '+' ? 1 : -1; return { re: x.re.map((v, i) => v + s * y.re[i]), im: cx ? xi.map((v, i) => v + s * yi[i]) : null, u: x.u ?? y.u }; }
      if (op === '^') return { re: real(x).map((v, i) => v ** y.re[i]), im: null, u: Array.isArray(x.u) && typeof r === 'number' ? x.u.map(v => v * r) : x.u };
      if (!cx) return { re: x.re.map((v, i) => (op === '*' ? v * y.re[i] : v / y.re[i])), im: null, u: join(x.u, y.u, op === '*' ? 1 : -1) };
      const re = new Float64Array(n), im = new Float64Array(n);
      for (let i = 0; i < n; i++) { const c = y.re[i], d = op === '*' ? yi[i] : -yi[i], m = op === '*' ? 1 : 1 / (c * c + d * d); re[i] = (x.re[i] * c - xi[i] * d) * m; im[i] = (x.re[i] * d + xi[i] * c) * m; }
      return { re, im, u: join(x.u, y.u, op === '*' ? 1 : -1) };
    };
  }

  const memo = new Map();
  return {
    analysis: A,
    get(text) {
      if (memo.has(text)) return memo.get(text);
      let t; try { t = parseExpr(text, raw); } catch (e) { fail(e.message[0].toUpperCase() + e.message.slice(1) + '.'); }
      const f = tree(t), runs = [], run = (k) => (runs[k] ??= (() => { const z = same(f(k), A.runs[k].x.length); return { x: A.runs[k].x, y: real(z), u: z.u }; })());
      const out = { text, unit: unitName(run(0).u), run }; memo.set(text, out); return out;
    },
  };
}
