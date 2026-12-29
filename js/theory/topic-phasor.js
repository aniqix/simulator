// Phasors: turning arrows draw sine waves, and two of the same frequency add like vectors.
import { el, slider } from '../shared/site.js';
import { check, legend, worked, layout, autosize, plot, player, panes, pair, V, fix } from './kit.js';

const RAD = Math.PI / 180;
export function add(a, b) { const x = a.v * Math.cos(a.p * RAD) + b.v * Math.cos(b.p * RAD), y = a.v * Math.sin(a.p * RAD) + b.v * Math.sin(b.p * RAD); return { x, y, v: Math.hypot(x, y), p: Math.hypot(x, y) < 1e-9 ? 0 : Math.atan2(y, x) / RAD }; }
const deg = (v) => `${fix(v, 0)}°`;

export function mount(host) {
  const a = { v: 6, p: 0 }, b = { v: 4, p: 90 }, s = { sum: true }, table = el('div'); let move = () => {};
  const one = (name, o) => [slider(`${name}, peak`, o.v, 0, 10, 0.5, (v) => V(v, 1), (v) => { o.v = v; draw(); }), slider(`${name}, angle`, o.p, -180, 180, 5, deg, (v) => { o.p = v; draw(); })];
  const ui = layout(host, { controls: [...one('A', a), ...one('B', b), check('Show the sum', s.sum, (v) => { s.sum = v; draw(); })], more: [table, el('p', { class: 'hint' }, 'A phasor is the arrow at t = 0. It works because every arrow turns at the same speed, so the shape they make never changes. Two different frequencies cannot be added this way. Here the peak value is the length. Power work often uses the RMS value instead, which is the peak divided by √2.')] });
  ui.head.append(legend([['k-a', 'A'], ['k-b', 'B'], ['k-ink', 'A + B']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const c = add(a, b), small = W < 520, wl = small ? W : Math.round(W * 0.42), wr = small ? W : W - wl - 8, H = small ? 200 : 312, R = Math.max(2, a.v, b.v, s.sum ? c.v : 0) * 1.12, half = (H - 40) / 2, side = Math.max(8, wl / 2 - half);
    const p = plot(wl, H, { x: [-R, R], y: [-R, R], m: { l: side, r: side, t: 24, b: 16 }, xTicks: [], yTicks: [], label: 'Turning arrows' }), q = plot(wr, small ? 160 : H, { x: [0, 2], y: [-R, R], m: { t: 24, b: small ? 40 : 16, l: 36 }, xTicks: small ? [0, 0.5, 1, 1.5, 2] : [], xLabel: small ? 'Periods' : '', yLabel: 'Two periods (V)', label: 'The waves they draw' });
    p.add('line', { x1: p.X(-R), x2: p.X(R), y1: p.Y(0), y2: p.Y(0), class: 'th-axis' }); p.add('line', { x1: p.X(0), x2: p.X(0), y1: p.Y(-R), y2: p.Y(R), class: 'th-axis' });
    const all = [[a, 'th-a'], [b, 'th-b'], ...(s.sum ? [[c, 'th-ink']] : [])], ts = Array.from({ length: 201 }, (_, k) => k / 100), wave = (o, t) => o.v * Math.sin(2 * Math.PI * t + o.p * RAD);
    for (const [o] of all) p.add('circle', { cx: p.X(0), cy: p.Y(0), r: o.v * half / R, class: 'th-idle' }); for (const [o, cls] of all) q.line(ts.map(t => [t, wave(o, t)]), cls);
    const arrows = all.map(([, cls]) => p.add('path', { class: cls })), copy = s.sum && p.add('path', { class: 'th-curve dash' }), dots = all.map(([, cls]) => q.add('circle', { r: 5, class: `th-dot ${{ 'th-a': 'a', 'th-b': 'b' }[cls] || 'q'}` })), hair = q.add('line', { y1: q.m.t, y2: q.H - q.m.b, class: 'th-drop' });
    q.hover((t) => [`${fix(t)} periods`, `A ${V(wave(a, t))}`, `B ${V(wave(b, t))}`, `Sum ${V(wave(c, t))}`]); panes(ui.box, ...(small ? [p, q] : [pair(p, q)]));
    move = (time) => {
      const t = time / 5 % 2, end = (o) => [o.v * Math.cos(2 * Math.PI * t + o.p * RAD), wave(o, t)];
      all.forEach(([o], k) => { arrows[k].setAttribute('d', p.vec([0, 0], end(o))); dots[k].setAttribute('cx', q.X(t)); dots[k].setAttribute('cy', q.Y(wave(o, t))); }); if (copy) copy.setAttribute('d', p.d([end(a), end(c), end(b)])); hair.setAttribute('x1', q.X(t)); hair.setAttribute('x2', q.X(t));
    }; move(0.4);
    let gap = ((b.p - a.p + 540) % 360) - 180; if (gap === -180) gap = 180;
    ui.say.textContent = `${gap === 0 ? 'A and B are in phase, so their peaks simply add' : Math.abs(gap) === 180 ? 'A and B point in opposite directions, so one takes away from the other' : `B ${gap > 0 ? 'leads' : 'lags'} A by ${Math.abs(gap)}°, so its peak comes ${gap > 0 ? 'earlier' : 'later'}`}. Together they make one sine wave with a peak of ${V(c.v)} at ${deg(c.p)}.`;
    table.replaceChildren(worked([['A', 'A sin(ωt + θ<sub>A</sub>)', `${V(a.v, 1)} ∠ ${deg(a.p)}`], ['B', 'B sin(ωt + θ<sub>B</sub>)', `${V(b.v, 1)} ∠ ${deg(b.p)}`], ['Horizontal', 'A cos θ<sub>A</sub> + B cos θ<sub>B</sub>', V(c.x)], ['Vertical', 'A sin θ<sub>A</sub> + B sin θ<sub>B</sub>', V(c.y)], ['Peak of the sum', '√(horizontal² + vertical²)', V(c.v)], ['Angle of the sum', 'tan⁻¹(vertical / horizontal)', `${fix(c.p, 1)}°`], ['RMS of the sum', 'peak / √2', V(c.v / Math.SQRT2)]]));
  }
  autosize(ui.box, draw);
}
