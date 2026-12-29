// Runs a testbench: all four logic values, delays and events, in the order the Verilog standard sets.
// Time is a whole number of ticks. One tick is the finest `timescale precision in the design, 10 to the power of prec seconds.
import { VerilogError } from './lex.js';
import { Design } from './design.js';
import * as V from './value.js';

const fail = (at, text) => { throw new VerilogError(at, text); };
const BUSY = 4e6, LINES = 10000, CHANGES = 2e6, AFTER = 1000, END = Symbol('end of this process'), PLAIN = new Set(['id', 'bit', 'part', 'dot']);
const COMPARE = new Set(['==', '!=', '===', '!==', '<', '<=', '>', '>=']), CLOCKWORK = new Set(['$time', '$stime', '$realtime']);
const fit = (v, w, s) => (v.w === w && v.s === s ? v : V.resize(v, w, s)), same = (x, y) => x === y || (x.a === y.a && x.b === y.b && typeof x === 'object');
const float = (v) => Number(V.num({ a: v.a & ~v.b, b: 0n, w: v.w, s: v.s })), whole = (x, w, s) => V.val(V.nearest(x), w, s);
const blank = (w, z) => ({ a: z ? 0n : V.ones(w), b: V.ones(w), w, s: false });
const known = (v) => ({ a: v.a & ~v.b, b: 0n, w: v.w, s: v.s });
/** `timescale 10ns is 10 to the power of -8. */
const power = (t) => { const [, n, u] = /^(\d+)(\w+)$/.exec(t); return n.length - 1 + { s: 0, ms: -3, us: -6, ns: -9, ps: -12, fs: -15 }[u]; };
const rises = (o, n) => { const p = (o.a & 1n) | (o.b & 1n) << 1n, q = (n.a & 1n) | (n.b & 1n) << 1n; return p !== q && (p === 0n || q === 1n) && p !== 1n; };
const falls = (o, n) => { const p = (o.a & 1n) | (o.b & 1n) << 1n, q = (n.a & 1n) | (n.b & 1n) << 1n; return p !== q && (p === 1n || q === 0n) && p !== 0n; };
const turned = (edge, o, n) => (edge === 'pos' ? rises(o, n) : falls(o, n));

/** One running block. run(this, k) goes on from where it stopped; k is the named block to leave, when another block disabled it. */
class Process {
  constructor(sim, at, run, up = null) { this.sim = sim; this.at = at; this.run = run; this.up = up; this.n = 0; this.ready = false; this.done = false; this.wait = null; this.stop = null; this.kids = []; this.go = () => this.step(); }
  wake() { if (!this.ready && !this.done) { this.ready = true; this.sim.active.push(this.go); } }
  step() { if (!this.ready || this.done) return; this.ready = false; const k = this.stop; this.stop = this.wait = null; this.sim.tick(this.at); this.sim.p = this; this.run(this, k); }
  finish() { this.done = true; this.after?.(); }
  still() { this.n++; if (this.wait) this.wait.armed = false; this.wait = null; }
  leave(k) { if (this.done) return; this.still(); this.stop = k; this.wake(); }
  kill() { this.done = true; this.still(); this.kids.forEach(c => c.kill()); }
  within(p) { for (let q = this; q; q = q.up) if (q === p) return true; return false; }
}
/** What an @ waits for. A term is { root, edge } for a whole signal, or { f, edge, roots } for an expression. */
class Wait {
  constructor(terms) { this.terms = terms; this.armed = false; this.p = null; for (const t of terms) for (const r of t.roots) if (!r.on.includes(this)) r.on.push(this); }
  arm(p) { this.armed = true; this.p = p; p.wait = this; for (const t of this.terms) if (t.f) t.v = t.f(); }
  hit(r, old) {
    if (!this.armed) return; for (const t of this.terms) {
      if (t.root) { if (t.root !== r || (t.edge && !turned(t.edge, old, r.v))) continue; } else { if (!t.roots.has(r)) continue; const o = t.v, n = t.v = t.f(); if (same(o, n) || (t.edge && !turned(t.edge, o, n))) continue; }
      this.fire(); return;
    }
  }
  fire() { this.armed = false; this.p.wait = null; this.p.wake(); }
}

/** The modules that can run on their own: no ports, and nothing places them. */
export function benches(modules) {
  const used = new Set(), walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.k === 'inst') used.add(x.mod); for (const k of ['items', 'body', 'a', 'b']) if (x[k]) walk(x[k]); } };
  for (const m of modules.values()) walk(m.items); return [...modules.values()].filter(m => !m.ports.length && !used.has(m.name)).map(m => m.name);
}

export class Sim {
  /** Builds testbench top. Throws VerilogError for a mistake in the code; notes holds the warnings. */
  constructor(parsed, top, files = {}) {
    this.notes = []; this.files = files; const solo = new Set();
    for (;;) { this.notes.length = 0; try { this.d = new Design(parsed, top, this.notes, solo); break; } catch (e) { if (!e.again) throw e; solo.add(e.again); } }
    const { d } = this; this.top = top; this.scales = new Map(); for (const m of d.used) { const [u, p] = (m.scale ?? ['1ns', '1ns']).map(power); if (p > u) fail(m, 'The second value of `timescale cannot be larger than the first.'); this.scales.set(m, [u, p]); }
    this.prec = Math.min(...[...this.scales.values()].map(s => s[1])); this.clock = { unit: this.prec, n: 0, tail: '', w: 20 };
    Object.assign(this, { now: 0, active: [], i: 0, zero: [], nba: [], slots: new Map(), times: [], dirty: [], late: [], out: [], lines: 0, changes: 0, work: 0, steps: 0, left: 0, quiet: null, extra: AFTER, ends: false, ending: null, halt: null, error: null, monitor: null, watching: true, seed: 0, useed: 0, inits: [], stars: [], first: [] });
    d.signals.forEach(s => this.ready(s)); d.made = (s) => this.ready(s); // blocks and tasks add theirs later
    this.links = d.assigns.map(t => this.link(t)); this.drivers();
    const procs = d.procs.filter(p => !p.init); for (const p of procs) this.scan(p.body, p.scope); this.inits = [...d.procs.filter(p => p.init).map(p => this.st(p.body, p.scope).f), ...this.inits];
    this.procs = procs.map(p => ({ start: this.process(p), order: /^always_(comb|latch)$/.test(p.word) ? 2 : p.kind === 'always' && p.body.k === 'event' ? 0 : 1 })); this.begin();
  }
  /** Gives a signal its first value and its lists: on, who waits for it, and track, its changes. */
  ready(s) {
    if (s.root) return; const real = s.base === 'real', event = s.base === 'event'; s.on = []; s.dirty = false; s.track = s.dims.length || s.local || event ? null : { t: [], a: [], b: [] };
    s.blank = real ? 0 : s.two ? V.val(0n, s.w, s.s) : { ...blank(s.w, !s.isVar), s: s.s }; if (s.dims.length) s.mem = []; else s.v = event ? V.val(0n, 1) : s.blank;
  }
  unit(sc) { return 10 ** (this.scales.get(sc.mod)[0] - this.prec); }
  tick(at) { if (++this.work > BUSY) fail(at, `Time stands still at ${this.when(this.now)}: this ran again and again without a # or @ that lets time pass.`); }
  /** A time in ticks as text, such as 12.5 ns. */
  when(t) { return V.time(t, this.prec); }

  // ---- values
  /** A function that works out e at width W and sign S. */
  value(e, sc, W, S) {
    const { d } = this, z = d.size(e, sc); if (z.real) { const f = this.real(e, sc); return () => whole(f(), W, S); }
    const c = d.tryAt(e, sc, W, S); if (c) return () => c; const go = (x) => this.value(x, sc, W, S), self = (x) => this.self(x, sc), yes = V.val(1n, W), no = V.val(0n, W), dunno = V.resize(V.allX(1), W, false), flag = (t) => (t === null ? dunno : t ? yes : no);
    switch (e.k) {
      case 'id': case 'bit': case 'part': case 'dot': return this.load(e, sc, W, S);
      case 'un': {
        if (e.op === '+') return go(e.a); if (e.op === '~') { const a = go(e.a); return () => V.invert(a()); } if (e.op === '-') { const a = go(e.a), zero = V.val(0n, W, S); return () => V.binary('-', zero, a(), W, S); }
        if (e.op === '!') { const a = this.cond(e.a, sc); return () => { const t = a(); return flag(t === null ? null : !t); }; } if (d.size(e.a, sc).real) fail(e, `${e.op} does not work on real numbers.`); const a = self(e.a); return () => fit(V.reduce(e.op, a()), W, false);
      }
      case 'bin': {
        const { op } = e, p = d.size(e.a, sc), q = d.size(e.b, sc);
        if (op === '&&' || op === '||') { const a = this.cond(e.a, sc), b = this.cond(e.b, sc); return op === '&&' ? () => { const x = a(); if (x === false) return no; const y = b(); return flag(y === false ? false : x && y ? true : null); } : () => { const x = a(); if (x) return yes; const y = b(); return flag(y ? true : x === false && y === false ? false : null); }; }
        if (COMPARE.has(op)) {
          if (p.real || q.real) { const a = this.real(e.a, sc), b = this.real(e.b, sc), f = { '==': (x, y) => x === y, '===': (x, y) => x === y, '!=': (x, y) => x !== y, '!==': (x, y) => x !== y, '<': (x, y) => x < y, '<=': (x, y) => x <= y, '>': (x, y) => x > y, '>=': (x, y) => x >= y }[op]; return () => flag(f(a(), b())); }
          const w = Math.max(p.w, q.w), s = p.s && q.s, a = this.value(e.a, sc, w, s), b = this.value(e.b, sc, w, s); return () => fit(V.compare(op, a(), b(), s), W, false);
        }
        const a = go(e.a); if (['<<', '>>', '<<<', '>>>'].includes(op)) { const n = self(e.b); return () => V.shift(op, a(), n()); } if (op === '**') { const n = self(e.b); return () => V.power(a(), n(), W, S); }
        const b = go(e.b); return () => V.binary(op, a(), b(), W, S);
      }
      case 'tern': { const c = this.cond(e.c, sc), a = go(e.a), b = go(e.b); return () => { const t = c(); return t === null ? V.merge(a(), b()) : t ? a() : b(); }; }
      case 'cat': { const l = e.items.map(self); return () => fit(V.join(l.map(f => f())), W, false); }
      case 'rep': { const l = e.items.map(self), n = d.int(e.n, sc, 'The number of repetitions'); return () => fit(V.join(Array(n).fill(V.join(l.map(f => f())))), W, false); }
      case 'cast': { const p = d.size(e.a, sc), a = this.value(e.a, sc, Math.max(p.w, z.w), p.s); return () => fit(fit(a(), z.w, z.s), W, S && z.s); }
      case 'call': { const f = this.call(e, sc); return () => fit(f(), W, S); }
      case 'sys': {
        const a = e.args; switch (e.name) {
          case '$signed': case '$unsigned': { const f = self(a[0]), s = e.name === '$signed'; return () => V.resize({ ...f(), s }, W, S && s); }
          case '$time': case '$stime': { const u = this.unit(sc); return () => V.resize(whole(this.now / u, z.w), W, false); }
          case '$random': case '$urandom': { const seed = a[0] && [self(a[0]), this.place(a[0], sc)]; return () => { let s = seed ? Number(BigInt.asIntN(32, seed[0]().a)) : e.name === '$random' ? this.seed : this.useed; const [next, v] = random(s); if (seed) seed[1]()(V.val(BigInt(next), 32, true)); else if (e.name === '$random') this.seed = next; else this.useed = next; return V.resize(V.val(BigInt(e.name === '$random' ? v : v + 2 ** 31), 32, e.name === '$random'), W, S); }; }
          case '$urandom_range': { const hi = self(a[0]), lo = a[1] ? self(a[1]) : () => V.val(0n); return () => { const p = float(hi()), q = float(lo()), least = Math.min(p, q), [next, v] = random(this.useed); this.useed = next; return V.resize(V.val(BigInt(least + Math.floor((v + 2 ** 31) / 2 ** 32 * (Math.abs(p - q) + 1)))), W, false); }; }
          case '$rtoi': { const f = this.real(a[0], sc); return () => V.val(BigInt(Math.trunc(f())), W, S); }
          case '$clog2': { const f = self(a[0]); return () => { const n = f().a; return V.val(BigInt(n > 1n ? (n - 1n).toString(2).length : 0), W, S); }; }
          case '$countones': { const f = self(a[0]); return () => { const v = f(); return V.val(BigInt((v.a & ~v.b).toString(2).replace(/0/g, '').length), W, S); }; }
        }
      }
    }
    fail(e, 'This expression is not supported in a testbench.');
  }
  self(e, sc) { const { w, s } = this.d.size(e, sc); return this.value(e, sc, w, !!s); }
  /** The value of e as a target of w bits gets it; a plain number for a real target. */
  into(e, sc, w, real) { if (real) return this.real(e, sc); const z = this.d.size(e, sc); if (z.real) { const f = this.real(e, sc); return () => whole(f(), w, true); } const f = this.value(e, sc, Math.max(w, z.w), !!z.s); return z.w > w ? () => V.resize(f(), w, z.s) : f; }
  cond(e, sc) { if (this.d.size(e, sc).real) { const f = this.real(e, sc); return () => f() !== 0; } const f = this.self(e, sc); return () => V.truth(f()); }
  /** e as a JavaScript number. */
  real(e, sc) {
    const { d } = this; if (!d.size(e, sc).real) { const f = this.self(e, sc); return () => float(f()); }
    switch (e.k) {
      case 'real': return () => e.v;
      case 'id': case 'bit': case 'part': case 'dot': { const r = d.ref(e, sc); if (r.v) return () => r.v.real; if (r.sel) fail(e, 'A real number has no bits to select.'); const root = d.root(r.sig); if (!root.dims.length) return () => root.v; const at = this.word(r, sc); return () => root.mem[at()] ?? 0; }
      case 'un': { const a = this.real(e.a, sc); return e.op === '-' ? () => -a() : a; }
      case 'bin': { const a = this.real(e.a, sc), b = this.real(e.b, sc), f = { '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '/': (x, y) => x / y, '**': (x, y) => x ** y }[e.op]; if (!f) fail(e, `${e.op} does not work on real numbers.`); return () => f(a(), b()); }
      case 'tern': { const c = this.cond(e.c, sc), a = this.real(e.a, sc), b = this.real(e.b, sc); return () => (c() ? a() : b()); }
      case 'call': return this.call(e, sc);
      case 'sys': if (e.name === '$realtime') { const u = this.unit(sc); return () => this.now / u; } return this.real(e.args[0], sc);
    }
    fail(e, 'This expression is not supported with real numbers.');
  }
  index(e, sc) { const f = this.self(e, sc); return () => { const n = V.num(f()); return n === null ? null : Number(n); }; }
  /** The place of a word in a memory, -1 when there is none. */
  word(r, sc) { const l = r.idx.map((e, k) => [this.index(e, sc), r.sig.dims[k]]); return () => { let i = 0; for (const [f, d] of l) { const n = f(); if (n === null || n < d.lo || n >= d.lo + d.n) return -1; i = i * d.n + n - d.lo; } return i; }; }
  lowest(sel, sc) { if (sel.lo !== undefined) return () => sel.lo; const f = this.index(sel.i, sc); return () => { const i = f(); return i === null ? null : sel.off + (sel.neg ? -i : i); }; }
  load(e, sc, W, S) {
    const { d } = this, r = d.ref(e, sc); let get, { sel } = r;
    if (r.expr) { get = this.self(r.expr, sc); sel = r; } else if (r.v) get = () => r.v; else { const root = d.root(r.sig); if (root.dims.length) { const at = this.word(r, sc), x = blank(root.w); get = () => { const i = at(); return i < 0 ? x : root.mem[i] ?? root.blank; }; } else get = () => root.v; }
    if (!sel) return () => fit(get(), W, S); const lo = this.lowest(sel, sc), x = blank(sel.w); return () => { const i = lo(); return fit(i === null ? x : V.slice(get(), i, sel.w), W, false); };
  }

  // ---- giving values
  /** What the left side stands for now: a function that gives a function which stores a value there. */
  place(e, sc, how = '=') {
    const { d } = this; if (e.k === 'cat') { const l = e.items.map(x => [this.place(x, sc, how), d.size(x, sc).w]); return () => { const to = l.map(p => p[0]()); return (v) => { let hi = v.w; to.forEach((f, k) => { hi -= l[k][1]; f(V.slice(v, hi, l[k][1])); }); }; }; }
    const r = d.settable(e, sc, how), root = d.root(r.sig); if (root.from) fail(e, `${r.sig.name} already gets its value in line ${root.from[0].t.line}. An assign and a block cannot drive the same signal.`);
    if (!root.dims.length && !r.sel) { const f = (v) => this.write(root, v); return () => f; } if (root.base === 'real' && r.sel) fail(e, 'A real number has no bits to select.');
    const word = root.dims.length ? this.word(r, sc) : () => -1, lo = r.sel ? this.lowest(r.sel, sc) : () => 0, nowhere = () => {}; return () => { const i = word(), l = lo(); return (root.dims.length && i < 0) || l === null ? nowhere : (v) => this.part(root, i, l, v); };
  }
  touch(r, old) { if (!r.dirty) { r.dirty = true; this.dirty.push(r); } const l = r.on; for (let i = 0; i < l.length; i++) l[i].hit(r, old); }
  write(r, v) { const o = r.v; if (r.two && v.b) v = known(v); if (same(o, v)) return; r.v = typeof v === 'number' || (v.s === r.s && v.w === r.w) ? v : { a: v.a, b: v.b, w: r.w, s: r.s }; this.touch(r, o); }
  /** Bits lo and up of a signal, or of word i of a memory. Bits outside it are lost. */
  part(r, i, lo, v) {
    const o = i < 0 ? r.v : r.mem[i] ?? r.blank; if (r.two && v.b) v = known(v); let n = v; if (typeof v !== 'number') { const W = r.w; if (lo >= W || lo + v.w <= 0) return; const L = BigInt(Math.abs(lo)), sh = (x) => (lo < 0 ? x >> L : x << L), m = sh(V.ones(v.w)) & V.ones(W); n = { a: (o.a & ~m) | (sh(v.a) & m), b: (o.b & ~m) | (sh(v.b) & m), w: W, s: r.s }; }
    if (same(o, n)) return; if (i < 0) r.v = n; else r.mem[i] = n; this.touch(r, o);
  }

  // ---- what a block reads
  reads(x, sc, out, deep) {
    if (!x) return out; if (Array.isArray(x)) { x.forEach(y => this.reads(y, sc, out, deep)); return out; } const { d } = this, go = (...l) => { for (const y of l) this.reads(y, sc, out, deep); return out; };
    if (PLAIN.has(x.k)) { const r = d.ref(x, sc); go(r.expr, r.i, r.sel?.i, r.idx); if (r.sig) out.add(d.root(r.sig)); return out; }
    switch (x.k) {
      case 'cat': return go(x.items); case 'rep': return go(x.items); case 'sys': return x.name === '$bits' || x.name.startsWith('$dump') ? out : go(x.args);
      case 'call': { go(x.args); const it = d.find(sc, x.name, true); if (deep && it?.f && !it.walked) { it.walked = true; const inner = d.body(it), own = this.reads(it.f.body, inner, new Set(), true); it.walked = false; for (const r of own) if (!r.local) out.add(r); } return out; }
      case 'block': { const inner = d.block(sc, x); this.reads(x.body, inner, out, deep); return out; }
      case 'asg': { const left = (l) => { if (l.k === 'cat') { l.items.forEach(left); return; } const r = d.ref(l, sc); go(r.sel?.i, r.idx); }; left(x.lhs); return go(x.rhs); }
      case 'case': for (const i of x.items) go(i.labels, i.body); return go(x.e);
      case 'event': return x.ev === '*' ? go(x.body) : go(x.ev.map(t => t.e), x.body);
    }
    return go(x.c, x.a, x.b, x.init, x.cond, x.step, x.n, x.body);
  }
  /** What @ in front of body waits for. */
  terms(ev, body, sc, deep) {
    if (ev === '*') return [...this.reads(body, sc, new Set(), deep)].map(root => ({ root, edge: null, roots: [root] }));
    return ev.map(({ e, edge }) => { const root = PLAIN.has(e.k) && this.d.whole(e, sc); if (root) { const r = this.d.root(root); return { root: r, edge, roots: [r] }; } return { f: this.d.size(e, sc).real ? this.real(e, sc) : this.self(e, sc), edge, roots: this.reads(e, sc, new Set(), true) }; });
  }
  /** Gives a function that makes the current process wait. A second process at the same place gets its own Wait. */
  waits(terms) { const l = []; return () => { let w = l.find(x => !x.armed); if (!w) l.push(w = new Wait(terms.map(t => ({ ...t })))); w.arm(this.p); return w; }; }
  delay(e, sc) { const u = this.unit(sc), p = 10 ** (this.scales.get(sc.mod)[1] - this.prec), real = this.d.size(e, sc).real, f = real ? this.real(e, sc) : this.self(e, sc); return () => { const v = f(), n = real ? v : v.b ? 0 : Number(v.a); return Math.max(0, Math.round(n * u / p)) * p; }; }
  sleep(n) { const { p } = this, k = ++p.n, f = () => { if (p.n === k && !p.done) { p.ready = true; p.go(); } }; if (n) this.later(this.now + n, f); else this.zero.push(f); }
  later(t, f, nba) { let s = this.slots.get(t); if (!s) { this.slots.set(t, s = { active: [], nba: [] }); const l = this.times; let i = l.length; while (i && l[i - 1] < t) i--; l.splice(i, 0, t); } (nba ? s.nba : s.active).push(f); }

  // ---- assigns and gates
  link(t) {
    const { d } = this, bits = [], add = (l) => {
      if (l.k === 'cat') { l.items.forEach(add); return; } const r = d.settable(l, t.ls, 'assign', t.input), root = d.root(r.sig); if (r.sel && r.sel.lo === undefined) fail(l, 'An assign can only drive a fixed bit. Use an always block to pick one while it runs.');
      let i = -1; if (root.dims.length) { i = 0; r.idx.forEach((e, k) => { const m = r.sig.dims[k], n = d.int(e, t.ls, 'The word that an assign drives'); if (n < m.lo || n >= m.lo + m.n) fail(l, `${r.sig.name}[${n}] does not exist.`); i = i * m.n + n - m.lo; }); }
      const p = { t, root, i, lo: r.sel?.lo ?? 0, w: r.sel?.w ?? r.sig.w, v: null }; bits.push(p); (root.from ??= []).push(p);
    }; add(t.lhs);
    const w = bits.reduce((n, p) => n + p.w, 0), rhs = this.into(t.rhs, t.rs, w, bits[0].root.base === 'real'), times = t.delay && [t.delay, ...(t.delay.more ?? [])].map(e => this.delay(e, t.rs)); if (times?.length > 1 && w > 1) fail(t, 'Not supported: separate rise and fall times on a bus.');
    const k = d.known(t.rhs, t.rs); if (k > w && !t.input && !t.port && !d.size(t.rhs, t.rs).real) d.warn(t, `This value needs ${k} bits, but the left side has ${w}. The upper bits are lost.`);
    const node = { t, bits, queued: true, n: 0, late: !!times, hit: () => { if (!node.queued) { node.queued = true; this.active.push(node.go); } }, go: null }, out = (v) => { let hi = w; for (const p of bits) { hi -= p.w; this.drive(p, typeof v === 'number' || bits.length === 1 ? v : V.slice(v, hi, p.w)); } }; let last = V.allX(w), next = null;
    node.go = times ? () => {
      node.queued = false; const v = rhs(); if (next && same(next, v)) return; const n = ++node.n; next = null; if (same(last, v)) return; next = v; const [up, down = up, off = Math.min(up, down)] = times.map(f => f()), wait = v.w > 1 || typeof v === 'number' ? up : v.b ? (v.a ? Math.min(up, down, off) : off) : v.a ? up : down;
      const f = () => { if (node.n === n) { next = null; last = v; out(v); } }; if (wait) this.later(this.now + wait, f); else this.active.push(f);
    } : () => { node.queued = false; this.tick(t); out(rhs()); };
    for (const r of this.reads(t.rhs, t.rs, new Set(), true)) r.on.push(node); return node;
  }
  /** Finds the signals with one driver for all bits; the others get their value from all drivers together. */
  drivers() {
    for (const s of this.d.signals) {
      if (s.root) continue; const l = s.from ?? [], pull = /^tri[01]$/.exec(s.net); s.alone = l.length === 1 && l[0].w === s.w && !pull; if (!l.length && !pull) continue;
      if (s.isVar || s.dims.length) l.forEach((p, k) => { const o = l.slice(0, k).find(q => q.i === p.i && q.lo < p.lo + p.w && p.lo < q.lo + q.w); if (o) fail(p.t, `${s.name} already gets its value in line ${o.t.line}. Two assigns cannot drive it.`); });
      const node = new Map(this.links.flatMap(n => n.bits.map(p => [p, n.late]))); for (const p of l) p.v = spread(blank(p.w, !node.get(p)), p.lo, s.w); if (!s.dims.length) s.v = { ...this.settle(s), s: s.s };
    }
  }
  drive(p, v) { const r = p.root; if (p.i >= 0) this.part(r, p.i, p.lo, v); else if (r.alone) this.write(r, v); else { p.v = spread(v, p.lo, r.w); this.write(r, this.settle(r)); } }
  /** All drivers of a wire together: z gives way, two that disagree make x. */
  settle(r) {
    const m = V.ones(r.w), kind = r.net ?? 'wire'; let a = 0n, b = m; for (const { v } of r.from ?? []) {
      const p = a & ~b, q = v.a & ~v.b, o = ~a & ~b & m, u = ~v.a & ~v.b & m, z1 = b & ~a, z2 = v.b & ~v.a, both = m & ~z1 & ~z2; let one, nil;
      if (kind === 'wand' || kind === 'triand') { nil = o | u; one = p & q; } else if (kind === 'wor' || kind === 'trior') { one = p | q; nil = o & u; } else { one = p & q; nil = o & u; }
      const x = both & ~one & ~nil; [a, b] = [(z1 & v.a) | (z2 & a) | (both & (one | x)), (z1 & v.b) | (z2 & b) | (both & x)];
    }
    if (kind === 'tri0' || kind === 'tri1') { const z = b & ~a; b &= ~z; if (kind === 'tri1') a |= z; } return { a, b, w: r.w, s: r.s };
  }

  // ---- statements. st gives { g, f }: g says that f is a generator, because something inside waits. f returns the named block, or word, to leave.
  st(s, sc) {
    if (!s) return { g: false, f: () => {} }; const sim = this, { d } = this, now = (f) => ({ g: false, f }), slow = (f) => ({ g: true, f });
    switch (s.k) {
      case 'null': return now(() => {});
      case 'block': {
        const inner = d.block(sc, s), own = d.owner(inner)?.auto ? this.starts(inner) : [], l = [...own.map(now), ...s.body.map(x => this.st(x, inner))], name = s.name && ((x) => this.named(inner, x));
        const x = l.some(x => x.g) ? slow(function* () { for (const x of l) { const r = x.g ? yield* x.f() : x.f(); if (r) return r; } }) : l.length === 1 ? l[0] : now(() => { for (const x of l) { const r = x.f(); if (r) return r; } }); return name ? name(x) : x;
      }
      case 'asg': {
        const w = d.size(s.lhs, sc), to = this.place(s.lhs, sc, s.nb ? '<=' : '='), v = this.into(s.rhs, sc, w.w, w.real), t = s.delay && this.delay(s.delay, sc); if (s.delay?.more) fail(s, 'A # in a block takes one time.');
        const k = !w.real && !d.size(s.rhs, sc).real ? d.known(s.rhs, sc) : 0; if (k > w.w) d.warn(s, `This value needs ${k} bits, but ${s.lhs.k === 'cat' ? 'the left side' : d.ref(s.lhs, sc).sig.name} has ${w.w}. The upper bits are lost.`);
        if (s.nb) return now(() => { const x = v(), f = to(), n = t ? t() : 0; if (n) this.later(this.now + n, () => f(x), true); else this.nba.push(() => f(x)); });
        if (t) return slow(function* () { const x = v(); sim.p.at = s; sim.sleep(t()); const k = yield; if (k) return k; to()(x); }); return now(() => { const x = v(); to()(x); });
      }
      case 'if': { const c = this.cond(s.c, sc), a = this.st(s.a, sc), b = this.st(s.b, sc); return a.g || b.g ? slow(function* () { const x = c() ? a : b; return x.g ? yield* x.f() : x.f(); }) : now(() => (c() ? a : b).f()); }
      case 'case': { const pick = this.cases(s, sc); return pick.g ? slow(function* () { const x = pick(); return x.g ? yield* x.f() : x.f(); }) : now(() => pick().f()); }
      case 'for': case 'while': case 'repeat': {
        const b = this.st(s.body, sc), none = () => {}, start = s.k === 'for' ? this.st(s.init, sc).f : none, next = s.k === 'for' ? this.st(s.step, sc).f : none, c = s.k === 'for' ? this.cond(s.cond, sc) : s.c ? this.cond(s.c, sc) : () => true, count = s.k === 'repeat' && this.index(s.n, sc), endless = s.k === 'while' && !s.c;
        const more = count ? null : c, begin = () => { start(); if (endless) sim.loose(); return count ? count() ?? 0 : 0; };
        return b.g ? slow(function* () { let n = begin(); while (more ? more() : n-- > 0) { sim.tick(s); const r = yield* b.f(); if (r === 'break') return; if (r && r !== 'continue') return r; next(); } })
          : now(() => { let n = begin(); while (more ? more() : n-- > 0) { sim.tick(s); const r = b.f(); if (r === 'break') return; if (r && r !== 'continue') return r; next(); } });
      }
      case 'break': case 'continue': return now(() => s.k);
      case 'return': { const f = d.owner(sc); if (!f) fail(s, 'A return belongs in a function or task.'); if (!s.e) return now(() => 'return'); if (!f.ret) fail(s, 'A task gives no value back.'); const v = this.into(s.e, sc, f.ret.w, f.ret.base === 'real'); return now(() => { this.write(f.ret, v()); return 'return'; }); }
      case 'delay': { const t = this.delay(s.d, sc), b = this.st(s.body, sc); return slow(function* () { sim.p.at = s; sim.sleep(t()); const k = yield; if (k) return k; return b.g ? yield* b.f() : b.f(); }); }
      case 'event': { const b = this.st(s.body, sc), arm = this.waits(this.terms(s.ev, s.body, sc)); return slow(function* () { sim.p.at = s; arm(); const k = yield; if (k) return k; return b.g ? yield* b.f() : b.f(); }); }
      case 'wait': { const c = this.cond(s.c, sc), b = this.st(s.body, sc), arm = this.waits([...this.reads(s.c, sc, new Set(), true)].map(root => ({ root, edge: null, roots: [root] }))); return slow(function* () { while (!c()) { sim.p.at = s; arm(); const k = yield; if (k) return k; } return b.g ? yield* b.f() : b.f(); }); }
      case 'fork': {
        const l = s.body.map(x => this.st(x, sc)); return slow(function* () {
          const p = sim.p; let left = s.how === 'join' ? l.length : s.how === 'join_any' ? Math.min(1, l.length) : 0, held = false; const kids = l.map((x, i) => { const c = sim.spawn(x, s.body[i], p); c.after = () => { if (!--left && held) p.wake(); }; return c; });
          p.kids = [...p.kids.filter(c => !c.done), ...kids]; if (left < 1) return; held = true; p.at = s; const k = yield; held = false; if (k) { kids.forEach(c => c.kill()); return k; }
        });
      }
      case 'disable': { const it = d.find(sc, s.name), l = it?.k === 'scope' && it.scope.label ? it.scope : it?.k === 'task' ? d.body(it) : fail(s, `${s.name} is not a named block or task here.`); return now(() => { let mine = false; for (const q of l.inside ?? []) { mine ||= this.p.within(q); if (q !== this.p) q.leave(l); } return mine ? l : undefined; }); }
      case 'call': return this.task(s, sc);
      case 'sys': return this.sys(s, sc);
    }
    fail(s, 'This statement is not supported in a testbench.');
  }
  starts(inner) { return (inner.inits ?? []).map(t => { const v = this.into(t.e, inner, t.sig.w, t.sig.base === 'real'); return () => this.write(this.d.root(t.sig), v()); }); }
  /** A block that disable can end. inside holds the processes that are in it. */
  named(scope, x) {
    const sim = this, on = scope.inside ??= new Set(), out = (p, r) => { on.delete(p); return r === scope ? undefined : r; };
    return x.g ? { g: true, f: function* () { const { p } = sim; on.add(p); return out(p, yield* x.f()); } } : { g: false, f: () => { const { p } = sim; on.add(p); return out(p, x.f()); } };
  }
  cases(s, sc) {
    const z = this.d.caseSize(s, sc), v = this.value(s.e, sc, z.w, !!z.s), items = s.items.filter(i => i.labels).map(i => ({ l: i.labels.map(x => this.value(x, sc, z.w, !!z.s)), b: this.st(i.body, sc) })), other = this.st(s.items.find(i => !i.labels)?.body, sc);
    const hit = s.kind === 'case' ? (x, y) => x.a === y.a && x.b === y.b : (x, y) => { const free = s.kind === 'casez' ? (x.b & ~x.a) | (y.b & ~y.a) : x.b | y.b; return !(((x.a ^ y.a) | (x.b ^ y.b)) & ~free); };
    const pick = () => { const x = v(); for (const i of items) for (const f of i.l) if (hit(x, f())) return i.b; return other; }; pick.g = other.g || items.some(i => i.b.g); return pick;
  }
  /** Creates the named blocks, so that other blocks can reach into them. */
  scan(s, sc) { if (!s) return; if (Array.isArray(s)) { s.forEach(x => this.scan(x, sc)); return; } if (s.k === 'block') { sc = this.d.block(sc, s); if (!this.d.owner(sc)?.auto && sc.inits && !sc.scanned) { sc.scanned = true; this.inits.push(...this.starts(sc)); } } if (s.k === 'if') { this.scan([s.a, s.b], sc); return; } if (s.items) s.items.forEach(i => this.scan(i.body, sc)); else if (s.body) this.scan(s.body, sc); }

  // ---- tasks and functions
  /** The body of a task or function, made once for each copy of its module. */
  code(it) { if (it.code) return it.code; const inner = this.d.body(it), c = it.code = { g: this.lasts(it.f.body, inner), f: null }; this.scan(it.f.body, inner); const x = this.named(inner, this.st(it.f.body, inner)); if (x.g && it.f.k === 'func') fail(it.f, `Function ${it.f.name} cannot wait for time or events. Use a task.`); c.f = x.f; return c; }
  /** True when something in s waits. */
  lasts(s, sc) {
    if (!s) return false; if (Array.isArray(s)) return s.some(x => this.lasts(x, sc)); if (['delay', 'event', 'wait', 'fork'].includes(s.k) || (s.k === 'asg' && s.delay && !s.nb) || (s.k === 'sys' && s.name === '$stop')) return true;
    if (s.k === 'call') { const it = this.d.find(sc, s.name, true); if (it?.k !== 'task') return false; if (it.lasts === undefined) { it.lasts = false; it.lasts = this.lasts(it.f.body, sc); } return it.lasts; } return s.k !== 'asg' && (s.k === 'if' ? this.lasts([s.a, s.b], sc) : s.items ? s.items.some(i => this.lasts(i.body, sc)) : this.lasts(s.body, sc));
  }
  /** An automatic task or function has fresh variables in each call. Gives the function that brings the old ones back. */
  fresh(it, s) {
    if (!it.f.auto) return () => {}; if (it.user && !it.user.done && it.user !== this.p) fail(s, `Not supported: two blocks inside the automatic task ${it.f.name} at the same time.`);
    const l = it.vars ??= this.d.signals.filter(v => v.path.startsWith(it.inner.path)), old = l.map(v => (v.dims.length ? v.mem : v.v)), user = it.user; it.user = this.p; for (const v of l) if (v.dims.length) v.mem = []; else v.v = v.blank; return () => { it.user = user; l.forEach((v, k) => { if (v.dims.length) v.mem = old[k]; else v.v = old[k]; }); };
  }
  call(e, sc) {
    const it = this.d.callee(e, sc, 'func'), inner = this.d.body(it), code = this.code(it), args = inner.args.map((a, k) => [a, this.into(e.args[k], sc, a.w, a.base === 'real')]);
    return () => { this.tick(e); const v = args.map(([, f]) => f()), back = this.fresh(it, e); args.forEach(([a], k) => this.write(a, v[k])); code.f(); const r = inner.ret.v; back(); return r; };
  }
  task(s, sc) {
    const sim = this, it = this.d.callee(s, sc, 'task'), inner = this.d.body(it), code = this.code(it), ins = [], outs = []; it.f.args.forEach((a, k) => {
      const v = inner.args[k], e = s.args[k]; if (a.dir !== 'output') ins.push([v, this.into(e, sc, v.w, v.base === 'real')]);
      if (a.dir !== 'input') { const w = this.d.size(e, sc), to = this.place(e, sc), real = v.base === 'real'; outs.push([v, to, w.real ? (x) => (real ? x : float(x)) : (x) => (real ? whole(x, w.w, true) : V.resize(x, w.w, v.s))]); }
    });
    const enter = () => { const v = ins.map(([, f]) => f()), back = this.fresh(it, s); ins.forEach(([a], k) => this.write(a, v[k])); return back; }, exit = (r, back) => { const v = outs.map(([a]) => a.v); back(); if (r && r !== 'return') return r; outs.forEach(([, to, as], k) => to()(as(v[k]))); };
    return code.g ? { g: true, f: function* () { const back = enter(); return exit(yield* code.f(), back); } } : { g: false, f: () => { this.tick(s); const back = enter(); return exit(code.f(), back); } };
  }

  // ---- system tasks
  sys(s, sc) {
    const sim = this, { d } = this, now = (f) => ({ g: false, f }), show = /^\$(display|write|strobe|monitor)([bho]?)$/.exec(s.name);
    if (show) {
      const [, kind, base] = show, text = this.format(s.args, sc, base || 'd'), end = kind === 'write' ? '' : '\n', put = () => this.print(text() + end, s); if (kind === 'display' || kind === 'write') return now(put); if (kind === 'strobe') return now(() => { this.late.push(put); });
      const seen = s.args.filter(a => a && a.k !== 'str' && !(a.k === 'sys' && CLOCKWORK.has(a.name))).map(a => (d.size(a, sc).real ? this.real(a, sc) : this.self(a, sc))); return now(() => { this.monitor = { put, key: () => seen.map(f => { const v = f(); return typeof v === 'number' ? v : `${v.a}/${v.b}`; }).join(), last: null }; });
    }
    switch (s.name) {
      case '$finish': this.ends = true; return now(() => { this.ending ??= s; return END; });
      case '$stop': this.ends = true; return { g: true, f: function* () { sim.halt = 'stop'; sim.p.at = s; sim.sleep(0); return yield; } };
      case '$fatal': case '$error': case '$warning': case '$info': {
        const fatal = s.name === '$fatal', word = s.name.slice(1).toUpperCase(), a = fatal && s.args[0] && s.args[0].k !== 'str' ? s.args.slice(1) : s.args, text = this.format(a, sc, 'd'); if (fatal) this.ends = true;
        return now(() => { this.print(`${word}: ${s.file}, line ${s.line}, at ${this.when(this.now)}${a.length ? `: ${text()}` : ''}\n`, s); if (fatal) { this.ending ??= s; return END; } });
      }
      case '$dumpfile': case '$dumpvars': case '$dumpon': case '$dumpoff': case '$dumpall': case '$dumplimit': case '$dumpflush': return now(() => {});
      case '$monitoron': case '$monitoroff': return now(() => { this.watching = s.name === '$monitoron'; if (this.monitor) this.monitor.last = null; });
      case '$timeformat': { if (s.args.length !== 4) fail(s, '$timeformat takes four values, such as $timeformat(-9, 2, " ns", 10).'); const [u, n, , w] = s.args.map((a, k) => (k === 2 ? null : this.index(a, sc))), tail = this.format([s.args[2]], sc, 'd'); return now(() => { this.clock = { unit: u() ?? this.prec, n: Math.min(20, n() ?? 0), tail: tail(), w: w() ?? 0 }; }); }
      case '$readmemh': case '$readmemb': return this.readmem(s, sc);
      case '$random': case '$urandom': { const f = this.self({ ...s }, sc); return now(() => { f(); }); }
    }
    fail(s, `Not supported: ${s.name}.`);
  }
  readmem(s, sc) {
    const [name, e, from, to] = s.args, r = e && this.d.ref(e, sc), root = r?.sig && this.d.root(r.sig), hex = s.name.endsWith('h'); if (name?.k !== 'str' || root?.dims.length !== 1 || r.idx.length) fail(s, `Write ${s.name}("file.txt", memory).`);
    const words = memoryFile(this.files, name.v, s), [a, b] = [from, to].map(x => x && this.index(x, sc)), dim = root.dims[0];
    return { g: false, f: () => { let i = (a?.() ?? dim.lo) - dim.lo; const last = (b?.() ?? dim.lo + dim.n - 1) - dim.lo; for (const w of words) { if (w[0] === '@') { i = parseInt(w.slice(1), 16) - dim.lo; continue; } if (i < 0 || i > last || i >= dim.n) return; this.part(root, i++, 0, V.resize(entry(w, hex, s, name.v), root.w, false)); } } };
  }
  print(text, at) { this.out.push(text); for (const c of text) if (c === '\n') this.lines++; if (this.lines > LINES) fail(at, `The testbench printed more than ${LINES.toLocaleString('en-US')} lines, so it was stopped.`); }

  // ---- text
  /** What $display prints for these values. */
  format(args, sc, base) {
    const items = args.map(a => a && (a.k === 'str' ? { lit: a.v, w: 8 * a.v.length, get: () => V.text(a.v) } : { ...this.d.size(a, sc), clock: a.k === 'sys' && a.name === '$realtime', get: this.d.size(a, sc).real ? this.real(a, sc) : this.self(a, sc) })), out = []; let i = 0;
    while (i < items.length) {
      const a = items[i++]; if (!a) { out.push(() => ' '); continue; } if (a.lit === undefined) { out.push(() => plain(a, a.get(), base)); continue; }
      for (const piece of a.lit.split(/(%-?\d*(?:\.\d+)?[a-z%])/gi)) {
        const m = /^%(-?)(0?)(\d*)(?:\.(\d+))?([a-z%])$/i.exec(piece); if (!m) { if (piece) out.push(() => piece); continue; } const kind = m[5].toLowerCase(), o = { left: !!m[1], zero: !!m[2], w: m[3] ? +m[3] : null, p: m[4] === undefined ? 6 : Math.min(+m[4], 60), kind };
        if (kind === '%') { out.push(() => '%'); continue; } if (kind === 'm') { const path = (`${this.top}.${sc.path}`).replace(/\.$/, ''); out.push(() => path); continue; } if (!'dhxbocstefg'.includes(kind)) fail(args[i - 1], `Not supported: ${piece} in a text.`);
        const v = items[i++]; if (!v) { this.d.warn(args[0], `There is no value for ${piece} in this text.`); out.push(() => `<${piece}>`); continue; } const u = kind === 't' && this.unit(sc); out.push(() => (kind === 't' ? this.stamp(v.get(), u, o) : spec(v, v.get(), o)));
      }
    }
    return () => { let s = ''; for (const f of out) s += f(); return s; };
  }
  /** %t: a time in the units of this module, as $timeformat asks. */
  stamp(v, u, o) { const { unit, n, tail, w } = this.clock, x = typeof v === 'number' ? v : v.b ? null : float(v), s = x === null ? 'x' : (x * u * 10 ** (this.prec - unit)).toFixed(n) + tail; return pad(s, o.w ?? (o.zero ? 0 : w), o.left); }

  // ---- running
  spawn(x, at, up) {
    let it = null; const p = new Process(this, at, (p, k) => { if (!x.g) { x.f(); p.finish(); return; } it ??= x.f(); if (it.next(k).done) p.finish(); }, up); p.wake(); return p;
  }
  /** An initial block that starts a forever loop is a clock, not a test that must end. */
  loose() { const { p } = this; if (p.counted) { p.counted = false; this.left--; } }
  process(t) {
    const { body, scope } = t, sim = this; if (t.kind === 'initial') { const x = this.st(body, scope); return () => { const p = this.spawn(x, t); p.counted = true; this.left++; p.after = () => { if (p.counted) { p.counted = false; this.left--; } }; return p; }; }
    const comb = t.word === 'always_comb' || t.word === 'always_latch', ev = comb ? '*' : body.ev, inner = comb ? body : body.body, x = comb || body.k === 'event' ? this.st(inner, scope) : null;
    if (x && !x.g) { // one wait and one body: no generator needed
      const terms = this.terms(ev, inner, scope, comb); if (!terms.length) this.d.warn(t, 'This block reads no signal, so nothing ever starts it again.'); const w = new Wait(terms), star = { t, ran: comb }; if (ev === '*') this.stars.push(star); let go = comb;
      return () => { const p = new Process(this, t, (p) => { if (go) { star.ran = true; if (x.f() === END) { p.finish(); return; } } go = true; w.arm(p); }); p.wake(); return p; };
    }
    if (comb) fail(t, `${t.word} cannot wait for time or events inside.`); const y = this.st(body, scope); if (!y.g) fail(t, `This ${t.word} block has no # or @, so it would run for ever at time 0. Give it one, as in always #10 clk = ~clk or always @(posedge clk).`);
    return () => this.spawn({ g: true, f: function* () { for (;;) { sim.tick(t); if ((yield* y.f()) === END) return; } } }, t);
  }
  begin() {
    this.starting = () => {
      this.p = new Process(this, null, null); this.inits.forEach(f => f()); this.active = this.links.map(n => n.go); this.i = 0; while (this.i < this.active.length) this.active[this.i++](); this.active = []; this.i = 0;
      // blocks that begin with an @ listen before anything runs, and always_comb runs after the rest
      const at = (n) => this.procs.filter(p => p.order === n).map(p => p.start()); this.running = at(0); while (this.i < this.active.length) this.active[this.i++](); this.running.push(...at(1), ...at(2));
      // to them, a wire that an assign has set counts as changed at time 0
      const live = this.d.signals.filter(s => !s.root && !s.isVar && s.from && !s.dims.length && !same(s.v, blank(s.w, true)) && !same(s.v, blank(s.w))); const early = new Set(this.running.filter(p => p.wait)); this.active.push(() => { for (const r of live) for (const w of r.on) if (w instanceof Wait && w.armed && early.has(w.p) && w.terms.some(t => t.root === r && !t.edge)) w.fire(); });
    };
  }
  /** End of one moment: what $strobe and $monitor print, and what the waves show. */
  close() {
    const late = this.late; this.late = []; late.forEach(f => f()); const m = this.monitor; if (m && this.watching) { const k = m.key(); if (k !== m.last) { m.last = k; m.put(); } }
    for (const r of this.dirty) { r.dirty = false; if (r.track) this.note(r); } this.dirty = [];
  }
  note(r) { const { t, a, b } = r.track, { v } = r, n = t.length; let x = v, y = 0; if (typeof v !== 'number') { x = r.w > 32 ? v.a : Number(v.a); y = r.w > 32 ? v.b : Number(v.b); } if (n && a[n - 1] === x && b[n - 1] === y) return; t.push(this.now); a.push(x); b.push(y); this.changes++; }
  /**
   * Runs for about ms milliseconds. Gives 'more' when there is more to do, or why it ended: 'finish', 'stop' ($stop), 'idle' (nothing left to happen),
   * 'quiet' (only clocks are left and there is no $finish), 'full' (too many changes to keep), 'error'. After 'stop' and 'quiet' it can go on.
   */
  run(ms = Infinity) {
    const end = performance.now() + ms; let n = 0; if (this.state === 'quiet') { this.quiet = this.steps; this.extra *= 10; } this.halt = null;
    try {
      if (this.starting) { const f = this.starting; this.starting = null; f(); }
      for (;;) {
        while (this.i < this.active.length) { this.active[this.i++](); if (this.halt) return this.state = this.halt; if (!(++n & 255) && performance.now() > end) return this.state = 'more'; }
        this.active = []; this.i = 0; if (this.zero.length) { this.active = this.zero; this.zero = []; continue; } if (this.nba.length) { this.active = this.nba; this.nba = []; continue; }
        if (!this.steps) for (const s of this.d.signals) if (!s.root && s.track) this.note(s); this.close(); this.steps++; if (this.ending) return this.state = 'finish'; if (this.changes > CHANGES) return this.state = 'full';
        if (!this.times.length) return this.state = 'idle'; if (!this.ends && !this.left) { this.quiet ??= this.steps; if (this.steps - this.quiet >= this.extra) return this.state = 'quiet'; }
        this.now = this.times.pop(); const s = this.slots.get(this.now); this.slots.delete(this.now); this.active = s.active; this.nba = s.nba; this.work = 0;
      }
    } catch (e) {
      if (e instanceof RangeError) e = new VerilogError(this.p?.at, 'A task or function here calls itself too many times.'); if (!(e instanceof VerilogError)) throw e; this.error = e; this.close(); return this.state = 'error';
    }
  }
  /** Notes that only the finished run can give. */
  after() {
    const l = this.stars.filter(s => !s.ran).map(({ t }) => ({ kind: 'warn', file: t.file, line: t.line, text: 'This always @(*) never ran, because nothing it reads has changed. Values given in a declaration do not count as a change. Set them in an initial block.' }));
    if (['idle', 'quiet', 'full'].includes(this.state)) for (const p of this.running ?? []) if (p.counted && !p.done && p.at) l.push({ kind: 'warn', file: p.at.file, line: p.at.line, text: 'The testbench was still waiting here at the end.' }); return l;
  }
  /** The signals and their changes, for the waves. Several names can share one track. */
  waves() {
    const tracks = [], at = new Map(), signals = this.d.signals.filter(s => this.d.root(s).track && !s.dims.length).map(s => { const r = this.d.root(s); if (!at.has(r)) { at.set(r, tracks.length); const { t, a, b } = r.track, wide = r.w > 32 && r.base !== 'real'; tracks.push({ t: Float64Array.from(t), a: wide ? [...a] : Float64Array.from(a), b: wide ? [...b] : Float64Array.from(b) }); } return { path: s.path, name: s.name, w: s.w, s: s.s, msb: s.msb, lsb: s.lsb, real: s.base === 'real', port: s.port ?? null, isVar: !!s.isVar, base: s.base, track: at.get(r) }; });
    return { top: this.top, signals, tracks, now: this.now, prec: this.prec };
  }
}

const spread = (v, lo, w) => { const m = V.ones(v.w) << BigInt(lo), all = V.ones(w); return { a: (v.a << BigInt(lo)) & all, b: ((v.b << BigInt(lo)) | ~m) & all, w, s: false }; };

/** The words of a memory file, without its comments. */
export function memoryFile(files, name, at) { const text = files[name.split(/[\\/]/).pop()]; if (text === undefined) fail(at, `${name} is not open in this project. Add it as another file.`); return text.replace(/\/\/.*|\/\*[^]*?\*\//g, ' ').split(/\s+/).filter(Boolean); }
function entry(word, hex, at, file) { const s = word.replace(/_/g, '').toLowerCase(), n = hex ? 4n : 1n, all = (1n << n) - 1n; let a = 0n, b = 0n; if (!(hex ? /^[\da-fxz]+$/ : /^[01xz]+$/).test(s)) fail(at, `${file} has "${word}", which is not ${hex ? 'a hex' : 'a binary'} number.`); for (const c of s) { a <<= n; b <<= n; if (c === 'x') { a |= all; b |= all; } else if (c === 'z') b |= all; else a |= BigInt(parseInt(c, 16)); } return { a, b, w: Math.max(1, s.length * Number(n)), s: false }; }

/** The random numbers of the Verilog standard, so that a seed gives the same ones everywhere. Gives the next seed and a value from -2^31 to 2^31 - 1. */
function random(seed) {
  let s = seed || 259341593; s = (Math.imul(69069, s) + 1) | 0; const f = new Float32Array(new Uint32Array([(s >>> 9) | 0x3f800000]).buffer)[0]; let c = f + f * 0.00000011920928955078125; c = (2147483647 + 2147483648) * (c - 1) - 2147483648;
  c = (c + 2147483648) / 4294967295 * 4294967296 - 2147483648; return [s, Math.max(-2147483648, Math.min(2147483647, c >= 0 ? Math.trunc(c) : Math.trunc(c - 1)))];
}

// ---- how $display writes a value
const pad = (s, w, left, c = ' ') => (left ? s.padEnd(w) : s.padStart(w, c));
/** Room for the longest number of this width. */
const room = (w, s) => (w === 1 ? 1 : s ? (1n << BigInt(w - 1)).toString().length + 1 : V.ones(w).toString().length);
function letters(v) { let s = ''; for (let i = 0; i < v.w; i += 8) s = String.fromCharCode(Number((v.a & ~v.b) >> BigInt(i) & 255n)) + s; return s; }
const power10 = (s) => s.replace(/e([+-])(\d)$/, 'e$10$2');
function general(x, p, keep) { if (!Number.isFinite(x)) return String(x).toLowerCase().slice(0, x < 0 ? 4 : 3); p ||= 1; const e = x ? Number(x.toExponential(p - 1).split('e')[1]) : 0; let s = e < -4 || e >= p ? power10(x.toExponential(p - 1)) : x.toFixed(p - 1 - e); if (!keep) s = s.replace(/(\.\d*?)0+(?=e|$)/, '$1').replace(/\.(?=e|$)/, ''); return s; }
const BASES = { h: 4, x: 4, o: 3, b: 1 };
/** A value without a % of its own. */
function plain(a, v, base) { if (typeof v === 'number') return general(v, 6, !a.clock); return base === 'd' ? V.decimal(v).padStart(room(a.w, a.s)) : V.digits(v, BASES[base]); }
function spec(a, v, o) {
  const { kind, zero, left, p } = o, bare = zero && o.w === null, w = o.w ?? 0; if ('efg'.includes(kind)) { const x = typeof v === 'number' ? v : float(v); return pad(!Number.isFinite(x) ? general(x) : kind === 'e' ? power10(x.toExponential(p)) : kind === 'f' ? x.toFixed(p) : general(x, p), w, left, zero ? '0' : ' '); }
  if (typeof v === 'number') v = whole(v, 64, true), a = { w: 64, s: true, real: true };
  if (kind === 'd') { const s = V.decimal(v); return bare ? s : o.w === null ? pad(s, a.real ? 0 : room(a.w, a.s), left) : pad(s, w, left, zero ? '0' : ' '); }
  if (kind === 'c') return String.fromCharCode(Number(v.a & ~v.b & 255n)); if (kind === 's') { if (a.lit === '') return pad('', w, left); const s = letters(v), t = s.replace(/^\0+/, ''); return bare ? t : o.w === null ? s.replace(/\0/g, ' ') : pad(t, w, left); }
  const s = V.digits(v, BASES[kind]); return bare ? s.replace(/^0+(?=.)/, '') : pad(s, w, left, zero ? '0' : ' ');
}
