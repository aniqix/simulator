// A parsed netlist to elements for the engine: formulas worked out, subcircuits opened, wiring checked.
import { G } from '../analog/engine.js';
import { number, parseExpr, value } from './expr.js';
import { parse, pairs } from './parse.js';
import { LIBRARY } from './library.js';
import { mosfet, jfet, vswitch } from './devices.js';

let lib; const library = () => (lib ??= parse(LIBRARY, { library: true }));
const TYPES = { D: ['d'], Q: ['npn', 'pnp'], M: ['nmos', 'pmos'], J: ['njf', 'pjf'], S: ['vswitch'], R: ['res'], C: ['cap'], L: ['ind'], K: ['core'] };
// other names PSpice accepts for the same parameter
const ALIAS = { d: { vb: 'bv', pb: 'vj' }, q: { va: 'vaf', vb: 'var', ik: 'ikf', pe: 'vje', me: 'mje', pc: 'vjc', mc: 'mjc', c2: 'ise', c4: 'isc' } };
const MOS = { vto: 0, kp: 2e-5, gamma: 0, phi: 0.6, lambda: 0, ld: 0, cgso: 0, cgdo: 0, cbd: 0, cbs: 0, pb: 0.8, mj: 0.5, fc: 0.5, is: 1e-14, rd: 0, rs: 0, l: 1e-4, w: 1e-4 };
const JFET = { vto: -2, beta: 1e-4, lambda: 0, is: 1e-14, rd: 0, rs: 0, cgs: 0, cgd: 0, pb: 1, m: 0.5, fc: 0.5 }, SWITCH = { ron: 1, roff: 1e6, von: 1, voff: 0 };
const KEEP = { d: 'is n rs ikf isr nr bv ibv nbv ibvl nbvl tt cjo vj m fc', q: 'is bf nf vaf ikf ise ne br nr var ikr isc nc rb rc re cje vje mje cjc vjc mjc tf tr fc' }; // the rest is about temperature or noise

/** The time function of a source, with its corners. */
function wave(name, a, tstep, tstop) {
  const span = tstop || 1, step = tstep || span / 1000, or = (v, d) => (v === undefined ? d : v);
  if (name === 'sin') { const [vo, va, f = 1 / span, td = 0, df = 0, ph = 0] = a, w = 2 * Math.PI, p = ph / 360; return { freq: f, at: (t) => (t < td ? vo + va * Math.sin(w * p) : vo + va * Math.sin(w * (f * (t - td) + p)) * Math.exp(-(t - td) * df)), corner: (t) => (t < td * (1 - 1e-9) ? td : Infinity) }; }
  if (name === 'sffm') { const [vo, va, fc = 1 / span, mdi = 0, fs = 1 / span] = a, w = 2 * Math.PI; return { freq: fc, at: (t) => vo + va * Math.sin(w * fc * t + mdi * Math.sin(w * fs * t)), corner: () => Infinity }; }
  const after = (list) => (t) => { for (const c of list) if (c > t * (1 + 2e-9) + 1e-18) return c; return Infinity; };
  if (name === 'exp') { const [v1, v2, d1 = 0, t1 = step, d2 = d1 + step, t2 = step] = a; return { at: (t) => v1 + (t > d1 ? (v2 - v1) * (1 - Math.exp(-(t - d1) / t1)) : 0) + (t > d2 ? (v1 - v2) * (1 - Math.exp(-(t - d2) / t2)) : 0), corner: after([d1, d2].filter(x => x > 0)) }; }
  if (name === 'pwl') {
    const T = a.filter((_, k) => k % 2 === 0), Y = a.filter((_, k) => k % 2); if (T.length !== Y.length || !T.length) throw new Error('PWL needs pairs of time and value'); if (T.some((t, k) => k && t < T[k - 1])) throw new Error('the times in PWL must rise');
    return { at: (t) => { let k = T.findIndex(x => x > t); if (k === 0) return T[0] > 0 && t < T[0] ? Y[0] : Y[0]; if (k < 0) return Y.at(-1); return Y[k - 1] + (Y[k] - Y[k - 1]) * (t - T[k - 1]) / (T[k] - T[k - 1]); }, corner: after(T.filter(x => x > 0)) };
  }
  const v1 = a[0], v2 = or(a[1], 0), td = or(a[2], 0), tr = a[3] || step, tf = a[4] || step, pw = or(a[5], span), per = Math.max(or(a[6], span), 1e-15), edges = [0, tr, tr + pw, tr + pw + tf];
  return {
    at: (t) => { if (t <= td) return v1; const x = (t - td) % per; return x < tr ? v1 + (v2 - v1) * x / tr : x < tr + pw ? v2 : x < tr + pw + tf ? v2 + (v1 - v2) * (x - tr - pw) / tf : v1; },
    corner: (t) => { const s = t * (1 + 2e-9) + 1e-18; if (s < td) return td; const base = td + per * Math.floor((s - td) / per); for (const e of [...edges.filter(x => x < per), per]) if (base + e > s) return base + e; return base + per; },
  };
}

/** a + b·x + c·x² …, and the same for several inputs in SPICE's order of terms. */
function poly(n, coef) {
  if (coef.length === 1) return { linear: true, f: (u) => [coef[0] * u[0], u.map((_, k) => (k ? 0 : coef[0]))] }; // a single number is the gain
  const terms = []; let level = [[]];
  while (terms.length < coef.length) { terms.push(...level); level = level.flatMap(t => Array.from({ length: n - (t.at(-1) ?? 0) }, (_, k) => [...t, (t.at(-1) ?? 0) + k])); }
  const used = coef.map((c, k) => [c, terms[k]]).filter(([c]) => c);
  return { linear: used.every(([, t]) => t.length < 2), f: (u) => { let y = 0; const d = u.map(() => 0); for (const [c, t] of used) { y += t.reduce((p, k) => p * u[k], c); t.forEach((k, j) => { d[k] += t.reduce((p, q, i) => (i === j ? p : p * u[q]), c); }); } return [y, d]; } };
}

/**
 * over: { params, models: {'mod.is': 1}, tstep, tstop }.
 * Gives { els, nodes: name → point, devices, notes }, where a device is { name, kind, pins, el, meter }: meter names a current and
 * lists which of the element's currents make it up, as [index, sign].
 */
export function build(nl, over = {}) {
  const notes = [], nodes = new Map(), shown = new Map(), devices = [], els = [], byName = new Map(), later = [], uses = new Map(), path = new Map(), models = new Map();
  let line = 0;
  const say = (kind, text, at = line) => { if (!notes.some(n => n.line === at && n.text === text)) notes.push({ line: at, kind, text }); };
  const node = (name) => { const k = name.toLowerCase(); if (!nodes.has(k)) { const i = nodes.size + 1; nodes.set(k, k === '0' ? [0, 0] : [i * G, i * i * G]); shown.set(k, name); } return nodes.get(k); };
  const find = (k) => { while (path.has(k)) k = path.get(k); return k; }, join = (a, b) => { a = find(a.toLowerCase()); b = find(b.toLowerCase()); if (a === b) return false; path.set(a, b); return true; };
  const hidden = (base) => { node(base); uses.set(base.toLowerCase(), 2); return base; };

  // ---- names: parameters and models are looked up in the subcircuit first, then outside
  const scope = (own, parent) => {
    const busy = new Set(), done = new Map();
    const get = (name) => {
      const k = name.toLowerCase(); if (!parent && over.params && k in over.params) return over.params[k]; if (done.has(k)) return done.get(k);
      const p = own.get(k); if (!p) { if (parent) return parent(name); throw new Error(`the parameter ${name} has no value. Add .PARAM ${name.toUpperCase()}=value`); }
      if (busy.has(k)) throw new Error(`the parameter ${name} depends on itself`); busy.add(k);
      const v = p.from ? evalIn(p.text, p.from) : evalIn(p.text, get, true); busy.delete(k); done.set(k, v); return v;
    };
    return get;
  };
  const evalIn = (text, get, loose) => {
    const m = /^\{(.*)\}$|^'(.*)'$/s.exec(text.trim()); if (m) { const x = value(parseExpr((m[1] ?? m[2]).replace(/\{/g, '(').replace(/\}/g, ')')), get); if (!Number.isFinite(x)) throw new Error(`${text} has no finite value`); return x; }
    const v = number(text); if (!Number.isNaN(v)) return v;
    if (loose) return value(parseExpr(text), get);
    throw new Error(/^[a-z_]\w*$/i.test(text) ? `"${text}" is not a number. A parameter is written in braces, {${text}}` : `"${text}" is not a number`);
  };

  const model = (ctx, name, kinds) => {
    const k = name.toLowerCase(); let c = ctx; while (c && !c.models.has(k)) c = c.up;
    const def = c?.models.get(k) ?? library().models.get(k); if (!def) return null;
    if (kinds && !kinds.includes(def.type)) throw new Error(`the model ${def.name} is of type ${def.type.toUpperCase()}, but this part needs ${kinds.map(t => t.toUpperCase()).join(' or ')}`);
    const id = `${c?.prefix ?? 'lib:'}${k}`; if (models.has(id)) return models.get(id);
    const m = { ...(def.base ? model(ctx, def.base) || {} : {}) }, alias = ALIAS[def.type === 'd' ? 'd' : /^[np]{2}/.test(def.type) && /npn|pnp/.test(def.type) ? 'q' : ''] || {};
    if (def.base && !Object.keys(m).length) throw new Error(`the model ${def.base} behind ${def.name} is not defined`);
    for (const [key, text] of Object.entries(def.set)) if (!/^(dev|lot)/.test(key)) m[alias[key] || key] = evalIn(text, c ? c.get : () => NaN);
    for (const [key, v] of Object.entries(over.models || {})) { const [mod, par] = key.split('.'); if (mod === k) m[alias[par] || par] = v; }
    m.type = def.type; m.title = def.name; models.set(id, m); return m;
  };
  const only = (m, list, area = 1, scaled = '') => { const o = {}; for (const k of list.split(' ')) if (m[k] !== undefined) o[k] = m[k]; for (const k of scaled.split(' ')) if (o[k]) o[k] *= area; for (const k of ['rs', 'rb', 'rc', 're']) if (o[k]) o[k] /= area; return o; };

  const add = (el, dev) => { els.push(el); if (dev) { devices.push({ ...dev, el }); byName.set(dev.name.toLowerCase(), el); } return el; };
  const one = { i: [[0, 1]] };

  function place(card, ctx) {
    const { kind, t } = card, name = ctx.prefix + card.name, num = (s) => evalIn(s, ctx.get), [set, args] = pairs(t);
    const n = (k) => { const s = args[k]; if (s === undefined) throw new Error('nodes are missing'); const g = s.replace(/^\[|\]$/g, ''); return ctx.ports.get(g.toLowerCase()) ?? (g === '0' || /^\$g_/i.test(g) ? g : ctx.prefix + g); };
    const pins = (...names) => names.map((_, k) => { const q = n(k); node(q); uses.set(q.toLowerCase(), (uses.get(q.toLowerCase()) || 0) + 1); return q; }), at = (...q) => q.map(x => node(x)), named = (names, list) => Object.fromEntries(names.map((p, k) => [p, list[k]]));
    const need = (k, what) => { if (args[k] === undefined) throw new Error(`${what} is missing`); return args[k]; };
    const area = (s) => (s === undefined ? 1 : num(s));

    if (kind === 'R' || kind === 'C' || kind === 'L') {
      const [a, b] = pins('1', '2'); need(2, 'the value'); let v, by = 1;
      const m = Number.isNaN(number(args[2])) && !/^[{']/.test(args[2]) ? model(ctx, args[2], TYPES[kind]) : null;
      if (m) { by = m[kind.toLowerCase()] ?? 1; v = args[3] === undefined ? 1 : num(args[3]); } else v = num(args[2]);
      const unit = { R: 'Ω', C: 'F', L: 'H' }[kind], left = args[m ? 4 : 3];
      if (left !== undefined && /^(meg|[tgkmunpf])\w*$/i.test(left)) throw new Error(`write ${args[2]}${left} without a space`);
      if (kind === 'R' && /^[\d.]+M(ohms?)?$/.test(args[2])) say('warn', `${name} = ${args[2]} is ${v * 1e3} milliohm, because M means milli. Write MEG for megohm.`);
      if (kind === 'C' && /^[\d.]+F$/i.test(args[2])) say('warn', `${name} = ${args[2]} is ${+(number(args[2]) * 1e15).toPrecision(6)} femtofarad, because F means femto. For farad leave the F out.`);
      if (kind === 'R' && v * by === 0) throw new Error('a resistor of 0 Ω is not allowed. Use a small value such as 1m');
      if (v < 0 && kind !== 'R') throw new Error(`the value ${v} ${unit} is negative`);
      const el = add({ type: kind, value: v * by, p: at(a, b) }, { name, kind, pins: { 1: a, 2: b }, meter: one }); if (set.ic !== undefined) el.ic = num(set.ic);
      if (kind !== 'C') { if (kind === 'L') later.push([line, name, a, b]); join(a, b); }
      return;
    }
    if (kind === 'V' || kind === 'I') {
      const [a, b] = pins('+', '-'), el = add({ type: kind, value: 0, p: kind === 'V' ? at(b, a) : at(a, b) }, { name, kind, pins: { 1: a, 2: b, '+': a, '-': b }, meter: one });
      for (let k = 2; k < args.length; k++) {
        const w = args[k].toLowerCase(), isNum = (s) => s !== undefined && (/^[{']/.test(s) || !Number.isNaN(number(s)));
        if (w === 'dc') { if (isNum(args[k + 1])) el.value = num(args[++k]); } else if (w === 'ac') { el.ac = [1, 0]; if (isNum(args[k + 1])) el.ac[0] = num(args[++k]); if (isNum(args[k + 1])) el.ac[1] = num(args[++k]); }
        else if (/^(sin|pulse|pwl|exp|sffm)$/.test(w)) {
          const list = []; while (isNum(args[k + 1])) list.push(num(args[++k])); if (list.length < 2) throw new Error(`${w.toUpperCase()} needs at least two values`);
          Object.assign(el, wave(w, list, over.tstep, over.tstop));
        } else if (isNum(args[k])) el.value = num(args[k]); else throw new Error(`"${args[k]}" is not understood in a source`);
      }
      if (kind === 'V') { later.push([line, name, a, b]); join(a, b); }
      return;
    }
    if (kind === 'D') {
      const [a, b] = pins('1', '2'), m = model(ctx, need(2, 'the model name'), TYPES.D); if (!m) throw new Error(missing(args[2], 'D'));
      add({ type: 'D', m: { is: 1e-14, ...only(m, KEEP.d, area(args[3]), 'is isr ikf ibv ibvl cjo') }, p: at(a, b) }, { name, kind, pins: { 1: a, 2: b, a, k: b }, meter: one, model: m.title }); join(a, b); return;
    }
    if (kind === 'Q') {
      const [c, b, e] = pins('c', 'b', 'e'); let k = 3; need(3, 'the model name');
      if (args[4] !== undefined && !model(ctx, args[3]) && (model(ctx, args[4]) || Number.isNaN(number(args[4])))) k = 4; // the fourth node is the substrate
      const m = model(ctx, args[k], TYPES.Q); if (!m) throw new Error(missing(args[k], 'NPN'));
      add({ type: m.type.toUpperCase(), beta: 100, m: only(m, KEEP.q, area(args[k + 1]), 'is ise isc ikf ikr cje cjc'), p: at(b), terms: at(b, c, e) }, { name, kind, pins: { c, b, e }, meter: { ic: [[0, 1]], ib: [[1, 1]], ie: [[0, -1], [1, -1]] }, model: m.title }); join(c, b); join(b, e); return;
    }
    if (kind === 'M' || kind === 'J') {
      const names = kind === 'M' ? ['d', 'g', 's', 'b'] : ['d', 'g', 's'], q = pins(...names), k = names.length, m0 = model(ctx, need(k, 'the model name'), TYPES[kind]); if (!m0) throw new Error(missing(args[k], kind === 'M' ? 'NMOS' : 'NJF'));
      const m = { ...(kind === 'M' ? MOS : JFET), ...m0 }, size = kind === 'J' ? area(args[k + 1]) : 1; let [d, , s] = q;
      if (kind === 'M' && (m.level > 1 || m.tox)) say('warn', `${name} is worked out as a level 1 MOSFET without its gate-oxide capacitance.`);
      if (kind === 'J') { m.beta *= size; m.is *= size; m.cgs *= size; m.cgd *= size; m.rd /= size; m.rs /= size; }
      for (const [r, pin] of [['rd', 'd'], ['rs', 's']]) if (m[r]) { const inner = hidden(`${name}#${pin}`); add({ type: 'R', value: m[r], p: at(pin === 'd' ? d : s, inner) }); join(pin === 'd' ? d : s, inner); if (pin === 'd') d = inner; else s = inner; }
      const part = kind === 'M' ? mosfet(m, set.w ? num(set.w) : m.w, set.l ? num(set.l) : m.l) : jfet(m);
      add({ type: 'DEV', ...part, p: at(q[0]), terms: kind === 'M' ? at(d, q[1], s, q[3]) : at(d, q[1], s) }, { name, kind, pins: named(names, q), model: m.title, meter: kind === 'M' ? { id: [[1, 1], [3, -1], [4, -1]], ig: [[0, 1], [4, 1]], is: [[0, -1], [1, -1], [2, -1]], ib: [[2, 1], [3, 1]] } : { id: [[2, 1], [1, -1]], ig: [[0, 1], [1, 1]], is: [[0, -1], [2, -1]] } });
      join(d, s); if (kind === 'M') join(q[3], s); else join(q[1], s); return;
    }
    if (kind === 'S') {
      const [a, b, c, d] = pins('1', '2', '3', '4'), m = model(ctx, need(4, 'the model name'), TYPES.S); if (!m) throw new Error(missing(args[4], 'VSWITCH'));
      add({ type: 'DEV', ...vswitch({ ...SWITCH, ...m }), p: at(a), terms: at(a, b, c, d) }, { name, kind, pins: { 1: a, 2: b, 3: c, 4: d }, meter: { i: [[1, 1]] } }); join(a, b); return;
    }
    if ('EGFH'.includes(kind)) {
      const [a, b] = pins('+', '-'), volts = kind === 'E' || kind === 'H', byI = kind === 'F' || kind === 'H'; if (/^(value|table|laplace|freq|chebyshev)$/i.test((args[2] || '').split('=')[0]) || Object.keys(set).some(k => /^(value|table)$/.test(k))) throw new Error('only gains and POLY are supported here');
      const isPoly = /^poly$/i.test(need(2, 'the input')), dim = isPoly ? num(need(3, 'the number of inputs')) : 1; let k = isPoly ? 4 : 2; const ctl = [], sense = [];
      for (let j = 0; j < dim; j++) if (byI) sense.push(ctx.prefix + need(k++, 'the source whose current is used')); else { for (const _ of [0, 1]) { const q = n(k++); node(q); uses.set(q.toLowerCase(), (uses.get(q.toLowerCase()) || 0) + 1); ctl.push(q); } }
      const coef = args.slice(k).map(num); if (!coef.length) throw new Error('the gain is missing');
      const { f, linear } = poly(dim, coef), el = add({ type: 'FN', volts, f, nonlinear: !linear, p: at(a, b), terms: at(a, b, ...ctl), sense: [] }, { name, kind, pins: { 1: a, 2: b, '+': a, '-': b }, meter: one });
      later.push([line, null, () => { el.sense = sense.map(s => { const v = byName.get(s.toLowerCase()); if (v?.type !== 'V') throw new Error(`${s} is not a voltage source of this circuit. The current is measured in one, 0 V will do`); return v; }); }]);
      if (volts) { later.push([line, name, a, b]); join(a, b); } return;
    }
    if (kind === 'K') {
      const k = args.findIndex((s, j) => j && !/^l/i.test(s)); if (k < 2) throw new Error('two inductors and the coupling are needed, for example K1 L1 L2 0.99');
      const names = args.slice(0, k).map(s => ctx.prefix + s), c = num(args[k]); if (!(c > 0 && c <= 1)) throw new Error('the coupling lies between 0 and 1'); if (args[k + 1]) say('warn', `${name}: the core ${args[k + 1]} is left out, the inductors are coupled without saturation.`);
      later.push([line, null, () => { const L = names.map(s => { const l = byName.get(s.toLowerCase()); if (l?.type !== 'L') throw new Error(`${s} is not an inductor of this circuit`); return l; }); for (const p of L) for (const q of L) if (p !== q) (p.coupled ??= []).push([q, c * Math.sqrt(p.value * q.value)]); }]); return;
    }
    if (kind === 'X') {
      const cut = t.findIndex(s => /^params:?$/i.test(s)), [vals, list] = pairs(cut >= 0 ? [...t.slice(0, cut), ...t.slice(cut + 1)] : t), want = list.at(-1) || '', def = nl.subs.get(want.toLowerCase()) ?? library().subs.get(want.toLowerCase());
      if (!def) throw new Error(`the subcircuit ${want} is not defined. It needs a .SUBCKT ${want} … .ENDS`); if (list.length - 1 !== def.ports.length) throw new Error(`${want} has ${def.ports.length} nodes, but ${list.length - 1} are given`);
      if (ctx.depth > 20) throw new Error(`the subcircuit ${want} contains itself`);
      const outer = def.ports.map((_, k) => n(k)), own = new Map(def.params); outer.forEach(q => node(q)); for (const [k, v] of Object.entries(def.defaults)) own.set(k, { text: v }); for (const [k, v] of Object.entries(vals)) own.set(k, { text: v, from: ctx.get });
      const inner = { prefix: name + '.', depth: ctx.depth + 1, up: ctx, models: def.models, get: scope(own, ctx.get), ports: new Map(def.ports.map((p, k) => [p.toLowerCase(), outer[k]])) }, l = line;
      for (const c of def.cards) { if (nl.subs.has(want.toLowerCase())) line = c.line; try { place(c, inner); } catch (e) { say('error', `${name}.${c.name}: ${e.message}.`); } } line = l; return;
    }
    throw new Error(`parts that start with ${kind} are not supported`);
  }
  const missing = (name, type) => `the model ${name} is not defined. Add .MODEL ${name} ${type}, or open its .lib file together with the .cir`;

  const root = { prefix: '', depth: 0, up: null, models: nl.models, get: scope(nl.params), ports: new Map() };
  for (const c of nl.cards) { line = c.line; try { place(c, root); } catch (e) { say('error', `${c.name}: ${e.message}.`); } }

  // ---- wiring rules of PSpice
  const loop = new Map(), root2 = (k) => { while (loop.has(k)) k = loop.get(k); return k; };
  for (const [at, name, a, b] of later) {
    line = at; if (name === null) { try { a(); } catch (e) { say('error', `${e.message}.`); } continue; }
    const p = root2(a.toLowerCase()), q = root2(b.toLowerCase()); if (p === q) say('error', `${name} closes a loop of voltage sources or inductors, so its current has no limit. Put a small resistor, such as 1m, in series.`); else loop.set(p, q);
  }
  line = 0;
  if (!els.length) say('error', 'There are no parts yet. The circuit starts on the second line.');
  else if (!nodes.has('0')) say('error', 'No part is connected to node 0. Every circuit needs a ground, and its name is 0.');
  else if (!notes.some(x => x.kind === 'error')) for (const [k, name] of shown) {
    if (k !== '0' && uses.get(k) === 1) say('error', `Node ${name} has only one connection. Every node needs at least two.`, whereIs(k));
    else if (find(k) !== find('0')) say('error', `Node ${name} is floating: no DC path leads from it to ground. A large resistor, such as 1G, from ${name} to 0 helps.`, whereIs(k));
  }
  function whereIs(k) { const d = devices.find(v => Object.values(v.pins).some(q => q.toLowerCase() === k)); return nl.cards.find(c => c.name.toLowerCase() === d?.name.split('.')[0].toLowerCase())?.line || 0; }
  els.push({ type: 'GND', p: [[0, 0]] });
  return { els, nodes: new Map([...nodes].filter(([k]) => k !== '0' && !k.includes('#'))), shown, devices, byName, notes, num: (s) => evalIn(s, root.get), models };
}
