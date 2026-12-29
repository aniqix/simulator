// Fourier series: turning arrows, one for each harmonic, add up to a square, sawtooth or triangle wave.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, player, panes, pair, fix, num } from './kit.js';

/** Sine coefficients of an odd wave of height 1, and its mean square. */
export const WAVES = {
  square: { name: 'Square', b: (n) => (n % 2 ? 4 / (Math.PI * n) : 0), at: (t) => (t % 1 < 0.5 ? 1 : -1), power: 1, f: '4 / (πn), odd n only', drop: '1/n' },
  saw: { name: 'Sawtooth', b: (n) => (n % 2 ? 2 : -2) / (Math.PI * n), at: (t) => 2 * ((t + 0.5) % 1) - 1, power: 1 / 3, f: '±2 / (πn), all n', drop: '1/n' },
  tri: { name: 'Triangle', b: (n) => (n % 2 ? (n % 4 === 1 ? 8 : -8) / (Math.PI * n) ** 2 : 0), at: (t) => { const u = (t + 0.25) % 1; return u < 0.5 ? 4 * u - 1 : 3 - 4 * u; }, power: 1 / 3, f: '±8 / (π²n²), odd n only', drop: '1/n²' },
};
export const partial = (kind, N, t) => { let y = 0; for (let n = 1; n <= N; n++) y += WAVES[kind].b(n) * Math.sin(2 * Math.PI * n * t); return y; };

export function mount(host) {
  const s = { kind: 'square', n: 5 }, table = el('div'); let move = () => {};
  const ui = layout(host, { top: seg(Object.entries(WAVES).map(([k, w]) => [k, w.name]), s.kind, (v) => { s.kind = v; draw(); }, 'Wave'), controls: [slider('Harmonics up to', s.n, 1, 49, 1, String, (v) => { s.n = v; draw(); })], more: [table, el('p', { class: 'hint' }, 'All three waves are odd, so they need sines only. The arrow of harmonic n has length |b| and turns n times as fast as the first. The height of the last tip is the sum at that moment.')] });
  ui.head.append(legend([['k-b', 'Sum of the harmonics'], ['k-inkdash', 'The wave itself'], ['k-a', 'One arrow per harmonic']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const w = WAVES[s.kind], small = W < 520, wl = small ? W : Math.round(W * 0.36), wr = small ? W : W - wl - 8, H = small ? 176 : 272, R = 1.6, half = (H - 40) / 2, side = Math.max(8, wl / 2 - half);
    const list = Array.from({ length: s.n }, (_, k) => k + 1).filter(n => w.b(n));
    const c = plot(wl, H, { x: [-R, R], y: [-R, R], m: { l: side, r: side, t: 24, b: 16 }, xTicks: [], yTicks: [], label: 'Turning arrows, added tip to tail' }), p = plot(wr, H, { x: [0, 2], y: [-R, R], m: { t: 24, b: 16, l: 32 }, xTicks: [], yTicks: [-1, 0, 1], yLabel: 'Two periods', label: `Sum of ${list.length} harmonics` });
    const ts = Array.from({ length: 1201 }, (_, k) => k / 600), sum = ts.map(t => [t, partial(s.kind, s.n, t)]); p.line(ts.map(t => [t, w.at(t)]), 'th-ink dash'); p.line(sum, 'th-b');
    const q = plot(W, small ? 144 : 168, { x: [0, 50], y: [0, 1.4], xTicks: [1, 10, 20, 30, 40, 50], yTicks: [0, 0.5, 1], xLabel: 'Harmonic n', yLabel: 'Size |b|', label: 'Spectrum' }), all = Array.from({ length: 49 }, (_, k) => k + 1).filter(n => w.b(n));
    q.add('path', { d: q.stem(all.filter(n => n > s.n).map(n => [n, Math.abs(w.b(n))])), class: 'th-idle' }); q.add('path', { d: q.stem(list.map(n => [n, Math.abs(w.b(n))])), class: 'th-b' });
    q.hover((x) => { const n = Math.max(1, Math.round(x)); return [`n = ${n}`, `b = ${num(w.b(n))}`, n <= s.n ? 'included' : 'left out']; }); p.hover((t) => [`${fix(t)} periods`, `Sum ${fix(partial(s.kind, s.n, t))}`, `Wave ${fix(w.at(t))}`]);
    const rings = list.slice(0, 12).map(n => c.add('circle', { r: Math.abs(w.b(n)) * half / R, class: 'th-idle' })), arms = c.add('path', { class: 'th-a' }), tip = c.add('circle', { r: 5, class: 'th-dot b' }), dot = p.add('circle', { r: 5, class: 'th-dot b' }), level = [c.add('line', { x2: wl, class: 'th-drop' }), p.add('line', { x1: 0, class: 'th-drop' })];
    panes(ui.box, small ? c : pair(c, p), ...(small ? [p] : []), q);
    move = (time) => {
      const t = time / 6 % 2, pts = [[0, 0]]; let x = 0, y = 0;
      list.forEach((n, k) => { if (rings[k]) { rings[k].setAttribute('cx', c.X(x)); rings[k].setAttribute('cy', c.Y(y)); } const a = 2 * Math.PI * n * t; x += w.b(n) * Math.cos(a); y += w.b(n) * Math.sin(a); pts.push([x, y]); });
      arms.setAttribute('d', c.d(pts)); tip.setAttribute('cx', c.X(x)); tip.setAttribute('cy', c.Y(y)); dot.setAttribute('cx', p.X(t)); dot.setAttribute('cy', p.Y(y));
      level[0].setAttribute('x1', c.X(x)); level[1].setAttribute('x2', p.X(t)); for (const [n, v] of [[level[0], c], [level[1], p]]) { n.setAttribute('y1', v.Y(y)); n.setAttribute('y2', v.Y(y)); n.setAttribute('visibility', small ? 'hidden' : 'visible'); }
    }; move(0.7);
    const power = list.reduce((a, n) => a + w.b(n) ** 2 / 2, 0), peak = Math.max(...sum.map(v => v[1])), share = power / w.power * 100, last = list.at(-1);
    ui.say.textContent = `${list.length === 1 ? 'One harmonic holds' : `${list.length} harmonics hold`} ${share.toFixed(1)} % of the power of the ${w.name.toLowerCase()} wave.` + (s.kind === 'tri' ? ' The triangle has no jump, so its harmonics shrink fast and a few are enough.' : s.n < 3 ? '' : ` Beside each jump the sum overshoots by ${((peak - 1) / 2 * 100).toFixed(0)} % of the jump. More harmonics make that spike narrower, not lower.`);
    table.replaceChildren(worked([['Series', 'f(t) = Σ b<sub>n</sub> sin(nω<sub>0</sub>t)', ''], ['b<sub>n</sub>', w.f, `b₁ = ${num(w.b(1))}`], [`b<sub>${last}</sub>`, 'last one included', num(w.b(last))], ['Harmonics fall as', w.drop === '1/n' ? 'the wave has jumps' : 'the wave has corners but no jumps', w.drop], ['Power so far', 'Σ b<sub>n</sub>² / 2 (Parseval)', num(power)], ['Power of the wave', 'mean of f²', num(w.power)], ['Highest point', 'the wave itself reaches 1', fix(peak, 3)]]));
  }
  autosize(ui.box, draw);
}
