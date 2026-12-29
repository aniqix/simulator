// The three cubic lattices, turned by hand or by themselves, with the count of atoms in one cell.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, runner, panes, pair, fix, num } from './kit.js';

const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [k & 1, k >> 1 & 1, k >> 2]), FACES = [[0.5, 0.5, 0], [0.5, 0.5, 1], [0.5, 0, 0.5], [0.5, 1, 0.5], [0, 0.5, 0.5], [1, 0.5, 0.5]];
/** inner: the lattice points that are not corners. near: distance to the nearest neighbour in units of a. */
export const LATTICES = {
  sc: { name: 'Simple cubic', short: 'SC', inner: [], share: '8 × ⅛', atoms: 1, near: 1, gap: 'a', touch: 6, a: 3.35, like: 'Polonium is the only element with this structure.' },
  bcc: { name: 'Body-centred', short: 'BCC', inner: [[0.5, 0.5, 0.5]], share: '8 × ⅛ + 1', atoms: 2, near: Math.sqrt(3) / 2, gap: '√3 a / 2', touch: 8, a: 2.87, like: 'Iron at room temperature, sodium and tungsten have it.' },
  fcc: { name: 'Face-centred', short: 'FCC', inner: FACES, share: '8 × ⅛ + 6 × ½', atoms: 4, near: Math.SQRT1_2, gap: 'a / √2', touch: 12, a: 3.61, like: 'Copper, aluminium, silver and gold have it. No packing of equal spheres is denser.' },
};
export const packing = (l) => l.atoms * 4 / 3 * Math.PI * (l.near / 2) ** 3;

export function mount(host) {
  const s = { kind: 'fcc', view: 'points', tilt: 20, a: 3.61 }, table = el('div'), size = el('div'), hint = el('p', { class: 'hint' }); let show = () => {};
  const resize = () => size.replaceChildren(slider('Cell edge a', s.a, 2.5, 6.5, 0.01, (v) => `${fix(v)} Å`, (v) => { s.a = v; draw(); }));
  const ui = layout(host, { top: seg(Object.entries(LATTICES).map(([k, l]) => [k, l.name]), s.kind, (v) => { s.kind = v; s.a = LATTICES[v].a; resize(); draw(); }, 'Lattice'), controls: [slider('Tilt', s.tilt, -90, 90, 1, (v) => `${v}°`, (v) => { s.tilt = v; show(run.v); }), size, el('p', { class: 'th-lab' }, 'Draw the atoms as'), seg([['points', 'Points'], ['spheres', 'Touching spheres']], s.view, (v) => { s.view = v; draw(); }, 'Atoms')], more: [table, hint] });
  const run = runner(ui, 'Turn', [0, 360, 1], 28, (v) => `${Math.floor(v)}°`, 16, (v) => show(v)); ui.head.append(legend([['k-a', 'Corner atoms'], ['k-b', 'Atoms inside or on a face']]), run.btn);

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const l = LATTICES[s.kind], small = W < 520, wl = small ? W : Math.round(W * 0.6), wr = small ? W : W - wl - 8, H = small ? 264 : 344, balls = s.view === 'spheres', R = balls ? 1.4 : 1, m = Math.max(8, (wl - H + 16) / 2);
    const p = plot(wl, H, { x: [-R, R], y: [-R, R], m: { l: m, r: m, t: 8, b: 8 }, xTicks: [], yTicks: [], label: `${l.name} cubic cell` }), unit = p.X(1) - p.X(0), rad = balls ? l.near / 2 * unit : small ? 7 : 9;
    const pts = [...CORNERS.map(c => [c, 'a']), ...l.inner.map(c => [c, 'b'])], edges = CORNERS.flatMap((c, i) => CORNERS.slice(i + 1).filter(d => c.reduce((n, v, k) => n + Math.abs(v - d[k]), 0) === 1).map(d => [c, d]));
    const links = s.kind === 'sc' || balls ? [] : l.inner.flatMap(c => CORNERS.filter(d => Math.abs(Math.hypot(...c.map((v, k) => v - d[k])) - l.near) < 1e-6).map(d => [c, d])), frame = p.add('path', { class: 'th-curve' }), bonds = p.add('path', { class: 'th-idle' }), layer = p.add('g', {}), atoms = pts.map(([at, cls]) => [at, p.add('circle', { r: rad, class: `th-dot ${cls}` }, layer)]);
    const plan = small ? 168 : 224, side = Math.max(24, (wr - plan + 64) / 2), q = plot(wr, small ? plan : H, { x: [-0.12, 1.12], y: [-0.12, 1.12], m: { l: side, r: side, t: small ? 44 : (H - (wr - 2 * side)) / 2, b: small ? 8 : (H - (wr - 2 * side)) / 2 }, xTicks: [], yTicks: [], label: 'Plan view from above' }); q.text(wr / 2, q.m.t - 30, 'Seen from above, with heights', 'th-l', 'middle');
    q.line([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], 'th-curve'); const flat = new Map(); for (const [[x, y, z], cls] of pts) { const k = `${x},${y}`; flat.set(k, { x, y, cls, zs: [...(flat.get(k)?.zs || []), z] }); }
    for (const { x, y, cls, zs } of flat.values()) { q.add('circle', { cx: q.X(x), cy: q.Y(y), r: 8, class: `th-dot ${cls}` }); q.text(q.X(x) + 11, q.Y(y) - 9, zs.map(z => (z === 0.5 ? '½' : z)).join(', '), 'th-t'); }
    panes(ui.box, small ? p : pair(p, q), ...(small ? [q] : []));
    show = (turn) => {
      const a = turn * Math.PI / 180, b = s.tilt * Math.PI / 180, see = (c) => { const [x, y, z] = c.map(v => v - 0.5), u = x * Math.cos(a) - y * Math.sin(a), v = x * Math.sin(a) + y * Math.cos(a); return [u, z * Math.cos(b) + v * Math.sin(b), v * Math.cos(b) - z * Math.sin(b)]; }; // right, up, away from the eye
      const lines = (list) => list.map(([c, d]) => p.d([see(c), see(d)])).join(' '); frame.setAttribute('d', lines(edges)); bonds.setAttribute('d', lines(links));
      for (const [at, n] of atoms.map(([c, n]) => [see(c), n]).sort((c, d) => d[0][2] - c[0][2])) { n.setAttribute('cx', p.X(at[0]).toFixed(1)); n.setAttribute('cy', p.Y(at[1]).toFixed(1)); if (!balls) n.setAttribute('r', (rad * (1 - 0.25 * at[2])).toFixed(1)); layer.append(n); }
    }; show(run.v);

    const nm = s.a * 1e-10, r = l.near * s.a / 2;
    ui.say.textContent = `${pts.length} atoms are drawn, but only ${l.atoms} ${l.atoms === 1 ? 'belongs' : 'belong'} to this cell. Eight cells share each corner atom${s.kind === 'fcc' ? ', and two cells share each atom on a face' : s.kind === 'bcc' ? ', and the one in the middle is not shared' : ''}. Touching spheres fill ${fix(packing(l) * 100, 0)} % of the space.`;
    table.replaceChildren(worked([['Atoms per cell', l.share, String(l.atoms)], ['Nearest neighbour', l.gap, `${fix(l.near * s.a)} Å`], ['Neighbours at that distance', 'coordination number', String(l.touch)], ['Radius if they touch', 'half of that distance', `${fix(r)} Å`], ['Packing fraction', 'atoms × (4/3)πr³ / a³', `${fix(packing(l) * 100, 1)} %`], ['Primitive cell', 'a³ / atoms per cell', `${num(s.a ** 3 / l.atoms)} Å³`], ['Atoms per m³', 'atoms per cell / a³', (l.atoms / nm ** 3).toExponential(2).replace('e+', ' × 10^').replace(/\^(\d+)/, (_, e) => e.replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]))]])); hint.textContent = `${l.like} The cube is the conventional cell: it shows the symmetry, but only the simple cubic one is also primitive. In the view from above, the numbers are heights in units of a.`;
  }
  resize(); autosize(ui.box, draw);
}
