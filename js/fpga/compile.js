// Turns a design into JavaScript that runs it clock by clock.
// The chip is two-state: x and z count as 0, and registers wake up at 0. Values up to 32 bits are int32 numbers
// (32-bit ones as their bit pattern), wider ones are BigInt.
// Names in the generated code, each with a signal's id: v value, n next value, x local to one block, m memory, q queued memory
// writes; and a/d/k one memory write, p trigger before, c trigger now, h hook before, t temporary, L label, f function.
import { VerilogError } from './lex.js';
import { Design } from './design.js';
import { follow } from './flow.js';
import * as V from './value.js';

const fail = (at, text) => { throw new VerilogError(at, text); };
const CLOCKS = ['CLOCK_50', 'CLOCK2_50', 'CLOCK3_50'], NAMES = new Set(['id', 'bit', 'part', 'dot']);
const isBig = (w) => w > 32, mask = (w) => (w >= 32 ? -1 : 2 ** w - 1);
const lit = (v) => { const n = v.a & ~v.b; if (isBig(v.w)) return `${n}n`; const k = Number(v.w === 32 ? BigInt.asIntN(32, n) : n); return k < 0 ? `(${k})` : `${k}`; };
const cut = (c, w) => (isBig(w) ? `BigInt.asUintN(${w}, ${c})` : w === 32 ? `(${c} | 0)` : `(${c} & ${mask(w)})`);
/** The signed number behind a pattern of w bits. */
const signed = (c, w) => (isBig(w) ? `BigInt.asIntN(${w}, ${c})` : w === 32 ? c : `(${c} << ${32 - w} >> ${32 - w})`);
/** A pattern of a bits as one of b bits; s repeats the sign bit. */
function fit(c, a, b, s) {
  if (a === b) return c;
  if (b < a) return isBig(b) ? cut(c, b) : isBig(a) ? (b === 32 ? `Number(BigInt.asIntN(32, ${c}))` : `Number(BigInt.asUintN(${b}, ${c}))`) : `(${c} & ${mask(b)})`;
  if (!s) return isBig(b) && !isBig(a) ? `BigInt(${c} >>> 0)` : c;
  return isBig(b) ? `BigInt.asUintN(${b}, ${isBig(a) ? signed(c, a) : `BigInt(${signed(c, a)})`})` : b === 32 ? signed(c, a) : `(${signed(c, a)} & ${mask(b)})`;
}
/** sw bits of a pattern of w bits, from bit lo. */
function slice(c, w, lo, sw) {
  if (lo === 0 && sw === w) return c;
  if (!isBig(w)) return lo + sw === w ? `(${c} >>> ${lo})` : lo ? `(${c} >>> ${lo} & ${mask(sw)})` : `(${c} & ${mask(sw)})`;
  return fit(lo ? `(${c} >> ${lo}n)` : c, w, sw);
}

/** What the generated code calls. */
const HELP = {
  shl: (a, n) => (n >>> 0 > 31 ? 0 : a << n), shr: (a, n) => (n >>> 0 > 31 ? 0 : (a >>> n) | 0), sar: (a, n) => a >> (n >>> 0 > 31 ? 31 : n),
  bshl: (a, n, w) => (n >>> 0 >= w ? 0n : BigInt.asUintN(w, a << BigInt(n >>> 0))), bshr: (a, n, w) => (n >>> 0 >= w ? 0n : a >> BigInt(n >>> 0)), bsar: (a, n, w) => BigInt.asUintN(w, BigInt.asIntN(w, a) >> BigInt(Math.min(n >>> 0, w))),
  few: (n) => (n > 0xffffffffn ? -1 : Number(n) | 0), par: (a) => { a ^= a >>> 16; a ^= a >>> 8; a ^= a >>> 4; return (0x6996 >>> (a & 15) & 1) === 1; }, bpar: (a) => { let r = false; for (; a; a &= a - 1n) r = !r; return r; },
  count: (a) => { let n = 0; for (; a; a &= a - 1) n++; return n; }, bcount: (a) => { let n = 0; for (; a; a &= a - 1n) n++; return n; },
  bdiv: (a, b) => (b ? a / b : 0n), bmod: (a, b) => (b ? a % b : 0n), pow: (a, n, w, s) => { const r = V.power({ a: BigInt.asUintN(w, a), b: 0n, w, s }, n, w, s); return r.a & ~r.b; },
  bit: (x, i) => (i >= 0 && i < 32 ? x >>> i & 1 : 0), pick: (x, i, m) => (i >= 0 ? (i > 31 ? 0 : x >>> i & m) : i < -31 ? 0 : x << -i & m), bpick: (x, i, w) => (i <= -w ? 0n : BigInt.asUintN(w, i >= 0 ? x >> BigInt(i) : x << BigInt(-i))),
  put: (x, i, y, m, all) => { if (i > 31 || i < -31) return x; m = (i >= 0 ? m << i : m >>> -i) & all; return x & ~m | (i >= 0 ? y << i : y >>> -i) & m; },
  bput: (x, i, y, w, all) => { if (i >= all || i <= -w) return x; const I = BigInt(i < 0 ? -i : i), M = (1n << BigInt(w)) - 1n, m = (i >= 0 ? M << I : M >> I) & ((1n << BigInt(all)) - 1n); return x & ~m | (i >= 0 ? y << I : y >> I) & m; },
  at: (i, n) => (i >= 0 && i < n ? i : -1e9), mput: (m, i, y) => { if (i >= 0 && i < m.length) m[i] = y; },
};

class Gen {
  constructor(d, r) { this.d = d; this.nodes = r; this.k = 0; this.funcs = new Map(); this.ctx = null; this.files = []; }
  get id() { return ++this.k; }

  // ---- values
  /** Code for the low w bits of e, worked out at width W with sign S as its surroundings ask. */
  gen(e, sc, W, S, w = W) {
    const c = this.d.tryAt(e, sc, W, S); if (c) return lit(V.resize(c, w, false)); if (NAMES.has(e.k)) return this.load(e, sc, S, w);
    const big = isBig(w), low = (x) => this.gen(x, sc, W, S, w), full = (x) => this.gen(x, sc, W, S);
    switch (e.k) {
      case 'un': if (e.op === '+') return low(e.a); if (e.op === '-') return cut(`-${low(e.a)}`, w); if (e.op === '~') return !big && w === 32 ? `(~${low(e.a)})` : cut(`~${low(e.a)}`, w); break;
      case 'tern': return `(${this.cond(e.c, sc)} ? ${low(e.a)} : ${low(e.b)})`;
      case 'bin': switch (e.op) {
        case '+': case '-': return cut(`(${low(e.a)} ${e.op} ${low(e.b)})`, w); case '*': return big ? cut(`(${low(e.a)} * ${low(e.b)})`, w) : cut(`Math.imul(${low(e.a)}, ${low(e.b)})`, w);
        case '&': case '|': case '^': return `(${low(e.a)} ${e.op} ${low(e.b)})`; case '~^': return cut(`~(${low(e.a)} ^ ${low(e.b)})`, w);
        case '<<': case '<<<': { const [n, safe] = this.amount(e.b, sc); if (typeof n === 'number') return n >= w ? (big ? '0n' : '0') : cut(big ? `(${low(e.a)} << ${n}n)` : `${low(e.a)} << ${n}`, w); return big ? `bshl(${low(e.a)}, ${n}, ${w})` : cut(safe ? `${low(e.a)} << ${n}` : `shl(${low(e.a)}, ${n})`, w); }
        case '>>': case '>>>': {
          const [n, safe] = this.amount(e.b, sc), a = full(e.a), wide = isBig(W); let r;
          if (e.op === '>>>' && S) r = wide ? `bsar(${a}, ${n}, ${W})` : cut(typeof n === 'number' ? `${signed(a, W)} >> ${Math.min(n, 31)}` : `sar(${signed(a, W)}, ${n})`, W);
          else if (typeof n === 'number') r = n >= W ? (wide ? '0n' : '0') : n === 0 ? a : wide ? `(${a} >> ${n}n)` : `(${a} >>> ${n})`; else r = wide ? `bshr(${a}, ${n}, ${W})` : safe ? `(${a} >>> ${n} | 0)` : `shr(${a}, ${n})`; return fit(r, W, w);
        }
        case '/': case '%': {
          const f = (x) => (S ? signed(full(x), W) : isBig(W) || this.plus(x, sc) ? full(x) : `(${full(x)} >>> 0)`), [a, b] = [f(e.a), f(e.b)];
          return fit(isBig(W) ? cut(`${e.op === '/' ? 'bdiv' : 'bmod'}(${a}, ${b})`, W) : cut(`${a} ${e.op} ${b}`, W), W, w);
        }
        case '**': { const z = this.d.size(e.b, sc), a = full(e.a), b = this.self(e.b, sc); return fit(isBig(W) ? `pow(${a}, ${this.boxed(b, z)}, ${W}, ${S})` : fit(`pow(BigInt(${a} >>> 0), ${this.boxed(b, z)}, ${W}, ${S})`, 64, W), W, w); }
      } break;
      case 'cat': case 'rep': case 'cast': case 'call': case 'sys': { const [c, cw] = this.leaf(e, sc); return fit(c, cw, w, S); }
    }
    return `(${this.bool(e, sc)} ? ${big ? '1n : 0n' : '1 : 0'})`;
  }
  boxed(c, z) { return `{ a: ${isBig(z.w) ? c : `BigInt(${c} >>> 0)`}, b: 0n, w: ${z.w}, s: ${z.s} }`; }
  self(e, sc) { const { w, s } = this.d.size(e, sc); return this.gen(e, sc, w, s); }
  /** e as it lands in a target of w bits. */
  into(e, sc, w) { const z = this.d.size(e, sc); return this.gen(e, sc, Math.max(w, z.w), z.s, w); }
  /** Never negative as an int32, so plain comparison and division work. */
  plus(e, sc) {
    const c = this.d.tryConst(e, sc); if (c) return c.w < 32 ? !c.s || !(c.a >> BigInt(c.w - 1)) : !(c.a >> 31n);
    if (e.k === 'tern') return this.plus(e.a, sc) && this.plus(e.b, sc); if (e.k === 'un' || e.k === 'bin') return this.bool(e, sc) !== null || (['&', '|', '^', '/', '%'].includes(e.op) && this.plus(e.a, sc) && this.plus(e.b, sc)); return this.d.size(e, sc).w < 32;
  }
  /** A shift amount: a number when known, else code; safe when it cannot pass 31. */
  amount(e, sc) { const c = this.d.tryConst(e, sc), { w } = this.d.size(e, sc); if (c) { const n = c.a & ~c.b; return [Number(n > 1n << 30n ? 1n << 30n : n), true]; } const s = this.self(e, sc); return [isBig(w) ? `few(${s})` : s, w <= 5]; }
  /** An index as an ordinary signed or unsigned number. */
  index(e, sc) { const c = this.d.tryConst(e, sc), { w, s } = this.d.size(e, sc); if (c) { const n = V.num({ ...c, b: 0n, a: c.a & ~c.b }); return Number(n); } const x = this.self(e, sc); return isBig(w) ? `Number(${s ? signed(x, w) : x})` : s ? signed(x, w) : w === 32 ? `(${x} >>> 0)` : x; }
  /** Values whose own width decides: [code, width]. */
  leaf(e, sc) {
    const { w } = this.d.size(e, sc);
    switch (e.k) {
      case 'cat': { let lo = w; const parts = e.items.map(x => { const z = this.d.size(x, sc).w, c = this.d.tryConst(x, sc); lo -= z; return c && !(c.a & ~c.b) ? null : this.shifted(this.self(x, sc), z, lo, w); }).filter(Boolean); return [parts.length ? `(${parts.join(' | ')})` : isBig(w) ? '0n' : '0', w]; }
      case 'rep': { const z = e.items.reduce((t, x) => t + this.d.size(x, sc).w, 0), [c] = this.leaf({ k: 'cat', items: e.items, file: e.file, line: e.line }, sc), n = w / z; if (n === 1) return [c, w]; let p = 0n; for (let i = 0; i < n; i++) p |= 1n << BigInt(i * z); return [isBig(w) ? `(${fit(c, z, w)} * ${p}n)` : z === 1 ? cut(`-${c}`, w) : cut(`Math.imul(${c}, ${p})`, w), w]; }
      case 'cast': { const a = this.d.size(e.a, sc); return [this.gen(e.a, sc, Math.max(a.w, w), a.s, w), w]; }
      case 'sys': { const [a] = e.args; if (e.name === '$signed' || e.name === '$unsigned') return [this.self(a, sc), w]; if (e.name === '$countones') return [`${isBig(this.d.size(a, sc).w) ? 'bcount' : 'count'}(${this.self(a, sc)})`, 32]; if (e.name === '$clog2') fail(e, 'Not supported on the board: $clog2 of a signal. It works with constants.'); fail(e, `Not supported on the board: ${e.name}.`); }
      // falls through
      case 'call': {
        const it = this.d.callee(e, sc, 'func'), inner = this.d.body(it), uses = [...it.uses.keys()].filter(r => !r.dims.length), args = inner.args.map((a, k) => this.into(e.args[k], sc, a.w));
        if (!this.funcs.has(it)) {
          const name = `f${this.id}`, old = this.ctx; this.funcs.set(it, { name }); this.ctx = { kind: 'func', labels: [], loops: 0 }; const body = this.stmt(it.f.body, inner); this.ctx = old;
          this.funcs.get(it).code = `function ${name}(${[...inner.args.map(a => `x${a.id}`), ...uses.map(r => `v${r.id}`)].join(', ')}) { ${this.locals([inner.ret, ...this.own(inner)])} ${body} return x${inner.ret.id}; }`;
        }
        return [`${this.funcs.get(it).name}(${[...args, ...uses.map(r => this.src(r))].join(', ')})`, w];
      }
    }
  }
  shifted(c, z, lo, w) { if (isBig(w)) { const b = fit(c, z, 64 > z ? Math.max(33, z) : z); return lo ? `(${b} << ${lo}n)` : b; } return lo ? `${c} << ${lo}` : c; }
  own(scope) { return [...scope.items.values()].filter(t => t.k === 'sig' && t.sig !== scope.ret && !scope.args?.includes(t.sig)).map(t => t.sig); }
  locals(sigs) { return sigs.filter(s => !s.dims.length).map(s => `let x${s.id} = ${isBig(s.w) ? '0n' : 0};`).join(' ') + sigs.filter(s => s.dims.length).map(s => `const m${s.id} = ${store(s)};`).join(' '); }

  /** Code that is true or false, for the operators that ask a question. */
  bool(e, sc) {
    const d = this.d;
    if (e.k === 'un') {
      if ('+-~'.includes(e.op)) return null;
      if (e.op === '!') return `(!${this.cond(e.a, sc)})`; const { w } = d.size(e.a, sc), a = this.self(e.a, sc), not = e.op[0] === '~', op = e.op.at(-1);
      if (op === '&') return `(${a} ${not ? '!==' : '==='} ${isBig(w) ? V.ones(w) + 'n' : mask(w)})`; if (op === '|') return `(${a} ${not ? '===' : '!=='} ${isBig(w) ? '0n' : 0})`; return `(${not ? '!' : ''}${isBig(w) ? 'bpar' : 'par'}(${a}))`;
    }
    if (e.k !== 'bin') return null; if (e.op === '&&' || e.op === '||') return `(${this.cond(e.a, sc)} ${e.op} ${this.cond(e.b, sc)})`; const eq = { '==': '===', '===': '===', '!=': '!==', '!==': '!==' }[e.op]; if (!eq && !['<', '<=', '>', '>='].includes(e.op)) return null;
    const p = d.size(e.a, sc), q = d.size(e.b, sc), W = Math.max(p.w, q.w), S = p.s && q.s, f = (x) => { const c = this.gen(x, sc, W, S); return eq || isBig(W) && !S ? c : S ? signed(c, W) : this.plus(x, sc) ? c : `(${c} >>> 0)`; }; return `(${f(e.a)} ${eq ?? e.op} ${f(e.b)})`;
  }
  cond(e, sc) { const c = this.d.tryConst(e, sc); return c ? `${!!V.truth(c)}` : this.bool(e, sc) ?? this.self(e, sc); }

  // ---- signals
  src(root) { return root.local || this.ctx.priv?.has(root) ? `x${root.id}` : this.ctx.kind === 'ff' && this.ctx.node.how.get(root) === '=' ? `n${root.id}` : `v${root.id}`; }
  dst(root, how) {
    if (root.local || this.ctx.priv?.has(root)) return `x${root.id}`; const { kind } = this.ctx; if (kind === 'ff' || (how === '<=' && kind !== 'assign')) { this.ctx.next.add(root); return `n${root.id}`; } return `v${root.id}`;
  }
  /** Place of a word: [code, always inside]. */
  word(r, sc) { const { dims, words } = r.sig, one = (e, d) => { const i = this.index(e, sc); return [typeof i === 'number' ? `${i - d.lo}` : d.lo ? `(${i} - ${d.lo})` : i, typeof i === 'number' ? i >= d.lo && i < d.lo + d.n : !d.lo && !this.d.size(e, sc).s && this.d.size(e, sc).w < 31 && 2 ** this.d.size(e, sc).w <= d.n]; };
    if (dims.length === 1) return one(r.idx[0], dims[0]); let step = words, safe = true; const parts = dims.map((d, k) => { step /= d.n; const [c, ok] = one(r.idx[k], d); safe &&= ok; const i = ok ? c : `at(${c}, ${d.n})`; return step > 1 ? `${i} * ${step}` : i; }); return [`(${parts.join(' + ')})`, safe]; }
  lowest(sel, sc) { const i = this.index(sel.i, sc); return sel.neg ? `(${sel.off} - ${i})` : sel.off ? `(${i} + ${sel.off})` : `${i}`; }
  load(e, sc, S, w) {
    const r = this.d.ref(e, sc); let c, bw, sel = r.sel;
    if (r.v) { c = lit(r.v); bw = r.v.w; } else if (r.expr) { c = this.self(r.expr, sc); bw = this.d.size(r.expr, sc).w; sel = r; } else {
      const root = this.d.root(r.sig); bw = root.w; if (root.dims.length) { const [i, ok] = this.word(r, sc), m = `m${root.id}[${i}]`; c = ok ? m : isBig(bw) ? `(${m} ?? 0n)` : `(${m} | 0)`; } else c = this.src(root);
    }
    if (!sel) return fit(c, bw, w, S); if (sel.lo !== undefined) return fit(slice(c, bw, sel.lo, sel.w), sel.w, w);
    const i = this.lowest(sel, sc), z = this.d.size(sel.i, sc), safe = !sel.neg && !sel.off && !z.s && z.w <= 5 && 2 ** z.w <= bw;
    return fit(isBig(bw) ? fit(`bpick(${c}, ${i}, ${sel.w})`, 64 > sel.w ? 64 : sel.w + 1, sel.w) : sel.w === 1 ? (safe ? `(${c} >>> ${i} & 1)` : `bit(${c}, ${i})`) : `pick(${c}, ${i}, ${mask(sel.w)})`, sel.w, w);
  }
  /** Statement that gives lhs the pattern c. */
  write(lhs, sc, c, how) {
    if (lhs.k === 'cat') { const w = this.d.size(lhs, sc).w, t = `t${this.id}`; let hi = w; return `{ const ${t} = ${c}; ${lhs.items.map(x => { const z = this.d.size(x, sc).w; hi -= z; return this.write(x, sc, slice(t, w, hi, z), how); }).join(' ')} }`; }
    const r = this.d.ref(lhs, sc), root = this.d.root(r.sig), { w } = root, big = isBig(w), { sel } = r;
    const inside = (old, c) => { if (!sel) return c; const y = big ? fit(c, sel.w, Math.max(33, sel.w)) : c; if (sel.lo === undefined) return big ? `bput(${old}, ${this.lowest(sel, sc)}, ${y}, ${sel.w}, ${w})` : `put(${old}, ${this.lowest(sel, sc)}, ${y}, ${mask(sel.w)}, ${mask(w)})`; const m = V.ones(sel.w) << BigInt(sel.lo); if (m === V.ones(w)) return c; const keep = lit(V.val(V.ones(w) & ~m, w)); return `(${old} & ${keep} | ${sel.lo ? `${y} << ${sel.lo}${big ? 'n' : ''}` : y})`; };
    if (!root.dims.length) { const n = this.dst(root, how); return `${n} = ${inside(n, c)};`; }
    const [i] = this.word(r, sc), m = `m${root.id}`;
    if (this.ctx.kind === 'ff' && how === '<=') {
      if (this.ctx.loops || root.queue) { root.queue = true; return sel ? `{ const i = ${i}; q${root.id}.push(i, ${this.partial(sel, sc, c, big, w)}); }` : `q${root.id}.push(${i}, ${c}, ${big ? V.ones(w) + 'n' : mask(w)});`; }
      const k = this.id; this.ctx.slots.push({ k, root, part: !!sel }); return sel ? `[d${k}, k${k}] = [${this.partial(sel, sc, c, big, w)}]; a${k} = ${i};` : `a${k} = ${i}; d${k} = ${c};`;
    }
    if (!sel) return big ? `mput(${m}, ${i}, ${c});` : `${m}[${i}] = ${c};`; const a = `t${this.id}`; return `{ const ${a} = ${i}; ${big ? `mput(${m}, ${a}, ${inside(`(${m}[${a}] ?? 0n)`, c)})` : `${m}[${a}] = ${inside(`${m}[${a}]`, c)}`}; }`;
  }
  /** The bits and the mask of a write to part of a word. */
  partial(sel, sc, c, big, w) { const all = big ? V.ones(w) + 'n' : mask(w), y = big ? fit(c, sel.w, Math.max(33, sel.w)) : c, m = big ? V.ones(sel.w) + 'n' : mask(sel.w), lo = sel.lo ?? this.lowest(sel, sc); return big ? `bput(0n, ${lo}, ${y}, ${sel.w}, ${w}), bput(0n, ${lo}, ${m}, ${sel.w}, ${w})` : `put(0, ${lo}, ${y}, ${m}, ${all}), put(0, ${lo}, ${m}, ${m}, ${all})`; }

  // ---- statements
  stmt(s, sc) {
    if (!s) return ''; const { labels } = this.ctx, to = (names) => { for (let i = labels.length - 1; i >= 0; i--) if (names.includes(labels[i].name)) return labels[i].l; return null; }, under = (name, f) => { const l = `L${this.id}`; labels.push({ name, l }); const c = f(); labels.pop(); return c.includes(l) ? `${l}: ${c}` : c; };
    switch (s.k) {
      case 'null': case 'sys': if (s.k === 'sys' && /^\$readmem/.test(s.name)) return this.readmem(s, sc); return '';
      case 'block': { const inner = this.d.block(sc, s), own = s.decls?.length ? this.own(inner).filter(t => t.local) : [], init = (inner.inits ?? []).map(t => this.write({ k: 'id', name: t.sig.name, file: t.d.file, line: t.d.line }, inner, this.into(t.e, inner, t.sig.w), '=')).join(' '), f = () => `{ ${this.locals(own)}${init} ${s.body.map(x => this.stmt(x, inner)).join(' ')} }`; return s.name ? under(s.name, f) : f(); }
      case 'asg': return this.write(s.lhs, sc, this.into(s.rhs, sc, this.d.size(s.lhs, sc).w), s.nb ? '<=' : '=');
      case 'if': { const b = this.stmt(s.b, sc); return `if (${this.cond(s.c, sc)}) { ${this.stmt(s.a, sc)} }${b ? ` else { ${b} }` : ''}`; }
      case 'case': return this.cases(s, sc);
      case 'for': case 'while': case 'repeat': {
        this.ctx.loops++; const body = () => under('continue', () => `{ ${this.stmt(s.body, sc)} }`); let c;
        if (s.k === 'for') c = `{ ${this.stmt(s.init, sc)} ${under('break', () => `for (; ${this.cond(s.cond, sc)}; ${this.stmt(s.step, sc).replace(/;$/, '')}) { ${body()} }`)} }`; else if (s.k === 'while') c = under('break', () => `while (${this.cond(s.c, sc)}) { ${body()} }`); else { const t = `t${this.id}`; c = under('break', () => `for (let ${t} = ${this.index(s.n, sc)}; ${t} > 0; ${t}--) { ${body()} }`); } this.ctx.loops--; return c;
      }
      case 'break': case 'continue': return `break ${to([s.k]) ?? fail(s, `This ${s.k} is not inside a loop.`)};`;
      case 'disable': return `break ${to([s.name])};`;
      case 'return': { const f = this.d.owner(sc); if (f?.ret) return `${s.e ? `x${f.ret.id} = ${this.into(s.e, sc, f.ret.w)}; ` : ''}return x${f.ret.id};`; return `break ${to(['return']) ?? fail(s, 'A return belongs in a function or task.')};`; }
      case 'call': {
        const it = this.d.callee(s, sc, 'task'), inner = this.d.body(it), args = it.f.args, start = args.map((a, k) => (a.dir === 'output' ? '' : `const t${inner.args[k].id}i = ${this.into(s.args[k], sc, inner.args[k].w)};`)).join(' ');
        const body = under('return', () => under(s.name, () => `{ ${this.stmt(it.f.body, inner)} }`)), ends = args.map((a, k) => (a.dir === 'input' ? '' : this.write(s.args[k], sc, fit(`x${inner.args[k].id}`, inner.args[k].w, this.d.size(s.args[k], sc).w, inner.args[k].s), '='))).join(' ');
        return `{ ${start} { ${this.locals([...inner.args.filter((a, k) => args[k].dir === 'output'), ...this.own(inner)])} ${inner.args.map((a, k) => (args[k].dir === 'output' ? '' : `let x${a.id} = t${a.id}i;`)).join(' ')} ${body} ${ends} } }`;
      }
    }
    fail(s, 'This statement is not supported on the board.');
  }
  cases(s, sc) {
    const { w, s: sg } = this.d.caseSize(s, sc), subject = this.gen(s.e, sc, w, sg), full = V.ones(w), items = s.items.filter(i => i.labels), other = s.items.find(i => !i.labels), t = `t${this.id}`;
    const tests = items.map(i => i.labels.map(l => { const v = this.d.tryAt(l, sc, w, sg); if (!v) return { c: this.gen(l, sc, w, sg) }; const care = (s.kind === 'casez' ? ~(v.b & ~v.a) : s.kind === 'casex' ? ~v.b : ~0n) & full; return v.b & care ? null : { v: v.a & care, care }; }).filter(Boolean));
    if (!isBig(w) && tests.flat().every(x => x.care === full)) return `switch (${subject}) { ${items.map((i, k) => (tests[k].length ? `${tests[k].map(x => `case ${lit(V.val(x.v, w))}:`).join(' ')} { ${this.stmt(i.body, sc)} } break;` : '')).join(' ')} default: { ${this.stmt(other?.body, sc)} } }`;
    const one = (x) => (x.c ? `${t} === ${x.c}` : x.care === full ? `${t} === ${lit(V.val(x.v, w))}` : `(${t} & ${lit(V.val(x.care, w))}) === ${lit(V.val(x.v, w))}`), chain = items.map((i, k) => (tests[k].length ? `if (${tests[k].map(one).join(' || ')}) { ${this.stmt(i.body, sc)} }` : '')).filter(Boolean).join(' else '), rest = this.stmt(other?.body, sc);
    return `{ const ${t} = ${subject}; ${chain ? `${chain}${rest ? ` else { ${rest} }` : ''}` : rest} }`;
  }
  readmem(s, sc) { const root = this.d.root(this.d.ref(s.args[1], sc).sig), n = (e) => (e ? this.d.int(e, sc, `The address in ${s.name}`) : undefined); this.files.push({ at: s, file: s.args[0].v, hex: s.name.endsWith('h'), lo: root.dims[0].lo, w: root.w, from: n(s.args[2]), to: n(s.args[3]) }); return `readmem(${this.files.length - 1}, m${root.id});`; }

  // ---- blocks
  /** Code of one node; next holds the signals it writes through n, slots its memory writes. */
  node(n) {
    if (n.code) return n; const { src } = n, ctx = this.ctx = { kind: n.kind === 'comb' ? 'comb' : n.kind, node: n, labels: [], loops: 0, next: new Set(), slots: [], priv: n.priv };
    if (n.kind === 'assign') { n.code = this.write(src.lhs, src.ls, this.into(src.rhs, src.rs, this.d.size(src.lhs, src.ls).w), 'assign'); return n; }
    let c = this.stmt(n.body ?? src.body, n.scope); if (ctx.slots.some(t => t.root.queue)) { ctx.slots = []; ctx.next = new Set(); c = this.stmt(n.body ?? src.body, n.scope); }
    n.next = ctx.next; n.slots = ctx.slots; const own = [...(n.priv ?? [])]; if (n.kind === 'comb' && ctx.next.size) c = `${[...ctx.next].map(r => `let n${r.id} = v${r.id};`).join(' ')} ${c} ${[...ctx.next].map(r => `v${r.id} = n${r.id};`).join(' ')}`;
    n.code = `{ ${this.locals(own)} ${c} }`; return n;
  }
}
const store = (s) => (isBig(s.w) ? `new Array(${s.words}).fill(0n)` : `new ${s.w <= 8 ? 'Uint8' : s.w <= 16 ? 'Uint16' : 'Int32'}Array(${s.words})`);

/** Groups the combinational nodes so that each comes after what it reads. A group of several is a loop. */
function order(comb) {
  const by = new Map(); for (const n of comb) for (const [r, m] of n.writes) { if (!by.has(r)) by.set(r, []); by.get(r).push([n, m]); }
  const before = (n) => { const l = new Set(); for (const [r, m] of n.reads) for (const [o, w] of by.get(r) ?? []) if (m & w && !(o === n && r.dims.length)) l.add(o); return l; }, at = new Map(), low = new Map(), stack = [], open = new Set(), out = [];
  const visit = (n) => { at.set(n, at.size); low.set(n, at.get(n)); stack.push(n); open.add(n); const deps = before(n); for (const o of deps) if (!at.has(o)) { visit(o); low.set(n, Math.min(low.get(n), low.get(o))); } else if (open.has(o)) low.set(n, Math.min(low.get(n), at.get(o))); if (low.get(n) !== at.get(n)) return; const g = []; let o; do { o = stack.pop(); open.delete(o); g.push(o); } while (o !== n); g.reverse(); g.loop = g.length > 1 || deps.has(n); out.push(g); };
  for (const n of comb) if (!at.has(n)) visit(n); return out;
}

/** For loops of assigns only: true when some bit really depends on itself, not just on a neighbour in the same bus. */
function truly(d, group) {
  if (group.some(n => n.kind !== 'assign')) return true; const mine = new Set(group.flatMap(n => [...n.writes.keys()])), from = new Map(), key = (r, i) => `${r.id}:${i}`;
  const all = (e, sc, out) => { for (let i = 0, { w } = d.size(e, sc); i < w; i++) one(e, sc, i, out); };
  const one = (e, sc, i, out) => {
    const { w, s } = d.size(e, sc); if (i >= w) { if (s && NAMES.has(e.k)) one(e, sc, w - 1, out); if (!['un', 'bin', 'tern'].includes(e.k)) return; }
    switch (e.k) {
      case 'id': case 'bit': case 'part': case 'dot': { const r = d.ref(e, sc); if (r.expr) return all(r.expr, sc, out); if (!r.sig) return; for (const x of r.idx) all(x, sc, out); const root = d.root(r.sig); if (r.sel?.i) all(r.sel.i, sc, out); if (!mine.has(root)) return; if (root.dims.length || r.sel?.i) for (let k = 0; k < root.w; k++) out.add(key(root, k)); else out.add(key(root, i + (r.sel?.lo ?? 0))); return; }
      case 'un': if (e.op === '~' || e.op === '+') return one(e.a, sc, i, out); if (e.op === '-') { for (let k = 0; k <= i; k++) one(e.a, sc, k, out); return; } return i ? undefined : all(e.a, sc, out);
      case 'bin': { if ('&|^~^'.includes(e.op) && e.op !== '&&' && e.op !== '||') { one(e.a, sc, i, out); one(e.b, sc, i, out); return; } if ('+-*'.includes(e.op)) { for (let k = 0; k <= i; k++) { one(e.a, sc, k, out); one(e.b, sc, k, out); } return; } const n = d.fixed(e.b, sc); if (e.op.startsWith('<<') && n !== null) { if (i >= n) one(e.a, sc, i - n, out); return; } if (e.op.startsWith('>>') && n !== null) return one(e.a, sc, i + n, out); all(e.a, sc, out); all(e.b, sc, out); return; }
      case 'tern': all(e.c, sc, out); one(e.a, sc, i, out); one(e.b, sc, i, out); return;
      case 'cat': { let lo = w; for (const x of e.items) { const z = d.size(x, sc).w; lo -= z; if (i >= lo) return one(x, sc, i - lo, out); } return; }
      case 'rep': { const z = w / d.int(e.n, sc, ''); return one({ k: 'cat', items: e.items, file: e.file, line: e.line }, sc, i % z, out); }
      case 'cast': return one(e.a, sc, i, out); default: for (const x of e.args ?? []) all(x, sc, out);
    }
  };
  for (const n of group) { let i = 0; const walk = (l) => { if (l.k === 'cat') { for (const x of [...l.items].reverse()) walk(x); return; } const r = d.ref(l, n.src.ls), root = d.root(r.sig), w = r.sel?.w ?? r.sig.w; for (let k = 0; k < w; k++, i++) { const out = new Set(); one(n.src.rhs, n.src.rs, i, out); for (const b of root.dims.length || r.sel?.i ? Array.from({ length: root.w }, (_, j) => j) : [k + (r.sel?.lo ?? 0)]) from.set(key(root, b), new Set([...(from.get(key(root, b)) ?? []), ...out])); } }; walk(n.src.lhs); }
  const seen = new Map(); const loop = (k) => { if (seen.has(k)) return seen.get(k) === 1; seen.set(k, 1); for (const o of from.get(k) ?? []) if (loop(o)) return true; seen.set(k, 2); return false; }; return [...from.keys()].some(loop);
}

/** The modules of a project that nothing else places: what may be the top. Testbenches have no ports. */
export function tops(modules) {
  const used = new Set(), walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.k === 'inst') used.add(x.mod); for (const k of ['items', 'body', 'a', 'b']) if (x[k]) walk(x[k]); } };
  for (const m of modules.values()) if (m.ports.length) walk(m.items); return [...modules.values()].filter(m => m.ports.length && !used.has(m.name)).map(m => m.name);
}

/**
 * Compiles module top. hooks: [{ watch, args, call }] by port name; call(clock, watched, ...args) runs whenever the watched pin changes.
 * A hook { watch, args, bits, into } instead stores one number in the array "into" at each rise of the watched pin: the args as they were
 * just before it, bits[0] bits of the first one lowest. samples() gives how many there are and starts again at the front.
 * Returns { notes, ports, read(name), poke({ name: value }), run(clocks), samples(), clocks }. Throws VerilogError for a mistake in the design.
 */
export function compile(parsed, top, files = {}, { clocks = CLOCKS, hooks = [] } = {}) {
  const notes = [], d = new Design(parsed, top, notes), ins = d.top.ports.filter(p => p.port === 'input' && p.w === 1 && clocks.includes(p.name)); for (const p of ins.slice(1)) p.root = ins[0];
  const clk = ins[0] ?? null, r = follow(d), g = new Gen(d, r), all = [...r.comb, ...r.ff], pins = new Map(d.top.ports.map(p => [p.name, d.root(p)])), hooked = hooks.filter(h => pins.has(h.watch)).map(h => ({ ...h, root: pins.get(h.watch), roots: h.args.map(a => pins.get(a) ?? null) }));

  // signals that live inside one block only
  const users = new Map(), use = (r, n) => { if (!users.has(r)) users.set(r, new Set()); users.get(r).add(n); }; for (const n of [...all, ...r.init]) { for (const q of n.reads.keys()) use(q, n); for (const q of n.writes.keys()) use(q, n); }
  const trig = r.ff.flatMap(n => n.edges.map(e => { const f = d.ref(e.e, n.scope); if (!f.sig || f.idx.length || f.sel?.i) fail(e, 'An edge needs a plain signal.'); if (d.size(e.e, n.scope).w > 1) d.warn(e, `Only the lowest bit of ${f.sig.name} makes this edge.`); return { n, edge: e.edge, root: d.root(f.sig), lo: f.sel?.lo ?? 0 }; }));
  const public_ = new Set([...pins.values(), ...trig.map(t => t.root)]); for (const n of all) { n.priv = new Set(n.own ?? []); if (n.kind !== 'assign') for (const q of n.writes.keys()) if (!q.dims.length && !public_.has(q) && users.get(q).size === 1 && !n.reads.has(q)) n.priv.add(q); }

  // what can change while the clock runs; the rest changes only when a switch or key moves
  const moving = new Set(clk ? [clk] : []), live = new Set(), groups = order(r.comb);
  for (let more = true; more;) { more = false; for (const n of all) if (!live.has(n) && (n.kind === 'ff' ? trig.some(t => t.n === n && moving.has(t.root)) : [...n.reads.keys()].some(q => moving.has(q)))) { live.add(n); more = true; for (const q of n.writes.keys()) moving.add(q); } }
  for (const l of groups) if (l.loop && l.some(n => live.has(n))) for (const n of l) live.add(n);
  const points = []; for (const t of trig) { t.p = points.find(p => p.root === t.root && p.lo === t.lo); if (!t.p) points.push(t.p = { k: g.id, root: t.root, lo: t.lo, main: t.root === clk && !!clk }); }
  for (const l of groups) if (l.loop && truly(d, l)) { const names = [...new Set(l.flatMap(n => [...n.writes.keys()].filter(q => l.some(o => o.reads.has(q)))))].map(q => q.name); d.warn(l[0].src, `${names.join(', ')} ${names.length > 1 ? 'depend on each other' : 'depends on itself'} with no clock between. On a real chip this may act as a latch or never settle.`); }

  // needed at every clock: what feeds a register, an edge, a hook, a latch or a loop
  const want = new Map(), ask = (q, m) => want.set(q, (want.get(q) ?? 0n) | m), need = new Set();
  for (const n of r.ff) if (live.has(n)) for (const [q, m] of n.reads) ask(q, m); for (const p of points) ask(p.root, 1n << BigInt(p.lo)); for (const h of hooked) for (const q of [h.root, ...h.roots]) if (q) ask(q, V.ones(q.w));
  for (let more = true; more;) { more = false; for (const n of r.comb) if (live.has(n) && !need.has(n) && (n.latch || groups.some(l => l.loop && l.includes(n)) || [...n.writes].some(([q, m]) => m & (want.get(q) ?? 0n)))) { need.add(n); more = true; for (const [q, m] of n.reads) ask(q, m); } }

  for (const n of [...all, ...r.init]) g.node(n);
  const writers = r.ff.filter(n => [...n.how].some(([q, h]) => q.dims.length && h === '=')); if (writers.length > 1) for (const n of writers) for (const [q, h] of n.how) if (q.dims.length && h === '=' && writers.some(o => o !== n && o.reads.has(q))) fail(n.src, `Memory ${q.name} is written with = in a clocked block and read in another one. Write it with <=.`);
  const ffs = [...r.ff.filter(n => !writers.includes(n)), ...writers];

  // a long piece of logic is worked out again only when something it reads has changed
  const guards = [], guard = (n) => { if (n.guard === undefined) { const from = [...n.reads.keys()].filter(q => moving.has(q)); n.guard = n.latch || from.length > 8 || from.some(q => q.dims.length) || !(n.code.length > 160 || /BigInt|for \(|\bf\d+\(/.test(n.code)) ? null : from.map(q => ({ u: `u${g.id}`, v: `v${q.id}` })); if (n.guard) guards.push(...n.guard); } return n.guard; };
  const settle = (pick, lazy) => groups.map(l => l.filter(pick)).filter(l => l.length).map(l => {
    const code = l.map(n => { const u = lazy && guard(n); return u ? `if (${u.map(x => `${x.u} !== ${x.v}`).join(' || ')}) { ${u.map(x => `${x.u} = ${x.v};`).join(' ')} ${n.code} }` : n.code; }).join('\n'), full = groups.find(o => o.includes(l[0])); if (!full.loop) return code; const back = [...new Set(l.flatMap(n => [...n.writes.keys()]))].filter(q => !q.dims.length && l.some(n => n.reads.has(q)));
    return `for (let i = 0; ; i++) { ${back.map(q => `const o${q.id} = v${q.id};`).join(' ')}\n${code}\nif (${back.map(q => `o${q.id} === v${q.id}`).join(' && ') || 'true'}) break; if (i > 2000) loops(${groups.indexOf(full)}); }`;
  }).join('\n');
  const commit = (list, only) => { const next = [...new Set(list.flatMap(n => [...n.next].filter(q => only(n, q))))], c = next.map(q => `v${q.id} = n${q.id};`), nb = only(null, null) ? list : []; for (const n of nb) for (const s of n.slots) c.push(`if (a${s.k} >= 0) { ${s.part ? (isBig(s.root.w) ? `mput(m${s.root.id}, a${s.k}, (m${s.root.id}[a${s.k}] ?? 0n) & ~k${s.k} | d${s.k})` : `m${s.root.id}[a${s.k}] = m${s.root.id}[a${s.k}] & ~k${s.k} | d${s.k}`) : isBig(s.root.w) ? `mput(m${s.root.id}, a${s.k}, d${s.k})` : `m${s.root.id}[a${s.k}] = d${s.k}`}; a${s.k} = -1; }`); for (const q of new Set(nb.flatMap(n => [...n.how.keys()].filter(q => q.queue)))) c.push(`if (q${q.id}.length) { for (let i = 0; i < q${q.id}.length; i += 3) mput(m${q.id}, q${q.id}[i], (m${q.id}[q${q.id}[i]] ?? ${isBig(q.w) ? '0n' : 0}) & ~q${q.id}[i + 2] | q${q.id}[i + 1]); q${q.id}.length = 0; }`); return c.join('\n'); };
  const now = (p) => { const q = p.root; return isBig(q.w) ? `Number(v${q.id} >> ${p.lo}n & 1n)` : p.lo ? `(v${q.id} >>> ${p.lo} & 1)` : q.w === 1 ? `v${q.id}` : `(v${q.id} & 1)`; };
  const field = (h, k) => { const q = h.roots[k], p = d.top.ports.find(p => p.name === h.args[k]), at = h.bits.slice(0, k).reduce((a, b) => a + b, 0); if (!q || isBig(q.w)) return ''; return p.msb >= p.lsb ? `(v${q.id} << ${p.lsb} & ${2 ** h.bits[k] - 1}) << ${at}` : Array.from({ length: Math.min(q.w, h.bits[k] - p.msb) }, (_, n) => `(v${q.id} >>> ${q.w - 1 - n} & 1) << ${at + p.msb + n}`).join(' | '); };
  const tap = () => hooked.map((h, i) => (h.into ? `if (v${h.root.id} & 1) { if (!h${i}) { tap${i}[h${101 + 2 * i}] = h${100 + 2 * i}; h${101 + 2 * i} = h${101 + 2 * i} + 1; } h${i} = 1; } else { h${100 + 2 * i} = ${h.args.map((_, k) => field(h, k)).filter(Boolean).join(' | ') || 0}; h${i} = 0; }` : '')).join('\n');
  const hook = () => hooked.map((h, i) => { if (h.into) return ''; const q = h.root; return `if (v${q.id} !== h${i}) { h${i} = v${q.id}; hooks[${i}](t, v${[q, ...h.roots].map(x => (x ? x.id : null)).map(x => x ?? '').join(', v').replace(/v(?=,|$)/g, '0')}); }`; }).join('\n');
  /** One moment: main is 'pos', 'neg' or null when only pins moved. */
  const moment = (main, pick, nodes) => {
    const acts = (t) => (t.p.main ? t.edge === main : main === null || moving.has(t.root)), list = nodes.filter(n => trig.some(t => t.n === n && acts(t))), derived = [...new Set(trig.filter(t => list.includes(t.n) && !t.p.main && acts(t)).map(t => t.p))];
    if (!list.length) return ''; const early = list.some(n => [...n.next].some(q => n.how.get(q) === '=')) && derived.length, S = settle(pick, main !== null);
    if (!derived.length) return `{ ${[...new Set(list.flatMap(n => [...n.next]))].map(q => `let n${q.id} = v${q.id};`).join(' ')}\n${list.map(n => n.code).join('\n')}\n${commit(list, () => true)} }\n${S}`;
    const when = (n) => trig.filter(t => t.n === n && (t.p.main ? t.edge === main : derived.includes(t.p))).map(t => (t.p.main ? 'e' : `${t.edge === 'pos' ? 'r' : 'f'}${t.p.k}`)).join(' | ');
    return `{ ${[...new Set(list.flatMap(n => [...n.next]))].map(q => `let n${q.id} = v${q.id};`).join(' ')} let e = ${main ? 1 : 0}, w = 0; for (let i = 0; ; i++) { if (i > 20000) waves();
${derived.map(p => `const c${p.k} = ${now(p)}, r${p.k} = c${p.k} & ~p${p.k}, f${p.k} = p${p.k} & ~c${p.k}; p${p.k} = c${p.k};`).join('\n')}
if (e | ${derived.map(p => `r${p.k} | f${p.k}`).join(' | ')}) { ${list.map(n => `if (${when(n)}) ${n.code}`).join('\n')}\ne = 0; w = 1; ${early ? `${commit(list, (n, q) => !!n && n.how.get(q) === '=')}\n${S}\ncontinue;` : ''} } else if (!w) break;
w = 0;\n${commit(list, () => true)}\n${S} } }`;
  };
  const live_ = (n) => need.has(n), level = clk && (all.some(n => live.has(n) && n.reads.has(clk)) || hooked.some(h => h.into && h.root === clk)), nodes = ffs.filter(n => live.has(n)), half = (v, e) => `${level ? `v${clk.id} = ${v};\n${settle(live_, true)}\n${tap()}\n` : ''}${moment(e, live_, nodes)}`, twice = level || nodes.some(n => trig.some(t => t.n === n && t.p.main && t.edge === 'neg'));
  const late = (n) => live.has(n) && !need.has(n), step = clk ? `${half(1, 'pos')}\n${twice ? tap() : ''}\n${half(0, 'neg')}\n${tap()}` : '', poke = `${settle(() => true)}\n${moment(null, () => true, ffs)}\n${hook()}`, start = `${r.init.map(n => n.code).join('\n')}\n${commit(r.init, () => true)}\n${settle(() => true)}\n${points.map(p => `p${p.k} = ${now(p)};`).join(' ')}`;

  // every function works on local copies of the state, which is what makes the loop fast
  const small = [], bigs = [], slot = new Map(), place = (name, w) => { if (!slot.has(name)) { const l = isBig(w) ? bigs : small; slot.set(name, `${isBig(w) ? 'B' : 'S'}[${l.length}]`); l.push(name); } return slot.get(name); }, width = new Map(d.signals.map(s => [`v${s.id}`, s.w]));
  const wrap = (code) => { const names = [...new Set(code.match(/\b[vph]\d+\b/g) ?? [])], set = new Set([...code.matchAll(/\b([vph]\d+) = /g)].map(m => m[1])), slots = [...r.ff].flatMap(n => n.slots).filter(s => new RegExp(`\\ba${s.k} = `).test(code)); return `${names.map(n => `let ${n} = ${place(n, width.get(n) ?? 1)};`).join(' ')} ${slots.map(s => `let a${s.k} = -1, d${s.k} = ${isBig(s.root.w) ? '0n' : 0}, k${s.k} = ${isBig(s.root.w) ? '0n' : 0};`).join(' ')}\nBODY\n${[...set].map(n => `${place(n, width.get(n) ?? 1)} = ${n};`).join(' ')}`.replace('BODY', () => code); };
  const init = r.init.length ? wrap(`${[...new Set(r.init.flatMap(n => [...n.next]))].map(q => `let n${q.id} = v${q.id};`).join(' ')}\n${start}`) : wrap(start), pokes = wrap(poke), run = step.trim() || hooked.length ? wrap(`${guards.map(x => `let ${x.u} = ${x.v};`).join(' ')} for (; n > 0; n--) { t++;\n${step}\n${hook()} }\n${settle(late)}`) : 't += n;';
  for (const p of pins.values()) if (!p.dims.length) place(`v${p.id}`, p.w); const mems = d.signals.filter(s => s.dims.length && !s.root && !s.local);
  const source = `'use strict'; const { ${Object.keys(HELP).join(', ')} } = H${hooked.map((h, i) => (h.into ? `, tap${i} = hooks[${i}]` : '')).join('')}; const S = new Int32Array(${small.length}), B = new Array(${bigs.length}).fill(0n);
${mems.map(m => `const m${m.id} = ${store(m)}${m.queue ? `, q${m.id} = []` : ''};`).join('\n')}\n${[...g.funcs.values()].map(f => f.code).join('\n')}
return { S, B, init(t) { ${init} }, poke(t) { ${pokes} }, run(n, t) { ${run} } };`;

  const text = (i) => { const f = g.files[i], name = Object.keys(files).find(n => n === f.file || n === f.file.split(/[\\/]/).pop()); if (!name) fail(f.at, `The file ${f.file} is not in this project. Add it as a tab.`); return files[name].replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ' ').split(/\s+/).filter(Boolean); };
  const words = g.files.map((_, i) => text(i)), readmem = (i, m) => { const f = g.files[i]; let at = (f.from ?? f.lo) - f.lo; for (const w of words[i]) { if (w[0] === '@') { at = parseInt(w.slice(1), 16) - f.lo; continue; } const s = w.replace(/_/g, ''), ok = f.hex ? /^[\da-fxz]+$/i : /^[01xz]+$/i; if (!ok.test(s)) fail(f.at, `${f.file} has "${w}", which is not ${f.hex ? 'a hex' : 'a binary'} number.`); const v = BigInt.asUintN(f.w, BigInt((f.hex ? '0x' : '0b') + s.replace(/[xz]/gi, '0'))); if (at < 0 || at >= m.length || (f.to !== undefined && at > f.to - f.lo)) return; m[at++] = isBig(f.w) ? v : Number(v) | 0; } };
  const core = new Function('H', 'hooks', 'loops', 'waves', 'readmem', source)(HELP, hooked.map(h => h.into ?? h.call), (i) => fail(groups[i][0].src, 'This loop without a clock never settles, so the board stopped. Put a register in it.'), () => fail(r.ff[0].src, 'The clocks in this design trigger each other without end, so the board stopped.'), readmem);
  const cell = (name) => { const p = pins.get(name), s = p && slot.get(`v${p.id}`); return s ? [s[0], +s.slice(2, -1), p] : null; }, chip = {
    notes, source, clocks: 0, ports: d.top.ports.map(p => ({ name: p.name, dir: p.port, w: p.w, msb: p.msb, lsb: p.lsb, file: p.file, line: p.line })),
    /** The pattern on a port as a number, or a BigInt above 32 bits. */
    read(name) { const c = cell(name); if (!c) return 0; const v = core[c[0]][c[1]]; return c[0] === 'S' ? v >>> 0 : v; },
    /** Moves input pins and lets the logic follow. */
    poke(values) { for (const [name, v] of Object.entries(values)) { const c = cell(name); if (!c || d.top.ports.find(p => p.name === name).port === 'output') continue; core[c[0]][c[1]] = c[0] === 'S' ? Number(BigInt.asIntN(32, BigInt(v) & V.ones(c[2].w))) : BigInt.asUintN(c[2].w, BigInt(v)); } if (!chip.on) { chip.on = true; core.init(0); } core.poke(chip.clocks); },
    run(n) { core.run(n, chip.clocks); chip.clocks += n; },
    samples() { const i = hooked.findIndex(h => h.into), at = i < 0 ? null : +slot.get(`h${101 + 2 * i}`)?.slice(2, -1), n = at === null || Number.isNaN(at) ? 0 : core.S[at]; if (n) core.S[at] = 0; return n; },
  }; return chip;
}
