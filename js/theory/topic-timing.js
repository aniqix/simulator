// Flip-flop and counter timing: inputs you can draw, outputs that follow the clock.
import { el, svg, slider } from '../shared/site.js';
import { seg, check, legend, worked, layout, autosize, plot, player } from './kit.js';
import { CLOCKS, CELLS, clockAt, rule, flipflop, modulus, count, fmax, GATE } from './timing.js';

const bits = (str) => [...str].map(Number);
const PINS = { D: ['D'], T: ['T'], JK: ['J', 'K'], SR: ['S', 'R'] }, START = { D: ['01011001001100110', '0'.repeat(17)], T: ['01111001111001111', '0'.repeat(17)], JK: ['01110001110011100', '00011100110011110'], SR: ['01100011000111000', '00011000011001100'] };
const wave = Object.fromEntries(Object.entries(START).map(([k, [x, y]]) => [k, [bits(x), bits(y)]]));
const f = { type: 'JK', trigger: 'fall', async: false, pre: bits('11111111110111111'), clr: bits('11111011111111111') };
const c = { kind: 'ripple', n: 4, mod: 16, down: false, f: 2, tp: 50 };
const EXP = { ff: { D: 'd-ff', T: 'jk-ff', JK: 'jk-ff', SR: 'sr-latch' }, counter: { ripple: 'counter-7493', sync: 'mod10-74161', ring: 'shift-74194', johnson: 'chaser-4017' } };
const bar = (n, on) => { if (on) n.setAttribute('text-decoration', 'overline'); return n; }, bin = (v, n) => v.toString(2).padStart(n, '0');
/** Row r of a timing diagram as points: 1 near the top of the row, 0 near its foot. */
const level = (r, v) => r + (v ? 0.22 : 0.78);

function drawFlipflop(box, toggle) {
  const W = box.clientWidth, small = W < 520, [x, y] = wave[f.type], s = { ...f, x, y }, { q, notes } = flipflop(s), end = CLOCKS * 4;
  const rows = [...PINS[f.type].map((name, i) => ({ name, cells: wave[f.type][i] })), ...(f.async ? [{ name: 'PRE', cells: f.pre, low: true }, { name: 'CLR', cells: f.clr, low: true }] : [])], R = rows.length + 3, rh = small ? 36 : 48;
  const edges = Array.from({ length: CLOCKS }, (_, k) => (f.trigger === 'fall' ? 4 * k + 4 : 4 * k + 2)).filter(t => t < end);
  const p = plot(W, 28 + R * rh + 28, { x: [0, end], y: [R, 0], m: { t: 28, l: 40, b: 28, r: 8 }, xTicks: f.trigger === 'level' ? [] : edges, yTicks: [], xFmt: (t) => String(edges.indexOf(t) + 1), label: `Timing diagram of a ${f.type} flip-flop` });
  if (f.trigger === 'level') for (let t = 2; t < end; t += 4) p.add('rect', { x: p.X(t), width: p.X(2) - p.X(0), y: p.m.t, height: R * rh, class: 'th-shade' }, p.g);
  const steps = (vals, r) => vals.flatMap((v, t) => [[t, level(r, v)], [t + 1, level(r, v)]]), name = (r, str, low) => bar(p.text(p.m.l - 8, p.Y(r + 0.5) + 4, str, 'th-t strong', 'end'), low);
  p.line(steps(Array.from({ length: end }, (_, t) => clockAt(t)), 0), 'th-ink'); name(0, 'CLK');
  rows.forEach((row, i) => {
    const r = i + 1; name(r, row.name, row.low);
    p.line(row.cells.flatMap((v, k) => [[Math.max(0, 2 * k - 1), level(r, v)], [Math.min(end, 2 * k + 1), level(r, v)]]), 'th-a');
    row.cells.forEach((v, k) => {
      const a = Math.max(0, 2 * k - 1), b = Math.min(end, 2 * k + 1);
      const cell = p.add('rect', { x: p.X(a), y: p.Y(r) + 1, width: p.X(b) - p.X(a), height: rh - 2, class: 'th-cell', role: 'button', tabindex: k ? -1 : 0, 'data-at': `${i}.${k}`, 'aria-label': `${row.name}, part ${k + 1} of ${CELLS}: ${v}` });
      cell.addEventListener('click', () => toggle(row.cells, k, `${i}.${k}`));
      cell.addEventListener('keydown', (e) => {
        const go = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
        if (go) { box.querySelector(`[data-at="${i + go[0]}.${k + go[1]}"]`)?.focus(); e.preventDefault(); } else if (e.key === ' ' || e.key === 'Enter') { toggle(row.cells, k, `${i}.${k}`); e.preventDefault(); }
      });
    });
  });
  for (const [r, inv] of [[R - 2, 0], [R - 1, 1]]) {
    name(r, 'Q', inv); let run = [];
    q.concat(undefined).forEach((v, t) => { // a stretch that is not allowed has no level: shade it
      if (v === null || v === undefined) { if (run.length) p.line(run, 'th-b'); run = []; if (v === null) p.add('rect', { x: p.X(t), width: p.X(1) - p.X(0) + 0.5, y: p.Y(r + 0.22), height: rh * 0.56, class: 'th-void' }, p.g); }
      else run.push([t, level(r, inv ? 1 - v : v)], [t + 1, level(r, inv ? 1 - v : v)]);
    });
  }
  const hair = p.add('line', { y1: p.m.t, y2: p.H - p.m.b, class: 'th-hair' }), now = p.text(W - p.m.r, 18, '', 'th-t strong', 'end'), pins = PINS[f.type];
  let seen = '';
  return p.move = (t) => {
    const at = (t * 1.6) % end, n = notes.findLast(e => e.t <= at); hair.setAttribute('x1', p.X(at)); hair.setAttribute('x2', p.X(at));
    const k = Math.floor((at + 1) / 2), str = f.trigger === 'level' ? (clockAt(Math.floor(at)) ? `CLK is 1, ${rule(f.type, x[k], y[k], 0)[1]}` : 'CLK is 0, Q is held') : n ? `edge ${edges.indexOf(n.t) + 1}: ${pins.map((g, i) => `${g} = ${[n.x, n.y][i]}`).join(', ')}, ${n.words}` : 'waiting for the first edge';
    if (str !== seen) now.textContent = seen = str;
    return f.trigger === 'level' ? (clockAt(Math.floor(at)) ? [x[k], y[k]] : null) : n ? [n.x, n.y] : null;
  }, p;
}

function drawCounter(box) {
  const W = box.clientWidth, small = W < 520, T = 1000 / c.f, m = modulus(c), clocks = Math.min(small ? 9 : 17, m + 1), end = clocks * T, seq = count(c, clocks), R = c.n + 2, rh = small ? 36 : 44;
  const p = plot(W, 28 + R * rh + 40, { x: [0, end], y: [R, 0], m: { t: 28, l: 48, b: 40, r: 8 }, xTicks: Array.from({ length: clocks }, (_, k) => (k + 0.5) * T), yTicks: [], xFmt: (t) => String(Math.round(t / T + 0.5)), xLabel: 'Clock pulse, every flip-flop acts on the falling edge', label: 'Counter timing diagram' });
  const name = (r, str) => p.text(p.m.l - 8, p.Y(r + 0.5) + 4, str, 'th-t strong', 'end'), till = (i) => Math.min(end, seq[i + 1]?.t ?? end);
  p.line(Array.from({ length: clocks }, (_, k) => [[k, 1], [k + 0.5, 1], [k + 0.5, 0], [k + 1, 0]]).flat().map(([t, v]) => [t * T, level(0, v)]), 'th-ink'); name(0, 'CLK');
  for (let i = 0; i < c.n; i++) { name(i + 1, 'Q' + i); p.line(seq.flatMap((s, k) => [[s.t, level(i + 1, s.v >> i & 1)], [till(k), level(i + 1, s.v >> i & 1)]]), 'th-b'); }
  name(R - 1, c.kind === 'ring' || c.kind === 'johnson' ? 'State' : 'Count');
  seq.forEach((s, i) => {
    const a = p.X(s.t), w = p.X(till(i)) - a, str = c.kind === 'ring' || c.kind === 'johnson' ? bin(s.v, c.n) : String(s.v); if (w <= 0) return;
    p.add('rect', { x: a, y: p.Y(R - 0.8), width: w, height: rh * 0.6, class: 'th-state' + (s.wrong ? ' bad' : '') }, p.g); if (w > str.length * 7 + 4) p.text(a + w / 2, p.Y(R - 0.5) + 4, str, 'th-l', 'middle');
  });
  const hair = p.add('line', { y1: p.m.t, y2: p.H - p.m.b, class: 'th-hair' }), now = p.text(W - p.m.r, 18, '', 'th-t strong', 'end'), at = (t) => seq.findLast(s => s.t <= t);
  p.hover((t) => { const s = at(t); return [`${t.toFixed(0)} ns`, `Outputs ${bin(s.v, c.n)}`, ...(c.kind === 'ring' || c.kind === 'johnson' ? [] : [`Count ${s.v}${s.wrong ? ', not settled' : ''}`])]; });
  p.move = (t) => { const x = (t / 14 % 1) * end, s = at(x); hair.setAttribute('x1', p.X(x)); hair.setAttribute('x2', p.X(x)); const str = `${bin(s.v, c.n)}${s.wrong ? ', not settled' : ''}`; if (now.textContent !== str) now.textContent = str; };
  p.seq = seq; return p;
}

/** The flip-flops of the counter in a row, with what feeds each one. */
function chain() {
  const n = c.n, w = 460 / n, bw = w - 32, ripple = c.kind === 'ripple', shift = c.kind === 'ring' || c.kind === 'johnson', r = svg('svg', { viewBox: '0 0 480 184', class: 'th-blocks', role: 'img', 'aria-label': 'How the flip-flops are connected' });
  const add = (tag, a, str) => { const k = svg(tag, a); if (str) k.innerHTML = str; r.append(k); return k; }, over = (str) => `<tspan text-decoration="overline">${str}</tspan>`;
  for (let i = 0; i < n; i++) {
    const x = 28 + i * w, mid = x + bw / 2, clk = 110, prev = Array.from({ length: i }, (_, k) => (c.down ? over('Q' + k) : 'Q' + k)).join('·');
    const feed = shift ? ['D =', i ? 'Q' + (i - 1) : c.kind === 'johnson' ? over('Q' + (n - 1)) : 'Q' + (n - 1)] : ripple || (!i && c.mod === 2 ** n) ? ['J = K = 1'] : ['J = K =', prev];
    add('rect', { x, y: 40, width: bw, height: 84, rx: 8, class: 'th-block' }); add('text', { x: mid, y: 60, class: 'th-t strong', 'text-anchor': 'middle' }, 'FF' + i);
    if (!shift && !ripple && c.mod < 2 ** n) add('text', { x: mid, y: 82, class: 'th-n', 'text-anchor': 'middle' }, 'J, K: gates'); else feed.forEach((t, k) => add('text', { x: mid, y: 78 + 16 * k, class: 'th-n', 'text-anchor': 'middle' }, t));
    add('path', { d: `M${x},${clk - 5} l8,5 l-8,5`, class: 'th-arrow' }); add('circle', { cx: x - 4, cy: clk, r: 3.5, class: 'th-bubble' });
    add('path', { d: `M${x + bw},56 h10 V24`, class: 'th-arrow' }); add('text', { x: x + bw + 10, y: 16, class: 'th-t', 'text-anchor': 'middle' }, 'Q' + i);
    if (!ripple || !i) add('path', { d: `M${x - 8},${clk} H${x - 16} V152`, class: 'th-arrow' });
    else { const from = x - 32; add('path', { d: `M${x - 8},${clk} H${x - 16} V${c.down ? 96 : 56} H${from}`, class: 'th-arrow' }); if (c.down) add('text', { x: from - 6, y: 100, class: 'th-t', 'text-anchor': 'end' }, over('Q')); }
  }
  add('path', { d: ripple ? 'M12,152 h48' : `M12,152 H${12 + (n - 1) * w}`, class: 'th-arrow' }); add('text', { x: ripple ? 68 : 12, y: ripple ? 156 : 170, class: 'th-t' }, ripple && !c.down && c.mod < 2 ** n ? `CLK, and a NAND gate clears all at ${bin(c.mod, n)}` : 'CLK');
  return r;
}

function symbol() {
  const r = svg('svg', { viewBox: '0 0 240 152', class: 'th-blocks th-symbol', role: 'img', 'aria-label': `Symbol of the ${f.type} flip-flop` }), add = (tag, a, str) => { const k = svg(tag, a); if (str) k.textContent = str; r.append(k); return k; };
  add('rect', { x: 72, y: 24, width: 96, height: 104, rx: 8, class: 'th-block' });
  const pins = PINS[f.type]; [[pins[0], 48], ...(pins[1] ? [[pins[1], 112]] : [])].forEach(([n, y]) => { add('path', { d: `M40,${y} H72`, class: 'th-arrow' }); add('text', { x: 80, y: y + 5, class: 'th-t strong' }, n); });
  add('path', { d: `M40,80 H${f.trigger === 'fall' ? 64 : 72}`, class: 'th-arrow' }); add('text', { x: 4, y: 85, class: 'th-t' }, 'CLK'); if (f.trigger === 'fall') add('circle', { cx: 68, cy: 80, r: 4, class: 'th-bubble' });
  if (f.trigger === 'level') add('text', { x: 80, y: 85, class: 'th-t strong' }, 'EN'); else add('path', { d: 'M72,74 l10,6 l-10,6', class: 'th-arrow' });
  for (const [y, on] of [[48, 0], [112, 1]]) { add('path', { d: `M168,${y} H200`, class: 'th-arrow' }); bar(add('text', { x: 160, y: y + 5, class: 'th-t strong', 'text-anchor': 'end' }, 'Q'), on); }
  if (f.async) for (const [n, y, cy] of [['PRE', 8, 20], ['CLR', 148, 132]]) { add('circle', { cx: 120, cy, r: 4, class: 'th-bubble' }); bar(add('text', { x: 130, y: y + 4, class: 'th-t' }, n), true); }
  return r;
}

export function mount(host) {
  const diagram = el('div', { class: 'th-diagram' }), table = el('div'), hint = el('p', { class: 'hint' }), fields = el('div'), link = el('a', { class: 'btn btn--tonal' }, 'Open on the breadboard');
  let kind = 'ff', p = { move() {} }, rows = [];
  const ui = layout(host, { top: seg([['ff', 'Flip-flop'], ['counter', 'Counter']], kind, (v) => { kind = v; controls(); draw(); }, 'Circuit'), controls: [fields], more: [el('div', {}, diagram, link), el('div', {}, table, hint)] });
  const btn = player(ui.box, (t) => { const at = p.move(t); if (kind === 'ff') rows.forEach(r => r.el.classList.toggle('now', !!at && r.x === at[0] && (r.y === undefined || r.y === at[1]))); });
  const set = (s, k) => (v) => { s[k] = v; draw(); }, again = (s, k) => (v) => { s[k] = v; if (s === f && v !== 'level' && k === 'type' && !['D', 'SR'].includes(v) && f.trigger === 'level') f.trigger = 'rise'; if (k === 'n') c.mod = 2 ** v; controls(); draw(); };
  const pick = (options, s, k, label, then = set) => el('div', { class: 'th-pick' }, seg(options, s[k], then(s, k), label));
  function controls() {
    link.href = 'digital.html?exp=' + (kind === 'ff' ? EXP.ff[f.type] : EXP.counter[c.kind]);
    if (kind === 'ff') fields.replaceChildren(pick([['JK', 'JK'], ['D', 'D'], ['T', 'T'], ['SR', 'SR']], f, 'type', 'Flip-flop', again), pick([['rise', 'Rising edge'], ['fall', 'Falling edge'], ...(['D', 'SR'].includes(f.type) ? [['level', 'Latch']] : [])], f, 'trigger', 'Acts on'), check('PRE and CLR inputs', f.async, set(f, 'async')), el('p', { class: 'hint' }, 'Click an input wave to change it.'));
    else fields.replaceChildren(pick([['ripple', 'Ripple'], ['sync', 'Synchronous']], c, 'kind', 'Counter', again), pick([['ring', 'Ring'], ['johnson', 'Johnson']], c, 'kind', 'Shift register counter', again), slider('Flip-flops', c.n, 2, 4, 1, String, again(c, 'n')),
      ...(c.kind === 'ring' || c.kind === 'johnson' ? [] : [check('Count down', c.down, again(c, 'down')), ...(c.kind === 'ripple' && c.down ? [] : [slider('Modulus', c.mod, 2 ** (c.n - 1) + 1, 2 ** c.n, 1, String, set(c, 'mod'))])]), slider('Clock', c.f, 0.5, 20, 0.5, (v) => v + ' MHz', set(c, 'f')), slider('Delay of one flip-flop', c.tp, 5, 100, 5, (v) => v + ' ns', set(c, 'tp')));
  }
  const toggle = (cells, k, at) => { cells[k] = 1 - cells[k]; draw(); ui.box.querySelector(`[data-at="${at}"]`)?.focus({ preventScroll: true }); };
  function draw() {
    if (!ui.box.clientWidth) return;
    p = kind === 'ff' ? drawFlipflop(ui.box, toggle) : drawCounter(ui.box); ui.box.replaceChildren(p.root); p.move(kind === 'ff' ? 9 : 6); diagram.replaceChildren(kind === 'ff' ? symbol() : chain());
    if (kind === 'ff') {
      ui.head.replaceChildren(legend([['k-ink', 'Clock'], ['k-a', 'Inputs, click to change'], ['k-b', 'Outputs']]), btn);
      const edge = f.trigger === 'rise' ? 'rising' : 'falling', two = PINS[f.type].length > 1, cases = two ? [[0, 0], [0, 1], [1, 0], [1, 1]] : [[0], [1]], bad = flipflop({ ...f, x: wave[f.type][0], y: wave[f.type][1] }).q.includes(null);
      ui.say.textContent = f.trigger === 'level' ? `While CLK is 1 the latch is open and Q follows ${two ? 'the inputs' : 'D'} at once. While CLK is 0 it holds the last value.` : `Q changes only at a ${edge} edge, and what counts is the input at that moment. Changes between edges do nothing.${f.async ? ' PRE and CLR do not wait for the clock.' : ''}${bad ? ' In the shaded part the two active inputs fight, so Q is not defined.' : ''}`;
      const t = worked(cases.map(([x, y]) => [PINS[f.type].map((g, i) => `${g} = ${[x, y][i]}`).join(', '), { D: ['reset', 'set'], T: ['hold', 'toggle'], JK: ['hold', 'reset', 'set', 'toggle'], SR: ['hold', 'reset', 'set', 'not allowed'] }[f.type][two ? 2 * x + y : x], (() => { const n = [0, 1].map(q => rule(f.type, x, y, q)[0]); return n[0] === null ? '?' : n[0] === n[1] ? String(n[0]) : n[0] ? 'not Q' : 'Q'; })()]));
      rows = [...t.querySelectorAll('tr')].map((n, i) => ({ el: n, x: cases[i][0], y: cases[i][1] })); table.replaceChildren(t);
      hint.textContent = 'The last column is Q after the edge. The row in use is marked while the time line moves.';
    } else {
      const bad = p.seq.filter(s => s.wrong), m = modulus(c), T = 1000 / c.f, late = 1000 * fmax(c) < 1000 * c.f - 1e-9, all = c.kind === 'ripple' ? c.n * c.tp : c.kind === 'sync' ? c.tp + GATE : c.tp, k = bad.length && Object.entries(Object.groupBy(bad, s => s.k)).sort((a, b) => b[1].length - a[1].length)[0], from = k && p.seq.findLast(s => s.k < k[1][0].k || (s.k === k[1][0].k && !s.wrong && s.t < k[1][0].t))?.v, to = k && p.seq.find(s => s.t > k[1].at(-1).t && !s.wrong)?.v;
      const names = k && k[1].map(s => s.v), said = names && (names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0]);
      ui.head.replaceChildren(legend([['k-ink', 'Clock'], ['k-b', 'Outputs'], ...(bad.length ? [['k-bad', 'Not settled']] : [])]), btn);
      ui.say.textContent = late ? `The clock is too fast. ${c.kind === 'ripple' ? 'The last flip-flop has not finished' : 'The flip-flops are not ready'} when the next pulse arrives.` : c.kind === 'ripple' ? (bad.length ? `From ${from} to ${to} the outputs pass through ${said}, because each flip-flop waits for the one before it.` : 'Each flip-flop is clocked by the one before it, so the changes arrive one after another.')
        : c.kind === 'sync' ? 'All flip-flops share one clock, so all outputs change together and no wrong count appears.' : c.kind === 'ring' ? `A single 1 moves round. ${c.n} flip-flops give only ${c.n} states, but no decoder is needed.` : `The last output is fed back inverted, so ${c.n} flip-flops give ${2 * c.n} states.`;
      const mhz = (v) => +v.toPrecision(3) + ' MHz';
      table.replaceChildren(worked([['Modulus', { ring: 'n', johnson: '2 n' }[c.kind] ?? (m === 2 ** c.n ? '2<sup>n</sup>' : 'set by gates'), String(m)], ['Unused states', '2<sup>n</sup> − modulus', String(2 ** c.n - m)], [`Frequency of Q<sub>${c.n - 1}</sub>`, 'f / modulus', c.f / m < 1 ? +(1000 * c.f / m).toPrecision(3) + ' kHz' : mhz(c.f / m)],
        ['Outputs ready after', { ripple: 'n × t<sub>p</sub>', sync: 't<sub>p</sub>' }[c.kind] ?? 't<sub>p</sub>', `${c.kind === 'ripple' ? all : c.tp} ns`], ['Clock period', '1 / f', +T.toPrecision(3) + ' ns'], ['Fastest clock', { ripple: '1 / (n t<sub>p</sub>)', sync: `1 / (t<sub>p</sub> + ${GATE} ns of gates)` }[c.kind] ?? '1 / t<sub>p</sub>', mhz(fmax(c))]]));
      hint.textContent = c.kind === 'ripple' && !c.down && c.mod < 2 ** c.n ? `Count ${c.mod} appears for a moment before the gate clears the flip-flops.` : 'Set-up time is left out.';
    }
  }
  controls(); autosize(ui.box, draw);
}
