// From parsed modules to one flat design: every copy of every module, its signals, and what drives them.
import { VerilogError } from './lex.js';
import * as V from './value.js';

const WIDE = { integer: [32, true], int: [32, true], time: [64, false], byte: [8, true], shortint: [16, true], longint: [64, true] };
const TWO = new Set(['bit', 'byte', 'shortint', 'int', 'longint']); // these SystemVerilog types know no x and z
const NOT_CONST = Symbol('not constant'), MAX_BITS = 65536;
const fail = (at, text) => { throw new VerilogError(at, text); };
export const isEdge = (item) => Array.isArray(item.ev) && item.ev.some(e => e.edge);

export class Design {
  /**
   * top is a module name. notes receives warnings; the first real mistake is thrown.
   * solo is for a testbench: the wires that several circuits share, which must not be joined to one of them. One that is not in it yet is thrown as { again }.
   */
  constructor(parsed, top, notes, solo = null) {
    this.solo = solo; this.used = new Set(); this.modules = parsed.modules; this.notes = notes; this.signals = []; this.assigns = []; this.procs = []; this.depth = 0; this.copies = 0; this.where = new Map();
    this.top = this.place(this.modules.get(top), top, null, []);
  }
  warn(at, text) { if (!this.notes.some(n => n.text === text && n.file === at.file && n.line === at.line)) this.notes.push({ kind: 'warn', file: at.file, line: at.line, text }); }

  // ---- names
  scope(path, parent, mod) { return { path, parent, mod: mod ?? parent.mod, items: new Map(), blocks: new Map(), sizes: new Map(), refs: new Map(), unnamed: 0 }; }
  find(scope, name, called) { for (let s = scope; s; s = s.parent) { const it = s.items.get(name); if (it && !(called && it.k === 'sig')) return it; } return null; } // called: a function may use its own name
  add(scope, name, it, at) { const old = scope.items.get(name); if (old) fail(at, `${name} is declared twice. The first one is in line ${old.line ?? old.sig?.line ?? '?'}.`); scope.items.set(name, it); }
  signal(scope, name, type, at, more = {}) {
    const [w, s, msb, lsb] = this.shape(type, scope), dims = (more.dims ?? []).map(d => { const l = this.int(d.l, scope, 'A memory range'), r = this.int(d.r, scope, 'A memory range'); return { lo: Math.min(l, r), n: Math.abs(l - r) + 1 }; }), words = dims.reduce((n, d) => n * d.n, 1);
    if (words * w > 1 << 26) fail(at, `${name} is too large for this chip.`);
    const sig = { id: this.signals.length, name, path: scope.path + name, w, s, msb, lsb, dims, words, file: at.file, line: at.line, base: type?.base ?? null, ranged: !!type?.range, two: type?.named ? this.find(scope, type.named).two : TWO.has(type?.base), root: null, ...more }; sig.dims = dims; this.signals.push(sig); this.add(scope, name, { k: 'sig', sig, line: at.line }, at); this.made?.(sig); return sig;
  }
  /** Width, sign and range of a declared type. */
  shape(type, scope) {
    if (type?.named) { const t = this.find(scope, type.named); if (t?.k !== 'type') fail(scope.mod, `The type ${type.named} is not known here.`); return t.shape; }
    if (type?.base === 'real') return [64, true, 63, 0, true];
    if (type?.range) { const l = this.int(type.range.l, scope, 'A range'), r = this.int(type.range.r, scope, 'A range'), w = Math.abs(l - r) + 1; if (w > MAX_BITS) fail(type.range, `${w} bits is too wide.`); return [w, type.signed, l, r]; }
    if (type?.base in WIDE) { const [w, s] = WIDE[type.base]; return [w, type.signed ?? s, w - 1, 0]; }
    return [1, !!type?.signed, 0, 0];
  }
  /** The signal that really holds the bits, after wires were joined. */
  root(sig) { while (sig.root) sig = sig.root; return sig; }

  // ---- placing modules
  place(mod, name, up, given) {
    if (this.depth > 60) fail(mod, `Module ${mod.name} contains itself.`); if (++this.copies > 20000) fail(mod, 'This design has more than 20,000 module copies.'); this.depth++; this.used.add(mod);
    const scope = this.scope(up ? `${up.path}${name}.` : '', null, mod); scope.name = name; scope.up = up; const over = new Map(), body = mod.items.filter(t => t.k === 'param' && !t.local), names = [...mod.params, ...body].filter(p => !p.local).map(p => p.name);
    given.forEach((g, k) => { const n = g.name ?? names[k]; if (n === undefined) fail(g, `Module ${mod.name} has only ${names.length} parameter${names.length === 1 ? '' : 's'}.`); if (!names.includes(n)) fail(g, `Module ${mod.name} has no parameter ${n}${names.length ? `. It has ${names.join(', ')}` : ''}.`); if (g.e) over.set(n, g); });
    scope.over = over; for (const p of mod.params) this.param(p, scope, over);
    for (const t of mod.items) if (t.k === 'typedef' || t.k === 'func') this.early(t, scope);
    scope.ports = [];
    // a header range may use a parameter from the body, so those come first when the header alone is not enough
    const late = mod.items.filter(t => t.k === 'param'); for (const p of late) this.param(p, scope, over);
    for (const p of mod.ports) { if (!p.dir) fail(p, `Port ${p.name} has no direction. Declare it as input or output.`); const sig = this.signal(scope, p.name, p.type, p, { port: p.dir, isVar: p.reg }); scope.ports.push(sig); if (p.init) this.setInit(sig, p.init, scope, p); }
    this.items(mod.items, scope); this.depth--; return scope;
  }
  param(p, scope, over) {
    if (scope.items.has(p.name)) { if (scope.items.get(p.name).k === 'param' && scope.items.get(p.name).from === p) return; fail(p, `${p.name} is declared twice.`); }
    const g = p.local ? null : over?.get(p.name); let v = g ? this.constant(g.e, scope.up, `Parameter ${p.name}`) : this.constant(p.value, scope, `Parameter ${p.name}`);
    if (p.type?.range || p.type?.base in WIDE || p.type?.named) { const [w, s] = this.shape(p.type, scope); if (!v.real) v = V.resize(v, w, v.s); v = { ...v, s }; }
    scope.items.set(p.name, { k: 'param', v, line: p.line, from: p });
  }
  early(t, scope) {
    if (t.k === 'typedef') {
      if (scope.items.has(t.name)) return; if (t.type.range || t.items) for (const p of scope.mod.items) if (p.k === 'param' && p.line < t.line && !scope.items.has(p.name)) this.param(p, scope, scope.over);
      const shape = this.shape(t.type, scope); this.add(scope, t.name, { k: 'type', shape, two: TWO.has(t.type.base) || (!!t.type.named && this.find(scope, t.type.named).two), line: t.line }, t); let next = 0n;
      for (const it of t.items ?? []) { const v = it.value ? this.constant(it.value, scope, it.name) : V.val(next, shape[0], shape[1]); if (!it.value && next >> BigInt(shape[0])) fail(it, `${it.name} does not fit in ${shape[0]} bit${shape[0] > 1 ? 's' : ''}. Give the enum a wider range.`); const r = V.resize(v, shape[0], shape[1]); this.add(scope, it.name, { k: 'param', v: r, line: it.line, from: it }, it); next = r.a + 1n; }
    } else this.add(scope, t.name, { k: t.k, f: t, scope, line: t.line }, t);
  }
  setInit(sig, e, scope, at) { this.procs.push({ kind: 'initial', init: true, scope, file: at.file, line: at.line, body: { k: 'asg', nb: false, file: at.file, line: at.line, lhs: { k: 'id', name: sig.name, file: at.file, line: at.line }, rhs: e } }); }

  items(list, scope) {
    for (const t of list) {
      if (t.k === 'param' && !scope.items.has(t.name)) this.param(t, scope, null);
      else if (t.k === 'typedef' || t.k === 'task' || t.k === 'func') { if (scope.items.get(t.name)?.f !== t && !(t.k === 'typedef' && scope.items.get(t.name)?.k === 'type')) this.early(t, scope); }
      else if (t.k === 'decl') this.declare(t, scope);
    }
    const parts = this.solo ? [...list.filter(t => t.k === 'inst'), ...list.filter(t => t.k !== 'inst')] : list; for (const t of parts) this.rest(t, scope); // a testbench starts its parts before itself
  }
  declare(t, scope) {
    const old = scope.items.get(t.name)?.sig, isVar = !t.net;
    if (old?.port && !old.again) { // output q; reg q;
      const [w, s, msb, lsb] = this.shape(t.type, scope); if (w > 1 && old.w > 1 && w !== old.w) fail(t, `${t.name} is ${old.w} bits as a port and ${w} bits here. Make both the same.`);
      if (w > old.w) Object.assign(old, { w, msb, lsb }); old.s ||= s; old.again = true; if (isVar) { if (old.port === 'input') fail(t, `${t.name} is an input, so it cannot be a ${t.type.base ?? 'reg'}.`); old.isVar = true; old.base = t.type.base; } if (t.init) { if (isVar) this.setInit(old, t.init, scope, t); else this.drive(t, { k: 'id', ...at(t), name: t.name }, t.init, scope, scope); } return;
    }
    const sig = this.signal(scope, t.name, t.type, t, { isVar, dims: t.dims, net: t.net }); if (this.solo && t.delay && !t.init) fail(t, `Not supported: a # on a wire that gets its value elsewhere. Put it in the assign.`);
    if (t.net === 'supply0' || t.net === 'supply1') this.drive(t, { k: 'id', ...at(t), name: t.name }, { k: 'fill', ...at(t), v: t.net.at(-1) }, scope, scope);
    if (t.init) { if (isVar) this.setInit(sig, t.init, scope, t); else this.drive(t, { k: 'id', ...at(t), name: t.name }, t.init, scope, scope, t.delay); }
  }
  rest(t, scope) {
    switch (t.k) {
      case 'assign': this.implicit(t.lhs, scope); this.drive(t, t.lhs, t.rhs, scope, scope, t.delay); return;
      case 'gate': return this.gate(t, scope);
      case 'inst': return this.instance(t, scope);
      case 'always': case 'initial': this.procs.push({ kind: t.k, word: t.kind, scope, file: t.file, line: t.line, body: t.body }); return;
      case 'genvar': if (!scope.items.has(t.name)) scope.items.set(t.name, { k: 'genvar', line: t.line }); return;
      case 'genblock': return this.genBlock(t, scope, t.name, null);
      case 'genif': { const c = V.truth(this.constant(t.c, scope, 'The condition of this generate if')), b = c ? t.a : t.b; if (b) this.genBlock(b, scope, b.name, null); return; }
      case 'gencase': { const e = this.constant(t.e, scope, 'The value of this generate case'), hit = t.items.find(i => i.labels?.some(l => { const v = this.constant(l, scope, 'A case value'), w = Math.max(v.w, e.w); return V.resize(v, w, v.s).a === V.resize(e, w, e.s).a; })) ?? t.items.find(i => !i.labels); if (hit?.body) this.genBlock(hit.body, scope, hit.body.name, null); return; }
      case 'genfor': {
        const name = t.body.name ?? `genblk${++scope.unnamed}`, list = new Map(); let v = this.constant(t.init, scope, 'The start of this generate loop'), n = 0; this.add(scope, name, { k: 'scopes', list, line: t.line }, t);
        for (;;) {
          const loop = this.scope(scope.path, scope); loop.items.set(t.v, { k: 'param', v: V.resize(v, 32, true), line: t.line });
          if (!V.truth(this.constant(t.cond, loop, 'The condition of this generate loop'))) return; if (++n > 4096) fail(t, 'This generate loop runs more than 4096 times. Check its condition and step.');
          const i = Number(V.num(V.resize(v, 32, true))), inner = this.scope(`${scope.path}${name}[${i}].`, loop); list.set(i, inner); this.items(t.body.items, inner); v = this.constant(t.step, loop, 'The step of this generate loop');
        }
      }
    }
  }
  genBlock(t, scope, name) { const n = name ?? `genblk${++scope.unnamed}`, inner = this.scope(`${scope.path}${n}.`, scope); this.add(scope, n, { k: 'scope', scope: inner, line: t.line }, t); this.items(t.items, inner); }

  /** A name used as a wire but never declared becomes a 1-bit wire, as Verilog says. */
  implicit(e, scope) {
    if (!e) return; if (e.k === 'cat') { e.items.forEach(x => this.implicit(x, scope)); return; }
    if (e.k !== 'id' || this.find(scope, e.name)) return; if (scope.mod.strict) fail(e, `${e.name} is not declared.`);
    let s = scope; while (s.parent) s = s.parent; this.signal(s, e.name, null, e, { implicit: true }); this.warn(e, `${e.name} is not declared, so it became a 1-bit wire.${this.near(e.name, scope) || ' Declare it with wire.'}`);
  }
  whole(e, scope) { if (e?.k !== 'id' && e?.k !== 'dot') return null; const r = this.ref(e, scope); return r.sig && !r.sel && !r.sig.dims.length ? r.sig : null; }
  /** lhs = rhs all the time. Two whole wires of one width become one, which also keeps clocks free of extra steps. */
  drive(at, lhs, rhs, ls, rs, delay) {
    const l = this.whole(lhs, ls), r = this.whole(rhs, rs);
    if (l && r && !delay && l.w === r.w && l.port !== 'input' && this.join(l, r, at)) return;
    this.push({ file: at.file, line: at.line, lhs, rhs, ls, rs, delay });
  }
  push(t) {
    const mark = (e) => { if (e.k === 'cat') return e.items.forEach(mark); const { sig } = this.ref(e, t.ls); if (sig?.joined) this.twice(sig, sig.joined, t); if (sig) sig.given ??= t; };
    if (t.lhs.k !== 'id' || t.port || t.ls === t.rs) mark(t.lhs); this.assigns.push(t);
  }
  twice(sig, a, b) { if (this.solo) throw { again: sig.path }; fail(b, `${sig.name} already gets its value in ${a.file === b.file ? '' : a.file + ', '}line ${a.line}. Two circuits cannot drive one wire.`); }
  /** Makes a wire the same thing as the signal that feeds it. */
  join(wire, to, at) { if (this.solo && (this.solo.has(wire.path) || SHARED.test(wire.net))) return false; const a = this.root(wire), b = this.root(to); if (wire.joined) this.twice(wire, wire.joined, at); if (a === b || wire.isVar || wire.given || a !== wire) return false; a.root = b; wire.joined = { file: at.file, line: at.line }; return true; }

  gate(t, scope) {
    const multi = t.type === 'buf' || t.type === 'not', outs = multi ? t.pins.slice(0, -1) : t.pins.slice(0, 1), ins = multi ? t.pins.slice(-1) : t.pins.slice(1); for (const p of t.pins) this.implicit(p, scope);
    let e; const w = at(t);
    if (multi) e = t.type === 'not' ? { k: 'un', op: '~', a: ins[0], ...w } : ins[0];
    else if (/if[01]$/.test(t.type)) { if (ins.length !== 2) fail(t, `${t.type} needs an output, an input and a control.`); const d = t.type[0] === 'n' ? { k: 'un', op: '~', a: ins[0], ...w } : ins[0], z = { k: 'num', a: 0n, b: 1n, w: 1, s: false, sized: true, ...w }; e = t.type.endsWith('1') ? { k: 'tern', c: ins[1], a: d, b: z, ...w } : { k: 'tern', c: ins[1], a: z, b: d, ...w }; }
    else { const op = { and: '&', nand: '&', or: '|', nor: '|', xor: '^', xnor: '^' }[t.type]; e = ins.reduce((a, b) => ({ k: 'bin', op, a, b, ...w })); if (/^(n|xn)/.test(t.type)) e = { k: 'un', op: '~', a: e, ...w }; }
    for (const p of t.pins) if (this.size(p, scope).w !== 1) fail(t, `A pin of this ${t.type} gate is ${this.size(p, scope).w} bits wide. Every gate pin takes 1 bit.`);
    for (const o of outs) this.drive(t, o, e, scope, scope, t.delay);
  }
  instance(t, scope) {
    const mod = this.modules.get(t.mod); if (!mod) fail(t, `Module ${t.mod} is not in this project. Add its file, or check the spelling.`); if (t.range) fail(t, 'Not supported: an array of modules. Use a generate loop.');
    const inner = this.place(mod, t.name, scope, t.params); this.add(scope, t.name, { k: 'scope', scope: inner, line: t.line }, t); const by = new Map(), all = t.conns.some(c => c.all);
    t.conns.forEach((c, k) => {
      if (c.all) return; const p = c.name === null ? inner.ports[k] : inner.ports.find(q => q.name === c.name);
      if (!p) fail(c, c.name === null ? `${t.name} has ${t.conns.length} connections, but module ${t.mod} has ${inner.ports.length} ports.` : `Module ${t.mod} has no port ${c.name}${inner.ports.length ? `. It has ${inner.ports.map(q => q.name).join(', ')}` : ''}.`); if (by.has(p)) fail(c, `Port ${p.name} is connected twice.`); by.set(p, c);
    });
    for (const p of inner.ports) {
      let c = by.get(p); if (!c && all) { if (!this.find(scope, p.name)) fail(t, `.* finds no signal named ${p.name}.`); c = { ...at(t), e: { k: 'id', ...at(t), name: p.name } }; }
      if (!c?.e) { if (p.port === 'input') this.warn(t, `Input ${p.name} of ${t.name} is not connected, so it ${this.solo ? 'floats (z)' : 'stays 0'}.`); p.open = true; continue; }
      const id = { k: 'id', ...at(c), name: p.name }; if (c.e.k === 'id' || p.port !== 'input') this.implicit(c.e, scope);
      const w = this.known(c.e, scope); if (w !== p.w && !(c.e.k === 'num' && !c.e.sized) && c.e.k !== 'fill') this.warn(c, `Port ${p.name} of ${t.name} is ${p.w} bit${p.w > 1 ? 's' : ''} wide, but ${w} ${w > 1 ? 'are' : 'is'} connected.`);
      if (p.port === 'input') { p.isVar = false; if (!this.joinInput(p, c.e, scope)) this.assigns.push({ ...at(c), lhs: id, rhs: c.e, ls: inner, rs: scope, input: true }); continue; }
      const out = this.whole(c.e, scope); if (out?.isVar && scope.mod.file && !/\.sv$/i.test(c.file)) fail(c, `${out.name} is connected to output ${p.name}, so it must be a wire, not a reg.`);
      if (this.solo && p.port === 'inout') { if (!out || out.isVar || out.w !== p.w) fail(c, `Inout ${p.name} must be connected to a whole wire of ${p.w} bit${p.w > 1 ? 's' : ''}.`); this.share(p, out, c); continue; }
      if (out && out.w === p.w && !out.isVar && (p.port === 'output' || !out.joined) && this.join(out, p, c)) continue;
      if (p.port === 'inout') { if (out && out.w === p.w && this.join(p, out, c)) continue; fail(c, `Not supported: inout ${p.name} connected to part of a signal.`); }
      this.lvalue(c.e, scope, `Output ${p.name} of ${t.name}`); this.push({ ...at(c), lhs: c.e, rhs: id, ls: scope, rs: inner, port: true });
    }
  }
  /** The two names of one shared bus. */
  share(p, out, at) { for (const s of [p, out]) if (!this.solo.has(s.path)) throw { again: s.path }; const a = this.root(p), b = this.root(out); if (a.isVar || b.isVar) fail(at, `Inout ${p.name} cannot be connected to a reg.`); if (a !== b) a.root = b; }
  joinInput(p, e, scope) { const s = this.whole(e, scope); if (!s || s.w !== p.w || p.root) return false; p.root = this.root(s); return true; }
  lvalue(e, scope, what) { if (e.k === 'cat') { e.items.forEach(x => this.lvalue(x, scope, what)); return; } if (!['id', 'bit', 'part', 'dot'].includes(e.k)) fail(e, `${what} must go to a wire, not to an expression.`); }

  // ---- blocks with their own names
  block(scope, s) {
    if (!s.decls?.length && !s.name) return scope; const old = scope.blocks.get(s); if (old) return old; const inner = this.scope(`${scope.path}${s.name ?? `block${s.line}`}.`, scope); scope.blocks.set(s, inner); inner.label = s.name ?? null;
    for (const d of s.decls) if (d.k === 'param') this.param(d, inner, null); else { const sig = this.signal(inner, d.name, d.type, d, { isVar: true, dims: d.dims, inBlock: true, local: !!this.owner(scope) }); if (d.init) (inner.inits ??= []).push({ sig, e: d.init, d }); }
    if (s.name && !this.find(scope, s.name)) scope.items.set(s.name, { k: 'scope', scope: inner, line: s.line }); return inner;
  }
  /** The names inside a function or task, one set per copy of the module. */
  body(it) {
    if (it.inner) return it.inner; const f = it.f, inner = it.inner = this.scope(`${it.scope.path}${f.name}.`, it.scope); inner.isCall = true; inner.auto = f.auto;
    if (f.k === 'func') inner.ret = this.signal(inner, f.name, f.type, f, { isVar: true, local: true });
    const plain = f.args.map(a => ({ a, again: f.decls.find(d => d.name === a.name) })); inner.args = plain.map(({ a, again }) => this.signal(inner, a.name, again && !a.type.range ? { ...again.type, range: again.type.range ?? a.type.range } : a.type, a, { isVar: true, local: true, dir: a.dir }));
    for (const d of f.decls) { if (f.args.some(a => a.name === d.name)) continue; if (d.k === 'param') this.param(d, inner, null); else this.signal(inner, d.name, d.type, d, { isVar: true, local: true, dims: d.dims }); } return inner;
  }
  callee(e, scope, kind) { const it = this.find(scope, e.name, true) ?? this.find(scope, e.name); if (it?.k === kind) { if (e.args.length !== it.f.args.length) fail(e, `${e.name} takes ${it.f.args.length} value${it.f.args.length === 1 ? '' : 's'}, but ${e.args.length} ${e.args.length === 1 ? 'is' : 'are'} given.`); return it; } fail(e, it ? it.k === 'task' ? `${e.name} is a task, so it gives no value.` : it.k === 'func' ? `${e.name} is a function. Use its value: x = ${e.name}(...).` : `${e.name} is not a ${kind === 'func' ? 'function' : 'task'}.` : `${kind === 'func' ? 'Function' : 'Task'} ${e.name} is not defined.`); }

  // ---- what a name with its selects stands for
  /** { sig, idx, sel } or { v, sel } for a constant. sel = { w, lo } when fixed, else { w, i, neg, off }: the lowest bit is off ± i. */
  ref(e, scope) {
    const old = scope.refs.get(e); if (old) return old; const chain = []; let b = e; while (b.k === 'bit' || b.k === 'part' || b.k === 'dot') { chain.unshift(b); b = b.a; }
    if (b.k !== 'id') { if (b.k === 'cat' && chain.length === 1 && e.k !== 'dot') { const r = { expr: b, ...this.select({ w: this.size(b, scope).w, msb: this.size(b, scope).w - 1, lsb: 0, name: 'these braces' }, e, scope) }; scope.refs.set(e, r); return r; } fail(e, 'Only a named signal can be indexed here.'); }
    let it = this.find(scope, b.name), name = b.name; if (!it) { let s = scope; while (s.parent || s.up) s = s.parent ?? s.up; if (s.name === b.name && chain.length) it = { k: 'scope', scope: s }; }
    if (!it) fail(b, `${b.name} is not declared.${this.near(b.name, scope)}`); const idx = []; let sel = null;
    for (const c of chain) {
      if (it.k === 'scopes') { if (c.k !== 'bit') fail(c, `${name} is a generate loop. Pick one copy, such as ${name}[0].`); const i = this.int(c.i, scope, `The index of ${name}`), s = it.list.get(i); if (!s) fail(c, `${name}[${i}] does not exist.`); it = { k: 'scope', scope: s }; continue; }
      if (it.k === 'scope') { if (c.k !== 'dot') fail(c, `${name} is a block, not a signal.`); const next = it.scope.items.get(c.name); if (!next) fail(c, `${name} has no signal ${c.name}.`); it = next; name = c.name; continue; }
      if (c.k === 'dot') fail(c, `${name} has no part named ${c.name}.`);
      if (it.k === 'sig' && idx.length < it.sig.dims.length) { if (c.k !== 'bit') fail(c, `${name} is a memory. Pick one word first, such as ${name}[0].`); idx.push(c.i); continue; }
      if (sel) fail(c, `Not supported: selecting bits of ${name} twice. Put the first part in a wire.`); const of = it.k === 'sig' ? it.sig : it.k === 'param' ? { w: it.v.w, msb: it.v.w - 1, lsb: 0, name } : fail(c, `${name} cannot be indexed.`);
      if (of.w === 1 && it.k === 'sig' && c.k === 'bit' && of.msb === 0 && of.lsb === 0 && !of.ranged && this.fixed(c.i, scope) !== 0) fail(c, `${name} is 1 bit wide, so it cannot be indexed. Declare it with a range such as [3:0].`); sel = this.select(of, c, scope);
    }
    if (it.k === 'genvar') fail(b, `${name} is a genvar. It has a value only inside its generate loop.`);
    if (it.k !== 'sig' && it.k !== 'param') fail(b, `${name} is ${it.k === 'func' ? 'a function. Give it its inputs in brackets' : it.k === 'task' ? 'a task' : it.k === 'type' ? 'a type' : 'a block'}, not a signal.`);
    const r = it.k === 'param' ? { v: it.v, sel } : { sig: it.sig, idx, sel }; scope.refs.set(e, r); return r;
  }
  /** Checks that lhs may get a value here and gives what it stands for. how is 'assign', '=' or '<='. */
  settable(lhs, scope, how, input) {
    if (!['id', 'bit', 'part', 'dot'].includes(lhs.k)) fail(lhs, 'The left side must be a signal.'); const r = this.ref(lhs, scope), { sig } = r; if (!sig) fail(lhs, `${lhs.name ?? 'This'} is a constant, so it cannot be given a value.`); if (r.idx.length < sig.dims.length) fail(lhs, `${sig.name} is a memory. Give a value to one word at a time, such as ${sig.name}[0].`);
    if (sig.port === 'input' && !input) fail(lhs, `${sig.name} is an input, so this module cannot give it a value.`);
    if (how === 'assign') { if (sig.isVar && !input && !/\.sv$/i.test(lhs.file)) fail(lhs, `${sig.name} is a reg, so assign cannot drive it. Declare it as a wire, or set it inside an always block.`); } else if (!sig.isVar) fail(lhs, `${sig.name} gets its value inside a block, so it must be a reg. Write ${sig.port ? 'output reg' : 'reg'} ${sig.w > 1 ? `[${sig.msb}:${sig.lsb}] ` : ''}${sig.name}.`);
    return r;
  }
  near(name, scope) { const low = name.toLowerCase(); for (let s = scope; s; s = s.parent) for (const n of s.items.keys()) if (n !== name && n.toLowerCase() === low) return ` Did you mean ${n}? Capital letters count.`; return ''; }
  fixed(e, scope) { const v = this.tryConst(e, scope); const n = v && V.num(v); return n === null || n === undefined || v.real ? null : Number(n); }
  select(of, c, scope) {
    const down = of.msb >= of.lsb, out = (n) => fail(c, `${of.name}[${n}] does not exist. ${of.name} goes from ${of.msb} to ${of.lsb}.`), inside = (n) => (down ? n <= of.msb && n >= of.lsb : n >= of.msb && n <= of.lsb), pos = (n) => (down ? n - of.lsb : of.lsb - n);
    if (c.k === 'bit') { const n = this.fixed(c.i, scope); if (n !== null) { if (!inside(n)) out(n); return { w: 1, lo: pos(n) }; } return { w: 1, i: c.i, neg: !down, off: down ? -of.lsb : of.lsb }; }
    if (c.how === ':') { const l = this.int(c.l, scope, 'A range'), r = this.int(c.r, scope, 'A range'); if (!inside(l)) out(l); if (!inside(r)) out(r); if (pos(l) < pos(r)) fail(c, `Turn this range around: ${of.name}[${r}:${l}].`); return { w: pos(l) - pos(r) + 1, lo: pos(r) }; }
    const w = this.int(c.r, scope, 'The width after ' + c.how + ':'); if (w < 1) fail(c, 'A part needs at least 1 bit.'); const n = this.fixed(c.l, scope), up = c.how === '+', off = down ? (up ? -of.lsb : 1 - w - of.lsb) : up ? of.lsb - w + 1 : of.lsb;
    if (n !== null) { const lo = down ? n + off : off - n; if (lo < 0 || lo + w > of.w) out(n); return { w, lo }; } return { w, i: c.l, neg: !down, off };
  }

  // ---- widths, as the standard sets them
  size(e, scope) { let r = scope.sizes.get(e); if (!r) { r = this.measure(e, scope); scope.sizes.set(e, r); } return r; }
  measure(e, scope) {
    const S = (x) => this.size(x, scope);
    switch (e.k) {
      case 'num': return { w: e.w, s: e.s }; case 'str': return { w: 8 * Math.max(1, e.v.length), s: false }; case 'fill': return { w: 1, s: false, fill: true }; case 'real': return { w: 64, s: true, real: true };
      case 'id': case 'bit': case 'part': case 'dot': { const r = this.ref(e, scope); if (r.sig && r.idx.length < r.sig.dims.length) fail(e, `${r.sig.name} is a memory. Pick one word of it, such as ${r.sig.name}[0].`); if (r.sel) return { w: r.sel.w, s: false }; if (r.expr) return { w: r.w, s: false }; return r.sig ? { w: r.sig.w, s: r.sig.s, real: r.sig.base === 'real' } : { w: r.v.w, s: r.v.s, real: r.v.real }; }
      case 'un': { const a = S(e.a); return '+-~'.includes(e.op) ? a : { w: 1, s: false }; }
      case 'bin': { const a = S(e.a), b = S(e.b); if (['&&', '||', '==', '!=', '===', '!==', '<', '<=', '>', '>='].includes(e.op)) return { w: 1, s: false }; if (['<<', '>>', '<<<', '>>>', '**'].includes(e.op)) return { ...a, real: a.real || (e.op === '**' && b.real) }; return { w: Math.max(a.w, b.w), s: a.s && b.s, real: a.real || b.real }; }
      case 'tern': { S(e.c); const a = S(e.a), b = S(e.b); return { w: Math.max(a.w, b.w), s: a.s && b.s, real: a.real || b.real }; }
      case 'cat': { let w = 0; for (const x of e.items) { if (x.k === 'num' && !x.sized) fail(x, 'A number inside { } needs its width, such as 1\'b0.'); w += S(x).w; } return { w, s: false }; }
      case 'rep': { const n = this.int(e.n, scope, 'The number of repetitions'); if (n < 1) fail(e, 'A repetition needs at least 1 copy.'); const w = n * e.items.reduce((t, x) => t + S(x).w, 0); if (w > MAX_BITS) fail(e, `${w} bits is too wide.`); return { w, s: false }; }
      case 'cast': { const a = S(e.a); if (e.type) { const [w, s] = this.shape(e.type, scope); return { w, s }; } const w = this.int(e.size, scope, 'The width of this cast'); if (w < 1) fail(e, 'A cast needs at least 1 bit.'); return { w, s: a.s }; }
      case 'call': { const it = this.callee(e, scope, 'func'), b = this.body(it); return { w: b.ret.w, s: b.ret.s, real: b.ret.base === 'real' }; }
      case 'sys': {
        const a = e.args; if (e.name === '$signed' || e.name === '$unsigned') { if (a.length !== 1) fail(e, `${e.name} takes one value.`); return { w: S(a[0]).w, s: e.name === '$signed' }; }
        if (e.name === '$time') return { w: 64, s: false }; if (e.name === '$stime') return { w: 32, s: false }; if (e.name === '$realtime') return { w: 64, s: true, real: true }; if (['$clog2', '$bits', '$random', '$countones', '$rtoi'].includes(e.name)) return { w: 32, s: true }; if (['$urandom', '$urandom_range'].includes(e.name)) return { w: 32, s: false }; if (e.name === '$itor') return { w: 64, s: true, real: true };
        fail(e, `Not supported: ${e.name}.`);
      }
    }
    fail(e, 'This expression is not understood.');
  }
  /** The width a value really needs: plain numbers such as 1 count only their own bits. */
  known(e, scope) { if (e.k === 'sys' && e.name === '$time') return 1; if (e.k === 'num' && !e.sized) return Math.max(1, e.a.toString(2).length); const S = (x) => this.known(x, scope), n = e.k === 'bin' ? this.fixed(e.b, scope) : null; if (n > 0 && e.op === '%') return Math.min(S(e.a), Math.max(1, (n - 1).toString(2).length)); if (n > 0 && e.op === '/') return Math.max(1, S(e.a) - n.toString(2).length + 1); if (e.k === 'bin' && e.op === '&' && (n !== null || this.fixed(e.a, scope) !== null)) return Math.min(S(e.a), S(e.b)); if (e.k === 'bin' && !['<<', '>>', '<<<', '>>>', '**'].includes(e.op) && this.size(e, scope).w > 1) return Math.max(S(e.a), S(e.b)); if (e.k === 'bin' && ['<<', '<<<'].includes(e.op)) return S(e.a); if (e.k === 'bin' && ['>>', '>>>'].includes(e.op)) return Math.max(1, S(e.a) - (n ?? S(e.a))); if (e.k === 'tern') return Math.max(S(e.a), S(e.b)); if (e.k === 'un' && '+-~'.includes(e.op)) return S(e.a); if (e.k === 'id' || e.k === 'dot') { const r = this.ref(e, scope); if (r.v && !r.sel) return Math.max(1, r.v.a.toString(2).length); if (r.sig && r.sig.w === 32 && r.sig.base === 'integer') return 1; } return this.size(e, scope).w; }

  // ---- constants
  constant(e, scope, what) { const v = this.tryConst(e, scope); if (!v) fail(e, `${what} must be a constant.`); return v; }
  int(e, scope, what) { const v = this.constant(e, scope, what), n = v.real ? Math.round(v.real) : V.num(v); if (n === null) fail(e, `${what} contains x or z.`); return Number(n); }
  tryConst(e, scope, store) { const { w, s } = this.size(e, scope); return this.tryAt(e, scope, w, s, store); }
  tryAt(e, scope, w, s, store) { this.steps = 0; try { return this.eval(e, scope, w, s, store); } catch (x) { if (x === NOT_CONST) return null; if (x instanceof RangeError) fail(e, 'A function here calls itself too many times.'); throw x; } }
  /** A case compares everything at the widest width in it. */
  caseSize(s, scope) { const all = [s.e, ...s.items.flatMap(i => i.labels ?? [])].map(e => this.size(e, scope)); return { w: Math.max(...all.map(z => z.w)), s: all.every(z => z.s) }; }
  evalSelf(e, scope, store) { const { w, s } = this.size(e, scope); return this.eval(e, scope, w, s, store); }
  /** The value of e at width w. store maps signals to known values; an unknown one ends the attempt. */
  eval(e, scope, w, s, store) {
    const go = (x, W = w, S = s) => this.eval(x, scope, W, S, store), self = (x) => this.evalSelf(x, scope, store);
    switch (e.k) {
      case 'num': return V.resize(e, w, s && e.s); case 'str': return V.resize(V.text(e.v), w, false); case 'fill': return { a: e.v === '1' || e.v === 'x' ? V.ones(w) : 0n, b: e.v === 'x' || e.v === 'z' ? V.ones(w) : 0n, w, s };
      case 'real': return { ...V.val(V.nearest(e.v), w, true), real: e.v };
      case 'id': case 'bit': case 'part': case 'dot': {
        const r = this.ref(e, scope); let v = r.v ?? (r.expr ? this.evalSelf(r.expr, scope, store) : store?.get(this.root(r.sig))); if (r.sig?.dims.length) throw NOT_CONST; if (!v) throw NOT_CONST; const sel = r.sel ?? (r.expr ? r : null); if (!sel) return v.real !== undefined ? v : V.resize(v, w, s && v.s);
        let lo = sel.lo; if (lo === undefined) { const i = V.num(self(sel.i)); if (i === null) return V.resize(V.allX(sel.w), w, false); lo = sel.off + (sel.neg ? -Number(i) : Number(i)); } return V.resize(V.slice(v, lo, sel.w), w, false);
      }
      case 'un': { if (e.op === '+') return go(e.a); if (e.op === '-') { const x = go(e.a); return x.real !== undefined ? { ...x, real: -x.real } : V.binary('-', V.val(0n, w, s), x, w, s); } if (e.op === '~') return V.invert(go(e.a)); return V.resize(V.reduce(e.op, self(e.a)), w, false); }
      case 'bin': {
        const op = e.op, near = (x) => ({ ...V.val(V.nearest(x), w, true), real: x }); if (this.size(e.a, scope).real || this.size(e.b, scope).real) {
          if (op !== '&&' && op !== '||') {
            const [p, q] = [self(e.a), self(e.b)].map(v => v.real ?? Number(V.num(v))), r = { '+': p + q, '-': p - q, '*': p * q, '/': p / q, '**': p ** q, '==': p === q, '!=': p !== q, '<': p < q, '<=': p <= q, '>': p > q, '>=': p >= q }[op];
            if (r === undefined) fail(e, `${op} does not work on real numbers.`); return typeof r === 'boolean' ? V.val(r ? 1n : 0n, w) : near(r);
          }
        }
        if (op === '&&' || op === '||') return V.resize(V.logic(op, self(e.a), self(e.b)), w, false);
        if (['==', '!=', '===', '!==', '<', '<=', '>', '>='].includes(op)) { const a = this.size(e.a, scope), b = this.size(e.b, scope), W = Math.max(a.w, b.w), S = a.s && b.s; return V.resize(V.compare(op, go(e.a, W, S), go(e.b, W, S), S), w, false); }
        if (['<<', '>>', '<<<', '>>>'].includes(op)) return V.shift(op, go(e.a), self(e.b)); if (op === '**') return V.power(go(e.a), self(e.b), w, s);
        return V.binary(op, go(e.a), go(e.b), w, s);
      }
      case 'tern': { const c = V.truth(self(e.c)); return c === null ? V.merge(go(e.a), go(e.b)) : go(c ? e.a : e.b); }
      case 'cat': return V.resize(V.join(e.items.map(self)), w, false); case 'rep': { const one = V.join(e.items.map(self)); return V.resize(V.join(Array(this.int(e.n, scope, 'The number of repetitions')).fill(one)), w, false); }
      case 'cast': { const z = this.size(e, scope), a = this.size(e.a, scope); return V.resize(V.resize(this.eval(e.a, scope, Math.max(a.w, z.w), a.s, store), z.w, z.s), w, s && z.s); }
      case 'sys': {
        if (e.name === '$signed' || e.name === '$unsigned') { const v = self(e.args[0]); return V.resize({ ...v, s: e.name === '$signed' }, w, s && e.name === '$signed'); } if (e.name === '$bits') return V.val(BigInt(this.size(e.args[0], scope).w), w, s);
        if (e.name === '$clog2') { const n = self(e.args[0]).a; return V.val(BigInt(n > 1n ? (n - 1n).toString(2).length : 0), w, s); } if (e.name === '$countones') return V.val(BigInt(self(e.args[0]).a.toString(2).replace(/0/g, '').length), w, s); if (e.name === '$rtoi') { const v = self(e.args[0]); return V.val(BigInt(Math.trunc(v.real ?? 0)), w, s); } throw NOT_CONST;
      }
      case 'call': { const it = this.callee(e, scope, 'func'), inner = this.body(it), mine = new Map(); inner.args.forEach((a, k) => mine.set(a, this.evalFor(a.w, a.s, e.args[k], scope, store))); if (++this.steps > 200000) fail(e, `${e.name} does not come to an end.`); this.exec(it.f.body, inner, mine); return V.resize(mine.get(inner.ret) ?? V.allX(inner.ret.w, inner.ret.s), w, s && inner.ret.s); }
    }
    throw NOT_CONST;
  }
  steps = 0;
  evalFor(w, s, e, scope, store) { const z = this.size(e, scope); return V.resize(this.eval(e, scope, Math.max(w, z.w), z.s, store), w, s); }
  /** Runs a function body on constants. */
  exec(s, scope, store) {
    if (!s) return null; if (++this.steps > 200000) fail(s, 'This loop does not come to an end. Check its condition and step.');
    switch (s.k) {
      case 'null': return null; case 'block': { const inner = this.block(scope, s); for (const x of s.body) { const r = this.exec(x, inner, store); if (r) { if (r !== 'return' && r === s.name) return null; return r; } } return null; }
      case 'if': return V.truth(this.evalSelf(s.c, scope, store)) ? this.exec(s.a, scope, store) : this.exec(s.b, scope, store);
      case 'case': { const z = this.caseSize(s, scope), v = this.eval(s.e, scope, z.w, z.s, store), hit = s.items.find(i => i.labels?.some(l => { const x = this.eval(l, scope, z.w, z.s, store), care = s.kind === 'casez' ? ~(x.b & ~x.a) : s.kind === 'casex' ? ~x.b : ~0n; return !(((x.a ^ v.a) | (x.b ^ v.b)) & care); })) ?? s.items.find(i => !i.labels); return hit ? this.exec(hit.body, scope, store) : null; }
      case 'for': for (this.exec(s.init, scope, store); V.truth(this.evalSelf(s.cond, scope, store)); this.exec(s.step, scope, store)) { const r = this.exec(s.body, scope, store); if (r === 'break') break; if (r && r !== 'continue') return r; if (++this.steps > 200000) fail(s, 'This loop does not come to an end. Check its condition and step.'); } return null;
      case 'while': while (!s.c || V.truth(this.evalSelf(s.c, scope, store))) { const r = this.exec(s.body, scope, store); if (r === 'break') break; if (r && r !== 'continue') return r; if (++this.steps > 200000) fail(s, 'This loop does not come to an end.'); } return null;
      case 'repeat': for (let n = Number(this.evalSelf(s.n, scope, store).a); n > 0; n--) { const r = this.exec(s.body, scope, store); if (r === 'break') break; if (r && r !== 'continue') return r; } return null;
      case 'disable': return s.name; case 'break': case 'continue': return s.k; case 'return': { if (s.e) { const f = this.owner(scope); store.set(f.ret, this.evalFor(f.ret.w, f.ret.s, s.e, scope, store)); } return 'return'; }
      case 'asg': { this.put(s.lhs, scope, this.evalFor(this.size(s.lhs, scope).w, this.size(s.rhs, scope).s, s.rhs, scope, store), store); return null; }
    }
    throw NOT_CONST;
  }
  owner(scope) { while (scope && !scope.isCall) scope = scope.parent; return scope; }
  put(lhs, scope, v, store) {
    if (lhs.k === 'cat') { let hi = v.w; for (const x of lhs.items) { const w = this.size(x, scope).w; hi -= w; this.put(x, scope, V.slice(v, hi, w), store); } return; }
    const r = this.ref(lhs, scope), sig = r.sig && this.root(r.sig); if (!sig || sig.dims.length || (!sig.local && !sig.inBlock)) throw NOT_CONST; if (!r.sel) { store.set(sig, V.resize(v, sig.w, r.sig.s)); return; }
    let lo = r.sel.lo; if (lo === undefined) { const i = V.num(this.evalSelf(r.sel.i, scope, store)); if (i === null) return; lo = r.sel.off + (r.sel.neg ? -Number(i) : Number(i)); } if (lo < 0 || lo + v.w > sig.w) return;
    const old = store.get(sig) ?? V.allX(sig.w, sig.s), m = V.ones(v.w) << BigInt(lo); store.set(sig, { ...old, a: (old.a & ~m) | (v.a << BigInt(lo)), b: (old.b & ~m) | (v.b << BigInt(lo)) });
  }
}
const SHARED = /^(w|tri)(and|or)$|^tri[01]$/;
const at = (t) => ({ file: t.file, line: t.line });
