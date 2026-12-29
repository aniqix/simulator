// Follows every block once, as a synthesis tool does: what it reads, what it sets, and where a latch or a second driver hides.
import { VerilogError } from './lex.js';
import * as V from './value.js';

const fail = (at, text) => { throw new VerilogError(at, text); };
const put = (map, key, mask) => { if (mask) map.set(key, (map.get(key) ?? 0n) | mask); };
const TB = 'It belongs in a testbench, not on the board.', LOOP_MAX = 5000;

/** What is known at one point of a block: bits set so far (done with =, set with either), and constants held by variables. */
class State {
  constructor(done = new Map(), set = new Map(), env = new Map()) { this.done = done; this.set = set; this.env = env; this.dead = false; }
  copy() { return new State(new Map(this.done), new Map(this.set), new Map(this.env)); }
  become(s) { this.done = s.done; this.set = s.set; this.env = s.env; this.dead = s.dead; }
}
function meet(a, b) {
  if (a.dead) return b; if (b.dead) return a; const both = (p, q) => { const r = new Map(); for (const [k, m] of p) { const n = m & (q.get(k) ?? 0n); if (n) r.set(k, n); } return r; }, env = new Map();
  for (const [k, v] of a.env) { const u = b.env.get(k); if (u && u.a === v.a && u.b === v.b) env.set(k, v); } return new State(both(a.done, b.done), both(a.set, b.set), env);
}

/** One block or assign: reads and writes map a signal to the bits involved. */
export class Node {
  constructor(design, kind, src, scope) { this.d = design; this.kind = kind; this.src = src; this.scope = scope; this.reads = new Map(); this.writes = new Map(); this.how = new Map(); this.temps = new Set(); this.latch = false; this.z = null; this.jumps = []; this.steps = 0; this.calls = 0; }
  get at() { return this.src; }

  assign() {
    const { lhs, rhs, ls, rs } = this.src, st = new State(); this.expr(rhs, rs, st); this.target(lhs, ls, st, 'assign');
    const w = this.d.size(lhs, ls).w, k = this.d.known(rhs, rs); if (k > w && !this.src.input && !this.src.port) this.d.warn(this.at, `This value needs ${k} bits, but ${this.show(lhs, ls)} has ${w}. The upper bits are lost.`); return this;
  }
  block(body, scope, st = new State()) { this.end = st; this.stmt(body, scope, st); return this; }
  show(lhs, scope) { return lhs.k === 'cat' ? 'the left side' : this.d.ref(lhs, scope).sig?.name ?? 'the left side'; }

  // ---- reading
  known(e, scope, st) { return this.d.tryConst(e, scope, st.env); }
  read(sig, mask, st, at) {
    const r = this.d.root(sig), need = mask & ~(st.done.get(r) ?? 0n); if (!r.local) { put(this.reads, r, need); return; }
    if (need && !r.dims.length) this.d.warn(at, `${r.name} is read before it gets a value here, so it counts as 0.`);
  }
  expr(e, scope, st) {
    switch (e.k) {
      case 'num': if (e.b & ~e.a) this.z ??= e; return; case 'fill': if (e.v === 'z') this.z ??= e; return; case 'str': return; case 'real': fail(e, `Not supported on the board: real numbers. ${TB}`);
      case 'id': case 'bit': case 'part': case 'dot': return this.name(e, scope, st, true);
      case 'un': return this.expr(e.a, scope, st); case 'bin': this.d.size(e, scope); this.expr(e.a, scope, st); this.expr(e.b, scope, st); return;
      case 'tern': this.expr(e.c, scope, st); this.expr(e.a, scope, st); this.expr(e.b, scope, st); return;
      case 'cat': for (const x of e.items) this.expr(x, scope, st); return; case 'rep': this.d.size(e, scope); for (const x of e.items) this.expr(x, scope, st); return; case 'cast': return this.expr(e.a, scope, st);
      case 'sys': if (['$time', '$stime', '$realtime', '$random', '$urandom', '$urandom_range', '$itor', '$rtoi'].includes(e.name)) fail(e, `${e.name} works only in simulation. ${TB}`); this.d.size(e, scope); if (e.name !== '$bits') for (const x of e.args) this.expr(x, scope, st); return;
      case 'call': { const it = this.d.callee(e, scope, 'func'); this.d.size(e, scope); for (const x of e.args) this.expr(x, scope, st); for (const [r, m] of this.inside(it)) this.read(r, m, st, e); return; }
    }
  }
  /** Signals of the module that a function uses, found once per copy. */
  inside(it) {
    if (it.uses) return it.uses; if (it.busy) return new Map(); it.busy = true; const inner = this.d.body(it), n = new Node(this.d, 'func', it.f, inner), st = new State(); for (const a of inner.args) st.done.set(a, V.ones(a.w)); n.block(it.f.body, inner, st); n.land('return', st); it.busy = false;
    if (V.ones(inner.ret.w) & ~(st.done.get(inner.ret) ?? 0n)) this.d.warn(it.f, `Function ${it.f.name} does not get a value on every path. Add a default.`);
    for (const r of n.writes.keys()) if (!r.local) fail(it.f, `Not supported: function ${it.f.name} changes ${r.name}, which is outside it. Use a task or an always block.`); return it.uses = n.reads;
  }
  name(e, scope, st, reading) {
    const r = this.d.ref(e, scope); if (r.expr) { this.expr(r.expr, scope, st); if (r.i) this.expr(r.i, scope, st); return; } if (r.sel?.i) this.expr(r.sel.i, scope, st); if (!r.sig) return; for (const i of r.idx) this.expr(i, scope, st);
    if (!reading) return; if (r.idx.length < r.sig.dims.length) this.d.size(e, scope); this.read(r.sig, this.mask(r, scope, st), st, e);
  }
  /** The bits a reference covers; a memory counts as one. */
  mask(r, scope, st) {
    const root = this.d.root(r.sig); if (root.dims.length) return 1n; if (!r.sel) return V.ones(r.sig.w); let { lo } = r.sel;
    if (lo === undefined) { const v = this.known(r.sel.i, scope, st), i = v && V.num(v); if (i === null || i === undefined) return V.ones(r.sig.w); lo = r.sel.off + (r.sel.neg ? -Number(i) : Number(i)); if (lo < 0 || lo + r.sel.w > r.sig.w) { if (lo >= r.sig.w || lo + r.sel.w <= 0) return 0n; const cut = Math.max(0, lo); return V.ones(Math.min(r.sig.w, lo + r.sel.w) - cut) << BigInt(cut); } } return V.ones(r.sel.w) << BigInt(lo);
  }

  // ---- writing
  target(lhs, scope, st, how, value) {
    if (lhs.k === 'cat') { for (const x of lhs.items) this.target(x, scope, st, how); return; } if (!['id', 'bit', 'part', 'dot'].includes(lhs.k)) fail(lhs, 'The left side must be a signal.');
    this.name(lhs, scope, st, false); const r = this.d.ref(lhs, scope); if (!r.sig) fail(lhs, `${lhs.name ?? 'This'} is a constant, so it cannot be given a value.`); const { sig } = r, root = this.d.root(sig); if (r.idx.length < sig.dims.length) fail(lhs, `${sig.name} is a memory. Give a value to one word at a time, such as ${sig.name}[0].`);
    if (sig.port === 'input' && !this.src.input) fail(lhs, `${sig.name} is an input, so this module cannot give it a value.`);
    if (how === 'assign') { if (sig.isVar && !this.src.input && !/\.sv$/i.test(lhs.file)) fail(lhs, `${sig.name} is a reg, so assign cannot drive it. Declare it as a wire, or set it inside an always block.`); } else if (!sig.isVar) fail(lhs, `${sig.name} gets its value inside a block, so it must be a reg. Write ${sig.port ? 'output reg' : 'reg'} ${sig.w > 1 ? `[${sig.msb}:${sig.lsb}] ` : ''}${sig.name}.`);
    const mask = this.mask(r, scope, st), sure = !root.dims.length && (r.sel?.lo !== undefined || !r.sel || this.known(r.sel.i, scope, st));
    if (!root.local) { const old = this.how.get(root); if (this.kind !== 'initial' && old && old !== how) fail(lhs, `${sig.name} is set with both = and <= in this block. Use <= in a clocked block and = in always @(*).`); this.how.set(root, how); }
    if (this.kind !== 'initial' && st.env.has(root) && how !== '=') st.env.delete(root); put(this.writes, root, root.dims.length ? 1n : mask); if (!sure) { st.env.delete(root); return; } put(st.set, root, mask); if (how !== '<=') put(st.done, root, mask);
    if (how === '=' && !r.sel && value) st.env.set(root, value); else st.env.delete(root);
  }

  // ---- statements
  stmt(s, scope, st) {
    if (!s || st.dead) return; if (++this.steps > 400000) fail(s, 'This block is too long to follow. Check its loops.');
    switch (s.k) {
      case 'null': return;
      case 'block': { const inner = this.d.block(scope, s); for (const t of inner.inits ?? []) { this.expr(t.e, inner, st); const z = this.d.root(t.sig); put(this.writes, z, V.ones(z.w)); this.how.set(z, '='); put(st.set, z, V.ones(z.w)); put(st.done, z, V.ones(z.w)); } for (const x of s.body) this.stmt(x, inner, st); if (s.name) this.land(s.name, st); return; }
      case 'asg': {
        if (s.delay && this.kind !== 'initial') this.d.warn(s, 'The board ignores this # delay.'); else if (s.delay) fail(s, `# delays work only in simulation. ${TB}`); this.expr(s.rhs, scope, st);
        const w = this.d.size(s.lhs, scope).w, z = this.d.size(s.rhs, scope), k = this.d.known(s.rhs, scope); if (k > w) this.d.warn(s, `This value needs ${k} bits, but ${this.show(s.lhs, scope)} has ${w}. The upper bits are lost.`);
        const c = !s.nb && this.known(s.rhs, scope, st); this.target(s.lhs, scope, st, s.nb ? '<=' : '=', c && !c.b ? this.d.evalFor(w, z.s, s.rhs, scope, st.env) : null); return;
      }
      case 'if': { this.expr(s.c, scope, st); const c = this.known(s.c, scope, st), t = c && V.truth(c); if (typeof t === 'boolean') { this.stmt(t ? s.a : s.b, scope, st); return; } const a = st.copy(), b = st.copy(); this.stmt(s.a, scope, a); this.stmt(s.b, scope, b); st.become(meet(a, b)); return; }
      case 'case': return this.cases(s, scope, st);
      case 'for': { this.stmt(s.init, scope, st); const v = this.d.root(this.d.ref(s.init.lhs, scope).sig); if (v.base === 'integer' || v.base === 'int') this.temps.add(v); this.loop(s, scope, st, s.cond, s.step); return; }
      case 'while': if (!s.c) fail(s, `forever works only in simulation. ${TB}`); return this.loop(s, scope, st, s.c, null);
      case 'repeat': { const v = this.known(s.n, scope, st); if (!v || v.b) fail(s, 'The number of repeats must be a constant. A circuit cannot change its size while it runs.'); const n = Number(v.a); if (n > LOOP_MAX) fail(s, `This loop runs more than ${LOOP_MAX} times.`); this.expr(s.n, scope, st); for (let i = 0; i < n && !st.dead; i++) { this.stmt(s.body, scope, st); this.land('continue', st); } this.land('break', st); return; }
      case 'disable': case 'break': case 'continue': case 'return': if (s.k === 'return' && s.e) { this.expr(s.e, scope, st); const f = this.d.owner(scope); put(st.done, f.ret, V.ones(f.ret.w)); } this.jumps.push([s.k === 'disable' ? s.name : s.k, st.copy(), s]); st.dead = true; return;
      case 'call': {
        const it = this.d.callee(s, scope, 'task'), inner = this.d.body(it), { args } = it.f; if (++this.calls > 40) fail(s, `Not supported: task ${s.name} calls itself.`);
        args.forEach((a, k) => { const x = inner.args[k]; st.done.delete(x); st.env.delete(x); if (a.dir === 'output') return; this.expr(s.args[k], scope, st); const c = this.known(s.args[k], scope, st); st.done.set(x, V.ones(x.w)); if (c && !c.b) st.env.set(x, this.d.evalFor(x.w, x.s, s.args[k], scope, st.env)); }); this.stmt(it.f.body, inner, st); this.land('return', st); args.forEach((a, k) => { if (a.dir !== 'input') { this.target(s.args[k], scope, st, '='); } }); this.calls--; return;
      }
      case 'sys': {
        if (/^\$readmem[hb]$/.test(s.name)) { if (this.kind !== 'initial') fail(s, `${s.name} must be in an initial block.`); const f = s.args[0], r = s.args[1] && this.d.ref(s.args[1], scope); if (f?.k !== 'str' || !r?.sig?.dims.length) fail(s, `Write ${s.name}("data.hex", memory).`); put(this.writes, this.d.root(r.sig), 1n); return; }
        if (/^\$(display|write|strobe|monitor|dumpfile|dumpvars|error|warning|info|timeformat|fatal)[bho]?$/.test(s.name)) { this.d.warn(s, `The board ignores ${s.name}. It works only in simulation.`); return; }
        fail(s, `${s.name} works only in simulation. ${TB}`);
      }
      // falls through
      case 'delay': fail(s, `# delays work only in simulation. ${TB}`);
      // falls through
      case 'event': fail(s, `@ inside a block works only in simulation. ${TB}`);
      // falls through
      case 'wait': fail(s, `wait works only in simulation. ${TB}`);
    }
  }
  /** Brings back the states that jumped to this place. */
  land(label, st) { const here = this.jumps.filter(j => j[0] === label); if (!here.length) return; this.jumps = this.jumps.filter(j => j[0] !== label); st.become(here.reduce((a, j) => meet(a, j[1]), st.copyDead())); }
  loop(s, scope, st, cond, step) {
    for (let n = 0; ; n++) {
      const c = this.known(cond, scope, st); if (n === 0) this.expr(cond, scope, st); if (!c || c.b) fail(s, 'This loop depends on a signal, so its length is not fixed. A circuit cannot change its size while it runs. Count with a constant limit.');
      if (!V.truth(c)) break; if (n >= LOOP_MAX) fail(s, `This loop does not come to an end within ${LOOP_MAX} rounds. Check that its counter is wide enough to pass the limit.`);
      this.stmt(s.body, scope, st); this.land('continue', st); if (st.dead) break; if (step) this.stmt(step, scope, st);
    } this.land('break', st);
  }
  cases(s, scope, st) {
    this.expr(s.e, scope, st); const w = this.d.size(s.e, scope).w, labels = s.items.flatMap(i => i.labels ?? []), { z } = this; for (const l of labels) this.expr(l, scope, st); this.z = z; const { w: W, s: S } = this.d.caseSize(s, scope);
    const care = (x) => (s.kind === 'casez' ? ~(x.b & ~x.a) : s.kind === 'casex' ? ~x.b : ~0n) & V.ones(W), seen = labels.map(l => { const x = this.d.tryAt(l, scope, W, S, st.env); if (x) { if (x.b & care(x) || (s.kind === 'case' && x.b)) this.d.warn(l, 'A case value with x or z never matches on the board. Use casez with ? for bits that do not matter.'); return x; } return null; });
    const v = this.d.tryAt(s.e, scope, W, S, st.env); if (v && !v.b && seen.every(Boolean)) { let k = 0; for (const i of s.items) for (const l of i.labels ?? []) { const x = seen[k++]; if (!((x.a ^ v.a) & care(x))) { this.stmt(i.body, scope, st); return; } } this.stmt(s.items.find(i => !i.labels)?.body, scope, st); return; }
    const outs = s.items.map(i => { const b = st.copy(); this.stmt(i.body, scope, b); return b; }), full = s.items.some(i => !i.labels) || (w <= 12 && seen.every(Boolean) && covers(seen, care, w, W)); if (!full) outs.push(st.copy()); if (outs.length) st.become(outs.reduce(meet)); s.full ??= full;
  }
}
State.prototype.copyDead = function () { const c = this.copy(); c.dead = this.dead; return c; };
function covers(labels, care, w, W) { if (W > 32) return false; const n = 2 ** w, hit = new Uint8Array(n); let left = n; for (const x of labels) { const m = Number(care(x)), v = Number(x.a) & m; if ((m >>> 0) === (2 ** W - 1)) { if (v >= 0 && v < n && !hit[v]) { hit[v] = 1; left--; } } else for (let i = 0; i < n; i++) if (!hit[i] && !((i ^ v) & m)) { hit[i] = 1; left--; } } return !left; }

const bitNames = (sig, mask) => { if (sig.w === 1) return sig.name; const out = []; const n = (p) => (sig.msb >= sig.lsb ? p + sig.lsb : sig.lsb - p); for (let i = sig.w - 1; i >= 0; i--) if (mask >> BigInt(i) & 1n) { let j = i; while (j > 0 && mask >> BigInt(j - 1) & 1n) j--; out.push(i === sig.w - 1 && j === 0 ? '' : i === j ? `[${n(i)}]` : `[${n(i)}:${n(j)}]`); i = j; } return out.map(t => sig.name + t).join(', '); };

/** All nodes of a design with the checks between them. Returns { comb, ff, init }. */
export function follow(d) {
  const comb = [], ff = [], init = [];
  for (const a of d.assigns) { if (a.delay) d.warn(a, 'The board ignores this # delay.'); comb.push(new Node(d, 'assign', a, a.ls).assign()); }
  for (const p of d.procs) {
    if (p.kind === 'initial') { init.push(new Node(d, 'initial', p, p.scope).block(p.body, p.scope)); continue; }
    let ev = '*', body = p.body; if (p.word === 'always' || p.word === 'always_ff') { if (body.k !== 'event') fail(p, body.k === 'delay' ? `# delays work only in simulation. ${TB}` : `This ${p.word} needs @(posedge clk) or @(*).`); ev = body.ev; body = body.body; }
    const edges = ev === '*' ? [] : ev.filter(e => e.edge); if (edges.length && edges.length < ev.length) fail(p, 'This list mixes edges with plain signals. Use posedge or negedge for all of them, or for none.'); if (p.word === 'always_ff' && !edges.length) fail(p, 'always_ff needs a clock edge, such as @(posedge clk).');
    const n = new Node(d, edges.length ? 'ff' : 'comb', p, p.scope); n.body = body; n.block(body, p.scope); if (n.jumps.length) fail(n.jumps[0][2], `There is no block named ${n.jumps[0][0]} around this line.`);
    if (edges.length) { n.edges = edges; if (edges.length > 1) resets(d, n, body); ff.push(n); continue; }
    comb.push(n); if (ev !== '*') { const listed = new Map(); for (const e of ev) { const r = d.ref(e.e, p.scope); if (!r.sig) fail(e, 'Only signals can be in this list.'); put(listed, d.root(r.sig), n.mask(r, p.scope, new State())); } const lost = [...n.reads].filter(([r, m]) => m & ~(listed.get(r) ?? 0n) && r.base !== 'integer').map(([r]) => r); if (lost.length) d.warn(p, `${lost.map(r => r.name).join(', ')} ${lost.length > 1 ? 'are' : 'is'} read here but not in the @( ) list. The board reacts to ${lost.length > 1 ? 'them' : 'it'} anyway. Write always @(*).`); }
  }
  const all = [...comb, ...ff]; temps(all);
  for (const n of comb) if (n.kind === 'comb') { const open = []; for (const [r, m] of n.writes) { const left = r.dims.length ? 0n : m & ~(n.end.set.get(r) ?? 0n); if (left) { open.push(bitNames(r, left)); n.latch = true; } if (r.dims.length) n.latch = true; } if (open.length && n.src.word !== 'always_latch') d.warn(n.src, `Inferred latch: ${open.join(', ')} ${open.length > 1 ? 'do' : 'does'} not get a value on every path. Add a default, or set ${open.length > 1 ? 'them' : 'it'} at the top of the block.`); }
  drivers(d, all, init); const pins = new Set(d.top.ports.filter(p => p.port !== 'input').map(p => d.root(p)));
  for (const n of all) if (n.z && ![...n.writes.keys()].every(r => pins.has(r))) fail(n.z, 'Not supported: z inside the chip. Only a board pin can float. Choose between the sources with ? : or case.');
  return { comb, ff, init };
}

/** Several edges are possible only as clock plus resets, tested first and with the matching level. */
function resets(d, n, body) {
  const left = n.edges.map(e => { const r = d.ref(e.e, n.scope); return { e, root: r.sig && d.root(r.sig), key: JSON.stringify([r.sig && d.root(r.sig).id, r.sel?.lo ?? 0]) }; }); let s = body, scope = n.scope;
  for (let k = left.length - 1; k > 0; k--) {
    while (s?.k === 'block' && s.body.length === 1) { scope = d.block(scope, s); [s] = s.body; } const help = 'A flip-flop has one clock. A second edge can only be a reset, and the block must start with if (reset).'; if (s?.k !== 'if') fail(n.src, help);
    const i = left.findIndex(t => mentions(s.c, scope, d, t.key)); if (i < 0) fail(s, help); const [t] = left.splice(i, 1); { const { w } = t.root, one = 1n << BigInt(d.ref(t.e.e, n.scope).sel?.lo ?? 0), level = (v) => ({ a: v ? V.ones(w) : V.ones(w) & ~one, b: V.ones(w) & ~one, w, s: t.root.s }), on = level(t.e.edge === 'pos'), off = level(t.e.edge !== 'pos'), a = d.tryConst(s.c, scope, new Map([[t.root, on]])), b = d.tryConst(s.c, scope, new Map([[t.root, off]])); if (a && b && V.truth(a) === false && V.truth(b)) { const name = w === 1 ? t.root.name : bitNames(t.root, one); fail(s, `This tests ${name} for the wrong level. With ${t.e.edge}edge ${name}, write if (${t.e.edge === 'pos' ? '' : '!'}${name}).`); } } s = s.b;
  }
}
function mentions(e, scope, d, key) { if (!e || typeof e !== 'object') return false; if (['id', 'bit', 'part', 'dot'].includes(e.k)) { const r = d.ref(e, scope); return !!r.sig && JSON.stringify([d.root(r.sig).id, r.sel?.lo ?? 0]) === key; } return [e.a, e.b, e.c, ...(e.items ?? []), ...(e.args ?? [])].some(x => mentions(x, scope, d, key)); }

/** A loop counter shared by several blocks is only a helper, so every block gets its own. */
function temps(all) {
  const users = new Map(); for (const n of all) for (const r of n.temps) if (!users.has(r)) users.set(r, all.filter(m => m.writes.has(r) || m.reads.has(r)));
  for (const [r, list] of users) if (list.every(m => m.writes.has(r) && !m.reads.has(r))) for (const m of list) { m.writes.delete(r); (m.own ??= new Set()).add(r); }
}

function drivers(d, all, init) {
  const by = new Map(), read = new Map(); for (const n of all) { for (const [r, m] of n.writes) { if (!by.has(r)) by.set(r, []); by.get(r).push([n, m]); } for (const [r, m] of n.reads) put(read, r, m); }
  for (const [r, list] of by) for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) { const m = list[i][1] & list[j][1]; if (m) { const [a, b] = [list[j][0].at, list[i][0].at]; fail(b, `${bitNames(r, r.dims.length ? V.ones(r.w) : m)} is set here and also in ${a.file === b.file ? '' : a.file + ', '}line ${a.line}. Set each signal in one place only.`); } }
  const start = new Set(init.flatMap(n => [...n.writes.keys()])), top = new Set(d.top.ports.filter(p => p.port !== 'output').map(p => d.root(p)));
  for (const p of d.top.ports) { if (p.port === 'input') continue; const r = d.root(p), got = (by.get(r) ?? []).reduce((m, [, x]) => m | x, 0n), left = V.ones(p.w) & ~got; if (left && !start.has(r) && !top.has(r)) d.warn(p, `Output ${bitNames(p, left)} never gets a value, so the board holds it at 0.`); top.add(r); }
  for (const p of d.top.ports) if (p.port === 'inout' && read.has(d.root(p))) d.warn(p, `${p.name} is read here, but this board does not drive it, so it reads 0 while your design lets it float.`);
  for (const [r, m] of read) { if (top.has(r) || start.has(r) || r.local) continue; const got = (by.get(r) ?? []).reduce((x, [, y]) => x | y, 0n), left = m & ~got; if (left && !(r.port === 'input')) d.warn(r, `${r.dims.length ? r.name : bitNames(r, left)} is used but never gets a value, so it stays 0.`); }
}
