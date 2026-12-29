// x″ + 2ζω x′ + ω² x = 0: the roots in the s-plane, the motion they give, and a mass on a spring that follows it.
import { el, slider } from '../shared/site.js';
import { legend, worked, layout, autosize, plot, player, panes, pair, fix, num } from './kit.js';

/** x(t) from x(0) = 1 and x′(0) = v, and the two roots as [real, imaginary]. */
export function motion(z, w, v) {
  if (Math.abs(z - 1) < 1e-6) return { kind: 'critical', roots: [[-w, 0], [-w, 0]], x: (t) => (1 + (v + w) * t) * Math.exp(-w * t) };
  if (z < 1) { const d = w * Math.sqrt(1 - z * z), b = (v + z * w) / d; return { kind: z ? 'under' : 'none', d, b, roots: [[-z * w, d], [-z * w, -d]], x: (t) => Math.exp(-z * w * t) * (Math.cos(d * t) + b * Math.sin(d * t)) }; }
  const q = w * Math.sqrt(z * z - 1), r1 = -z * w + q, r2 = -z * w - q, b = (r1 - v) / (r1 - r2), a = 1 - b; return { kind: 'over', a, b, roots: [[r1, 0], [r2, 0]], x: (t) => a * Math.exp(r1 * t) + b * Math.exp(r2 * t) };
}
const NAME = { none: 'No damping', under: 'Underdamped', critical: 'Critically damped', over: 'Overdamped' }, END = 10;

export function mount(host) {
  const s = { z: 0.2, w: 3, v: 0 }, table = el('div'), set = (k) => (v) => { s[k] = v; draw(); }; let move = () => {};
  const ui = layout(host, { controls: [slider('Damping ratio ζ', s.z, 0, 2, 0.01, (v) => fix(v), set('z')), slider('Natural frequency ω', s.w, 1, 6, 0.1, (v) => `${num(v)} rad/s`, set('w')), slider('Starting speed', s.v, -6, 6, 0.5, (v) => `${num(v)} per s`, set('v'))], more: [table, el('p', { class: 'hint', html: 'For a mass on a spring, ω = √(k/m) and ζ = c / (2√(km)). For a series RLC circuit, ω = 1/√(LC) and ζ = (R/2)√(C/L), and x is the charge. The motion starts at x = 1. The roots are drawn divided by ω, so that changing ω alone leaves them in place.' })] });
  ui.head.append(legend([['k-b', 'Motion'], ['k-dash', 'Envelope and path of the roots'], ['k-a', 'Roots']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const m = motion(s.z, s.w, s.v), small = W < 520, wl = small ? W : Math.round(W * 0.38), wr = small ? W : W - wl - 8, H = small ? 176 : 272, ts = Array.from({ length: 501 }, (_, k) => k * END / 500), xs = ts.map(m.x), top = Math.max(...xs.map(Math.abs)) * 1.12;
    const strip = plot(W, 72, { x: [-top * 1.25, top * 1.1], y: [0, 1], m: { l: 16, r: 16, t: 8, b: 8 }, xTicks: [0], xFmt: () => '', yTicks: [], label: 'A mass on a spring' }), wall = strip.X(-top * 1.25), spring = strip.add('path', { class: 'th-ink' }), block = strip.add('rect', { y: 16, width: 40, height: 40, rx: 6, class: 'th-node now' }); strip.add('path', { d: `M${wall},8 V64`, class: 'th-ink' });
    const inner = wl - 48, ratio = (H - 64) / inner, p = plot(wl, H, { x: [-4, 0.8], y: [-2.4 * ratio, 2.4 * ratio], m: { l: 32 }, yTicks: [-1, 0, 1], xTicks: [-4, -3, -2, -1, 0], xLabel: 'Real part / ω', yLabel: 'Imaginary part / ω', label: 'Roots of the characteristic equation' }), q = plot(wr, H, { x: [0, END], y: [-top, top], xLabel: 'Time (s)', yLabel: 'x(t)', label: `${NAME[m.kind]} motion` });
    p.line([[-4, 0], [-1, 0], ...Array.from({ length: 61 }, (_, k) => [-Math.cos(k * Math.PI / 60 - 0) , Math.sin(k * Math.PI / 60)]).slice(0, 31)], 'th-curve dash'); p.line(Array.from({ length: 31 }, (_, k) => [-Math.cos(k * Math.PI / 60), -Math.sin(k * Math.PI / 60)]), 'th-curve dash'); p.add('line', { x1: p.X(0), x2: p.X(0), y1: p.m.t, y2: H - p.m.b, class: 'th-axis' });
    for (const [r, i] of m.roots) { const x = p.X(r / s.w), y = p.Y(i / s.w); p.add('path', { d: `M${x - 6},${y - 6} l12,12 M${x + 6},${y - 6} l-12,12`, class: 'th-a' }); }
    if (m.kind === 'under') { const amp = Math.hypot(1, m.b); for (const sign of [1, -1]) q.line(ts.map(t => [t, sign * amp * Math.exp(-s.z * s.w * t)]), 'th-curve dash'); } q.line(ts.map((t, k) => [t, xs[k]]), 'th-b'); q.hover((t) => (t < 0 ? null : [`${fix(t)} s`, `x = ${fix(m.x(t), 3)}`]));
    const dot = q.add('circle', { r: 5, class: 'th-dot b' });
    move = (time) => { const t = time % (END + 1), at = Math.min(t, END), x = m.x(at), end = strip.X(x) - 20, n = 14; dot.setAttribute('cx', q.X(at)); dot.setAttribute('cy', q.Y(x)); block.setAttribute('x', end); spring.setAttribute('d', `M${wall},36 ` + Array.from({ length: n }, (_, k) => `L${(wall + 8 + (end - wall - 16) * (k + 0.5) / n).toFixed(1)},${k % 2 ? 46 : 26}`).join(' ') + ` L${(end - 8).toFixed(1)},36 H${end.toFixed(1)}`); }; move(0.6);
    panes(ui.box, strip, ...(small ? [p, q] : [pair(p, q)]));

    const [r1, r2] = m.roots, slow = -r1[0], root = m.d ? `${fix(r1[0])} ± j${fix(m.d)}` : m.kind === 'critical' ? `${fix(r1[0])}, twice` : `${fix(r1[0])}, ${fix(r2[0])}`;
    ui.say.textContent = { none: `No damping. The roots lie on the imaginary axis, so the mass swings for ever with a period of ${num(2 * Math.PI / s.w)} s.`, under: `Underdamped. The roots have an imaginary part, so it swings, and their real part shrinks each swing. It passes through 0 again and again before it rests.`, critical: 'Critically damped. The two roots meet on the real axis. This is the fastest way back to rest without swinging.', over: 'Overdamped. Both roots are real, and the one nearer to 0 is slow, so it creeps back and takes longer than at ζ = 1.' }[m.kind];
    table.replaceChildren(worked([['Characteristic equation', 'r² + 2ζω r + ω² = 0', `r² + ${num(2 * s.z * s.w)}r + ${num(s.w * s.w)}`], ['Roots', '−ζω ± ω√(ζ² − 1)', root], ['Case', 'ζ against 1', NAME[m.kind]], ['Solution', { none: 'C<sub>1</sub> cos ωt + C<sub>2</sub> sin ωt', under: 'e<sup>−ζωt</sup> (C<sub>1</sub> cos ω<sub>d</sub>t + C<sub>2</sub> sin ω<sub>d</sub>t)', critical: '(C<sub>1</sub> + C<sub>2</sub> t) e<sup>−ωt</sup>', over: 'C<sub>1</sub> e<sup>r₁t</sup> + C<sub>2</sub> e<sup>r₂t</sup>' }[m.kind], `C₁ = ${num(m.kind === 'over' ? m.a : 1)}, C₂ = ${num(m.kind === 'critical' ? s.v + s.w : m.b)}`], ...(m.d ? [['ω<sub>d</sub>', 'ω√(1 − ζ²)', `${num(m.d)} rad/s`], ['Period', '2π / ω<sub>d</sub>', `${num(2 * Math.PI / m.d)} s`]] : []), ['Settles in', '4 / the slower decay rate', slow > 1e-9 ? `${num(4 / slow)} s` : 'never']]));
  }
  autosize(ui.box, draw);
}
