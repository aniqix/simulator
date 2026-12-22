// The PSpice netlist page: text on the left, curves and tables on the right.
import { mountChrome, mountFooter, $, el, toast } from './shared/site.js';
import { icon } from './shared/icons.js';
import { niceTicks } from './analog/plot.js';
import { plot, seg, sheet, autosize } from './theory/kit.js';
import { check, short } from './netlist/run.js';
import { number } from './netlist/expr.js';
import { reader, eng } from './netlist/traces.js';
import { EXAMPLES } from './netlist/examples.js';

mountChrome('netlist'); mountFooter();

const STORE = 'bn-netlist', NAMES = { dc: 'DC sweep', ac: 'AC sweep', tran: 'Transient', out: 'Output' }, COLOURS = 5;
const code = $('#code'), gutter = $('#gutter'), notesBox = $('#notes'), view = $('#view'), status = $('#status'), pick = $('#example'), back = $('#back');
const all = EXAMPLES.flatMap(([, l]) => l), isExample = (t) => all.includes(t), esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
let saved = {}; try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* unreadable, start fresh */ }
let picked = saved.traces || {}, mine = saved.mine || '', tab = saved.tab, res = null, worker = null, busy = false, zoom = {}, axis = {}, timer = 0;
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ text: code.value, mine, traces: picked, tab })); } catch { /* storage is full */ } };

// ---- the editor
function showNotes(notes) {
  const bad = new Map(); for (const n of notes) if (n.line && bad.get(n.line) !== 'error') bad.set(n.line, n.kind);
  gutter.replaceChildren(...code.value.split('\n').map((_, k) => el('span', { class: bad.get(k + 1) || '' }, String(k + 1)))); gutter.scrollTop = code.scrollTop;
  notesBox.replaceChildren(...notes.slice(0, 12).map(n => el('li', { class: n.kind }, n.line ? el('button', { type: 'button', onclick: () => goTo(n.line) }, `Line ${n.line}`) : el('b', {}, n.kind === 'error' ? 'Error' : 'Note'), el('span', {}, n.text))));
}
function goTo(line) {
  const rows = code.value.split('\n'), from = rows.slice(0, line - 1).reduce((s, r) => s + r.length + 1, 0);
  code.focus(); code.setSelectionRange(from, from + rows[line - 1].length); code.scrollTop = Math.max(0, (line - 4) * 20);
}
const look = () => { const c = check(code.value); showNotes(c.notes); return c.ok; };
code.addEventListener('scroll', () => { gutter.scrollTop = code.scrollTop; });
code.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { look(); save(); }, 300); if (res && !busy) say('Changed since the last run'); pick.value = ''; });
code.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); start(); } });
const say = (t) => { status.textContent = t; };

function setText(text, own) {
  if (code.value.trim() && !isExample(code.value)) mine = code.value;
  if (own) mine = ''; code.value = text; picked = {}; zoom = {}; axis = {}; tab = null; back.hidden = !mine || mine === text; code.scrollTop = 0; save(); start();
}
pick.append(...EXAMPLES.map(([group, l]) => el('optgroup', { label: group }, ...l.map(t => el('option', { value: all.indexOf(t) }, t.split('\n')[0])))));
pick.addEventListener('change', () => { if (pick.value !== '') setText(all[pick.value]); });
back.addEventListener('click', () => { pick.value = ''; setText(mine, true); });

/** PSpice Schematics splits a circuit over .cir, .net and .als, so several files may be opened together. */
$('#file').addEventListener('change', async (e) => {
  const files = [...e.target.files], text = new Map(); e.target.value = ''; if (!files.length) return;
  for (const f of files) { if (f.size > 2e6) { toast(`${f.name} is too large for a netlist.`, 'bad'); return; } const b = await f.arrayBuffer(); let t = new TextDecoder().decode(b); if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(b); text.set(f.name.toLowerCase(), t.replace(/\r\n?/g, '\n')); }
  const main = [...text.keys()].find(n => n.endsWith('.cir')) ?? [...text.keys()][0];
  setText(text.get(main).replace(/^\.(?:INC|LIB)[ \t]+"?([^"\n]+?)"?[ \t]*$/gim, (line, name) => { const t = text.get(name.split(/[\\/]/).pop().toLowerCase()); return t === undefined || /\.als$/i.test(name) ? line : `* ${name}\n${t.trim()}`; }));
});
const slug = () => (code.value.split('\n')[0].replace(/^\*/, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'circuit');
const download = (text, name, type) => { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
$('#save').addEventListener('click', () => download(code.value.replace(/\n/g, '\r\n'), slug() + '.cir', 'text/plain'));

// ---- running
const runBtn = $('#run'), bar = $('#bar');
const paintRun = () => { runBtn.innerHTML = busy ? icon('close') + 'Stop' : icon('play') + 'Run'; bar.hidden = !busy; bar.value = 0; };
function stop(text) { worker?.terminate(); worker = null; busy = false; paintRun(); say(text); }
function start(byHand) {
  clearTimeout(timer); if (busy) stop(''); save();
  if (!look()) { res = null; say(''); render(); return; }
  if (!worker) {
    worker = new Worker(new URL('./netlist/worker.js', import.meta.url), { type: 'module' });
    worker.onerror = () => { stop(''); showNotes([{ line: 0, kind: 'error', text: 'The calculation could not be started in this browser.' }]); };
    worker.onmessage = ({ data }) => {
      if (!data.done) { bar.value = data.part; say(`${data.name}, ${Math.round(data.part * 100)}%`); return; }
      busy = false; paintRun(); showNotes(data.done.notes); res = data.done.results ? data.done : null; say(res ? `Done in ${eng((performance.now() - t0) / 1000, 's', 2)}` : ''); render();
      if (byHandNow && res && matchMedia('(max-width: 980px)').matches) view.scrollIntoView({ block: 'start' });
    };
  }
  busy = true; paintRun(); say('Running'); t0 = performance.now(); byHandNow = byHand; worker.postMessage(code.value);
}
let t0 = 0, byHandNow = false;
runBtn.addEventListener('click', () => (busy ? stop('Stopped') : start(true)));

// ---- results
function render() {
  if (!res) { view.replaceChildren(el('p', { class: 'nl-empty' }, look() ? 'Run the netlist to see its results.' : 'The netlist has errors. They are listed under the text, and each one names its line.')); return; }
  const tabs = [...['dc', 'ac', 'tran'].filter(k => res.results[k]), ...(res.ops.length || res.prints.length ? ['out'] : [])]; if (!tabs.includes(tab)) tab = tabs[0];
  const host = el('div'), show = () => { host.replaceChildren(); host.className = tab === 'out' ? 'nl-out' : ''; (tab === 'out' ? output : graph)(host, tab); };
  view.replaceChildren(...(tabs.length > 1 ? [el('div', { class: 'nl-tabs' }, seg(tabs.map(k => [k, NAMES[k]]), tab, (k) => { tab = k; save(); show(); }, 'Analysis'))] : []), host); show();
}

/** What to draw before the user has chosen: the .PLOT and .PROBE lists, else the input and the output. */
function firstTraces(kind, get) {
  const ok = (t) => { try { get(t); return true; } catch { return false; } }, part = /^[vi][a-z0-9]*(db|p)\(/i, uniq = (l) => [...new Set(l.map(t => t.toUpperCase()))].filter(ok).slice(0, 6);
  const listed = uniq(res.prints.filter(p => p.kind === kind).flatMap(p => p.items)); if (listed.length) return listed;
  const probe = uniq(res.probe.filter(t => kind === 'ac' || !part.test(t))); if (probe.length) return probe;
  const semi = res.devices.filter(d => 'DQMJ'.includes(d.kind)); if (kind === 'dc' && semi.length === 1) { const d = semi[0]; return [`${d.meter[0].toUpperCase()}(${d.name})`]; }
  const src = res.devices.find(d => d.source && d.kind === 'V'), out = res.nodes.find(([k]) => /^v?out$/.test(k)) || res.nodes.at(-1);
  return uniq([...(src && src.pins[1] !== '0' && kind !== 'dc' ? [`V(${src.pins[1]})`] : []), `V(${out[1]})`]);
}

const PRE = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
/** One prefix for a whole axis, so its numbers stay comparable. */
function scale(lo, hi, unit, step) {
  const top = Math.max(Math.abs(lo), Math.abs(hi)), plain = unit === 'dB' || unit === '°' || /[²³·]/.test(unit) || (!unit && top < 1e4 && top > 0.01), [f, p] = plain ? [1, ''] : PRE.find(([x]) => top >= x * 0.99995) || PRE.at(-1);
  const digits = Math.min(8, Math.max(3, Math.ceil(Math.log10(top / step || 1)) + 2)); return { unit: p + unit, fmt: (v) => (Math.abs(v) < step * 1e-6 ? '0' : String(+(v / f).toPrecision(digits)).replace('-', '−')) };
}
/** The points worth drawing: per pixel column the first, lowest, highest and last. Gaps split the line. */
function thin(xs, ys, x0, x1, px, ordered) {
  const parts = [[]], put = (i) => parts.at(-1).push([xs[i], ys[i]]), n = xs.length; if (!ordered || n < 2 * px) { for (let i = 0; i < n; i++) if (Number.isFinite(ys[i]) && Number.isFinite(xs[i])) put(i); else if (parts.at(-1).length) parts.push([]); return parts.filter(p => p.length); }
  let col = null, first = 0, lo = 0, hi = 0, last = 0; const flush = () => { if (col !== null) for (const i of [...new Set([first, lo, hi, last])].sort((a, b) => a - b)) put(i); col = null; };
  for (let i = 0; i < n; i++) { if (!Number.isFinite(ys[i])) { flush(); if (parts.at(-1).length) parts.push([]); continue; } const c = Math.max(-1, Math.min(px, Math.floor((xs[i] - x0) / (x1 - x0) * px))); if (c !== col) { flush(); col = c; first = lo = hi = i; } if (ys[i] < ys[lo]) lo = i; if (ys[i] > ys[hi]) hi = i; last = i; }
  flush(); return parts.filter(p => p.length);
}
/** The value of a curve at v. Between two points it is read off the straight line. */
function at(xs, ys, v, ordered) {
  if (!ordered) { let b = 0; for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - v) < Math.abs(xs[b] - v)) b = i; return ys[b]; }
  const up = xs.at(-1) >= xs[0]; let a = 0, b = xs.length - 1; if (up ? v < xs[0] || v > xs[b] : v > xs[0] || v < xs[b]) return NaN; while (b - a > 1) { const m = (a + b) >> 1; if (up ? xs[m] <= v : xs[m] >= v) a = m; else b = m; } return a === b || xs[a] === xs[b] ? ys[a] : ys[a] + (ys[b] - ys[a]) * (v - xs[a]) / (xs[b] - xs[a]);
}

function graph(host, kind) {
  const R = reader(res, kind), A = R.analysis, runs = A.runs.length;
  if (!picked[kind]) picked[kind] = firstTraces(kind, R.get).map((text, slot) => ({ text, slot })); const chosen = picked[kind];
  const chips = el('div', { class: 'nl-chips' }), figs = el('div', { class: 'nl-figs' }), numbers = el('div'), problem = el('p', { class: 'nl-problem', role: 'alert' });
  const ask = el('input', { class: 'input mono', id: 'traceBox', list: 'traceList', placeholder: kind === 'ac' ? 'VDB(2)' : 'V(2)', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Trace to add' });
  const names = [...res.nodes.map(([, n]) => `V(${n})`), ...(kind === 'ac' ? res.nodes.flatMap(([, n]) => [`VDB(${n})`, `VP(${n})`]) : []), ...res.devices.flatMap(d => d.meter.map(q => `${q.toUpperCase()}(${d.name})`))];
  const add = (e) => {
    e.preventDefault(); const text = ask.value.trim(); if (!text) return; problem.textContent = '';
    try { R.get(text); } catch (x) { problem.textContent = x.message; return; }
    if (!chosen.some(t => t.text.toLowerCase() === text.toLowerCase())) { let slot = 0; while (chosen.some(t => t.slot === slot)) slot++; chosen.push({ text, slot }); } ask.value = ''; save(); update();
  };
  const xBox = el('input', { class: 'input mono', value: axis[kind] || A.xName, 'aria-label': 'X axis', spellcheck: 'false' }), from = el('input', { class: 'input mono', 'aria-label': 'X axis from' }), to = el('input', { class: 'input mono', 'aria-label': 'X axis to' }), full = el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: () => { delete zoom[kind]; update(); } }, 'Full range');
  xBox.addEventListener('change', () => { problem.textContent = ''; const t = xBox.value.trim(); try { if (t && t.toLowerCase() !== A.xName.toLowerCase()) { R.get(t); axis[kind] = t; } else { delete axis[kind]; xBox.value = A.xName; } delete zoom[kind]; update(); } catch (x) { problem.textContent = x.message; } });
  for (const box of [from, to]) box.addEventListener('change', () => { const a = number(from.value.replace(/\s/g, '').replace('−', '-')), b = number(to.value.replace(/\s/g, '').replace('−', '-')); if (Number.isFinite(a) && Number.isFinite(b) && b > a && !(isLog() && a <= 0)) zoom[kind] = [a, b]; update(); });
  const isLog = () => A.log && !axis[kind];

  host.append(chips, el('form', { class: 'nl-add', onsubmit: add }, ask, el('datalist', { id: 'traceList' }, ...names.slice(0, 400).map(n => el('option', { value: n }))), el('button', { class: 'btn btn--tonal btn--sm', type: 'submit' }, 'Add trace')), problem, figs,
    el('div', { class: 'nl-axis' }, el('label', {}, 'X axis', xBox), el('label', {}, 'from', from), el('label', {}, 'to', to), full), numbers,
    el('button', { class: 'btn btn--tonal btn--sm', type: 'button', onclick: () => csv(good()) }, 'Save as CSV'));

  const good = () => chosen.flatMap(t => { try { return [{ ...t, c: R.get(t.text) }]; } catch { return []; } });
  const xOf = (k) => (axis[kind] ? R.get(axis[kind]).run(k).y : A.runs[k].x);
  function range() { if (zoom[kind]) return zoom[kind]; let lo = Infinity, hi = -Infinity; for (let k = 0; k < runs; k++) for (const v of xOf(k)) { if (v < lo) lo = v; if (v > hi) hi = v; } return hi > lo ? [lo, hi] : [lo - 1, lo + 1]; }
  const xUnit = () => (axis[kind] ? R.get(axis[kind]).unit : A.xUnit);

  /** Steps of a single trace get a colour each, unless their names stand clearly apart at the ends of the curves. */
  const byStep = (list) => {
    if (runs < 2 || runs > 2 * COLOURS || list.length > 1) return false; const y = A.runs.map((_, k) => list[0].c.run(k).y); let lo = Infinity, hi = -Infinity; for (const c of y) for (const v of c) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const e = y.map(c => c.at(-1)).sort((a, b) => a - b); return !e.every((v, i) => !i || v - e[i - 1] > 0.045 * (hi - lo));
  };
  const style = (slot) => `nl-c${slot % COLOURS}${slot >= COLOURS ? ' dash' : ''}`;

  function update() {
    const plain = byStep(good());
    chips.replaceChildren(...chosen.map(t => { let bad = ''; try { R.get(t.text); } catch (x) { bad = x.message; } return el('span', { class: `nl-chip ${plain ? '' : style(t.slot)}${bad ? ' bad' : ''}`, title: bad || null }, el('i'), t.text, el('button', { type: 'button', 'aria-label': `Remove ${t.text}`, html: icon('close'), onclick: () => { chosen.splice(chosen.indexOf(t), 1); save(); update(); } })); }));
    const [a, b] = range(); from.value = short(a); to.value = short(b); full.hidden = !zoom[kind]; draw(); measure();
  }

  function draw() {
    const W = figs.clientWidth; if (!W) return; const [x0, x1] = range(), log = isLog(), lx = log ? Math.log10 : (v) => v, ordered = !axis[kind], groups = new Map(); for (const t of good()) { if (!groups.has(t.c.unit)) groups.set(t.c.unit, []); groups.get(t.c.unit).push(t); } const steps = byStep(good());
    if (!groups.size) { figs.replaceChildren(el('p', { class: 'nl-empty' }, 'Add a trace, such as V(2), to draw it.')); return; }
    const H = groups.size > 1 ? 260 : Math.min(420, Math.max(280, W * 0.55));
    figs.replaceChildren(...[...groups].map(([unit, list]) => {
      const curves = list.flatMap(t => A.runs.map((r, k) => ({ t, k, xs: log ? Float64Array.from(xOf(k), Math.log10) : xOf(k), ys: t.c.run(k).y, name: runs > 1 ? r.label : t.text, look: style(steps ? k : t.slot) })));
      let lo = Infinity, hi = -Infinity; const l0 = lx(x0), l1 = lx(x1), eps = (l1 - l0) * 1e-9; for (const c of curves) for (let i = 0; i < c.xs.length; i++) if (c.xs[i] >= l0 - eps && c.xs[i] <= l1 + eps && Number.isFinite(c.ys[i])) { lo = Math.min(lo, c.ys[i]); hi = Math.max(hi, c.ys[i]); }
      if (!(hi >= lo)) { lo = 0; hi = 1; } if (lo > 0 && lo < 0.4 * hi && unit !== 'dB' && unit !== '°') lo = 0; const pad = hi - lo > 1e-6 * Math.max(Math.abs(hi), Math.abs(lo)) ? (hi - lo) * 0.06 : Math.abs(hi) * 0.1 || 1; hi += pad; if (lo) lo -= pad;
      const yT = niceTicks(lo, hi, Math.max(3, Math.round(H / 56))), ys = scale(lo, hi, unit, yT[1] - yT[0]), xT = log ? decades(l0, l1, W) : niceTicks(l0, l1, Math.max(3, Math.round(W / 110))), xs = log ? { unit: xUnit(), fmt: (v) => { const f = 10 ** v; return eng(f, f < 1e3 ? '' : ' ', 3).replace(/ /g, ''); } } : scale(x0, x1, xUnit(), xT[1] - xT[0]);
      const ends = curves.length > 1 ? Math.min(W * 0.28, 24 + 6.6 * Math.max(...curves.map(c => c.name.length))) : 16, named = curves.length > 1 && 24 + 6.6 * Math.min(...curves.map(c => c.name.length)) <= ends;
      const p = plot(W, H, { x: [l0, l1], y: [lo, hi], xTicks: xT, yTicks: yT, xFmt: xs.fmt, yFmt: ys.fmt, m: { l: 52, r: named ? ends : 24 }, xLabel: (axis[kind] || A.xName) + (xs.unit ? ` (${xs.unit})` : ''), yLabel: ys.unit === '°' ? 'degrees' : ys.unit, label: `${list.map(t => t.text).join(', ')} against ${axis[kind] || A.xName}` });
      for (const c of curves) for (const part of thin(c.xs, c.ys, l0, l1, Math.round(W), ordered)) p.line(part.length > 1 ? part : [part[0], part[0]], 'nl-line ' + c.look);
      if (named) endLabels(p, curves.map(c => ({ name: c.name, y: at(c.xs, c.ys, ordered ? Math.max(Math.min(...ends2(c.xs)), Math.min(l1, Math.max(...ends2(c.xs)))) : l1, ordered), cls: 'nl-line ' + c.look })));
      p.hover((v) => [`${axis[kind] || A.xName} ${eng(log ? 10 ** v : v, xUnit())}`, ...curves.slice(0, 12).map(c => { const y = at(c.xs, c.ys, v, ordered); return Number.isFinite(y) ? el('span', { class: `nl-tip ${c.look}` }, el('i'), `${runs > 1 && list.length > 1 ? c.t.text + ', ' : ''}${c.name}: ${eng(y, unit)}`) : null; }).filter(Boolean)]);
      drag(p, l0, l1, (a, b) => { zoom[kind] = log ? [10 ** a, 10 ** b] : [a, b]; update(); });
      return el('figure', { class: 'nl-fig' }, p.root);
    }));
  }
  const ends2 = (xs) => [xs[0], xs.at(-1)];

  function measure() {
    const [x0, x1] = range(), rows = [], list = good(), one = !axis[kind];
    for (const t of list) for (let k = 0; k < runs && rows.length < 60; k++) {
      const xs = xOf(k), ys = t.c.run(k).y, I = []; for (let i = 0; i < xs.length; i++) if (xs[i] >= x0 - 1e-12 * Math.abs(x0) && xs[i] <= x1 * (1 + Math.sign(x1) * 1e-12) && Number.isFinite(ys[i])) I.push(i); if (!I.length) continue;
      let lo = I[0], hi = I[0], sum = 0, sq = 0; I.forEach((i, j) => { if (ys[i] < ys[lo]) lo = i; if (ys[i] > ys[hi]) hi = i; if (j) { const h = xs[i] - xs[I[j - 1]], a = ys[I[j - 1]], b = ys[i]; sum += h * (a + b) / 2; sq += h * (a * a + a * b + b * b) / 3; } });
      const u = t.c.unit, span = xs[I.at(-1)] - xs[I[0]], name = [esc(t.text), ...(runs > 1 ? [esc(A.runs[k].label)] : [])];
      if (kind === 'ac' && one) { const cut = u === 'dB' ? ys[hi] - 3.0103 : ys[hi] / Math.SQRT2, edge = (d) => { if (u === '°') return '—'; for (let j = I.indexOf(hi) + d; j >= 0 && j < I.length; j += d) { const i = I[j], q = i - d; if (ys[i] <= cut) return eng(10 ** (Math.log10(xs[q]) + (Math.log10(xs[i]) - Math.log10(xs[q])) * (ys[q] - cut) / (ys[q] - ys[i])), 'Hz'); } return '—'; }; rows.push([...name, eng(ys[lo], u), eng(ys[hi], u), eng(xs[hi], 'Hz'), edge(-1), edge(1)]); }
      else rows.push([...name, eng(ys[lo], u), eng(ys[hi], u), ...(kind === 'tran' && one ? [eng(span ? sum / span : ys[lo], u), eng(span ? Math.sqrt(Math.max(0, sq / span)) : Math.abs(ys[lo]), u)] : [eng(xs[lo], xUnit()), eng(xs[hi], xUnit())])]);
    }
    const head = ['Trace', ...(runs > 1 ? ['Step'] : []), 'Min', 'Max', ...(kind === 'ac' && one ? ['Max at', '−3 dB below', '−3 dB above'] : kind === 'tran' && one ? ['Average', 'RMS'] : ['Min at', 'Max at'])];
    numbers.replaceChildren(...(rows.length ? [sheet(head, rows)] : []));
  }

  function csv(list) {
    const q = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s), cols = A.runs.flatMap((r, k) => [[A.xName + (r.label ? ` [${r.label}]` : ''), A.runs[k].x], ...list.map(t => [t.text + (r.label ? ` [${r.label}]` : ''), t.c.run(k).y])]), n = Math.max(...cols.map(c => c[1].length));
    const lines = [cols.map(c => q(c[0])).join(',')]; for (let i = 0; i < n; i++) lines.push(cols.map(c => (i < c[1].length ? +c[1][i].toPrecision(8) : '')).join(',')); download(lines.join('\r\n'), `${slug()}-${kind}.csv`, 'text/csv');
  }
  update(); autosize(figs, draw);
}

function decades(a, b, W) {
  const out = [], lo = Math.ceil(a - 1e-9), hi = Math.floor(b + 1e-9), every = Math.max(1, Math.ceil((hi - lo + 1) / (W / 56))); for (let k = lo; k <= hi; k += every) out.push(k);
  if (out.length < 3) { out.length = 0; for (let k = Math.floor(a); k <= Math.ceil(b); k++) for (const m of [1, 2, 5]) { const v = k + Math.log10(m); if (v >= a - 1e-9 && v <= b + 1e-9) out.push(v); } } return out.length > 1 ? out : [a, b];
}
/** Names beside the right ends of the curves, moved apart where they would touch. */
function endLabels(p, list) {
  const top = p.m.t + 6, low = p.H - p.m.b, L = list.filter(c => Number.isFinite(c.y)).map(c => ({ ...c, at: Math.max(top, Math.min(low, p.Y(c.y))) })).sort((a, b) => a.at - b.at), room = Math.floor((low - top) / 14) + 1;
  while (L.length > room) { let k = 1, gap = Infinity; for (let i = 1; i < L.length - 1; i++) if (L[i + 1].at - L[i - 1].at < gap) { gap = L[i + 1].at - L[i - 1].at; k = i; } L.splice(k, 1); } // the most crowded name goes, its value stays in the tip
  L.forEach((c, i) => { c.to = Math.max(c.at, i ? L[i - 1].to + 14 : top); }); for (let i = L.length - 1, lim = low; i >= 0; i--) { L[i].to = Math.min(L[i].to, lim); lim = L[i].to - 14; }
  const x = p.W - p.m.r; for (const c of L) { p.add('path', { d: `M${x + 1},${c.at.toFixed(1)} L${x + 12},${c.to.toFixed(1)}`, class: c.cls }); p.text(x + 16, c.to + 4, c.name, 'th-n'); }
}
/** Dragging across a graph zooms in on that stretch. */
function drag(p, l0, l1, done) {
  let from = null, box = null; const px = (e) => Math.max(p.m.l, Math.min(p.W - p.m.r, e.clientX - p.root.getBoundingClientRect().left)), v = (x) => l0 + (x - p.m.l) / (p.W - p.m.l - p.m.r) * (l1 - l0);
  p.root.addEventListener('pointerdown', (e) => { if (e.button) return; from = px(e); p.root.setPointerCapture(e.pointerId); });
  p.root.addEventListener('pointermove', (e) => { if (from === null) return; const a = Math.min(from, px(e)), b = Math.max(from, px(e)); box ??= p.add('rect', { y: p.m.t, height: p.H - p.m.t - p.m.b, class: 'nl-zoom' }); box.setAttribute('x', a); box.setAttribute('width', b - a); });
  p.root.addEventListener('pointerup', (e) => { if (from === null) return; const a = Math.min(from, px(e)), b = Math.max(from, px(e)); from = null; box?.remove(); box = null; if (b - a > 8) done(v(a), v(b)); });
  p.root.addEventListener('pointercancel', () => { from = null; box?.remove(); box = null; });
}

/** What PSpice writes to its .out file: the bias point, .TF and the .PRINT tables. */
function output(host) {
  const h = (t) => el('h2', { class: 'th-h' }, t), { ops, tfs } = res, step = (o) => (o.label ? [esc(o.label)] : ['Value']);
  if (ops.length) {
    host.append(h('Bias point, node voltages'), sheet(['Node', ...ops.flatMap(step)], ops[0].volts.map(([n], i) => [n, i]).sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true })).map(([n, i]) => [esc(n), ...ops.map(o => eng(o.volts[i][1], 'V', 5))])));
    if (ops[0].sources.length) host.append(h('Voltage source currents'), sheet(['Source', ...ops.flatMap(step)], [...ops[0].sources.map(([n], i) => [esc(n), ...ops.map(o => eng(o.sources[i][1], 'A'))]), ['Total power', ...ops.map(o => eng(o.power, 'W'))]]), el('p', { class: 'hint' }, 'A source that delivers power has a negative current, because PSpice counts the current into its + terminal.'));
  }
  if (tfs.length) host.append(h(`Small-signal characteristics, ${tfs[0].out} / ${tfs[0].src}`), sheet(['', ...tfs.flatMap(step)], [['Gain', ...tfs.map(t => eng(t.gain))], ['Input resistance', ...tfs.map(t => eng(t.rin, 'Ω'))], ...(tfs[0].rout === null ? [] : [['Output resistance', ...tfs.map(t => eng(t.rout, 'Ω'))]])]));
  if (ops[0]?.parts.length) {
    const kinds = new Map(); for (const o of ops) for (const p of o.parts) { const k = p.rows.map(r => r[0]).join(); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push([p, o.label]); }
    host.append(h('Operating point of the semiconductors')); for (const l of kinds.values()) host.append(sheet(['', ...l.map(([p, s]) => esc(p.name + (s ? `, ${s}` : '')))], [['MODEL', ...l.map(([p]) => esc(p.model))], ...l[0][0].rows.map(([n, , u], i) => [n, ...l.map(([p]) => eng(p.rows[i][1], u))])]));
  }
  for (const { kind, items } of res.prints) {
    if (!res.results[kind]) continue; const R = reader(res, kind, { unwrap: false }), A = R.analysis, cols = [], bad = []; for (const t of items) try { cols.push([t, R.get(t)]); } catch (x) { bad.push(x.message); }
    A.runs.forEach((r, k) => {
      const end = r.x.at(-1), n = kind === 'tran' ? Math.floor((end - r.x[0]) / res.tstep + 1e-6) + 1 : r.x.length, sci = (v) => (Number.isFinite(v) ? v.toExponential(3).toUpperCase().replace(/([+-])(\d)$/, '$10$2').replace('-', '−').replace('E-', 'E−') : '—'), rows = [];
      for (let i = 0; i < Math.min(n, 500); i++) { const x = kind === 'tran' ? r.x[0] + i * res.tstep : r.x[i]; rows.push([sci(x), ...cols.map(([, c]) => { const q = c.run(k); return sci(kind === 'tran' ? at(q.x, q.y, Math.min(x, end), true) : q.y[i]); })]); }
      host.append(h(`${NAMES[kind]} table${r.label ? `, ${r.label}` : ''}`), ...bad.map(m => el('p', { class: 'nl-problem' }, m)), sheet([esc(A.xName), ...cols.map(([t]) => esc(t.toUpperCase()))], rows), ...(n > 500 ? [el('p', { class: 'hint' }, `The first 500 of ${n} rows. Save as CSV in the ${NAMES[kind]} tab holds every point.`)] : [])); host.lastElementChild.classList.contains('hint') ? host.lastElementChild.previousElementSibling.classList.add('nl-long') : host.lastElementChild.classList.add('nl-long');
    });
  }
}

code.value = saved.text ?? all[1]; if (isExample(code.value)) pick.value = String(all.indexOf(code.value)); back.hidden = !mine || mine === code.value;
paintRun(); start();
