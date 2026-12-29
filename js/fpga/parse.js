// Verilog tokens to a tree of modules. Reads Verilog-2001, plus the SystemVerilog a first course meets.
import { tokens, VerilogError, SV_ONLY } from './lex.js';

const NETS = new Set(['wire', 'tri', 'tri0', 'tri1', 'wand', 'wor', 'triand', 'trior', 'supply0', 'supply1']);
const VARS = { reg: 1, logic: 1, bit: 1, integer: 32, time: 64, byte: 8, shortint: 16, int: 32, longint: 64 };
const GATES = new Set(['and', 'nand', 'or', 'nor', 'xor', 'xnor', 'buf', 'not', 'bufif0', 'bufif1', 'notif0', 'notif1']);
const LEVEL = { '||': 1, '&&': 2, '|': 3, '^': 4, '~^': 4, '^~': 4, '&': 5, '==': 6, '!=': 6, '===': 6, '!==': 6, '<': 7, '<=': 7, '>': 7, '>=': 7, '<<': 8, '>>': 8, '<<<': 8, '>>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10, '**': 11 };
const UNARY = new Set(['+', '-', '!', '~', '&', '~&', '|', '~|', '^', '~^', '^~']);
const NO = { specify: 'specify blocks', primitive: 'user-defined primitives', table: 'user-defined primitives', defparam: 'defparam. Set the value with #( ) where the module is placed', struct: 'struct', union: 'union', interface: 'interfaces', class: 'classes', package: 'packages', import: 'packages', program: 'program blocks',
  assert: 'assertions', foreach: 'foreach loops', nmos: 'transistor switches', pmos: 'transistor switches', cmos: 'transistor switches', tran: 'transistor switches', trireg: 'trireg nets', force: 'force', release: 'release', deassign: 'deassign' };

/** Parses the files { name: text } and returns { modules: Map, order, included }. Throws VerilogError. */
export function parse(files) {
  const env = { macros: new Map(), files: new Map(Object.entries(files)), included: new Set(), nettype: 'wire', depth: 0 }, modules = new Map(); let scale = null;
  for (const [name, text] of env.files) {
    if (!/\.(v|sv|vl)$/i.test(name)) continue;
    env.nettype = 'wire';
    const list = tokens(name, text, env), end = { t: 'eof', v: 'the end of the file', file: name, line: text.split('\n').length };
    for (const m of new Parser(list, end, /\.sv$/i.test(name)).file()) {
      if (m.scale) scale = m.scale; m.scale = scale; m.strict = env.nettype === 'none';
      const old = modules.get(m.name); if (old) throw new VerilogError(m, `Module ${m.name} is already defined in ${old.file}, line ${old.line}. Remove one of them.`);
      modules.set(m.name, m);
    }
  }
  // a file that others include has been read with them already
  return { modules, included: env.included };
}

class Parser {
  constructor(list, end, sv) { this.l = list; this.i = 0; this.end = end; this.sv = sv; this.types = new Set(); }
  get p() { return this.l[this.i] ?? this.end; }
  ahead(n = 1) { return this.l[this.i + n] ?? this.end; }
  is(v) { const p = this.p; return p.v === v && (p.t === 'op' || p.t === 'kw'); }
  eat(v) { if (this.is(v)) { this.i++; return true; } return false; }
  at() { const { file, line } = this.p; return { file, line }; }
  fail(text, at = this.p) { throw new VerilogError(at, text); }
  show(t = this.p) { return t.t === 'eof' ? 'the end of the file' : t.t === 'num' ? 'this number' : t.t === 'str' ? `"${t.v}"` : t.v; }
  /** Expects a symbol or word; the message points at the end of the line that lacks it. */
  need(v, where) {
    if (this.eat(v)) return; const p = this.p, prev = this.l[this.i - 1];
    if (p.t === 'id' && SV_ONLY.has(p.v) && !this.sv) this.fail(`${p.v} is SystemVerilog. Rename the file so that it ends in .sv.`);
    if (NO[p.v] && p.t === 'kw') this.fail(`Not supported: ${NO[p.v]}.`);
    if (v === ')' && this.is('=')) this.fail('= gives a value. Use == to compare.');
    if (prev?.t === 'num' && p.t === 'id' && /^s?[bodh][\da-f_xz]+$/i.test(p.v)) this.fail(`A number with a base needs a quote mark, such as 8'${p.v}.`);
    if (prev && prev.line !== p.line && (v === ';' || v === ')' || v === ',')) this.fail(`${v} is missing at the end of this line${where ? ', ' + where : ''}.`, prev);
    this.fail(`Expected ${v}${where ? ' ' + where : ''} before ${this.show()}.`);
  }
  name(what) {
    const p = this.p, n = this.ahead();
    if (p.t === 'id' && !this.sv && SV_ONLY.has(p.v) && (n.t === 'id' || (p.v === 'logic' && n.v === '['))) this.fail(`${p.v} is SystemVerilog. Rename the file so that it ends in .sv.`);
    if (p.t === 'id') { this.i++; return p.v; }
    if (p.t === 'kw') this.fail(`${p.v} is a Verilog word, so it cannot be the name of ${what}.`);
    this.fail(`Expected the name of ${what} before ${this.show()}.`);
  }

  // ---- modules
  *file() {
    let scale = null;
    while (this.p.t !== 'eof') {
      const p = this.p; if (p.t === 'timescale') { scale = p.v; this.i++; continue; }
      if (this.eat(';')) continue;
      if (this.is('typedef')) { this.fail('Not supported: a typedef outside a module. Move it inside the module.'); }
      if (!this.is('module') && !this.is('macromodule')) { if (NO[p.v]) this.fail(`Not supported: ${NO[p.v]}.`); this.fail(p.v === 'endmodule' ? 'This endmodule has no module before it.' : `Expected module before ${this.show()}. Every statement must be inside a module.`); }
      const m = this.module(); m.scale = scale; yield m;
    }
  }
  module() {
    const m = { ...this.at(), params: [], ports: [], items: [], types: new Map() }; this.i++; this.eat('automatic'); this.eat('static'); this.types = new Set(); m.name = this.name('a module'); m.endName = null;
    if (this.eat('#')) { this.need('('); if (!this.is(')')) { let last = null; do { const more = this.param(last); m.params.push(more); last = more; } while (this.eat(',')); } this.need(')', 'after the parameters'); }
    if (this.eat('(')) { if (!this.is(')')) this.ports(m); this.need(')', 'after the ports'); }
    this.need(';', 'after the module header');
    while (!this.is('endmodule')) { if (this.p.t === 'eof' || this.is('module')) this.fail(`Module ${m.name} is never closed. Add endmodule.`, m); this.item(m.items, m); }
    this.i++; this.label(); return m;
  }
  label() { if (this.eat(':')) this.name('this block'); }
  /** One parameter of a header list; a bare name continues the type before it. */
  param(last) {
    const at = this.at(), kw = this.is('parameter') || this.is('localparam'), local = this.is('localparam') || (!kw && !!last?.local); if (kw) this.i++;
    const type = !kw && last && this.p.t === 'id' ? last.type : this.type(true), name = this.name('a parameter'); this.need('=', 'and a value'); return { ...at, name, type, local, value: this.expr() };
  }
  /** signed, [range] and a variable word. null when nothing of it is there. */
  type(loose) {
    const t = { signed: false, range: null, base: null, named: null }; let any = false;
    if (this.p.t === 'kw' && (this.p.v in VARS)) { t.base = this.p.v; this.i++; any = true; if (VARS[t.base] > 1) t.signed = t.base !== 'time'; } else if (this.p.t === 'kw' && (this.p.v === 'real' || this.p.v === 'realtime')) { t.base = 'real'; this.i++; any = true; } else if (this.p.t === 'id' && this.types.has(this.p.v)) { t.named = this.p.v; this.i++; return t; }
    if (this.eat('signed')) { t.signed = true; any = true; } else if (this.eat('unsigned')) { t.signed = false; any = true; }
    if (this.is('[')) { t.range = this.range(); any = true; if (this.is('[')) this.fail('Not supported: a second packed range. Use a memory such as reg [7:0] m [0:3].'); }
    return any || loose ? t : null;
  }
  range() { const at = this.at(); this.need('['); const l = this.expr(); this.need(':', 'in the range'); const r = this.expr(); this.need(']', 'after the range'); return { ...at, l, r }; }
  dims() { const d = []; while (this.is('[')) { const at = this.at(); this.i++; const l = this.expr(); if (this.eat(':')) d.push({ ...at, l, r: this.expr() }); else if (this.sv) d.push({ ...at, l: { k: 'num', a: 0n, b: 0n, w: 32, s: true, ...at }, r: { k: 'bin', op: '-', a: l, b: { k: 'num', a: 1n, b: 0n, w: 32, s: true, ...at }, ...at } }); else this.fail('A memory needs a range such as [0:15].', at); this.need(']'); } return d; }
  ports(m) {
    let last = null;
    do {
      const at = this.at(), dir = ['input', 'output', 'inout'].find(d => this.eat(d));
      if (!dir && !last) { // module m(a, b); with the directions given below
        do { const at = this.at(); if (this.is('.')) this.fail('Not supported: a port written as .name(expression) in the header.'); m.ports.push({ ...at, name: this.name('a port'), dir: null }); } while (this.eat(',')); return;
      }
      if (dir) last = { dir, ...this.portType(dir) };
      else if (this.p.t !== 'id' || this.types.has(this.p.v)) last = { dir: last.dir, ...this.portType(last.dir) };
      const name = this.name('a port'), dims = this.dims(), init = this.eat('=') ? this.expr() : null; if (dims.length) this.fail('A port cannot be a memory.', at);
      m.ports.push({ ...at, name, ...last, init });
    } while (this.eat(','));
  }
  portType(dir) { let net = null; if (this.p.t === 'kw' && NETS.has(this.p.v)) { net = this.p.v; if (net !== 'wire' && net !== 'tri') this.fail(`Not supported: a ${net} port. Use a wire.`); this.i++; } const type = this.type(true); if (type.base === 'real') this.fail('A port cannot be real.'); return { type, reg: !net && (!!type.base || !!type.named) && dir === 'output' }; }

  // ---- what may stand inside a module
  item(out, m) {
    const at = this.at(), p = this.p, v = p.v;
    if (p.t === 'timescale') { this.i++; return; }
    if (p.t === 'kw') {
      if (NO[v]) this.fail(`Not supported: ${NO[v]}.`);
      if (v === 'input' || v === 'output' || v === 'inout') return this.portDecl(m, out);
      if (v === 'parameter' || v === 'localparam') { let last = null; do { last = this.param(last); if (v === 'localparam') last.local = true; out.push({ k: 'param', ...last }); } while (this.eat(',')); this.need(';'); return; }
      if (NETS.has(v)) { this.i++; const type = this.netType(), delay = this.delay(); return this.declare(out, { net: v, type, delay }, at); }
      if (v in VARS || v === 'real' || v === 'realtime' || v === 'var' || v === 'const') { if (v === 'var' || v === 'const') this.i++; const type = this.type(); return this.declare(out, { net: null, type }, at); }
      if (v === 'event') { this.i++; return this.declare(out, { net: null, type: { signed: false, range: null, base: 'event', named: null } }, at); }
      if (v === 'genvar') { this.i++; do out.push({ k: 'genvar', ...this.at(), name: this.name('a genvar') }); while (this.eat(',')); this.need(';'); return; }
      if (v === 'typedef') return this.typedef(out);
      if (v === 'assign') { this.i++; const delay = this.delay(); do { const at = this.at(), lhs = this.primary(); this.need('=', 'in this assign'); out.push({ k: 'assign', ...at, lhs, rhs: this.expr(), delay }); } while (this.eat(',')); this.need(';', 'after the assign'); return; }
      if (v === 'always' || v === 'always_ff' || v === 'always_comb' || v === 'always_latch') { this.i++; out.push({ k: 'always', kind: v, ...at, body: this.stmt() }); return; }
      if (v === 'initial') { this.i++; out.push({ k: 'initial', ...at, body: this.stmt() }); return; }
      if (v === 'final') this.fail('Not supported: final blocks.');
      if (v === 'function') { out.push(this.func()); return; }
      if (v === 'task') { out.push(this.task()); return; }
      if (v === 'generate') { this.i++; while (!this.is('endgenerate')) { if (this.p.t === 'eof') this.fail('This generate is never closed. Add endgenerate.', at); this.item(out, m); } this.i++; return; }
      if (v === 'for') return void out.push(this.genFor(m));
      if (v === 'if') return void out.push(this.genIf(m));
      if (v === 'case') return void out.push(this.genCase(m));
      if (v === 'begin') return void out.push(this.genBlock(m));
      if (GATES.has(v)) return this.gates(out);
      this.fail(v === 'else' ? 'This else has no if before it.' : v === 'end' ? 'This end has no begin before it.' : `${v} cannot stand here, directly inside a module.`);
    }
    if (p.t === 'op' && v === ';') { this.i++; return; }
    if (p.t === 'id') {
      if (this.types.has(v)) { const type = this.type(); return this.declare(out, { net: null, type }, at); }
      const n = this.ahead();
      if (!this.sv && SV_ONLY.has(v) && (n.t === 'id' || n.v === '[' || /^(always_|typedef|enum)/.test(v))) this.fail(`${v} is SystemVerilog. Rename the file so that it ends in .sv.`);
      if (n.t === 'id' || n.v === '#' || n.v === '(') return this.instances(out);
      if (n.v === '=' || n.v === '<=' || n.v === '[' || n.v === '++') this.fail(`${v} is given a value outside a block. Write assign ${v} = ..., or put it inside an always block.`);
    }
    if (p.t === 'sys') this.fail(`${v} must be inside an initial or always block.`);
    this.fail(`${this.show()} is not expected here.`);
  }
  netType() { this.eat('vectored'); const l = this.is('logic'); if (l) this.i++; return this.type(true); }
  declare(out, d, at) { do { const here = this.at(), name = this.name('a signal'), dims = this.dims(), init = this.eat('=') ? this.expr() : null; out.push({ k: 'decl', ...d, ...here, name, dims, init }); } while (this.eat(',')); this.need(';', 'after this declaration'); }
  portDecl(m) {
    const dir = this.p.v; this.i++; const t = this.portType(dir);
    do {
      const at = this.at(), name = this.name('a port'), port = m.ports.find(q => q.name === name), init = this.eat('=') ? this.expr() : null;
      if (!port) this.fail(`${name} is not in the port list of module ${m.name}. Add it there.`, at); if (port.dir) this.fail(`Port ${name} is declared twice.`, at);
      Object.assign(port, at, { dir, ...t, init });
    } while (this.eat(',')); this.need(';', 'after the port');
  }
  typedef(out) {
    this.i++; const at = this.at();
    if (this.eat('enum')) {
      const type = this.type(true), items = []; if (!type.base && !type.range) { type.base = 'int'; type.signed = true; } this.need('{', 'after enum');
      do { const at = this.at(), name = this.name('a state'); if (this.is('[')) this.fail('Not supported: a numbered enum name.'); items.push({ ...at, name, value: this.eat('=') ? this.expr() : null }); } while (this.eat(',')); this.need('}', 'after the names');
      const name = this.name('this type'); this.need(';'); this.types.add(name); out.push({ k: 'typedef', ...at, name, type, items }); return;
    }
    if (NO[this.p.v]) this.fail(`Not supported: ${NO[this.p.v]}.`);
    const type = this.type(true), name = this.name('this type'); this.need(';'); this.types.add(name); out.push({ k: 'typedef', ...at, name, type, items: null });
  }
  instances(out) {
    const mod = this.name('a module'), params = this.eat('#') ? this.is('(') ? this.conns() : [{ ...this.at(), name: null, e: this.primary() }] : [];
    do { const at = this.at(); if (this.is('(')) this.fail(`This copy of ${mod} needs a name. Write ${mod} u1 (...).`); const name = this.name(`this copy of ${mod}`), range = this.is('[') ? this.range() : null; if (!this.is('(')) this.need('(', `after ${name}`); out.push({ k: 'inst', ...at, mod, params, name, range, conns: this.conns() }); } while (this.eat(',')); this.need(';', 'after this module');
  }
  /** (a, b) or (.x(a), .y(b)); .x alone and .* as in SystemVerilog. */
  conns() {
    const l = []; this.need('('); if (this.eat(')')) return l;
    do {
      const at = this.at(); if (this.eat('.*')) { l.push({ ...at, all: true }); continue; }
      if (this.eat('.')) { const name = this.name('a port'); if (this.eat('(')) { const e = this.is(')') ? null : this.expr(); this.need(')', `after port ${name}`); l.push({ ...at, name, e }); } else { if (!this.sv) this.fail(`Write .${name}(signal). The short form .${name} needs a .sv file.`); l.push({ ...at, name, e: { k: 'id', name, ...at } }); } } else l.push({ ...at, name: null, e: this.is(',') || this.is(')') ? null : this.expr() });
    } while (this.eat(',')); this.need(')', 'after the connections'); return l;
  }
  gates(out) {
    const type = this.p.v; this.i++; if (this.is('(') && /^(strong|weak|pull|supply|highz)/.test(this.ahead().v)) this.fail('Not supported: drive strengths.'); const delay = this.delay();
    do { const at = this.at(), name = this.p.t === 'id' ? this.name('a gate') : null; if (this.is('[')) this.fail('Not supported: an array of gates. Use a generate loop.'); this.need('('); const pins = []; do pins.push(this.expr()); while (this.eat(',')); this.need(')', 'after the gate pins'); if (pins.length < 2) this.fail(`A ${type} gate needs an output and at least one input.`, at); out.push({ k: 'gate', ...at, type, name, delay, pins }); } while (this.eat(',')); this.need(';', 'after this gate');
  }
  genBody(m) { if (this.is('begin')) return this.genBlock(m); const at = this.at(), items = []; this.item(items, m); return { k: 'genblock', ...at, name: null, items }; }
  genBlock(m) { const at = this.at(); this.need('begin'); const name = this.eat(':') ? this.name('this block') : null, items = []; while (!this.is('end')) { if (this.p.t === 'eof' || this.is('endmodule')) this.fail('This begin is never closed. Add end.', at); this.item(items, m); } this.i++; this.label(); return { k: 'genblock', ...at, name, items }; }
  genFor(m) { const at = this.at(); this.i++; this.need('('); this.eat('genvar'); const v = this.name('a genvar'); this.need('='); const init = this.expr(); this.need(';'); const cond = this.expr(); this.need(';'); const step = this.step(); this.need(')'); return { k: 'genfor', ...at, v, init, cond, step: step.rhs, body: this.genBody(m) }; }
  genIf(m) { const at = this.at(); this.i++; this.need('('); const c = this.expr(); this.need(')'); const a = this.eat(';') ? null : this.genBody(m); return { k: 'genif', ...at, c, a, b: this.eat('else') ? this.is('if') ? { k: 'genblock', ...this.at(), name: null, items: [this.genIf(m)] } : this.genBody(m) : null }; }
  genCase(m) { const at = this.at(); this.i++; this.need('('); const e = this.expr(); this.need(')'); const items = []; while (!this.eat('endcase')) { if (this.p.t === 'eof') this.fail('This case is never closed. Add endcase.', at); const labels = this.caseLabels(); items.push({ labels, body: this.eat(';') ? null : this.genBody(m) }); } return { k: 'gencase', ...at, e, items }; }

  // ---- functions and tasks
  func() {
    const at = this.at(); this.i++; const auto = this.eat('automatic') || (this.eat('static'), false), isVoid = this.eat('void'), type = isVoid ? null : this.funcType(), name = this.name('a function'), args = this.args(at), decls = [], body = []; this.need(';', 'after the function header');
    this.locals(decls, args); body.push(...this.starts(decls)); while (!this.is('endfunction')) { if (this.p.t === 'eof' || this.is('endmodule')) this.fail('This function is never closed. Add endfunction.', at); body.push(this.stmt()); } this.i++; this.label();
    if (!args.length && !isVoid && !this.sv) this.fail(`Function ${name} needs at least one input.`, at);
    return { k: isVoid ? 'task' : 'func', ...at, name, type, auto, args, decls, body: { k: 'block', ...at, decls: [], body } };
  }
  funcType() { const t = this.type(true); return t; }
  task() {
    const at = this.at(); this.i++; const auto = this.eat('automatic') || (this.eat('static'), false), name = this.name('a task'), args = this.args(at), decls = [], body = []; this.need(';', 'after the task header');
    this.locals(decls, args); body.push(...this.starts(decls)); while (!this.is('endtask')) { if (this.p.t === 'eof' || this.is('endmodule')) this.fail('This task is never closed. Add endtask.', at); body.push(this.stmt()); } this.i++; this.label(); return { k: 'task', ...at, name, auto, args, decls, body: { k: 'block', ...at, decls: [], body } };
  }
  args() {
    const l = []; if (!this.eat('(')) return l; if (this.eat(')')) return l; let last = { dir: 'input', type: { signed: false, range: null, base: null } };
    do { const at = this.at(), dir = ['input', 'output', 'inout'].find(d => this.eat(d)); if (dir || this.p.t !== 'id' || this.types.has(this.p.v)) last = { dir: dir ?? last.dir, type: this.type(true) }; l.push({ ...at, ...last, name: this.name('an argument') }); } while (this.eat(',')); this.need(')', 'after the arguments'); return l;
  }
  /** int n = 1; at the top of a function or task gives n that value at every call. */
  starts(decls) { return decls.filter(d => d.init).map(({ file, line, name, init }) => ({ k: 'asg', nb: false, file, line, lhs: { k: 'id', name, file, line }, rhs: init, delay: null })); }
  /** Declarations at the top of a function, task or named block. */
  locals(decls, args) {
    for (;;) {
      const at = this.at(), p = this.p;
      if (args && p.t === 'kw' && (p.v === 'input' || p.v === 'output' || p.v === 'inout')) { this.i++; const type = this.type(true); do args.push({ ...this.at(), dir: p.v, type, name: this.name('an argument') }); while (this.eat(',')); this.need(';'); continue; }
      if (p.t === 'kw' && (p.v === 'automatic' || p.v === 'static') && this.ahead().t === 'kw') { this.i++; continue; }
      if ((p.t === 'kw' && (p.v in VARS || p.v === 'real' || p.v === 'realtime')) || (p.t === 'id' && this.types.has(p.v) && this.ahead().t === 'id')) { this.declare(decls, { net: null, type: this.type() }, at); continue; }
      if (p.t === 'kw' && (p.v === 'parameter' || p.v === 'localparam')) { let last = null; do { last = this.param(last); last.local = true; decls.push({ k: 'param', ...last }); } while (this.eat(',')); this.need(';'); continue; }
      return;
    }
  }

  // ---- statements
  stmt() {
    const at = this.at(), p = this.p, v = p.v;
    if (p.t === 'kw') switch (v) {
      case 'begin': {
        this.i++; const name = this.eat(':') ? this.name('this block') : null, decls = [], body = []; this.locals(decls);
        while (!this.is('end')) { if (this.p.t === 'eof' || ['endmodule', 'endcase', 'endfunction', 'endtask', 'always', 'initial', 'assign'].some(w => this.is(w))) this.fail('This begin is never closed. Add end.', at); body.push(this.stmt()); if (this.sv) this.locals(decls); }
        this.i++; this.label(); return { k: 'block', ...at, name, decls, body };
      }
      case 'fork': {
        this.i++; const name = this.eat(':') ? this.name('this block') : null, decls = [], body = []; this.locals(decls); const end = () => ['join', 'join_any', 'join_none'].includes(this.p.v);
        while (!end()) { if (this.p.t === 'eof' || ['endmodule', 'end', 'endtask'].some(w => this.is(w))) this.fail('This fork is never closed. Add join.', at); body.push(this.stmt()); } const how = this.p.v; if (how !== 'join' && !this.sv) this.fail(`${how} is SystemVerilog. Rename the file so that it ends in .sv.`);
        this.i++; this.label(); return { k: 'block', ...at, name, decls, body: [{ k: 'fork', ...at, how, body }] };
      }
      case 'unique': case 'unique0': case 'priority': this.i++; return this.stmt();
      case 'if': { this.i++; this.need('(', 'after if'); const c = this.expr(); this.need(')', 'after the condition'); const a = this.stmt(); return { k: 'if', ...at, c, a, b: this.eat('else') ? this.stmt() : null }; }
      case 'case': case 'casez': case 'casex': {
        this.i++; this.need('(', `after ${v}`); const e = this.expr(); this.need(')'); const items = [];
        if (this.is('inside')) this.fail('Not supported: case inside.');
        while (!this.eat('endcase')) { if (this.p.t === 'eof' || this.is('endmodule') || this.is('end')) this.fail('This case is never closed. Add endcase.', at); const here = this.at(), labels = this.caseLabels(); items.push({ ...here, labels, body: this.stmt() }); }
        if (items.filter(t => !t.labels).length > 1) this.fail('This case has two default lines.', at); return { k: 'case', kind: v, ...at, e, items };
      }
      case 'for': {
        this.i++; this.need('('); let decl = null; if (this.p.t === 'kw' && this.p.v in VARS) decl = this.type(); const init = this.step(true); this.need(';', 'after the start of the loop'); const cond = this.expr(); this.need(';', 'after the loop condition'); const step = this.step(); this.need(')', 'after the loop step');
        const loop = { k: 'for', ...at, init, cond, step, body: this.stmt() }; if (!decl) return loop;
        return { k: 'block', ...at, name: null, decls: [{ k: 'decl', net: null, type: decl, ...at, name: init.lhs.name, dims: [], init: null }], body: [loop] };
      }
      case 'while': { this.i++; this.need('('); const c = this.expr(); this.need(')'); return { k: 'while', ...at, c, body: this.stmt() }; }
      case 'repeat': { this.i++; this.need('('); const n = this.expr(); this.need(')'); return { k: 'repeat', ...at, n, body: this.stmt() }; }
      case 'forever': this.i++; return { k: 'while', ...at, c: null, body: this.stmt() };
      case 'wait': { this.i++; if (this.is('fork')) this.fail('Not supported: fork and join.'); this.need('('); const c = this.expr(); this.need(')'); return { k: 'wait', ...at, c, body: this.stmt() }; }
      case 'disable': { this.i++; if (this.is('fork')) this.fail('Not supported: disable fork. Give the block a name and disable that.'); const name = this.name('a block'); this.need(';'); return { k: 'disable', ...at, name }; }
      case 'return': { this.i++; const e = this.is(';') ? null : this.expr(); this.need(';'); return { k: 'return', ...at, e }; }
      case 'break': case 'continue': this.i++; this.need(';'); return { k: v, ...at };
      case 'assign': this.fail('Not supported: assign inside a block. Write the value with = or <=.');
      case 'else': this.fail('This else has no if before it. A begin and end may be missing around the lines above.');
      default: if (NO[v]) this.fail(`Not supported: ${NO[v]}.`); if (v === 'endmodule' || v === 'always' || v === 'assign') this.fail(`A statement is missing before ${v}.`); this.fail(`${v} cannot stand inside a block.`);
    }
    if (this.eat(';')) return { k: 'null', ...at };
    if (this.is('#')) { const d = this.delay(); if (d.more) this.fail('A # in a block takes one time.', at); return { k: 'delay', ...at, d, body: this.eat(';') ? null : this.stmt() }; }
    if (this.is('@')) { const ev = this.events(); return { k: 'event', ...at, ev, body: this.eat(';') ? null : this.stmt() }; }
    if (this.eat('->')) { const e = this.primary(); this.need(';', 'after this event'); return { k: 'asg', event: true, nb: false, ...at, lhs: e, rhs: { k: 'un', op: '~', a: e, ...at }, delay: null }; }
    if (p.t === 'sys') { this.i++; const args = []; if (this.eat('(')) { if (!this.is(')')) do args.push(this.is(',') || this.is(')') ? null : this.expr()); while (this.eat(',')); this.need(')', `after ${v}`); } this.need(';', `after ${v}`); return { k: 'sys', ...at, name: v, args }; }
    if (this.eat('++') || this.eat('--')) { const op = this.l[this.i - 1].v[0], lhs = this.primary(); this.need(';'); return this.bump(at, lhs, op); }
    if (p.t !== 'id' && !this.is('{')) this.fail(`Expected a statement before ${this.show()}.`);
    if (p.t === 'id' && !this.sv && SV_ONLY.has(v) && this.ahead().t === 'id') this.fail(`${v} is SystemVerilog. Rename the file so that it ends in .sv.`);
    const lhs = this.primary();
    if (lhs.k === 'call') { this.need(';', `after ${lhs.name}`); return { k: 'call', ...at, name: lhs.name, args: lhs.args }; }
    if (lhs.k === 'id' && this.is(';')) { this.i++; return { k: 'call', ...at, name: lhs.name, args: [] }; }
    if (lhs.k === 'dot' && (this.is('(') || this.is(';'))) this.fail('Not supported: calling a task of another module.');
    const s = this.assignTail(at, lhs); this.need(';', 'after this statement'); return s;
  }
  bump(at, lhs, op) { return { k: 'asg', nb: false, ...at, lhs, rhs: { k: 'bin', op, a: lhs, b: { k: 'num', a: 1n, b: 0n, w: 32, s: true, ...at }, ...at }, delay: null }; }
  assignTail(at, lhs) {
    if (this.is('++') || this.is('--')) { const op = this.p.v[0]; if (!this.sv) this.fail(`${op}${op} is SystemVerilog. Write ... = ... ${op} 1, or rename the file so that it ends in .sv.`); this.i++; return this.bump(at, lhs, op); }
    const m = this.p.t === 'op' && this.p.v.match(/^(\+|-|\*|\/|%|&|\||\^|<<|>>|<<<|>>>)=$/); if (m) { if (!this.sv) this.fail(`${this.p.v} is SystemVerilog. Write the operation out, or rename the file so that it ends in .sv.`); this.i++; return { k: 'asg', nb: false, ...at, lhs, rhs: { k: 'bin', op: m[1], a: lhs, b: this.expr(), ...at }, delay: null }; }
    const nb = this.is('<='); if (!nb && !this.is('=')) this.need('=', `or <= after ${lhs.name ?? 'this'}`); this.i++;
    let delay = null; if (this.is('#')) delay = this.delay(); else if (this.is('@') || this.is('repeat')) this.fail('Not supported: an event inside an assignment. Put the @ before the statement.');
    return { k: 'asg', nb, ...at, lhs, rhs: this.expr(), delay };
  }
  step(first) { const at = this.at(); if (this.eat('++') || this.eat('--')) { const op = this.l[this.i - 1].v[0]; return this.bump(at, this.primary(), op); } const lhs = this.primary(); if (lhs.k !== 'id') this.fail('A loop must count with a plain variable.', at); const s = this.assignTail(at, lhs); if (s.nb) this.fail(`Use = here, not <=${first ? '' : ', in the loop step'}.`, at); return s; }
  caseLabels() { if (this.eat('default')) { this.eat(':'); return null; } const l = []; do l.push(this.expr()); while (this.eat(',')); this.need(':', 'after the case value'); return l; }
  /** #5, #(2, 5) for rise and fall, #(1:2:3) for the middle one. */
  delay() { if (!this.eat('#')) return null; if (this.eat('(')) { const l = []; do { let e = this.expr(); if (this.eat(':')) { e = this.expr(); this.need(':'); this.expr(); } l.push(e); } while (this.eat(',')); this.need(')'); return l.length > 1 ? { ...l[0], more: l.slice(1) } : l[0]; } const p = this.p; if (p.t === 'num' || p.t === 'real' || p.t === 'id') return this.primary(); this.fail('A delay needs a number after #.'); }
  /** After @: '*' or a list of { edge, e }. */
  events() {
    this.need('@'); if (this.eat('*')) return '*'; if (!this.is('(')) { if (this.p.t !== 'id') this.fail('Write @(posedge clk) or @(*).'); return [{ ...this.at(), edge: null, e: this.primary() }]; } this.need('('); if (this.eat('*')) { this.need(')'); return '*'; }
    const l = []; do { const at = this.at(), edge = this.eat('posedge') ? 'pos' : this.eat('negedge') ? 'neg' : null; l.push({ ...at, edge, e: this.expr() }); } while (this.eat('or') || this.eat(',')); this.need(')', 'after the event list'); return l;
  }

  // ---- expressions
  expr() { const at = this.at(), c = this.binary(1); if (!this.eat('?')) return c; const a = this.expr(); this.need(':', 'in ? :'); return { k: 'tern', ...at, c, a, b: this.expr() }; }
  binary(level) {
    let a = this.unary();
    for (;;) { const p = this.p, l = p.t === 'op' ? LEVEL[p.v] : 0; if (!l || l < level) return a; const at = this.at(); this.i++; a = { k: 'bin', ...at, op: p.v === '^~' ? '~^' : p.v, a, b: this.binary(l + 1) }; }
  }
  unary() { const p = this.p; if (p.t === 'op' && UNARY.has(p.v)) { const at = this.at(); this.i++; return { k: 'un', ...at, op: p.v === '^~' ? '~^' : p.v, a: this.unary() }; } return this.primary(); }
  primary() {
    const at = this.at(), p = this.p; let e;
    if (p.t === 'num') { this.i++; if (this.is("'")) return this.cast(at, { k: 'num', ...at, ...p.v }); return { k: 'num', ...at, ...p.v }; }
    if (p.t === 'real') { this.i++; return { k: 'real', ...at, v: p.v }; }
    if (p.t === 'str') { this.i++; return { k: 'str', ...at, v: p.v }; }
    if (p.t === 'fill') { this.i++; return { k: 'fill', ...at, v: p.v }; }
    if (p.t === 'sys') { this.i++; const args = []; if (this.eat('(')) { if (!this.is(')')) do args.push(this.expr()); while (this.eat(',')); this.need(')', `after ${p.v}`); } return { k: 'sys', ...at, name: p.v, args }; }
    if (p.t === 'kw' && (p.v === 'signed' || p.v === 'unsigned') && this.ahead().v === "'") { this.i += 2; this.need('('); const a = this.expr(); this.need(')'); return { k: 'sys', ...at, name: '$' + p.v, args: [a] }; }
    if (p.t === 'kw' && p.v in VARS && this.ahead().v === "'") { const t = this.type(true); return this.cast(at, null, t); }
    if (this.eat('(')) { e = this.expr(); if (this.eat(':')) { e = this.expr(); this.need(':'); this.expr(); } this.need(')', 'to close the bracket'); if (this.is("'")) return this.cast(at, e); return e; }
    if (this.eat('{')) {
      if (this.is('}')) this.fail('These braces are empty.'); const first = this.expr();
      if (this.is('{')) { this.i++; const items = []; do items.push(this.expr()); while (this.eat(',')); this.need('}'); this.need('}', 'to close the repetition'); e = { k: 'rep', ...at, n: first, items }; } else { const items = [first]; while (this.eat(',')) items.push(this.expr()); this.need('}', 'to close the braces'); e = { k: 'cat', ...at, items }; }
      return this.is('[') ? this.selects(e) : e;
    }
    if (p.t !== 'id') { if (p.t === 'kw' && NO[p.v]) this.fail(`Not supported: ${NO[p.v]}.`); this.fail(`Expected a value before ${this.show()}.`); }
    this.i++;
    if (this.types.has(p.v) && this.is("'")) return this.cast(at, null, { named: p.v });
    if (this.is('(')) { this.i++; const args = []; if (!this.is(')')) do { if (this.is('.')) this.fail('Not supported: arguments given by name. Give them in order.'); args.push(this.expr()); } while (this.eat(',')); this.need(')', `after ${p.v}`); return { k: 'call', ...at, name: p.v, args }; }
    e = this.selects({ k: 'id', ...at, name: p.v }); if (this.is("'")) return this.cast(at, e); return e;
  }
  cast(at, size, type) { this.need("'"); if (this.is('{')) this.fail("Not supported: an assignment pattern '{ }. Set the values one by one in an initial block."); this.need('('); const a = this.expr(); this.need(')'); return { k: 'cast', ...at, size, type, a }; }
  selects(e) {
    for (;;) {
      const at = this.at();
      if (this.is('.') && this.ahead().t === 'id') { this.i++; e = { k: 'dot', ...at, a: e, name: this.name('a signal') }; continue; }
      if (!this.eat('[')) return e; const l = this.expr();
      if (this.eat(':')) e = { k: 'part', ...at, a: e, l, r: this.expr(), how: ':' }; else if (this.eat('+:')) e = { k: 'part', ...at, a: e, l, r: this.expr(), how: '+' }; else if (this.eat('-:')) e = { k: 'part', ...at, a: e, l, r: this.expr(), how: '-' }; else e = { k: 'bit', ...at, a: e, i: l }; this.need(']', 'to close the index');
    }
  }
}
