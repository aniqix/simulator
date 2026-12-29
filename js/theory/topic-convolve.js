// Convolution: flip h, slide it along x, and the area (or the sum) of the product is y.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, sheet, layout, autosize, plot, runner, panes, fix, num } from './kit.js';

const NAMES = [['pulse', 'Pulse'], ['ramp', 'Ramp'], ['decay', 'Decay']], X0 = -3, X1 = 10;
const GAUSS = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];

export const shape = ({ kind, w }, t) => (t < 0 ? 0 : kind === 'decay' ? Math.exp(-t / w) : t >= w ? 0 : kind === 'ramp' ? t / w : 1);
/** ∫ x(τ) h(t − τ) dτ, cut at every corner of the two signals so that the rule never crosses a jump. */
export function integral(x, h, t) {
  const cuts = [0, x.w, t - h.w, t].filter(c => c >= 0 && c <= t).sort((a, b) => a - b); let sum = 0;
  for (let i = 1; i < cuts.length; i++) { const d = (cuts[i] - cuts[i - 1]) / 16; for (let k = 0; k < 8; k++) for (const [g, w] of GAUSS) { const at = cuts[i - 1] + d * (2 * k + 1 + g); sum += w * d * shape(x, at) * shape(h, t - at); } }
  return sum;
}
export const sample = ({ kind, w }, n) => (n < 0 ? 0 : kind === 'decay' ? (1 - 1 / w) ** n : n >= w ? 0 : kind === 'ramp' ? (n + 1) / w : 1);
export const total = (x, h, n) => { let sum = 0; for (let k = 0; k <= n; k++) sum += sample(x, k) * sample(h, n - k); return sum; };

const S = { ct: { x: { kind: 'pulse', w: 2 }, h: { kind: 'decay', w: 1 } }, dt: { x: { kind: 'pulse', w: 4 }, h: { kind: 'decay', w: 3 } } };

export function mount(host) {
  let mode = 'ct', show = () => {};
  const fields = el('div'), table = el('div'), dt = () => mode === 'dt';
  const ui = layout(host, { top: seg([['ct', 'Integral, x(t)'], ['dt', 'Sum, x[n]']], mode, (v) => { mode = v; controls(); draw(); }, 'Kind of signal'), controls: [fields], more: [table, el('div', {}, el('p', { class: 'hint' }, 'The order does not matter: flipping x and sliding it over h gives the same y. The output starts where both starts add up, and a pulse of length a with a pulse of length b gives an output of length a + b.'))] });
  const run = runner(ui, 'Shift', [-1, X1, 0.05], 1.5, (v) => (dt() ? `n = ${fix(Math.floor(v), 0)}` : `t = ${fix(v)}`), 0.9, (v, touched) => show(v, touched));
  function controls() {
    const s = S[mode], one = (k) => [el('p', { class: 'th-lab' }, dt() ? `${k}[n]` : `${k}(t)`), el('div', { class: 'th-pick' }, seg(NAMES, s[k].kind, (v) => { s[k].kind = v; draw(); }, `Shape of ${k}`)),
      dt() ? slider(`Length of ${k}`, s[k].w, 1, 5, 1, (v) => `${v} samples`, (v) => { s[k].w = v; draw(); }) : slider(`Length of ${k}`, s[k].w, 0.5, 3, 0.1, (v) => `${v} s`, (v) => { s[k].w = v; draw(); })];
    fields.replaceChildren(...one('x'), ...one('h'));
  }
  const key = el('div'); ui.head.append(key, run.btn);

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const { x, h } = S[mode], small = W < 520, d = dt(), grid = Array.from({ length: 651 }, (_, k) => X0 + k * 0.02), ns = Array.from({ length: X1 - X0 + 1 }, (_, k) => X0 + k);
    const y = d ? ns.map(n => [n, total(x, h, n)]) : grid.filter((_, k) => k % 2 === 0).map(t => [t, integral(x, h, t)]), top = Math.max(...y.map(q => q[1])) * 1.15;
    const p = plot(W, small ? 160 : 208, { x: [X0, X1], y: [0, 1.2], yTicks: [0, 0.5, 1], xLabel: d ? 'k' : 'τ (s)', yLabel: d ? 'x[k] and h[n − k]' : 'x(τ) and h(t − τ)', label: 'x, and h flipped and shifted' }), q = plot(W, small ? 152 : 192, { x: [X0, X1], y: [0, top], xLabel: d ? 'n' : 't (s)', yLabel: d ? 'y[n]' : 'y(t)', label: 'The output' });
    const shade = p.add('path', { class: d ? 'th-ink' : 'th-shade' }, p.g); if (d) p.add('path', { d: p.stem(ns.map(k => [k, sample(x, k)])), class: 'th-a' }, p.g); else p.line(grid.map(t => [t, shape(x, t)]), 'th-a');
    const flipped = p.add('path', { class: 'th-b' }, p.g), edge = q.add('line', { y1: q.m.t, y2: q.H - q.m.b, class: 'th-drop' });
    if (d) q.add('path', { d: q.stem(y), class: 'th-idle' }, q.g); else q.line(y, 'th-curve dash'); const grown = q.add('path', { class: 'th-ink' }, q.g), dot = q.add('circle', { r: 5, class: 'th-dot q' });
    q.hover((v) => (d ? [`n = ${fix(Math.round(v), 0)}`, `y = ${num(total(x, h, Math.round(v)))}`] : [`t = ${fix(v)} s`, `y = ${num(integral(x, h, v))}`]));
    panes(ui.box, p, q); key.replaceChildren(legend([['k-a', 'x'], ['k-b', 'h, flipped and shifted'], d ? ['k-ink', 'Product and output'] : ['k-shade', 'Product'], ...(d ? [] : [['k-ink', 'Output']])]));

    let last;
    show = (v, touched) => {
      const t = d ? Math.floor(v) : v, now = d ? total(x, h, t) : integral(x, h, t);
      if (d) { if (t === last) return; flipped.setAttribute('d', p.stem(ns.map(k => [k + 0.16, sample(h, t - k)]))); shade.setAttribute('d', p.stem(ns.map(k => [k + 0.32, sample(x, k) * sample(h, t - k)]).filter(c => c[1] > 0))); grown.setAttribute('d', q.stem(y.filter(c => c[0] <= t))); }
      else { flipped.setAttribute('d', p.d(grid.map(u => [u, shape(h, t - u)]))); shade.setAttribute('d', p.d([[X0, 0], ...grid.map(u => [u, shape(x, u) * shape(h, t - u)]), [X1, 0]]) + 'Z'); grown.setAttribute('d', q.d([...y.filter(c => c[0] < t), [t, now]])); }
      edge.setAttribute('x1', q.X(t)); edge.setAttribute('x2', q.X(t)); dot.setAttribute('cx', q.X(t)); dot.setAttribute('cy', q.Y(now));
      const step = d ? t : t.toFixed(1); if (step === last && !touched) return; last = step;
      const from = Math.max(0, h.kind === 'decay' ? 0 : t - h.w), to = Math.min(t, x.kind === 'decay' ? t : x.w), meet = to > from;
      if (d) {
        const ks = ns.filter(k => k >= 0 && k <= t && sample(x, k) > 0 && sample(h, t - k) > 0);
        ui.say.textContent = ks.length ? `h is flipped and moved to n = ${t}. It meets x at ${ks.length} ${ks.length === 1 ? 'sample' : 'samples'}, and the products there add up to y[${t}] = ${num(now)}.` : `h is flipped and moved to n = ${fix(t, 0)}. It does not meet x, so the output is 0.`;
        table.replaceChildren(sheet(['k', 'x[k]', `h[${fix(t, 0)} − k]`, 'product'], [...ks.map(k => [k, num(sample(x, k)), num(sample(h, t - k)), num(sample(x, k) * sample(h, t - k))]), ['', '', 'sum', num(now)]]));
      } else {
        ui.say.textContent = meet ? `h is flipped and moved to t = ${fix(t, 1)} s. It overlaps x from ${fix(from, 1)} to ${fix(to, 1)} s, and the area under the product there is y = ${num(now)}.` : `h is flipped and moved to t = ${fix(t, 1)} s. It does not overlap x, so the output is 0.`;
        const over = x.kind !== 'decay' && h.kind !== 'decay';
        table.replaceChildren(worked([['Flip and shift', 'h(t − τ)', `t = ${fix(t, 1)} s`], ['Overlap', 'both signals not 0', meet ? `${fix(from, 1)} to ${fix(to, 1)} s` : 'none'], ['y(t)', '∫ x(τ) h(t − τ) dτ', num(now)], ['Largest y', 'over all t', num(top / 1.15)], ['Length of y', 'length of x + length of h', over ? `${fix(x.w + h.w, 1)} s` : 'never ends'], ['Area of y', 'area of x × area of h', num([x, h].reduce((a, c) => a * c.w * (c.kind === 'ramp' ? 0.5 : 1), 1))]]));
      }
    }; show(run.v);
  }
  controls(); autosize(ui.box, draw);
}
