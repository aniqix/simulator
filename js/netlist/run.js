// Runs the analyses of a netlist: .OP, .DC, .AC, .TRAN and .TF, each once for every .STEP.
import { Circuit, acSolve, acCurrents, diode, bjt, VT } from '../analog/engine.js';
import { number } from './expr.js';
import { parse } from './parse.js';
import { build } from './build.js';

const MODELS = /^(res|cap|ind|d|npn|pnp|nmos|pmos|njf|pjf|vswitch)$/i;
const CROWD = 20000, MOST = 200000; // more time points than CROWD are thinned out, more sweep points than MOST are refused

/** What a .DC or .STEP statement sweeps: [{ kind, key, name, unit, values }], the first one runs fastest. */
function sweeps({ line, t }, b, step) {
  const bad = (m) => { throw Object.assign(new Error(m), { line }); }, out = [], what = step ? '.STEP' : '.DC'; let k = 0;
  const num = (s) => { if (s === undefined) bad(`${what} is not complete. It is written as ${step ? '.STEP PARAM RL LIST 1k 2k' : '.DC V1 0 10 0.1'}`); try { return b.num(s); } catch (e) { return bad(`${what}: ${e.message}.`); } };
  while (k < t.length) {
    let scale = 'lin'; if (/^(lin|dec|oct)$/i.test(t[k])) scale = t[k++].toLowerCase();
    const w = t[k++] || ''; let s;
    if (/^param$/i.test(w)) { const p = t[k++] || ''; if (!b.has(p)) bad(`${what}: there is no .PARAM ${p}`); s = { kind: 'param', key: p.toLowerCase(), name: p, unit: '' }; }
    else if (/^temp$/i.test(w)) bad('The temperature is fixed at 27 °C here, so it cannot be swept.');
    else if (MODELS.test(w) && t[k + 1] && Number.isNaN(number(t[k]))) { const m = t[k++], p = t[k++]; s = { kind: 'model', key: `${m}.${p}`.toLowerCase(), name: `${m}(${p})`, unit: '' }; if (![...b.models.keys()].some(id => id.endsWith(m.toLowerCase()))) bad(`${what}: the model ${m} is not used by any part`); }
    else { const el = b.byName.get(w.toLowerCase()); if (el?.type !== 'V' && el?.type !== 'I') bad(`${what}: ${w || 'the name'} is not a source of this circuit. For a parameter write ${what} PARAM ${w || 'NAME'} …`); s = { kind: 'source', key: w.toLowerCase(), name: w, unit: el.type === 'V' ? 'V' : 'A' }; }
    if (/^(lin|dec|oct)$/i.test(t[k] || '')) scale = t[k++].toLowerCase();
    if (/^list$/i.test(t[k] || '')) { k++; s.values = []; while (k < t.length && !Number.isNaN(number(t[k]))) s.values.push(num(t[k++])); if (!s.values.length) bad(`${what} LIST needs values`); }
    else {
      const from = num(t[k++]), to = num(t[k++]), by = num(t[k++]); if (!(by > 0) && scale !== 'lin' || by === 0) bad(`${what}: the step must be above zero`);
      if (scale === 'lin') { const n = Math.floor(Math.abs(to - from) / Math.abs(by) + 1e-6), d = Math.sign(to - from) * Math.abs(by); if (n > MOST) bad(`${what}: ${n} points are too many. Take a larger step.`); s.values = Array.from({ length: n + 1 }, (_, i) => +(from + i * d).toPrecision(12)); }
      else { if (!(from > 0 && to > from)) bad(`${what} ${scale.toUpperCase()} needs a start above zero and a larger end`); s.values = logs(scale, by, from, to); }
      if (scale !== 'lin') s.log = true;
    }
    out.push(s);
  }
  if (!out.length) num(); if (out.reduce((p, s) => p * s.values.length, 1) > MOST) bad(`${what}: together the sweeps have too many points. Take larger steps.`);
  return out;
}
const logs = (scale, n, from, to) => { const r = scale === 'dec' ? 10 : 2, N = Math.floor(Math.log(to / from) / Math.log(r) * n + 1e-6); if (!(N <= MOST)) throw new Error('Too many points for one sweep. Take fewer per decade.'); return Array.from({ length: N + 1 }, (_, i) => from * r ** (i / n)); };

/** The currents of an element as one list, in the order the device's meter counts them. */
const now = (e) => (e.type === 'DEV' ? e.branch : e.type === 'NPN' || e.type === 'PNP' ? [e.ic, e.ib] : [e.type === 'V' ? -e.cur : e.cur]);
const SI = [[1e9, 'G'], [1e6, 'MEG'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'u'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
export const short = (v) => { if (!v) return '0'; const [f, s] = SI.find(([x]) => Math.abs(v) >= x * 0.9999) || SI.at(-1); return +(v / f).toPrecision(4) + s; };

/** Reads and checks a netlist without running it. */
export function check(text) {
  const nl = parse(text), t = nl.tran?.t.filter(s => !Number.isNaN(number(s))).map(number) || [], b = build(nl, { tstep: t[0], tstop: t[1] });
  b.has = (p) => nl.params.has(p.toLowerCase());
  const notes = [...nl.notes, ...b.notes], fail = (f) => { try { return f(); } catch (e) { notes.push({ line: e.line || 0, kind: 'error', text: e.message.replace(/([^.?])$/, '$1.') }); return null; } };
  const ok = !notes.some(n => n.kind === 'error'), plan = {};
  if (ok) {
    if (nl.dc) plan.dc = fail(() => sweeps(nl.dc, b, false));
    plan.steps = nl.steps.map(s => fail(() => sweeps(s, b, true)[0])).filter(Boolean);
    if (nl.ac) plan.ac = fail(() => acPlan(nl.ac, b));
    if (nl.ac && ![...b.byName.values()].some(e => e.ac)) notes.push({ line: nl.ac.line, kind: 'warn', text: 'No source has an AC value, so every AC result is zero. Write AC 1 after the nodes of the input source.' });
    if (nl.tran) plan.tran = fail(() => tranPlan(nl.tran, b));
    if (nl.tf) fail(() => tfPlan(nl.tf, b));
  }
  notes.sort((a, c) => (a.kind === c.kind ? a.line - c.line : a.kind === 'error' ? -1 : 1));
  return { nl, b, plan, notes, ok: !notes.some(n => n.kind === 'error') };
}
const err = (line, m) => { throw Object.assign(new Error(m), { line }); };
function acPlan({ line, t }, b) {
  const scale = (/^(lin|dec|oct)$/i.exec(t[0] || '') || [])[0]?.toLowerCase(); if (!scale || t.length < 4) err(line, '.AC is written as .AC DEC 20 10 1MEG: the kind, the points, the first and the last frequency');
  const [n, from, to] = t.slice(1, 4).map(s => { try { return b.num(s); } catch (e) { return err(line, `.AC: ${e.message}`); } });
  if (!(from > 0) || to < from) err(line, `.AC runs from ${t[2]} to ${t[3]}, which is ${from} Hz to ${to} Hz.${/\dm(hz)?$/i.test(t[3]) ? ' M means milli, so write MEG for megahertz.' : ' The end must lie above the start.'}`);
  if (!(n >= 1) || (scale === 'lin' && n > MOST)) err(line, '.AC: the number of points must lie between 1 and 200000');
  return { freqs: scale === 'lin' ? Array.from({ length: Math.max(1, Math.round(n)) }, (_, i) => from + (n > 1 ? (to - from) * i / (Math.round(n) - 1) : 0)) : logs(scale, n, from, to), log: scale !== 'lin' };
}
function tranPlan({ line, t }, b) {
  const uic = t.some(s => /^(uic|skipbp)$/i.test(s)), v = t.filter(s => !/^(uic|skipbp)$/i.test(s)).map(s => { try { return b.num(s); } catch (e) { return err(line, `.TRAN: ${e.message}`); } });
  if (v.length < 2) err(line, '.TRAN is written as .TRAN 0.1ms 20ms: the print step, then the end time'); const [tstep, tstop, tstart = 0, tmax] = v;
  if (!(tstop > 0)) err(line, '.TRAN needs an end time above zero'); if (tstart >= tstop) err(line, '.TRAN: the start of printing lies after the end');
  return { tstep, tstop, tstart, tmax, uic };
}
function tfPlan({ line, out, src }, b) {
  const m = /^([vi])\s*\(\s*([^,\s)]+)\s*(?:[,\s]\s*([^\s)]+)\s*)?\)$/i.exec(out), s = b.byName.get(src.toLowerCase()); if (!m) err(line, '.TF needs V(node), V(node,node) or I(source) as its output'); if (s?.type !== 'V' && s?.type !== 'I') err(line, `.TF: ${src} is not a source of this circuit`);
  if (m[1].toLowerCase() === 'i') { const e = b.byName.get(m[2].toLowerCase()); if (e?.type !== 'V') err(line, `.TF: ${m[2]} is not a voltage source`); return { src: s, el: e }; }
  const p = [m[2], m[3] || '0'].map(k => (k === '0' ? [0, 0] : b.nodes.get(k.toLowerCase()) || err(line, `.TF: there is no node ${k}`))); return { src: s, p };
}

/** Everything the page shows. progress(part between 0 and 1, name of the analysis) is called now and then. */
export function run(text, progress = () => {}) {
  const first = check(text); if (!first.ok) return { notes: first.notes };
  const { nl, plan } = first, tp = plan.tran, base = { tstep: tp?.tstep, tstop: tp?.tstop }, results = {}, ops = [], tfs = [];
  const nodeKeys = [...first.b.nodes.keys()], names = first.b.devices.flatMap(d => Object.keys(d.meter).map(q => [d, q]));
  const combos = plan.steps.reduceRight((all, s) => s.values.flatMap(v => all.map(c => [[s, v], ...c])), [[]]), crowd = Math.max(2000, Math.min(CROWD, 200000 / combos.length)); // many steps share the memory
  const tag = (s, v) => `${s.name} = ${s.unit ? short(v).replace(/([\d.])([a-zA-Z]*)$/, '$1 $2').replace('u', 'µ') + s.unit : short(v)}`;
  const over = (set) => { const o = { ...base, params: {}, models: {}, sources: [] }; for (const [s, v] of set) if (s.kind === 'param') o.params[s.key] = v; else if (s.kind === 'model') o.models[s.key] = v; else o.sources.push([s.key, v]); return o; };
  const make = (set, old) => {
    const o = over(set), b = build(nl, o); const e = b.notes.find(n => n.kind === 'error'); if (e) err(e.line, e.text);
    for (const [k, v] of o.sources) b.byName.get(k).value = v;
    const c = new Circuit(); c.els = b.els; c.dt = 1; if (old) old.c.els.forEach((x, k) => { c.els[k]._st = x._st; }); return { b, c, idx: null };
  };
  const solve = ({ c }) => { c.dcOperatingPoint(); if (c.error) err(0, c.error); };
  const bias = (m) => { // .IC holds a node during the bias point, .NODESET only gives it a push
    const hold = (list, r) => Object.entries(list).map(([n, { text, line }]) => { const p = m.b.nodes.get(n.toLowerCase()); if (!p) err(line, `There is no node ${n}.`); const e = { type: 'DRV', p: [p], r, value: m.b.num(text) }; m.c.els.push(e); return e; });
    const set = hold(nl.nodeset, 1e-3), ic = m.c.tran ? hold(nl.ic, 2e-4) : []; m.c.dirty = true; solve(m); for (const e of set) e.r = Infinity; if (set.length) solve(m); for (const e of ic) e.r = Infinity;
  };
  // a run is one curve per signal: columns that grow, thinned when they get long
  const recorder = (label) => ({ label, x: [], cols: [...nodeKeys, ...names].map(() => []), keep: 1, seen: 0 });
  const record = (m, r, x) => {
    if (r.seen++ % r.keep) return; m.idx ??= nodeKeys.map(k => m.c.nodeOf(m.b.nodes.get(k))); m.of ??= names.map(([d, q]) => { const e = m.b.byName.get(d.name.toLowerCase()); return [e, d.meter[q]]; });
    r.x.push(x); let j = 0; for (const i of m.idx) r.cols[j++].push(m.c.x[i]); for (const [e, sum] of m.of) { const v = now(e); let s = 0; for (const [k, sign] of sum) s += sign * v[k]; r.cols[j++].push(s); }
    if (r.x.length > crowd) { const half = (a) => a.filter((_, k) => k % 2 === 0); r.x = half(r.x); r.cols = r.cols.map(half); r.keep *= 2; }
  };
  const finish = (r) => ({ label: r.label, x: Float64Array.from(r.x), cols: r.cols.map(c => Float64Array.from(c)) });
  const wantOp = nl.op || nl.tf || plan.ac || !(plan.dc || tp?.uic), jobs = [wantOp, plan.dc, plan.ac, tp].filter(Boolean).length * combos.length; let done = 0;
  const say = (part, name) => progress(Math.min(1, (done + part) / jobs), name);

  try {
    for (const combo of combos) {
      const label = combo.map(([s, v]) => tag(s, v)).join(', ');
      const m = make(combo);
      if (wantOp) { bias(m); ops.push({ label, ...opInfo(m, first.b) }); if (nl.tf) tfs.push({ label, ...transfer(m, tfPlan(nl.tf, m.b), nl.tf) }); done++; }
      if (plan.ac) {
        const { c, b } = m, r = { label, x: Float64Array.from(plan.ac.freqs), cols: [...nodeKeys, ...names].map(() => ({ re: new Float64Array(plan.ac.freqs.length), im: new Float64Array(plan.ac.freqs.length) })) };
        const drive = (e) => (e.ac ? [e.ac[0] * Math.cos(e.ac[1] * Math.PI / 180), e.ac[0] * Math.sin(e.ac[1] * Math.PI / 180)] : null), idx = nodeKeys.map(k => c.nodeOf(b.nodes.get(k)));
        plan.ac.freqs.forEach((f, n) => {
          const x = acSolve(c, f, drive); if (!x) err(nl.ac.line, `The AC analysis has no solution at ${short(f)}Hz.`); let j = 0; for (const i of idx) { r.cols[j].re[n] = x.re[i]; r.cols[j++].im[n] = x.im[i]; }
          const memo = new Map(); for (const [d, q] of names) { const e = b.byName.get(d.name.toLowerCase()); if (!memo.has(e)) memo.set(e, acCurrents(c, e, x, f, drive)); for (const [k, sign] of d.meter[q]) { r.cols[j].re[n] += sign * memo.get(e)[k][0]; r.cols[j].im[n] += sign * memo.get(e)[k][1]; } j++; }
          if (n % 50 === 0) say(n / plan.ac.freqs.length, 'AC');
        });
        (results.ac ??= { kind: 'ac', xName: 'Frequency', xUnit: 'Hz', log: plan.ac.log, runs: [] }).runs.push(r); done++;
      }
      if (plan.dc) {
        const [inner, ...outer] = plan.dc, sets = outer.reduceRight((all, s) => s.values.flatMap(v => all.map(c => [[s, v], ...c])), [[]]), total = sets.length * inner.values.length; let count = 0, last = null;
        results.dc ??= { kind: 'dc', xName: inner.name, xUnit: inner.unit, log: !!inner.log, runs: [] };
        for (const set of sets) {
          const r = recorder([label, ...set.map(([s, v]) => tag(s, v))].filter(Boolean).join(', ')); r.keep = Math.ceil(inner.values.length / CROWD);
          let w = inner.kind === 'source' ? make([...combo, ...set], last) : null; const el = w?.b.byName.get(inner.key);
          for (const v of inner.values) { if (w && el) el.value = v; else w = make([...combo, ...set, [inner, v]], last); solve(w); last = w; if (el) record(w, r, v); else record({ ...w, idx: null, of: null }, r, v); if (++count % 200 === 0) say(count / total, 'DC'); }
          results.dc.runs.push(finish(r));
        }
        done++;
      }
      if (tp) {
        const w = make(combo), { c } = w, r = recorder(label), span = tp.tstop - tp.tstart; c.tran = true;
        c.dt = Math.min(span / 1000, tp.tmax || Infinity); if (tp.tstop / c.dt > 2e6) err(nl.tran.line, 'The step ceiling in .TRAN is too small for this end time.'); c.hmin = c.dt * 1e-6;
        if (tp.uic) { c.compile(); for (const e of c.els) if (e.ic !== undefined) { e._st.c.q0 = e.value * e.ic; } } else { bias(w); if (!tp.tstart) record(w, r, 0); }
        c.beforeStep = () => { if (c.t >= tp.tstart && c.t > 0) record(w, r, c.t); };
        const steps = Math.ceil(tp.tstop / c.dt - 1e-9); for (let k = 0; k < steps; k++) { if (!c.step()) err(0, c.error || `The transient analysis stopped at ${short(c.t)}s.`); if (k % 20 === 0) say(k / steps, 'Transient'); }
        r.keep = 1; r.seen = 0; record(w, r, c.t); (results.tran ??= { kind: 'tran', xName: 'Time', xUnit: 's', log: false, runs: [] }).runs.push(finish(r)); done++;
      }
    }
  } catch (e) { if (e.line === undefined) throw e; return { notes: [{ line: e.line, kind: 'error', text: e.message }, ...first.notes] }; }

  const cols = [...nodeKeys.map(k => ({ node: k })), ...names.map(([d, q]) => ({ dev: d.name.toLowerCase(), q }))];
  return { title: nl.title, notes: first.notes, results, ops, tfs, cols, tstep: tp?.tstep, prints: nl.prints, probe: nl.probe,
    nodes: nodeKeys.map(k => [k, first.b.shown.get(k)]), devices: first.b.devices.map(({ name, kind, pins, meter }) => ({ name, kind, pins, meter: Object.keys(meter), source: first.b.byName.get(name.toLowerCase()).at || first.b.byName.get(name.toLowerCase()).ac ? true : undefined })) };
}

/** The numbers PSpice prints for the bias point. */
function opInfo({ b, c }, first) {
  const volt = (n) => { const p = b.nodes.get(n.toLowerCase()); return p ? c.voltageAt(p) : 0; }, parts = [];
  for (const d of b.devices) {
    const e = d.el, s = e._st;
    if (e.type === 'D') { const [i, g, , cap] = diode(s.vd, e._m); parts.push({ name: d.name, model: d.model, rows: [['ID', i, 'A'], ['VD', volt(d.pins[1]) - volt(d.pins[2]), 'V'], ['REQ', 1 / g, 'Ω'], ['CAP', cap, 'F']] }); }
    else if (e.type === 'NPN' || e.type === 'PNP') {
      const m = bjt(s.vbe, s.vbc, e._m), vc = volt(d.pins.c), vb = volt(d.pins.b), ve = volt(d.pins.e), go = -m.cC - m.bC, gm = m.cE - go;
      parts.push({ name: d.name, model: d.model, rows: [['IB', e.ib, 'A'], ['IC', e.ic, 'A'], ['VBE', vb - ve, 'V'], ['VBC', vb - vc, 'V'], ['VCE', vc - ve, 'V'], ['BETADC', e.ic / e.ib, ''], ['GM', gm, 'S'], ['RPI', 1 / m.bE, 'Ω'], ['RO', 1 / go, 'Ω'], ['CBE', m.ce, 'F'], ['CBC', m.cc, 'F'], ['FT', gm / (2 * Math.PI * (m.ce + m.cc)), 'Hz']] });
    } else if (d.kind === 'M' || d.kind === 'J') {
      const j = d.kind === 'M' ? 1 : 2, m = e.f(s.u), v = now(e), id = d.meter.id.reduce((q, [k, sign]) => q + sign * v[k], 0);
      parts.push({ name: d.name, model: d.model, rows: [['ID', id, 'A'], ['VGS', volt(d.pins.g) - volt(d.pins.s), 'V'], ['VDS', volt(d.pins.d) - volt(d.pins.s), 'V'], ['GM', Math.abs(m.g[j][0] + (d.kind === 'J' ? m.g[j][1] : 0)), 'S'], ['GDS', m.g[j][d.kind === 'M' ? 1 : 2], 'S']] });
    }
  }
  const sources = b.devices.filter(d => d.kind === 'V').map(d => [d.name, -d.el.cur, d.el.value]);
  return { volts: [...b.nodes.keys()].map(k => [b.shown.get(k), volt(k)]), sources: sources.map(([n, i]) => [n, i]), power: sources.reduce((p, [, i, v]) => p - i * v, 0), parts };
}

/** .TF: gain, input and output resistance of the small-signal circuit at the bias point. */
function transfer({ c }, { src, p, el }, { out, src: name }) {
  const at = (x, q) => { const i = c.nodeOf(q); return i < 0 ? 0 : x.re[i]; }, a = acSolve(c, 0, (e) => (e === src ? [1, 0] : null)); if (!a) err(0, '.TF has no solution for this circuit.');
  const n = src._n.map(i => (i < 0 ? 0 : a.re[i])), rin = src.type === 'V' ? -1 / a.re[src._k] : n[1] - n[0], b = p && acSolve(c, 0, () => null, p);
  return { out, src: name, gain: p ? at(a, p[0]) - at(a, p[1]) : a.re[el._k], rin, rout: b ? at(b, p[0]) - at(b, p[1]) : null };
}
