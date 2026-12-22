// Numbers and formulas as PSpice writes them. One parser serves {…} in a netlist and the traces of the graph.
const SCALE = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, mil: 25.4e-6, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
const NUMBER = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(meg|mil|[tgkmunpf])?[a-z]*$/i;

/** 4.7k, 10uF, 1.05E3K, 100HZ. Letters after the scale are a unit and are ignored. NaN when it is not a number. */
export function number(s) {
  const m = NUMBER.exec(String(s).replace(/[µμ]/g, 'u').replace(/Ω/g, ''));
  return m ? +m[1] * (m[2] ? SCALE[m[2].toLowerCase()] : 1) : NaN;
}

const TOKEN = /\s*(?:((?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?[a-zµμ]*)|(\*\*|[-+*/^(),])|([a-z_$][\w$.#]*))/iy;

/** Text to a tree: number, ['name', x], ['call', f, [arguments]], [operator, left, right]. `raw(f)` true keeps the arguments of f as text, for V(node). */
export function parseExpr(text, raw = () => false) {
  let pos = 0, tok;
  const fail = (what) => { throw new Error(what); };
  const next = () => {
    if (!text.slice(pos).trim()) { tok = null; return; }
    TOKEN.lastIndex = pos; const m = TOKEN.exec(text); if (!m) fail(`"${text.slice(pos).trim()[0]}" does not belong here`);
    pos = TOKEN.lastIndex; tok = m[1] !== undefined ? { n: m[1] } : m[2] ? { op: m[2] === '**' ? '^' : m[2] } : { id: m[3] };
  };
  const want = (op) => { if (tok?.op !== op) fail(`"${op}" is missing`); next(); };
  const atom = () => {
    if (!tok) fail('the formula ends too early');
    const t = tok;
    if (t.n) { const v = number(t.n); if (Number.isNaN(v)) fail(`"${t.n}" is not a number`); next(); return v; }
    if (t.op === '(') { next(); const e = sum(); want(')'); return e; }
    if (!t.id) fail(`"${t.op}" does not belong here`);
    if (raw(t.id.toLowerCase()) && /^\s*\(/.test(text.slice(pos))) {
      const end = text.indexOf(')', pos); if (end < 0) fail('")" is missing');
      const args = text.slice(text.indexOf('(', pos) + 1, end).split(',').map(s => s.trim()); pos = end + 1; next(); return ['call', t.id.toLowerCase(), args];
    }
    next(); if (tok?.op !== '(') return ['name', t.id];
    next(); const args = []; if (tok?.op !== ')') { args.push(sum()); while (tok?.op === ',') { next(); args.push(sum()); } } want(')'); return ['call', t.id.toLowerCase(), args];
  };
  const power = () => { const a = atom(); if (tok?.op !== '^') return a; next(); return ['^', a, sign()]; };
  const sign = () => { if (tok?.op === '-') { next(); return ['-', 0, sign()]; } if (tok?.op === '+') { next(); return sign(); } return power(); };
  const product = () => { let a = sign(); while (tok?.op === '*' || tok?.op === '/') { const op = tok.op; next(); a = [op, a, sign()]; } return a; };
  const sum = () => { let a = product(); while (tok?.op === '+' || tok?.op === '-') { const op = tok.op; next(); a = [op, a, product()]; } return a; };
  next(); const tree = sum(); if (tok) fail(`"${tok.n || tok.op || tok.id}" does not belong here`); return tree;
}

export const MATH = { sqrt: Math.sqrt, exp: Math.exp, log: Math.log, log10: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan, atan: Math.atan, arctan: Math.atan, abs: Math.abs, sgn: Math.sign, int: Math.trunc, min: Math.min, max: Math.max, atan2: Math.atan2, pwr: (a, b) => Math.abs(a) ** b, limit: (x, lo, hi) => Math.min(hi, Math.max(lo, x)) };

/** The value of a tree when every name has one. */
export function value(tree, lookup) {
  if (typeof tree === 'number') return tree;
  const [op, a, b] = tree;
  if (op === 'name') return a.toLowerCase() === 'pi' ? Math.PI : lookup(a);
  if (op === 'call') { if (!Object.hasOwn(MATH, a)) throw new Error(`there is no function ${a}`); return MATH[a](...b.map(t => value(t, lookup))); }
  const x = value(a, lookup), y = value(b, lookup);
  return op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === '/' ? x / y : x ** y;
}
