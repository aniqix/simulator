// A flat lattice beside its reciprocal lattice, with the Wigner-Seitz cell and the first Brillouin zone.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, player, panes, pair, fix, num } from './kit.js';

const TAU = 2 * Math.PI, SPAN = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];
/** Primitive vectors with a_i · b_j = 2π δ_ij. */
export function reciprocal([a, b], [c, d]) { const det = a * d - b * c; return [[TAU * d / det, -TAU * c / det], [-TAU * b / det, TAU * a / det]]; }
export const points = (u, v) => SPAN.flatMap(m => SPAN.map(n => [m * u[0] + n * v[0], m * u[1] + n * v[1]]));
/** The region nearer to 0 than to any other point: a big square cut by the halfway line of each. */
export function nearest(list) {
  let poly = [[-50, -50], [50, -50], [50, 50], [-50, 50]];
  for (const [x, y] of list) { const h = (x * x + y * y) / 2; if (h < 1e-9) continue; const side = (q) => q[0] * x + q[1] * y - h, out = []; poly.forEach((q, i) => { const r = poly[(i + 1) % poly.length], s = side(q), t = side(r); if (s <= 1e-9) out.push(q); if ((s < -1e-9 && t > 1e-9) || (s > 1e-9 && t < -1e-9)) { const k = s / (s - t); out.push([q[0] + k * (r[0] - q[0]), q[1] + k * (r[1] - q[1])]); } }); poly = out; }
  return poly;
}
export const area = (poly) => Math.abs(poly.reduce((a, [x, y], i) => { const [u, v] = poly[(i + 1) % poly.length]; return a + x * v - u * y; }, 0)) / 2;
const TYPES = { square: ['Square', 3, 3, 90], rect: ['Rectangular', 4, 2.6, 90], hex: ['Hexagonal', 3, 3, 120], oblique: ['Oblique', 3.6, 2.8, 70] };

export function mount(host) {
  const s = { a: 3, b: 3, g: 120 }, fields = el('div'), table = el('div'); let move = () => {};
  const controls = () => fields.replaceChildren(slider('a₁', s.a, 2, 6, 0.1, (v) => `${fix(v, 1)} Å`, (v) => { s.a = v; draw(); }), slider('a₂', s.b, 2, 6, 0.1, (v) => `${fix(v, 1)} Å`, (v) => { s.b = v; draw(); }), slider('Angle between them', s.g, 45, 135, 1, (v) => `${v}°`, (v) => { s.g = v; draw(); }));
  const ui = layout(host, { top: seg(Object.entries(TYPES).map(([k, t]) => [k, t[0]]), 'hex', (v) => { [, s.a, s.b, s.g] = TYPES[v]; controls(); draw(); }, 'Lattice'), controls: [fields], more: [table, el('div', {}, el('p', { class: 'hint' }, 'The Wigner-Seitz cell holds every place that is nearer to one lattice point than to any other. The first Brillouin zone is the same construction in the reciprocal lattice.'), el('p', { class: 'hint' }, 'A wave with vector k is diffracted exactly when k ends on the edge of a zone: that is the Laue condition, and the reason why band gaps open there. A real crystal has three dimensions, where BCC and FCC are each other’s reciprocal lattices.'))] });
  ui.head.append(legend([['k-point', 'Lattice points'], ['k-ink', 'Primitive vectors'], ['k-shade', 'Cell and zone'], ['k-a', 'Wave vector k'], ['k-b', 'The same k in the first zone']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const g = s.g * Math.PI / 180, a1 = [s.a, 0], a2 = [s.b * Math.cos(g), s.b * Math.sin(g)], [b1, b2] = reciprocal(a1, a2), real = points(a1, a2), back = points(b1, b2), cell = nearest(real), zone = nearest(back), small = W < 520, w = small ? W : Math.floor((W - 8) / 2), H = small ? 224 : 344, m = { l: 12, r: 12, t: 28, b: 12 }, ratio = (H - 40) / (w - 24);
    const pane = (R, title, list, poly, u, v, names) => {
      const p = plot(w, H, { x: [-R, R], y: [-R * ratio, R * ratio], m, xTicks: [], yTicks: [], yLabel: title, label: title }); p.add('path', { d: p.d(poly) + 'Z', class: 'th-node now' }, p.g); for (const [x, y] of list) p.add('circle', { cx: p.X(x), cy: p.Y(y), r: 4, class: 'th-point on' }, p.g);
      [u, v].forEach((e, k) => { p.add('path', { d: p.vec([0, 0], e), class: 'th-ink' }, p.g); p.text(p.X(e[0]) + 8, p.Y(e[1]) + (e[1] < 0 ? 18 : -8), names[k], 'th-t strong', 'start', p.g); }); return p;
    };
    const p = pane(7.5, 'Lattice (15 Å wide)', real, cell, a1, a2, ['a₁', 'a₂']), q = pane(4.4, 'Reciprocal lattice (8.8 Å⁻¹ wide)', back, zone, b1, b2, ['b₁', 'b₂']);
    const fold = q.add('path', { class: 'th-curve dash' }, q.g), full = q.add('path', { class: 'th-a' }, q.g), dot = q.add('circle', { r: 6, class: 'th-dot b' }, q.g), dir = [Math.cos(0.45), Math.sin(0.45)];
    move = (t) => { const k = 3.9 * (1 - Math.cos(t / 3)) / 2, v = [k * dir[0], k * dir[1]], G = back.reduce((n, c) => (Math.hypot(v[0] - c[0], v[1] - c[1]) < Math.hypot(v[0] - n[0], v[1] - n[1]) - 1e-9 ? c : n), [0, 0]), in1 = [v[0] - G[0], v[1] - G[1]]; full.setAttribute('d', q.vec([0, 0], v)); fold.setAttribute('d', q.d([v, in1])); dot.setAttribute('cx', q.X(in1[0])); dot.setAttribute('cy', q.Y(in1[1])); }; move(4);
    panes(ui.box, ...(small ? [p, q] : [pair(p, q)]));

    const A = s.a * s.b * Math.sin(g), len = (v) => Math.hypot(...v), sides = zone.length, vec = (v) => `(${fix(v[0])}, ${fix(v[1])})`, short = Math.min(...back.map(len).filter(v => v > 1e-9));
    ui.say.textContent = `The first zone has ${sides} sides. ${s.a > s.b * 1.02 || s.b > s.a * 1.02 ? `The lattice is longer along ${s.a > s.b ? 'a₁' : 'a₂'}, so the zone is narrower that way: long in space means short in k.` : 'Make the lattice larger and the zone shrinks by the same factor.'} When k leaves the zone, taking away a reciprocal lattice vector brings it back in, and it describes the same wave on the lattice points.`;
    table.replaceChildren(worked([['a₁', '', `${vec(a1)} Å`], ['a₂', '', `${vec(a2)} Å`], ['b₁', 'b₁ · a₁ = 2π, b₁ · a₂ = 0', `${vec(b1)} Å⁻¹`], ['b₂', 'b₂ · a₂ = 2π, b₂ · a₁ = 0', `${vec(b2)} Å⁻¹`], ['Angle between b₁ and b₂', '180° − γ', `${180 - s.g}°`], ['Area of the cell', 'a₁ a₂ sin γ', `${num(A)} Å²`], ['Area of the zone', '(2π)² / area of the cell', `${num(area(zone))} Å⁻²`], ['Nearest edge of the zone', 'half the shortest G', `${num(short / 2)} Å⁻¹`], ['Widest line spacing', '2π / the shortest G', `${num(TAU / short)} Å`]]));
  }
  controls(); autosize(ui.box, draw);
}
