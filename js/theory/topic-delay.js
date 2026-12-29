// A second-order difference equation: numbers flow through the adders, the gains and the delays, one sample at a time.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, sheet, layout, autosize, plot, runner, panes, board, fix, num } from './kit.js';

const N = 20, INPUTS = { impulse: ['Impulse', (n) => (n === 0 ? 1 : 0)], step: ['Step', () => 1], flip: ['+1, −1, …', (n) => (n % 2 ? -1 : 1)] };
export function run(b, a1, a2, x) { const y = []; for (let n = 0; n <= N; n++) y.push(b * x(n) + a1 * (y[n - 1] || 0) + a2 * (y[n - 2] || 0)); return y; }
/** Roots of z² − a1 z − a2. */
export function poles(a1, a2) { const d = a1 * a1 / 4 + a2, r = Math.sqrt(Math.abs(d)); return d >= 0 ? [[a1 / 2 + r, 0], [a1 / 2 - r, 0]] : [[a1 / 2, r], [a1 / 2, -r]]; }

export function mount(host) {
  const s = { b: 1, a1: 1.2, a2: -0.5, input: 'impulse' }, set = (k) => (v) => { s[k] = v; draw(); }; let show = () => {};
  const rows = el('div'), table = el('div');
  const ui = layout(host, { top: seg(Object.entries(INPUTS).map(([k, v]) => [k, v[0]]), s.input, set('input'), 'Input'), controls: [slider('b', s.b, -2, 2, 0.1, num, set('b')), slider('a1', s.a1, -2, 2, 0.05, num, set('a1')), slider('a2', s.a2, -1, 1, 0.05, num, set('a2'))], more: [rows, el('div', {}, table, el('p', { class: 'hint' }, 'The box z⁻¹ is a delay: it gives back the value of one sample earlier. The system starts at rest, so both delays hold 0 before n = 0.'))] });
  const clock = runner(ui, 'Sample n', [0, N + 0.95, 1], 3, (v) => `n = ${Math.floor(v)}`, 0.8, (v) => show(Math.floor(v)));
  ui.head.append(legend([['k-a', 'Input'], ['k-b', 'Output'], ['k-ink', 'Present sample']]), clock.btn);

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const x = INPUTS[s.input][1], y = run(s.b, s.a1, s.a2, x), small = W < 520, z = poles(s.a1, s.a2), size = Math.max(...z.map(([r, i]) => Math.hypot(r, i)));
    // the block diagram, with room for a number on every wire
    const g = board(236, 'Block diagram of the difference equation'), A = 196, Y = 350, box = (cx, cy, str) => { g.add('rect', { x: cx - 26, y: cy - 16, width: 52, height: 32, rx: 6, class: 'th-node' }); g.text(cx, cy + 4, str, 'th-t strong', 'middle').style.stroke = 'none'; }, tip = (px, py, dir) => g.add('path', { d: { r: `M${px - 7},${py - 4} l7,4 l-7,4`, u: `M${px - 4},${py + 7} l4,-7 l4,7`, d: `M${px - 4},${py - 7} l4,7 l4,-7`, l: `M${px + 7},${py - 4} l-7,4 l7,4` }[dir], class: 'sc-w' }), v = (px, py, anchor = 'middle') => g.text(px, py, '', 'th-v', anchor);
    g.wire([28, 40], [470, 40]); g.wire([Y, 40], [Y, 200]); g.wire([Y, 120], [A, 120], [A, 40]); g.wire([Y, 200], [A, 200], [A, 120]); g.dot(Y, 40); g.dot(Y, 120);
    for (const cy of [40, 120]) { g.add('circle', { cx: A, cy, r: 13, class: 'th-node' }); g.text(A, cy + 5, '+', 'th-t strong', 'middle').style.stroke = 'none'; }
    box(96, 40, num(s.b)); box(276, 120, num(s.a1)); box(276, 200, num(s.a2)); box(Y, 80, 'z⁻¹'); box(Y, 160, 'z⁻¹'); tip(A - 13, 40, 'r'); tip(A, 53, 'u'); tip(A, 133, 'u'); tip(A + 13, 120, 'l'); tip(70, 40, 'r'); tip(470, 40, 'r'); tip(Y, 64, 'd'); tip(Y, 144, 'd');
    g.text(28, 24, 'x[n]'); g.text(470, 24, 'y[n]', 'th-t', 'end'); const now = { x: v(48, 62), bx: v(152, 62), sum: v(A - 8, 84, 'end'), y: v(430, 62), y1: v(Y + 10, 124, 'start'), y2: v(Y + 10, 204, 'start'), a1: v(232, 110), a2: v(232, 190) };
    const range = (list) => { const lo = Math.min(0, ...list), hi = Math.max(0, ...list), pad = (hi - lo || 1) * 0.12; return [lo < 0 ? lo - pad : 0, hi + pad]; }, ns = [...y.keys()], pts = ns.map(n => [n, y[n]]);
    const p = plot(W, small ? 96 : 112, { x: [-0.5, N + 0.5], y: range(ns.map(x)), m: { b: 20 }, yTicks: s.input === 'flip' ? [-1, 0, 1] : [0, 1], yLabel: 'x[n]', label: 'Input' }), q = plot(W, small ? 152 : 184, { x: [-0.5, N + 0.5], y: range(y), m: { l: 52 - 8 }, xLabel: 'n', yLabel: 'y[n]', label: 'Output' });
    p.add('path', { d: p.stem(ns.map(n => [n, x(n)])), class: 'th-a' }, p.g); q.add('path', { d: q.stem(pts), class: 'th-idle' }, q.g); const past = q.add('path', { class: 'th-b' }, q.g), marks = [p, q].map(k => k.add('circle', { r: 5, class: 'th-dot q' }));
    q.hover((u) => { const n = Math.max(0, Math.min(N, Math.round(u))); return [`n = ${n}`, `y = ${num(y[n])}`]; });
    panes(ui.box, g, p, q);

    const kind = size > 1.0001 ? 'grows without limit' : size > 0.9999 ? 'neither grows nor dies out' : 'dies out', wave = z[0][1] ? ', swinging as it goes' : z[1][0] < -0.01 && Math.abs(z[1][0]) >= Math.abs(z[0][0]) ? ', changing sign at every sample' : '';
    let last;
    show = (n) => {
      if (n === last) return; last = n; const y1 = y[n - 1] || 0, y2 = y[n - 2] || 0;
      for (const [k, value] of Object.entries({ x: x(n), bx: s.b * x(n), sum: s.a1 * y1 + s.a2 * y2, y: y[n], y1, y2, a1: s.a1 * y1, a2: s.a2 * y2 })) now[k].textContent = num(value);
      past.setAttribute('d', q.stem(pts.slice(0, n + 1))); marks.forEach((m, i) => { const k = [p, q][i]; m.setAttribute('cx', k.X(n)); m.setAttribute('cy', k.Y(i ? y[n] : x(n))); });
      ui.say.textContent = `At n = ${n} the input gives ${num(s.b * x(n))} and the two past outputs give ${num(s.a1 * y1)} and ${num(s.a2 * y2)}, so y[${n}] = ${num(y[n])}. Left alone, the output ${kind}${wave}.`;
      const from = Math.max(0, n - 4); rows.replaceChildren(sheet(['n', 'x[n]', 'y[n − 1]', 'y[n − 2]', 'y[n]'], Array.from({ length: n - from + 1 }, (_, k) => { const m = from + k; return [m, num(x(m)), num(y[m - 1] || 0), num(y[m - 2] || 0), num(y[m])]; })));
    };
    const gain = 1 - s.a1 - s.a2, pole = ([r, i]) => (i ? `${fix(r)} ${i > 0 ? '+' : '−'} j${fix(Math.abs(i))}` : fix(r));
    table.replaceChildren(worked([['Equation', 'y[n] = b x[n] + a<sub>1</sub> y[n − 1] + a<sub>2</sub> y[n − 2]', ''], ['Poles', 'z² − a<sub>1</sub> z − a<sub>2</sub> = 0', z.map(pole).join(', ')], ['Largest |z|', 'stable when below 1', fix(size)], ...(size < 0.9999 ? [['Final value for a step', 'b / (1 − a<sub>1</sub> − a<sub>2</sub>)', num(s.b / gain)]] : [])])); show(Math.floor(clock.v));
  }
  autosize(ui.box, draw);
}
