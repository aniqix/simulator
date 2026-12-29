// The heat equation and the wave equation on one length with both ends held at 0, from a shape you draw.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, runner, panes, fix, num } from './kit.js';

const N = 100, SIN = Array.from({ length: 2 * N }, (_, k) => Math.sin(Math.PI * k / N)), sn = (n, j) => SIN[n * j % (2 * N)], END = 10;
/** Sine coefficients b1 to b99 of N + 1 samples whose ends are 0. */
export const modes = (f) => Array.from({ length: N - 1 }, (_, k) => { let b = 0; for (let j = 1; j < N; j++) b += f[j] * sn(k + 1, j); return 2 * b / N; });
/** Temperature at sample j. The length is 1. */
export const heat = (b, alpha, t) => { const w = b.map((v, k) => v * Math.exp(-alpha * ((k + 1) * Math.PI) ** 2 * t)); return Array.from({ length: N + 1 }, (_, j) => w.reduce((a, v, k) => a + v * sn(k + 1, j), 0)); };
/** Two half-size copies travelling apart, turned over at the ends (d'Alembert). */
export const wave = (f, c, t) => { const F = (x) => { let u = (x / 2 % 1 + 1) % 1 * 2, sign = 1; if (u > 1) { u = 2 - u; sign = -1; } const at = u * N, k = Math.min(N - 1, Math.floor(at)); return sign * (f[k] + (f[k + 1] - f[k]) * (at - k)); }; return Array.from({ length: N + 1 }, (_, j) => (F(j / N + c * t) + F(j / N - c * t)) / 2); };
const from = (g) => Array.from({ length: N + 1 }, (_, j) => (j % N ? g(j / N) : 0));
const SHAPES = { pluck: ['Plucked', (x) => (x < 0.3 ? x / 0.3 : (1 - x) / 0.7)], block: ['Block', (x) => (x > 0.35 && x < 0.65 ? 1 : 0)], bump: ['Bump', (x) => Math.exp(-(((x - 0.3) / 0.06) ** 2))], sine: ['Sine', (x) => Math.sin(2 * Math.PI * x)] };

export function mount(host) {
  const s = { eq: 'heat', alpha: 0.02, c: 0.2, f: from(SHAPES.block[1]) }; let show = () => {};
  const rate = el('div'), table = el('div'), pick = el('div', { class: 'th-pick' }, el('div', { class: 'seg', role: 'group', 'aria-label': 'Starting shape' }, Object.values(SHAPES).map(([name, g]) => el('button', { type: 'button', onclick: () => { s.f = from(g); run.v = 0; run.btn.start(); draw(); } }, name))));
  const ui = layout(host, { top: seg([['heat', 'Heat equation'], ['wave', 'Wave equation']], s.eq, (v) => { s.eq = v; run.v = 0; controls(); draw(); }, 'Equation'), controls: [rate, el('p', { class: 'th-lab' }, 'Draw a shape in the picture, or pick one.'), pick], more: [table, el('p', { class: 'hint' }, 'Separation of variables splits any starting shape into sine waves that fit the length. Each one then lives by itself: in the heat equation it dies out, in the wave equation it swings. Both ends are held at 0, and the length is 1.')] });
  const run = runner(ui, 'Time', [0, END, 0.05], 0.4, (v) => `${fix(v)} s`, 0.7, (v, touched) => show(v, touched)); ui.head.append(legend([['k-b', 'Now'], ['k-dash', 'At the start'], ['k-a', 'Its sine waves']]), run.btn);
  const controls = () => rate.replaceChildren(s.eq === 'heat' ? slider('Diffusivity α', s.alpha, 0.002, 0.1, 0.002, String, (v) => { s.alpha = v; draw(); }) : slider('Speed c', s.c, 0.05, 1, 0.05, String, (v) => { s.c = v; draw(); }));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const hot = s.eq === 'heat', small = W < 520, p = plot(W, small ? 208 : 288, { x: [0, 1], y: [-1.1, 1.1], yTicks: [-1, -0.5, 0, 0.5, 1], xLabel: 'Position x', yLabel: hot ? 'Temperature u(x, t)' : 'Displacement u(x, t)', label: 'The shape now, over the shape at the start' }), q = plot(W, small ? 136 : 160, { x: [0.4, 15.6], y: [-1.3, 1.3], xTicks: [1, 5, 10, 15], yTicks: [-1, 0, 1], xLabel: 'Sine wave n', yLabel: 'Its size now', label: 'Size of each sine wave' });
    const xs = Array.from({ length: N + 1 }, (_, j) => j / N), first = p.add('path', { class: 'th-curve dash' }, p.g), now = p.add('path', { class: 'th-b' }, p.g), was = q.add('path', { class: 'th-idle' }), bars = q.add('path', { class: 'th-a' }); let b, last;
    p.root.style.touchAction = 'none'; p.root.style.cursor = 'crosshair';
    const fresh = () => { b = modes(s.f); first.setAttribute('d', p.d(xs.map((x, j) => [x, s.f[j]]))); was.setAttribute('d', q.stem(b.slice(0, 15).map((v, k) => [k + 1, v]))); last = null; }; fresh();
    show = (t, touched) => {
      const u = hot ? heat(b, s.alpha, t) : wave(s.f, s.c, t), size = (n) => b[n - 1] * (hot ? Math.exp(-s.alpha * (n * Math.PI) ** 2 * t) : Math.cos(n * Math.PI * s.c * t)); now.setAttribute('d', p.d(xs.map((x, j) => [x, u[j]]))); bars.setAttribute('d', q.stem(Array.from({ length: 15 }, (_, k) => [k + 1, size(k + 1)])));
      if (t.toFixed(1) === last && !touched) return; last = t.toFixed(1); const peak = Math.max(...u.map(Math.abs)), start = Math.max(...s.f.map(Math.abs)), period = 2 / s.c;
      ui.say.textContent = start < 0.01 ? 'The starting shape is flat, so nothing happens. Draw one in the picture.' : hot ? `After ${last} s the largest value is ${num(peak)}, from ${num(start)} at the start. Sine wave n dies n² times as fast as the first, so corners go at once and what is left looks like one smooth arch.` : `After ${last} s two half-size copies of the shape have moved ${num(s.c * t)} each way. They come back upside down from the ends, and after ${num(period)} s the starting shape is complete again.`;
      table.replaceChildren(worked([['Equation', hot ? 'u<sub>t</sub> = α u<sub>xx</sub>' : 'u<sub>tt</sub> = c² u<sub>xx</sub>', ''], ['Solution', hot ? 'Σ b<sub>n</sub> sin(nπx) e<sup>−α(nπ)²t</sup>' : 'Σ b<sub>n</sub> sin(nπx) cos(nπct)', ''], ['b<sub>n</sub>', '2 ∫ f(x) sin(nπx) dx', `b₁ = ${num(+b[0].toFixed(4))}`], ...(hot ? [['First wave', 'falls to 37 % in 1 / (απ²)', `${num(1 / (s.alpha * Math.PI ** 2))} s`], ['Third wave', '9 times as fast', `${num(1 / (9 * s.alpha * Math.PI ** 2))} s`]] : [['d’Alembert', '½ f(x − ct) + ½ f(x + ct)', ''], ['Period', '2 / c', `${num(period)} s`], ['Lowest frequency', 'c / 2', `${num(s.c / 2)} Hz`]]), ['Largest value now', 'over all x', num(peak)]]));
    };
    let prev = null; const pen = (e) => { const [x, y] = p.at(e), j = Math.round(Math.max(0, Math.min(1, x)) * N), v = Math.max(-1, Math.min(1, y)), [k, w] = prev || [j, v]; for (let i = Math.min(j, k); i <= Math.max(j, k); i++) if (i % N) s.f[i] = j === k ? v : w + (v - w) * (i - k) / (j - k); prev = [j, v]; fresh(); show(0); };
    p.root.addEventListener('pointerdown', (e) => { p.root.setPointerCapture(e.pointerId); e.preventDefault(); run.btn.stop(); run.v = 0; prev = null; s.f = s.f.slice(); pen(e); }); p.root.addEventListener('pointermove', (e) => { if (prev) pen(e); });
    for (const end of ['pointerup', 'pointercancel']) p.root.addEventListener(end, () => { if (prev) { prev = null; run.btn.start(); } });
    panes(ui.box, p, q); show(run.v);
  }
  controls(); autosize(ui.box, draw);
}
