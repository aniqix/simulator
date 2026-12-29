// Legendre polynomials and Bessel functions of the first kind, one order at a time over the lower ones.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, panes, fix, num } from './kit.js';

export function legendre(n, x) { let a = 1, b = x; if (!n) return 1; for (let k = 1; k < n; k++) [a, b] = [b, ((2 * k + 1) * x * b - k * a) / (k + 1)]; return b; }
/** Jn(x) from its integral. Over whole periods the plain sum is exact to rounding. */
export function bessel(n, x) { let sum = 0; for (let k = 0; k < 64; k++) { const t = Math.PI * (k + 0.5) / 64; sum += Math.cos(n * t - x * Math.sin(t)); } return sum / 64; }
export function zeros(f, lo, hi, steps = 2000) {
  const out = []; let a = lo, fa = f(a); for (let k = 1; k <= steps; k++) { const b = lo + (hi - lo) * k / steps, fb = f(b); if (fb === 0) out.push(b); else if (fa * fb < 0) { let l = a, h = b; for (let i = 0; i < 50; i++) { const m = (l + h) / 2; if (f(l) * f(m) <= 0) h = m; else l = m; } out.push((l + h) / 2); } a = b; fa = fb; } return out;
}
/** Simpson over −1 to 1, exact for the orders used here to about 1e-9. */
export const overlap = (n, m) => { const S = 400; let sum = 0; for (let k = 0; k <= S; k++) { const x = -1 + 2 * k / S; sum += (k % S ? (k % 2 ? 4 : 2) : 1) * legendre(n, x) * legendre(m, x); } return sum * 2 / S / 3; };
const FORM = ['1', 'x', '(3x² − 1) / 2', '(5x³ − 3x) / 2', '(35x⁴ − 30x² + 3) / 8', '(63x⁵ − 70x³ + 15x) / 8', '(231x⁶ − 315x⁴ + 105x² − 5) / 16'];

export function mount(host) {
  const s = { kind: 'leg', n: 3, m: 2, x: 0.6, r: 5 }, fields = el('div'), table = el('div'), hint = el('p', { class: 'hint' }), set = (k) => (v) => { s[k] = v; draw(); };
  const ui = layout(host, { top: seg([['leg', 'Legendre Pₙ'], ['bes', 'Bessel Jₙ']], s.kind, (v) => { s.kind = v; controls(); draw(); }, 'Function'), controls: [fields], more: [table, hint] });
  const key = el('div'); ui.head.append(key);
  const controls = () => fields.replaceChildren(slider('Order n', s.n, 0, 6, 1, String, set('n')), ...(s.kind === 'leg' ? [slider('x', s.x, -1, 1, 0.05, (v) => fix(v), set('x')), slider('Second order m', s.m, 0, 6, 1, String, set('m'))] : [slider('x', s.r, 0, 20, 0.1, (v) => fix(v, 1), set('r'))]));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const leg = s.kind === 'leg', small = W < 520, { n, m } = s, f = (k) => (x) => (leg ? legendre(k, x) : bessel(k, x)), [lo, hi] = leg ? [-1, 1] : [0, 20], at = leg ? s.x : s.r, xs = Array.from({ length: 401 }, (_, k) => lo + (hi - lo) * k / 400), z = zeros(f(n), leg ? -1 : 1e-6, hi), now = f(n)(at);
    const p = plot(W, small ? 208 : 288, { x: [lo, hi], y: leg ? [-1.1, 1.1] : [-0.5, 1.1], xLabel: 'x', yLabel: `${leg ? 'P' : 'J'}(x) for orders 0 to ${n}`, label: `${leg ? 'Legendre polynomial' : 'Bessel function'} of order ${n}` });
    for (let k = 0; k < n; k++) p.line(xs.map(x => [x, f(k)(x)]), 'th-curve'); p.line(xs.map(x => [x, f(n)(x)]), 'th-b'); for (const x of z) p.add('circle', { cx: p.X(x), cy: p.Y(0), r: 4, class: 'th-dot a' }); p.add('line', { x1: p.X(at), x2: p.X(at), y1: p.Y(0), y2: p.Y(now), class: 'th-drop' }); p.add('circle', { cx: p.X(at), cy: p.Y(now), r: 6, class: 'th-dot q' }); p.hover((x) => [`x = ${fix(x)}`, `${leg ? 'P' : 'J'}${n} = ${fix(f(n)(x), 3)}`]);
    const same = n === m, area = overlap(n, m); let q;
    if (leg) { q = plot(W, small ? 152 : 184, { x: [-1, 1], y: [-1.1, 1.1], xLabel: 'x', yLabel: `P${n} × P${m}`, label: 'Product of the two orders' }); const pts = xs.map(x => [x, legendre(n, x) * legendre(m, x)]); q.add('path', { d: q.d([[-1, 0], ...pts, [1, 0]]) + 'Z', class: 'th-shade' }, q.g); q.line(pts, 'th-ink'); q.hover((x) => [`x = ${fix(x)}`, `Product ${fix(legendre(n, x) * legendre(m, x), 3)}`]); }
    panes(ui.box, ...(q ? [p, q] : [p])); key.replaceChildren(legend([['k-b', `Order ${n}`], ['k-curve', 'Lower orders'], ['k-point', 'Value at x'], ...(leg ? [['k-shade', 'Area of the product']] : [])]));
    ui.say.textContent = leg ? `P${n} ${n ? `crosses the axis ${n === 1 ? 'once' : `${n} times`} between −1 and 1, and` : 'is a constant. Every order'} is 1 at x = 1. ` + (same ? `Its square has an area of ${num(area)}, which is 2 / (2n + 1).` : `The area of P${n} × P${m} is 0: the parts above and below the axis cancel, so the two are orthogonal.`) : `J${n} ${n ? 'starts at 0' : 'starts at 1'} and swings with a height that falls slowly, about as 1/√x. Its zeros are not evenly spaced at first, but the gaps get close to π.`;
    const next = leg ? ((2 * n + 1) * at * now - n * (n ? legendre(n - 1, at) : 0)) / (n + 1) : at > 0.01 ? 2 * n / at * now - (n ? bessel(n - 1, at) : -bessel(1, at)) : bessel(n + 1, at);
    table.replaceChildren(worked(leg ? [['Equation', '(1 − x²) y″ − 2x y′ + n(n + 1) y = 0', ''], [`P<sub>${n}</sub>(x)`, FORM[n], fix(now, 4)], ['Zeros', 'all between −1 and 1', z.filter(x => x >= 0).map(x => (x ? '±' : '') + num(x)).join(', ') || 'none'], [`P<sub>${n + 1}</sub> at this x`, '((2n + 1) x P<sub>n</sub> − n P<sub>n−1</sub>) / (n + 1)', fix(next, 4)], ['Orthogonality', `∫ P<sub>${n}</sub> P<sub>${m}</sub> dx from −1 to 1`, num(+area.toFixed(6))]]
      : [['Equation', 'x² y″ + x y′ + (x² − n²) y = 0', ''], [`J<sub>${n}</sub>(x)`, 'Σ (−1)<sup>k</sup> (x/2)<sup>2k+n</sup> / (k! (k + n)!)', fix(now, 4)], ['First zeros', 'after x = 0', z.slice(0, 3).map(x => fix(x, 3)).join(', ')], [`J<sub>${n + 1}</sub> at this x`, '(2n / x) J<sub>n</sub> − J<sub>n−1</sub>', fix(next, 4)], ['Far out', '√(2 / πx) cos(x − nπ/2 − π/4)', at > 0.01 ? fix(Math.sqrt(2 / (Math.PI * at)) * Math.cos(at - n * Math.PI / 2 - Math.PI / 4), 4) : 'x is too small']]));
    hint.textContent = leg ? 'Legendre’s equation comes out of Laplace’s equation on a sphere. Orthogonality is what lets any function on −1 to 1 be written as a sum of Pₙ, the way a Fourier series uses sines.' : 'Bessel’s equation comes out of the wave and heat equations on a disc or a cylinder. A round drum with radius 1 rings at frequencies set by the zeros of Jₙ, and those are not whole-number multiples of each other, so a drum has no clear pitch.';
  }
  controls(); autosize(ui.box, draw);
}
