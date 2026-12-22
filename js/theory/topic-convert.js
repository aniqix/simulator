// DAC and ADC: a 4-bit resistor DAC with its staircase, and three ADCs looking for the same code.
import { el, svg, fmtSI, slider } from '../shared/site.js';
import { renderSchematic } from '../analog/schematic.js';
import { seg, legend, worked, layout, autosize, plot, player, openSchematic, V } from './kit.js';
import { VSUP, dac, dacCircuit, stepOf, ramp, sar, flash } from './convert.js';

const d = { ladder: true, vref: 5, err: 0, code: 10 }, a = { kind: 'sar', n: 4, vref: 10, va: 6.7, f: 100e3 };
const bin = (v, n) => v.toString(2).padStart(n, '0').replace(/(.{4})(?=.)/g, n % 4 ? '$1' : '$1 '), mV = (v) => (v < 0.1 ? fmtSI(v, 'V') : V(v, 3));
const place = (n, o) => { for (const k in o) n.setAttribute(k, o[k].toFixed(1)); };

function drawDac(box, setCode) {
  const W = box.clientWidth, all = Array.from({ length: 16 }, (_, c) => dac(d, c)), top = Math.max(...all, Math.min(VSUP, d.vref * 15 / 8));
  const p = plot(W, W < 520 ? 272 : 384, { x: [0, 16], y: [0, top * 1.08], m: { t: 28, l: 48 }, xTicks: Array.from({ length: 16 }, (_, i) => i + 0.5), xFmt: (v) => String(v - 0.5), xLabel: 'Input code', yLabel: '−VO (V)', label: 'DAC output for every input code' });
  const bar = p.add('rect', { y: p.m.t, width: p.X(1) - p.X(0), height: p.H - p.m.t - p.m.b, class: 'th-shade' }, p.g);
  p.line([[0.5, 0], [15.5, d.vref * 15 / 8]], 'th-curve');
  p.line(all.flatMap((v, c) => [[c, v], [c + 1, v]]), 'th-b');
  const drop = p.add('line', { x1: p.m.l, class: 'th-drop' }), dot = p.add('circle', { r: 5, class: 'th-dot b' }), val = p.text(p.m.l + 8, 0, '', 'th-t strong');
  const mark = () => { const v = all[d.code], y = p.Y(v); place(bar, { x: p.X(d.code) }); place(drop, { x2: p.X(d.code + 0.5), y1: y, y2: y }); place(dot, { cx: p.X(d.code + 0.5), cy: y }); val.setAttribute('y', Math.max(44, y - 8)); val.textContent = V(v); };
  p.hover((x) => { const c = Math.min(15, Math.floor(x)); return [`Code ${bin(c, 4)} (${c})`, `Output −${V(all[c])}`]; });
  box.replaceChildren(p.root); mark();
  const off = !d.ladder && d.err, back = all.findIndex((v, c) => c && v < all[c - 1] - 1e-9), flat = all.indexOf(VSUP);
  return {
    move(t) { const c = Math.floor(t * 1.5) % 16; if (c !== d.code) setCode(c); }, mark,
    legend: [['k-b', 'Output'], ['k-curve', 'Ideal straight line']], circuit: dacCircuit(d),
    say: flat > 0 && flat < 15 ? `The op-amp cannot go past ${V(VSUP, 1)}, so the codes from ${flat} up all give the same output.` : back > 0 ? `The step from ${back - 1} to ${back} goes down instead of up, because the resistor of the top bit is too far off.`
      : d.ladder ? 'Every code adds one equal step. The ladder needs only two resistor values, R and 2R, however many bits it has.' : 'Every code adds one equal step. Each bit needs a resistor half as large as the bit below it, so many bits need values that are hard to match.',
    rows: () => [['V<sub>O</sub>', off ? 'the four bits below, added' : '−V<sub>ref</sub> × code / 8', '−' + V(all[d.code], 3)], ...[3, 2, 1, 0].map(i => [`D<sub>${i}</sub> adds`, `V<sub>ref</sub> / ${i === 3 && off ? +(1 + d.err).toFixed(2) : 8 >> i}`, d.code >> i & 1 ? V(dac({ ...d }, 1 << i), 3) : '0 V']),
      ['Step (resolution)', 'V<sub>ref</sub> / 8', V(d.vref / 8, 3)], ['Full scale', 'code 1111', V(all[15], 3)], ['Resolution', '1 / (2<sup>4</sup> − 1)', '6.67 %']],
  };
}

function drawAdc(box) {
  const W = box.clientWidth, small = W < 520, n = a.n, N = 2 ** n, st = stepOf(a), H = small ? 288 : 400, y = [0, a.vref * 1.04], label = 'How the converter finds the code';
  let p, move, code, clocks, say;
  if (a.kind === 'flash') {
    p = plot(W, H, { x: [0, 10], y, m: { t: 28, l: 48, b: 16 }, xTicks: [], yTicks: Array.from({ length: N }, (_, i) => +(i * st).toPrecision(4)), yLabel: 'Comparator level (V)', label }); code = flash(a); clocks = 1;
    const h = Math.min(9, (p.Y(0) - p.Y(st)) * 0.4), x = p.X(4), out = p.X(7);
    p.add('rect', { x: out, y: p.Y((N - 1) * st) - 12, width: p.X(9.8) - out, height: p.Y(st) - p.Y((N - 1) * st) + 24, rx: 8, class: 'th-block' });
    p.text(p.X(8.4), p.Y(N / 2 * st) - 8, small ? 'Encoder' : 'Priority encoder', 'th-l', 'middle'); p.text(p.X(8.4), p.Y(N / 2 * st) + 16, bin(code, n), 'th-l th-code', 'middle');
    p.line([[0, a.va], [4, a.va]], 'th-a'); p.text(p.X(0.1), p.Y(a.va) - 8, small ? 'VA' : 'VA, seen by every comparator', 'th-t');
    for (let k = 1; k < N; k++) { const on = k <= code, yy = p.Y(k * st); p.add('path', { d: `M${x},${yy - h} L${x + h * 1.8},${yy} L${x},${yy + h} Z`, class: 'th-comp' + (on ? ' on' : '') }); p.add('line', { x1: x + h * 1.8, x2: out, y1: yy, y2: yy, class: on ? 'th-hi' : 'th-lo' }); p.text(p.X(6.2), yy + 4, on ? '1' : '0', 'th-t strong', 'middle'); }
    move = () => {}; say = `All ${N - 1} comparators look at once. The ${code} with a level below VA give 1, and the encoder turns that into ${bin(code, n)}. Every extra bit doubles the number of comparators.`;
  } else if (a.kind === 'ramp') {
    p = plot(W, H, { x: [0, N - 1], y, m: { t: 28, l: 48 }, xLabel: 'Clock pulses', yLabel: 'DAC output (V)', label }); clocks = code = ramp(a);
    p.line(Array.from({ length: code + 1 }, (_, c) => [[c, c * st], [Math.min(N - 1, c + 1), c * st]]).flat(), 'th-b'); p.line([[0, a.va], [N - 1, a.va]], 'th-a');
    const now = p.text(W - p.m.r, 18, '', 'th-t strong', 'end'), dot = p.add('circle', { r: 4, class: 'th-dot b' });
    move = (t) => { const c = Math.min(code, Math.floor((t / 6 % 1) * 1.3 * Math.max(1, code))); place(dot, { cx: p.X(c), cy: p.Y(c * st) }); now.textContent = c < code ? `count ${c}, below VA` : `stops at ${c}`; };
    p.hover((x) => { const c = Math.min(code, Math.floor(x)); return [`Clock ${c}`, `DAC ${mV(c * st)}`, `VA ${V(a.va)}`]; });
    say = `The counter climbs one step per clock and stops as soon as the DAC output reaches VA, here after ${code} clocks. A larger input takes longer, up to ${N - 1} clocks.`;
  } else {
    const tr = sar(a); code = tr.at(-1).code; clocks = n;
    p = plot(W, H, { x: [0, n], y: [0, a.vref * 1.16], m: { t: 28, l: 48 }, xTicks: Array.from({ length: n }, (_, i) => i + 0.5), xFmt: (v) => (small && n > 6 ? '' : 'clock ') + (v + 0.5), xLabel: 'One bit per clock, highest bit first', yLabel: 'DAC output (V)', label });
    const bar = p.add('rect', { y: p.m.t, width: p.X(1) - p.X(0), height: p.H - p.m.t - p.m.b, class: 'th-shade' }, p.g);
    p.line(tr.flatMap((q, i) => [[i, q.trial * st], [i + 0.72, q.trial * st], [i + 0.72, q.code * st], [i + 1, q.code * st]]), 'th-b'); p.line([[0, a.va], [n, a.va]], 'th-a');
    tr.forEach((q, i) => p.text(p.X(i + 0.5), p.m.t + 18, q.keep ? '1' : '0', 'th-t strong th-code', 'middle'));
    const now = p.text(W - p.m.r, 18, '', 'th-t strong', 'end');
    move = (t) => { const i = Math.floor(t / 1.6) % n, q = tr[i]; place(bar, { x: p.X(i) }); now.textContent = `${small ? '' : 'try '}${bin(q.trial, n)} = ${mV(q.trial * st)}, ${q.keep ? 'keep 1' : 'too high, back to 0'}`; };
    p.hover((x) => { const i = Math.min(n - 1, Math.floor(x)), q = tr[i]; return [`Clock ${i + 1}, bit ${n - 1 - i}`, `Tries ${bin(q.trial, n)}, ${mV(q.trial * st)}`, q.keep ? 'Not above VA: 1' : 'Above VA: 0']; });
    say = `Each clock tries one bit, keeps it if the DAC output is not above VA and clears it otherwise. It always takes ${n} clocks, whatever the input is.`;
  }
  box.replaceChildren(p.root); move(1);
  const back = code * st, worst = { ramp: N - 1, sar: n, flash: 1 }[a.kind], over = a.va > (N - 1) * st + (a.kind === 'ramp' ? 1e-9 : st), T = 1 / a.f;
  return {
    move, legend: [['k-a', 'Input VA'], ...(a.kind === 'flash' ? [['k-hi', 'Output 1'], ['k-lo', 'Output 0']] : [['k-b', 'DAC output']])], say: over ? 'VA is above the highest level, so the converter gives its largest code.' : say,
    rows: () => [['Step', 'V<sub>ref</sub> / 2<sup>n</sup>', mV(st)], ['Code', a.kind === 'ramp' ? 'first count that reaches V<sub>A</sub>' : 'whole steps that fit in V<sub>A</sub>', `${bin(code, n)} (${code})`], ['Code back in volts', 'code × step', V(back, 3)], ['Error', 'at most one step', mV(Math.abs(a.va - back))],
      ['Conversion time', { ramp: 'clocks counted × T', sar: 'n × T', flash: 'one comparator and gate delay' }[a.kind], a.kind === 'flash' ? '1 step' : fmtSI(clocks * T, 's')], ['Longest time', { ramp: '(2<sup>n</sup> − 1) × T', sar: 'n × T', flash: 'the same' }[a.kind], a.kind === 'flash' ? '1 step' : fmtSI(worst * T, 's')], ['Comparators', a.kind === 'flash' ? '2<sup>n</sup> − 1' : '', a.kind === 'flash' ? String(N - 1) : '1']],
  };
}

/** Comparator, logic, register and DAC in a loop. */
function loopDiagram() {
  const r = svg('svg', { viewBox: '0 0 460 200', class: 'th-blocks', role: 'img', 'aria-label': 'Block diagram: a comparator, control logic, a register and a DAC in a loop' });
  const add = (tag, at, str) => { const n = svg(tag, at); if (str) n.textContent = str; r.append(n); }, block = (x, y, w, t1, t2) => { add('rect', { x, y, width: w, height: 56, rx: 8, class: 'th-block' }); add('text', { x: x + w / 2, y: y + (t2 ? 24 : 33), class: 'th-t', 'text-anchor': 'middle' }, t1); if (t2) add('text', { x: x + w / 2, y: y + 42, class: 'th-t', 'text-anchor': 'middle' }, t2); };
  const wire = (path) => add('path', { d: path, class: 'th-arrow' });
  add('path', { d: 'M72,24 L72,88 L128,56 Z', class: 'th-block' }); add('text', { x: 80, y: 46, class: 'th-t' }, '+'); add('text', { x: 80, y: 78, class: 'th-t' }, '−');
  block(172, 28, 96, 'Control', 'and clock'); block(312, 28, 116, a.kind === 'sar' ? 'Successive' : 'Counter', a.kind === 'sar' ? 'approx. register' : ''); block(172, 132, 96, 'DAC');
  add('text', { x: 8, y: 46, class: 'th-t' }, 'VA'); wire('M32,41 H70 m-6,-4 l6,4 l-6,4'); wire('M128,56 H170 m-6,-4 l6,4 l-6,4'); wire('M268,56 H310 m-6,-4 l6,4 l-6,4');
  wire('M370,84 V160 H270 m6,-4 l-6,4 l6,4'); wire('M172,160 H44 V73 H70 m-6,-4 l6,4 l-6,4'); wire('M370,112 H444 m-6,-4 l6,4 l-6,4'); add('text', { x: 388, y: 132, class: 'th-t' }, `${a.n}-bit code`);
  return r;
}

export function mount(host) {
  const diagram = el('div', { class: 'th-diagram' }), table = el('div'), hint = el('p', { class: 'hint' }), fields = el('div'), bits = el('div', { class: 'th-bits', role: 'group', 'aria-label': 'Input code' });
  let kind = 'dac', now = { move() {} };
  const open = openSchematic(() => dacCircuit(d)), ui = layout(host, { top: seg([['dac', 'DAC'], ['adc', 'ADC']], kind, (v) => { kind = v; controls(); draw(); }, 'Converter'), controls: [fields], more: [el('div', {}, diagram, open), el('div', {}, table, hint)] });
  const btn = player(ui.box, (t) => now.move(t)), set = (s, k) => (v) => { s[k] = v; draw(); };
  const paintBits = () => [...bits.children].forEach((b, i) => { const on = d.code >> (3 - i) & 1; b.setAttribute('aria-pressed', String(!!on)); b.lastChild.textContent = on; });
  const setCode = (c) => { d.code = c; paintBits(); now.mark(); table.replaceChildren(worked(now.rows())); diagram.replaceChildren(renderSchematic(dacCircuit(d).els)); };
  bits.append(...[3, 2, 1, 0].map(i => el('button', { type: 'button', onclick: () => { btn.stop(); setCode(d.code ^ 1 << i); } }, el('span', {}, 'D' + i), el('b', {}, '0'))));
  function controls() {
    open.hidden = kind !== 'dac';
    if (kind === 'dac') fields.replaceChildren(el('div', { class: 'th-pick' }, seg([[true, 'R-2R ladder'], [false, 'Weighted']], d.ladder, (v) => { d.ladder = v; controls(); draw(); }, 'DAC circuit')), bits, slider('Vref', d.vref, 1, 10, 0.5, (v) => V(v, 1), set(d, 'vref')),
      ...(d.ladder ? [] : [slider('Error of the top bit resistor', d.err * 100, -20, 20, 1, (v) => String(v).replace('-', '−') + ' %', (v) => { d.err = v / 100; draw(); })]));
    else fields.replaceChildren(el('div', { class: 'th-pick' }, seg([['sar', 'SAR'], ['ramp', 'Ramp'], ['flash', 'Flash']], a.kind, (v) => { a.kind = v; if (v === 'flash') a.n = Math.min(4, a.n); controls(); draw(); }, 'ADC method')),
      slider('Input VA', a.va, 0, a.vref, 0.01, V, set(a, 'va')), slider('Bits n', a.n, 2, a.kind === 'flash' ? 4 : 8, 1, String, set(a, 'n')), slider('Vref', a.vref, 2, 12, 0.5, (v) => V(v, 1), (v) => { a.vref = v; a.va = Math.min(a.va, v); controls(); draw(); }), ...(a.kind === 'flash' ? [] : [slider('Clock', a.f, 1e3, 1e6, 1, (v) => fmtSI(v, 'Hz'), set(a, 'f'), true)]));
    hint.textContent = kind === 'dac' ? 'A 1 is Vref, a 0 is 0 V. R = 1 kΩ. The op-amp turns the sign over, so the picture shows −VO.' : a.kind === 'flash' ? 'The levels come from a chain of equal resistors between Vref and ground.' : 'The DAC inside turns the code being tried into a voltage, and one comparator checks it against VA.';
  }
  function draw() {
    if (!ui.box.clientWidth) return;
    now = kind === 'dac' ? drawDac(ui.box, setCode) : drawAdc(ui.box);
    ui.head.replaceChildren(legend(now.legend), ...(kind === 'adc' && a.kind === 'flash' ? [] : [btn])); ui.say.textContent = now.say; paintBits(); diagram.parentNode.hidden = kind === 'adc' && a.kind === 'flash';
    table.replaceChildren(worked(now.rows())); diagram.replaceChildren(...kind === 'dac' ? renderSchematic(now.circuit.els) : loopDiagram());
  }
  controls(); autosize(ui.box, draw);
}
