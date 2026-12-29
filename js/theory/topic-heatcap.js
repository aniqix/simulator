// Heat capacity of a solid by Dulong-Petit, Einstein and Debye, against temperature.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, player, panes, setRow, fix, num } from './kit.js';

export const R = 8.314, RATIO = Math.sqrt(0.6); // the Einstein temperature that agrees with Debye at high temperature
/** Both as a share of 3R. */
export function einstein(te, t) { const x = te / t; return x > 500 ? 0 : x < 1e-4 ? 1 : (x / (2 * Math.sinh(x / 2))) ** 2; }
export function debye(td, t) {
  const top = Math.min(60, td / t), f = (x) => (x < 1e-6 ? x * x : x ** 4 / (4 * Math.sinh(x / 2) ** 2)), S = 400; let sum = 0; for (let k = 0; k <= S; k++) sum += (k % S ? (k % 2 ? 4 : 2) : 1) * f(top * k / S); return 3 * (t / td) ** 3 * sum * top / S / 3;
}
const SOLIDS = { pb: ['Lead', 105], cu: ['Copper', 343], al: ['Aluminium', 428], c: ['Diamond', 2230] }, NX = 12, NY = 3;

export function mount(host) {
  const s = { td: 343, t: 80, log: false }, table = el('div'), jm = (v) => `${num(v * 3 * R)} J/(mol K)`; let move = () => {};
  const warm = slider('Temperature', s.t, 1, 600, 1, (v) => `${v} K`, (v) => { s.t = v; draw(); }), stiff = slider('Debye temperature', s.td, 50, 2500, 5, (v) => `${v} K`, (v) => { s.td = v; draw(); });
  const ui = layout(host, { top: seg(Object.entries(SOLIDS).map(([k, v]) => [k, v[0]]), 'cu', (v) => { s.td = SOLIDS[v][1]; setRow(stiff, s.td, `${s.td} K`); draw(); }, 'Solid'), controls: [warm, stiff, el('p', { class: 'th-lab' }, 'Scale of the graph'), seg([[false, 'Plain'], [true, 'Log-log']], s.log, (v) => { s.log = v; draw(); }, 'Scale')], more: [table, el('p', { class: 'hint' }, 'Dulong-Petit gives every atom 3kT, so 3R per mole at any temperature. Einstein lets all atoms swing at one frequency in steps of ħω, so the last steps freeze out too sharply. Debye lets whole sound waves carry the energy. Long waves cost little, and they keep a T³ tail. In a metal the free electrons add a small part that grows as T and wins below a few kelvin. It is left out here.')] });
  ui.head.append(legend([['k-dash', 'Dulong-Petit'], ['k-a', 'Einstein'], ['k-b', 'Debye']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const small = W < 520, te = s.td * RATIO, share = debye(s.td, s.t), ein = einstein(te, s.t), h = 88, p = plot(W, h, { x: [0, NX], y: [0, NY], m: { l: 44, r: 16, t: 8, b: 8 }, xTicks: [], yTicks: [], label: 'Atoms swinging about their places' });
    const atoms = Array.from({ length: NX * NY }, (_, k) => p.add('circle', { r: small ? 4 : 5, class: 'th-point on' }));
    const lg = Math.log10, X = s.log ? lg : (v) => v, Y = s.log ? (v) => lg(Math.max(1e-9, v * 3 * R)) : (v) => v * 3 * R, ts = Array.from({ length: 160 }, (_, k) => (s.log ? 10 ** (k / 159 * lg(600)) : 1 + 599 * k / 159)), ten = (e) => (Math.abs(e) < 4 ? num(10 ** e) : `10^${e}`);
    const q = plot(W, small ? 216 : 288, { x: [s.log ? 0 : 0, X(600)], y: s.log ? [-4, 1.7] : [0, 28], ...(s.log ? { xTicks: [0, 1, 2], xFmt: ten, yTicks: [-3, -2, -1, 0, 1], yFmt: ten } : {}), m: { l: 52 - 8 }, xLabel: 'Temperature (K)', yLabel: 'Heat capacity, J/(mol K)', label: 'Heat capacity against temperature' });
    q.line([[X(1), Y(1)], [X(600), Y(1)]], 'th-ink dash'); q.line(ts.map(t => [X(t), Y(einstein(te, t))]), 'th-a'); q.line(ts.map(t => [X(t), Y(debye(s.td, t))]), 'th-b'); q.add('line', { x1: q.X(X(s.t)), x2: q.X(X(s.t)), y1: q.m.t, y2: q.H - q.m.b, class: 'th-drop' });
    for (const [v, cls] of [[ein, 'a'], [share, 'b']]) q.add('circle', { cx: q.X(X(s.t)), cy: q.Y(Y(v)), r: 5, class: `th-dot ${cls}` }, q.g); if (s.td < 600) { const x = q.X(X(s.td)); q.add('line', { x1: x, x2: x, y1: q.H - q.m.b - 26, y2: q.H - q.m.b, class: 'th-limit' }); q.text(x + (s.log || s.td > 300 ? -6 : 6), q.H - q.m.b - 8, 'Debye temperature', 'th-t', s.log || s.td > 300 ? 'end' : 'start'); } q.hover((x) => { const t = Math.max(1, s.log ? 10 ** x : x); return [`${fix(t, 0)} K`, `Einstein ${jm(einstein(te, t))}`, `Debye ${jm(debye(s.td, t))}`]; });
    const size = 0.36 * Math.sqrt(s.t / 600 * Math.min(1, 700 / s.td)) + 0.02; move = (t) => atoms.forEach((n, k) => { const i = k % NX, j = Math.floor(k / NX); n.setAttribute('cx', p.X(i + 0.5 + size * Math.sin(5 * t - 0.9 * i + j)).toFixed(1)); n.setAttribute('cy', p.Y(j + 0.5 + size * 0.7 * Math.sin(6.1 * t - 1.3 * i - 2 * j)).toFixed(1)); }); move(1);
    panes(ui.box, p, q);
    ui.say.textContent = `At ${s.t} K Debye gives ${fix(share * 100, share < 0.01 ? 2 : 0)} % of the classical 3R, and Einstein ${ein < 1e-4 ? 'almost nothing' : `${fix(ein * 100, ein < 0.01 ? 2 : 0)} %`}. ` + (s.t < s.td / 12 ? 'This is cold for this solid: only long sound waves are awake, so the heat capacity follows T³.' : s.t > s.td ? 'This is warm for this solid: every vibration is awake, and the old law of Dulong and Petit works.' : 'The fast vibrations are still frozen, so the solid takes up less heat than the classical law says.');
    const t3 = 4 * Math.PI ** 4 / 5 * (s.t / s.td) ** 3; table.replaceChildren(worked([['Dulong-Petit', '3R', jm(1)], ['Einstein', '3R x² e<sup>x</sup> / (e<sup>x</sup> − 1)², x = θ<sub>E</sub> / T', jm(ein)], ['Debye', '9R (T/θ<sub>D</sub>)³ ∫ x⁴ e<sup>x</sup> / (e<sup>x</sup> − 1)² dx, 0 to θ<sub>D</sub>/T', jm(share)], ['T³ law', '(12π⁴/5) R (T/θ<sub>D</sub>)³', s.t < s.td / 12 ? jm(t3) : `only below ${fix(s.td / 12, 0)} K`], ['θ<sub>E</sub> used here', '√(3/5) θ<sub>D</sub>, so both agree when hot', `${fix(te, 0)} K`], ['Highest frequency', 'k θ<sub>D</sub> / h', `${num(s.td * 1.380649e-23 / 6.62607e-34 / 1e12)} THz`]]));
  }
  autosize(ui.box, draw);
}
