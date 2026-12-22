// PN junction: the depletion region, the barrier and the current, for any doping and bias.
import { el, fmtSI, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, player, V } from './kit.js';
import { junction, inside, VT, NI } from './junction.js';

const s = { na: 2e16, nd: 5e15, v: 0, view: 'phi' };
const sup = (n) => String(n).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
const doping = (n) => { const e = Math.floor(Math.log10(n) + 1e-9), m = +(n / 10 ** e).toPrecision(2); return `${m === 1 ? '' : m + ' × '}10${sup(e)} cm⁻³`; };
const um = (v) => (v < 0.1 ? +(v * 1e3).toPrecision(3) + ' nm' : +v.toPrecision(3) + ' µm'), amp = (i) => (i === 0 ? '0 A' : Math.abs(i) < 1e-12 ? +(i * 1e15).toPrecision(2) + ' fA' : fmtSI(i, 'A')).replace('-', '−');
const VIEWS = { phi: 'Potential', e: 'Field', band: 'Energy bands' };

export function mount(host) {
  const table = el('div'), set = (k) => (v) => { s[k] = v; draw(); };
  const ui = layout(host, {
    controls: [slider('Bias', s.v, -5, 0.7, 0.05, (v) => V(v), set('v')), slider('NA, acceptors in P', s.na, 1e15, 1e18, 1, doping, set('na'), true), slider('ND, donors in N', s.nd, 1e15, 1e18, 1, doping, set('nd'), true), el('p', { class: 'th-lab' }, 'Below the junction, show'), seg(Object.entries(VIEWS), s.view, set('view'), 'Curve')],
    more: [el('div', {}, table), el('div', {}, el('p', { class: 'hint', html: 'Silicon at 300 K with n<sub>i</sub> = 1.5 × 10¹⁰ cm⁻³, V<sub>T</sub> = 26 mV and an area of 0.1 mm². The charge is taken to end sharply at both edges.' }), el('p', { class: 'hint', html: 'A real diode leaks more in reverse, a few nA, because carriers are also made inside the depletion region. At a large forward bias the injected carriers outnumber the doping, so the current is divided by 1 + (n<sub>i</sub>/N) e<sup>V/2V<sub>T</sub></sup>, where N is the lighter doping. Breakdown is left out.' }))],
  });
  let move = () => {};
  ui.head.append(legend([['k-hole', 'Holes'], ['k-electron', 'Electrons'], ['k-shade', 'Depletion region']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const j = junction(s), rest = junction({ ...s, v: 0 }), far = junction({ ...s, v: -5 }), small = W < 520;
    const need = 1.12 * Math.max(far.xp, far.xn), dec = 10 ** Math.floor(Math.log10(need)), R = dec * [1, 1.5, 2, 3, 5, 7.5, 10].find(m => m * dec >= need);
    const barH = small ? 72 : 96, y0 = 32, top = y0 + barH + 72, ph = small ? 120 : 176, half = 0.56, ei = (p) => -VT * Math.log(p / NI);
    const range = { phi: [0, Math.max(1, j.barrier) * 1.12], e: [0, Math.max(j.emax, rest.emax) / 1e3 * 1.12], band: [-Math.max(j.barrier, 0.8) - 0.75, 0.75] }[s.view];
    const p = plot(W, top + ph + 40, { x: [-R, R], y: range, m: { t: top }, xLabel: 'Distance from the junction (µm)', yLabel: { phi: 'Potential (V)', e: 'Field, from N to P (kV/cm)', band: 'Electron energy (eV)' }[s.view], label: `PN junction with a depletion region of ${um(j.w)} and a barrier of ${V(j.barrier)}` });
    const { X, Y } = p, l = X(-R), r = X(R), a = X(-j.xp), b = X(j.xn), mid = X(0), y1 = y0 + barH;
    // the junction itself, on the same distance scale as the curve below
    p.add('rect', { x: a, y: y0, width: b - a, height: barH, class: 'th-shade' }); p.add('rect', { x: l, y: y0, width: r - l, height: barH, class: 'th-panel' }); p.add('line', { x1: mid, x2: mid, y1: y0, y2: y1, class: 'th-drop' });
    p.text(l, y0 - 10, 'P', 'th-t strong'); p.text(r, y0 - 10, 'N', 'th-t strong', 'end'); p.text(Math.max(l + 48, Math.min(r - 48, (a + b) / 2)), y0 - 10, 'W = ' + um(j.w), 'th-t', 'middle');
    const cols = Math.max(1, Math.min(8, Math.floor(Math.min(mid - a, b - mid) / 12))); // as many ions on one side as on the other
    for (const [from, to, sign] of [[a, mid, '−'], [mid, b, '+']]) for (let c = 0; c < cols; c++) for (let row = 0; row < 4; row++) if (to - from > 8) p.text(from + (to - from) * (c + 0.5) / cols, y0 + barH * (row + 0.5) / 4 + 4, sign, 'th-t', 'middle').style.stroke = 'none';
    for (const x of [a, b]) p.add('line', { x1: x, x2: x, y1: y0, y2: top + ph, class: 'th-drop' });
    const dots = [], dot = (cls, at) => dots.push([p.add('circle', { r: small ? 3 : 3.5, class: cls }), at]), rows = (k) => y0 + barH * (0.1 + 0.8 * ((k * 0.7549) % 1)), wrap = (v, n) => ((v % n) + n) % n;
    for (let k = 0; k < 26; k++) { const u = (k * 0.5698 + 0.1) % 1; for (const [cls, from, to] of [['th-hole', l + 6, a - 6], ['th-electron', b + 6, r - 6]]) if (to - from > 8) dot(cls, (t) => [from + u * (to - from) + 2.5 * Math.sin(t * 2 + k * 2), rows(k) + 2.5 * Math.cos(t * 1.7 + k)]); }
    const n = s.v < -0.03 ? 0 : 1 + Math.min(7, Math.round(Math.log10(Math.max(1, j.i / j.is)) / 1.6)), span = r - l - 12; // carriers seen climbing the barrier
    for (let k = 0; k < n; k++) { const at = (t) => wrap(t * 56 + (k + 0.5) * span / n, span); dot('th-hole', (t) => [l + 6 + at(t), rows(k * 3 + 1)]); dot('th-electron', (t) => [r - 6 - at(t), rows(k * 3 + 2)]); }
    const slide = b - a + 32; dot('th-electron', (t) => [a - 16 + wrap(t * 44, slide), rows(9)]); dot('th-hole', (t) => [b + 16 - wrap(t * 44 + slide / 2, slide), rows(5)]); // the field sweeps minority carriers across
    move = (t) => { for (const [node, at] of dots) { const [x, y] = at(t); node.setAttribute('cx', x.toFixed(1)); node.setAttribute('cy', y.toFixed(1)); } }; move(1);
    // diffusion against drift
    const ya = y1 + 24, drift = 28, diff = s.v < 0 ? drift * Math.exp(s.v / VT) : Math.min(small ? 72 : 160, drift + 11 * s.v / VT / Math.LN10), arrow = (x, len, dir) => (len < 6 ? p.text(x + dir * 2, ya, 'almost none', 'th-t', dir > 0 ? 'start' : 'end') : p.add('path', { d: `M${x},${ya - 4} h${dir * len} m${-dir * 6},-4 l${dir * 6},4 l${-dir * 6},4`, class: 'th-arrow strong' }));
    p.text(l, ya, 'Diffusion', 'th-t'); arrow(l + 64, diff, 1); p.text(r, ya, 'Drift', 'th-t', 'end'); arrow(r - 40, drift, -1);
    // the curve
    const at = (q, view) => Array.from({ length: 121 }, (_, k) => -R + 2 * R * k / 120).concat([-q.xp, 0, q.xn]).sort((m, o) => m - o).map(x => { const f = inside(q, x); return [x, view === 'e' ? f.e / 1e3 : f.phi]; });
    if (s.view === 'band') {
      const sh = (d) => at(j, 'phi').map(([x, phi]) => [x, d - phi]), fp = ei(s.na), fn = -j.barrier - ei(s.nd);
      p.line(sh(half), 'th-b'); p.line(sh(-half), 'th-a'); p.line([[-R, fp], [j.xn, fp]], 'th-fermi'); p.line([[-j.xp, fn], [R, fn]], 'th-fermi');
      for (const [x, y, str, anchor, dy] of [[l + 6, half, 'Ec', 'start', -6], [l + 6, -half, 'Ev', 'start', 16], [l + 6, fp, 'EF', 'start', -6], [r - 6, fn, 'EF', 'end', 16]]) p.text(x, Y(y) + dy, str, 'th-t strong', anchor);
    } else {
      if (Math.abs(s.v) > 0.01) p.line(at(rest, s.view), 'th-curve dash'); p.line(at(j, s.view), 'th-b');
      if (s.view === 'phi') p.text(r - 6, Y(j.barrier) - 8, `V0 − V = ${V(j.barrier)}`, 'th-t strong', 'end'); else p.text(mid + 8, Y(j.emax / 1e3) - 4, `${+(j.emax / 1e3).toPrecision(3)} kV/cm`, 'th-t strong');
    }
    p.hover((x) => { const f = inside(j, x); return [`${x.toFixed(R < 0.5 ? 3 : 2).replace('-', '−')} µm`, `Potential ${V(f.phi)}`, `Field ${+(f.e / 1e3).toPrecision(3)} kV/cm`]; });
    // current against bias
    const iMax = Math.max(4, j.i * 1e3 * 1.15), q = plot(W, small ? 152 : 176, { x: [-5, 1], y: [-iMax * 0.08, iMax], m: { t: 32 }, xLabel: 'Bias (V)', yLabel: 'Current (mA)', label: 'Current against bias' }), cur = (v) => junction({ ...s, v }).i * 1e3;
    q.line([-5, 0, ...Array.from({ length: 101 }, (_, k) => 0.3 + k * 0.0045)].map(v => [v, cur(v)]), 'th-ink'); q.add('circle', { cx: q.X(s.v), cy: q.Y(j.i * 1e3), r: 6, class: 'th-dot q' }); const over = s.v > -1; q.text(q.X(s.v) + (over ? -12 : 12), q.Y(j.i * 1e3) - 10, amp(j.i), 'th-t strong', over ? 'end' : 'start');
    q.hover((v) => (v <= 0.75 ? [`${V(v)}`, amp(cur(v) / 1e3)] : null));
    const cell = (root) => el('div', { class: 'th-pane' }, root); ui.box.replaceChildren(cell(p.root), cell(q.root));

    ui.say.textContent = Math.abs(s.v) < 0.01 ? `No bias. The barrier of ${V(j.v0)} lets only a few carriers diffuse across, and the field pulls as many back. The two currents cancel, so none flows outside.`
      : s.v < 0 ? `Reverse bias raises the barrier to ${V(j.barrier)} and widens the depletion region from ${um(rest.w)} to ${um(j.w)}. Diffusion stops. Only the small drift of minority carriers is left.`
      : `Forward bias lowers the barrier to ${V(j.barrier)} and narrows the depletion region from ${um(rest.w)} to ${um(j.w)}, so diffusion wins and ${amp(j.i)} flows.${j.limited ? ' The barrier is almost gone.' : ''}`;
    table.replaceChildren(worked([['V<sub>0</sub>', 'V<sub>T</sub> ln(N<sub>A</sub> N<sub>D</sub> / n<sub>i</sub>²)', V(j.v0, 3)], ['N<sub>A</sub> or N<sub>D</sub> × 10', 'V<sub>0</sub> grows by V<sub>T</sub> ln 10', `+${(VT * Math.LN10 * 1e3).toFixed(0)} mV`], ['W', '√(2ε (V<sub>0</sub> − V)(1/N<sub>A</sub> + 1/N<sub>D</sub>) / q)', um(j.w)], ['x<sub>p</sub>', 'W N<sub>D</sub> / (N<sub>A</sub> + N<sub>D</sub>)', um(j.xp)], ['x<sub>n</sub>', 'W N<sub>A</sub> / (N<sub>A</sub> + N<sub>D</sub>)', um(j.xn)], ['Largest field', '2 (V<sub>0</sub> − V) / W', `${+(j.emax / 1e3).toPrecision(3)} kV/cm`], ['C<sub>j</sub>', 'ε A / W', fmtSI(j.cj, 'F')], ['I', 'I<sub>S</sub> (e<sup>V/V<sub>T</sub></sup> − 1)' + (j.flood > 0.02 ? ` / ${+(1 + j.flood).toPrecision(3)}` : ''), amp(j.i)], ...(j.i > 1e-9 ? [['r<sub>d</sub>', j.flood > 0.02 ? `n V<sub>T</sub> / I, n = ${j.n.toFixed(2)}` : 'V<sub>T</sub> / I', fmtSI(j.n * VT / j.i, 'Ω')]] : [])]));
  }
  autosize(ui.box, draw);
}
