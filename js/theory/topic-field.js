// Direction field of a first-order equation, with the one solution that passes through a point you drag.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, player, panes, setRow, fix, num } from './kit.js';

/** f: the slope. y: the solution through (x0, y0). c: its constant. */
export const EQS = {
  settle: { name: 'y′ = x − y', f: (x, y) => x - y, y: (x, a, b) => x - 1 + (b - a + 1) * Math.exp(a - x), c: (a, b) => (b - a + 1) * Math.exp(a), form: 'y = x − 1 + C e<sup>−x</sup>', way: 'linear, integrating factor e<sup>x</sup>', about: 'Every solution closes in on the line y = x − 1, wherever it starts.' },
  away: { name: 'y′ = y − x', f: (x, y) => y - x, y: (x, a, b) => x + 1 + (b - a - 1) * Math.exp(x - a), c: (a, b) => (b - a - 1) * Math.exp(-a), form: 'y = x + 1 + C e<sup>x</sup>', way: 'linear, integrating factor e<sup>−x</sup>', about: 'Only the line y = x + 1 stays put. Start a little off it and the solution runs away.' },
  limit: { name: 'y′ = y(1 − y)', f: (x, y) => y * (1 - y), y: (x, a, b) => b / (b + (1 - b) * Math.exp(a - x)), c: (a, b) => (1 / b - 1) * Math.exp(a), form: 'y = 1 / (1 + C e<sup>−x</sup>)', way: 'separable, or Bernoulli with n = 2', about: 'Growth with a limit. Solutions above 0 go to y = 1, and below 0 they fall without end.' },
  bell: { name: 'y′ = −xy', f: (x, y) => -x * y, y: (x, a, b) => b * Math.exp((a * a - x * x) / 2), c: (a, b) => b * Math.exp(a * a / 2), form: 'y = C e<sup>−x²/2</sup>', way: 'separable', about: 'The slope is 0 all along x = 0 and y = 0, so every solution has its top or bottom at x = 0.' },
};
const X = 4, Y = 3;
/** Points of the solution inside the picture, each way from the start until it leaves or blows up. */
export function trace(eq, a, b) {
  const go = (dir) => { const out = []; let was = b; for (let x = a + dir * 0.02; Math.abs(x) <= X + 1e-9; x += dir * 0.02) { const y = eq.y(x, a, b); if (!isFinite(y) || Math.abs(y - was) > 4) break; out.push([x, y]); was = y; if (Math.abs(y) > Y * 1.6) break; } return out; };
  return [...go(-1).reverse(), [a, b], ...go(1)];
}

export function mount(host) {
  const s = { eq: 'settle', x: -2, y: 1 }, table = el('div'); let move = () => {};
  const rows = [['x', 'Start x', X], ['y', 'Start y', Y]].map(([k, name, top]) => slider(name, s[k], -top, top, 0.05, (v) => fix(v), (v) => { s[k] = v; follow(); }));
  const ui = layout(host, { top: seg(Object.entries(EQS).map(([k, e]) => [k, e.name]), s.eq, (v) => { s.eq = v; draw(); }, 'Equation'), controls: [el('p', { class: 'th-lab' }, 'Drag the point in the picture, or set it here.'), ...rows], more: [table, el('p', { class: 'hint' }, 'Each short line has the slope that the equation asks for at that point. A solution is a curve that follows the lines everywhere. Through each point here passes exactly one, so two solutions never cross.')] });
  ui.head.append(legend([['k-curve', 'Slope at each point'], ['k-b', 'Solution through the point'], ['k-point', 'Starting point']]), player(ui.box, (t) => move(t))); let follow = () => {};

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const small = W < 520, H = small ? 280 : 400, eq = EQS[s.eq], p = plot(W, H, { x: [-X, X], y: [-Y, Y], xLabel: 'x', yLabel: 'y', m: { l: 32 }, label: `Direction field of ${eq.name}` });
    const sx = p.X(1) - p.X(0), sy = p.Y(0) - p.Y(1), gap = small ? 24 : 30, nx = Math.round((W - 48) / gap), ny = Math.round((H - 64) / gap), dash = (x, y, len) => { const m = eq.f(x, y), dx = sx, dy = m * sy, l = Math.hypot(dx, dy) / len; return `M${(p.X(x) - dx / l).toFixed(1)},${(p.Y(y) + dy / l).toFixed(1)} L${(p.X(x) + dx / l).toFixed(1)},${(p.Y(y) - dy / l).toFixed(1)}`; };
    let field = ''; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) field += dash(-X + 2 * X * (i + 0.5) / nx, -Y + 2 * Y * (j + 0.5) / ny, gap * 0.36); p.add('path', { d: field, class: 'th-curve' }, p.g);
    const curve = p.add('path', { class: 'th-b' }, p.g), slope = p.add('path', { class: 'th-ink' }, p.g), dot = p.add('circle', { r: 5, class: 'th-dot b' }, p.g), start = p.add('circle', { r: 8, class: 'th-dot q' }), grip = p.add('circle', { r: 22, fill: 'transparent' }); grip.style.cssText = 'touch-action:none;cursor:grab';
    let pts = [];
    follow = () => {
      pts = trace(eq, s.x, s.y); curve.setAttribute('d', p.d(pts)); for (const n of [start, grip]) { n.setAttribute('cx', p.X(s.x)); n.setAttribute('cy', p.Y(s.y)); }
      const c = eq.c(s.x, s.y), flat = s.eq === 'limit' && s.y === 0; ui.say.textContent = `At (${fix(s.x)}, ${fix(s.y)}) the slope is ${num(eq.f(s.x, s.y))}. ${eq.about}`;
      table.replaceChildren(worked([['Equation', eq.name, ''], ['Method', eq.way, ''], ['General solution', eq.form, ''], ['C', 'from the starting point', flat ? 'none, y = 0' : num(c)], ['Slope at the start', 'the equation itself', num(eq.f(s.x, s.y))], ['y at x = 4', 'on this solution', pts.at(-1)[0] > X - 0.03 ? num(pts.at(-1)[1]) : 'outside the picture']]));
    };
    const drag = (e) => { const [x, y] = p.at(e), hold = (v, top) => Math.round(Math.max(-top, Math.min(top, v)) * 20) / 20; s.x = hold(x, X); s.y = hold(y, Y); setRow(rows[0], s.x, fix(s.x)); setRow(rows[1], s.y, fix(s.y)); follow(); };
    grip.addEventListener('pointerdown', (e) => { grip.setPointerCapture(e.pointerId); e.preventDefault(); }); grip.addEventListener('pointermove', (e) => { if (grip.hasPointerCapture(e.pointerId)) drag(e); });
    p.root.addEventListener('click', (e) => { if (e.target !== grip) drag(e); });
    move = (t) => { const [x, y] = pts[Math.floor(t * 70) % pts.length]; dot.setAttribute('cx', p.X(x)); dot.setAttribute('cy', p.Y(y)); slope.setAttribute('d', dash(x, y, 26)); }; follow(); move(1.5); panes(ui.box, p);
  }
  autosize(ui.box, draw);
}
