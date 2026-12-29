// Three single-phase transformers joined in star or delta, and the open delta with one of them gone.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, player, panes, board, fix, num } from './kit.js';

const KINDS = { YY: 'Y-Y', YD: 'Y-Δ', DY: 'Δ-Y', DD: 'Δ-Δ', VV: 'Open Δ' }, R3 = Math.sqrt(3), EACH = 50;
/** Line voltage vl (V), turns ratio a, load in kVA. shift: angle of the secondary line voltage from the primary one. */
export function bank({ kind, vl, a, load }) {
  const [p, q] = kind, il = load * 1e3 / (R3 * vl), vp = p === 'Y' ? vl / R3 : vl, vs = vp / a, vl2 = q === 'Y' ? vs * R3 : vs, il2 = load * 1e3 / (R3 * vl2), phase = (k, i) => (k === 'D' ? i / R3 : i);
  return { vp, vs, vl2, il, il2, ip: phase(p, il), is: phase(q, il2), shift: p !== q ? -30 : 0, each: kind === 'VV' ? load / R3 : load / 3, most: kind === 'VV' ? EACH * R3 : EACH * 3 };
}
const volt = (v) => (v >= 1000 ? `${num(v / 1000, 4)} kV` : `${num(v, 4)} V`), amp = (v) => `${num(v)} A`, INK = ['th-a', 'th-b', 'th-ink'];

function drawing(kind, r) {
  const g = board(236, `${KINDS[kind]} connection`), at = (cx, deg, k = 74) => [cx + k * Math.cos(deg * Math.PI / 180), 122 - k * Math.sin(deg * Math.PI / 180)];
  // the corners A, B, C lie where the phasors point, so each winding is drawn along its own voltage
  [[128, 0, kind[0], ['A', 'B', 'C']], [372, r.shift, kind[1], ['a', 'b', 'c']]].forEach(([cx, turn, how, names], side) => {
    const [a, b, c] = [90, -30, 210].map(d => at(cx, d + turn)), n = [cx, 122], coils = how === 'Y' ? [[n, a], [n, b], [n, c]] : kind === 'DY' ? [[c, a], [a, b], [b, c]] : [[b, a], [c, b], [a, c]];
    coils.forEach(([f, t], k) => { const gone = how === 'V' && k === 2, line = g.add('path', { d: `M${f.map(v => v.toFixed(1))} L${t.map(v => v.toFixed(1))}`, class: gone ? 'th-curve dash' : INK[k] }); if (!gone) line.style.strokeWidth = 5; });
    [90, -30, 210].forEach((d, k) => { const [x, y] = at(cx, d + turn, 90); g.dot(...at(cx, d + turn)); g.text(x, y + 5, names[k], 'th-t strong', 'middle'); }); if (how === 'Y') { g.dot(...n); g.text(cx + 8, 122 - 8, side ? 'n' : 'N'); }
    g.text(cx, 20, side ? 'Secondary' : 'Primary', 'th-t', 'middle');
  });
  return g;
}

export function mount(host) {
  const s = { kind: 'YD', vl: 11000, a: 25, load: 90 }, table = el('div'); let move = () => {};
  const set = (k) => (v) => { s[k] = v; draw(); };
  const ui = layout(host, { top: seg(Object.entries(KINDS), s.kind, set('kind'), 'Connection'), controls: [slider('Primary line voltage', s.vl, 400, 33000, 100, volt, set('vl')), slider('Turns ratio a', s.a, 1, 60, 1, String, set('a')), slider('Balanced load', s.load, 0, 180, 5, (v) => `${v} kVA`, set('load'))],
    more: [table, el('div', {}, el('p', { class: 'hint' }, `Each single-phase transformer is rated ${EACH} kVA and is taken as ideal. Windings of one colour share a core, so their voltages point the same way.`), el('p', { class: 'hint' }, 'The windings of Y-Δ and Δ-Y are joined so that the low-voltage side lags by 30°, the usual standard. Joining the delta the other way round makes it lead by 30°. Banks with different shifts must never be put in parallel.'))] });
  ui.head.append(legend([['k-a', 'Winding 1'], ['k-b', 'Winding 2'], ['k-ink', 'Winding 3']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const r = bank(s), small = W < 520, ts = Array.from({ length: 241 }, (_, k) => k * 3), w = (d, turn) => Math.sin((d + turn) * Math.PI / 180);
    const p = plot(W, small ? 152 : 184, { x: [0, 720], y: [-1.2, 1.2], xTicks: [0, 90, 180, 270, 360, 450, 540, 630, 720].filter((_, k) => !small || k % 2 === 0), yTicks: [-1, 0, 1], yFmt: (v) => (v ? (v > 0 ? 'peak' : '−peak') : '0'), m: { l: 52 }, xLabel: 'Angle (°)', yLabel: '', label: `Line voltages. The secondary is ${-r.shift}° behind.` });
    p.line(ts.map(t => [t, w(t, 0)]), 'th-ink'); p.line(ts.map(t => [t, w(t, r.shift) * 0.97]), 'th-ink dash'); p.text(p.m.l, 14, 'VAB full line, Vab dashed, each against its own peak', 'th-l');
    if (r.shift) { const y = p.Y(0) - 14, a = p.X(180), b = p.X(210); p.add('path', { d: `M${a},${p.Y(0)} V${y - 6} M${b},${p.Y(0)} V${y - 6} M${a},${y} H${b}`, class: 'th-arrow strong' }); p.text(b + 6, y + 2, '30°', 'th-t strong'); }
    const dots = [p.add('circle', { r: 5, class: 'th-dot q' }), p.add('circle', { r: 4, class: 'th-dot q' })], hair = p.add('line', { y1: p.m.t, y2: p.H - p.m.b, class: 'th-drop' });
    p.hover((x) => [`${fix(x, 0)}°`, `VAB ${volt(w(x, 0) * s.vl * Math.SQRT2).replace('-', '−')}`, `Vab ${volt(w(x, r.shift) * r.vl2 * Math.SQRT2).replace('-', '−')}`]);
    move = (t) => { const x = t * 60 % 720; [0, r.shift].forEach((turn, k) => { dots[k].setAttribute('cx', p.X(x)); dots[k].setAttribute('cy', p.Y(w(x, turn) * (k ? 0.97 : 1))); }); hair.setAttribute('x1', p.X(x)); hair.setAttribute('x2', p.X(x)); }; move(1.2); panes(ui.box, drawing(s.kind, r), p);

    const over = r.each > EACH * 1.0001, open = s.kind === 'VV';
    ui.say.textContent = `${volt(s.vl)} becomes ${volt(r.vl2)} between lines${r.shift ? ', 30° behind' : ', in phase'}. ` + (open ? `Two transformers still give all three voltages, but they can carry only ${num(r.most)} kVA. That is 57.7 % of the ${EACH * 3} kVA of a full delta, not two thirds, because each winding now carries the whole line current.` : { YY: 'Both neutrals should be earthed, or an unbalanced load shifts the phase voltages and the third harmonic grows.', YD: 'This suits a step-down at the end of a long line: the star side has less voltage on each winding.', DY: 'This suits a step-up, or a supply with a neutral for single-phase loads.', DD: 'If one transformer fails, the other two can go on as an open delta.' }[s.kind]) + (over ? ` The load is too large: each transformer has to carry ${num(r.each)} kVA.` : '');
    const ph = (k) => (k === 'Y' ? 'V<sub>line</sub> / √3' : 'V<sub>line</sub>'), cur = (k) => (k === 'D' ? 'I<sub>line</sub> / √3' : 'I<sub>line</sub>');
    table.replaceChildren(worked([['Primary phase voltage', ph(s.kind[0]), volt(r.vp)], ['Secondary phase voltage', 'primary phase voltage / a', volt(r.vs)], ['Secondary line voltage', s.kind[1] === 'Y' ? '√3 V<sub>phase</sub>' : 'V<sub>phase</sub>', volt(r.vl2)], ['Primary line current', 'S / (√3 V<sub>line</sub>)', amp(r.il)], ['Primary winding current', cur(s.kind[0]), amp(r.ip)], ['Secondary line current', 'S / (√3 V<sub>line</sub>)', amp(r.il2)], ['Secondary winding current', cur(s.kind[1]), amp(r.is)], ['Load on each', open ? 'S / √3' : 'S / 3', `${num(r.each)} of ${EACH} kVA`], ['Largest load', open ? '√3 × rating of one' : '3 × rating of one', `${num(r.most)} kVA`]]));
  }
  autosize(ui.box, draw);
}
