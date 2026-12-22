// Transistor bias: the output curves, both load lines, the Q-point and the swing it allows.
import { el, fmtSI, slider } from '../shared/site.js';
import { renderSchematic } from '../analog/schematic.js';
import { niceTicks } from '../analog/plot.js';
import { seg, check, legend, worked, layout, autosize, plot, player, openSchematic } from './kit.js';
import { solve, circuitOf, VSAT } from './bias.js';

const s = { bias: 'divider', vcc: 12, rc: 4700, rl: 10000, re: 1000, r1: 47000, r2: 10000, rb: 910000, beta: 100, vin: 0.01, bypass: true };
const V = (v, d = 2) => v.toFixed(d) + ' V', ohm = (v) => fmtSI(v, 'Ω'), num = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toPrecision(3));

function tableRows(a) {
  const out = s.bias === 'feedback' ? 'R<sub>C</sub> ‖ R<sub>L</sub> ‖ R<sub>B</sub>' : 'R<sub>C</sub> ‖ R<sub>L</sub>';
  const rows = {
    divider: [['V<sub>Th</sub>', 'V<sub>CC</sub> R<sub>2</sub> / (R<sub>1</sub> + R<sub>2</sub>)', V(a.vb)], ['R<sub>Th</sub>', 'R<sub>1</sub> ‖ R<sub>2</sub>', ohm(a.rb)], ['I<sub>B</sub>', '(V<sub>Th</sub> − V<sub>BE</sub>) / (R<sub>Th</sub> + (β + 1) R<sub>E</sub>)', fmtSI(a.ib, 'A')]],
    fixed: [['I<sub>B</sub>', '(V<sub>CC</sub> − V<sub>BE</sub>) / R<sub>B</sub>', fmtSI(a.ib, 'A')]],
    feedback: [['I<sub>B</sub>', '(V<sub>CC</sub> − V<sub>BE</sub>) / (R<sub>B</sub> + (β + 1) R<sub>C</sub>)', fmtSI(a.ib, 'A')]],
  }[s.bias];
  const vce = { divider: 'V<sub>CC</sub> − I<sub>C</sub> R<sub>C</sub> − I<sub>E</sub> R<sub>E</sub>', fixed: 'V<sub>CC</sub> − I<sub>C</sub> R<sub>C</sub>', feedback: 'V<sub>CC</sub> − I<sub>E</sub> R<sub>C</sub>' }[s.bias];
  const S = { divider: '(1 + β)(1 + R<sub>Th</sub>/R<sub>E</sub>) / (1 + β + R<sub>Th</sub>/R<sub>E</sub>)', fixed: '1 + β', feedback: '(1 + β) / (1 + β R<sub>C</sub> / (R<sub>C</sub> + R<sub>B</sub>))' }[s.bias];
  if (a.region === 'saturation') rows.splice(0, rows.length, ['I<sub>B</sub>', 'both loops with V<sub>CE</sub> = 0.2 V', fmtSI(a.ib, 'A')], ['I<sub>C</sub>', 'less than β I<sub>B</sub>', fmtSI(a.ic, 'A')], ['V<sub>CE</sub>', 'V<sub>CE(sat)</sub>', V(a.vce)]);
  else rows.push(['I<sub>C</sub>', 'β I<sub>B</sub>', fmtSI(a.ic, 'A')], ['V<sub>CE</sub>', vce, V(a.vce)]);
  rows.push(['S', S, num(a.S)]);
  if (a.region === 'active') rows.push(['r<sub>e</sub>', '26 mV / I<sub>E</sub>', ohm(a.small)], ['A<sub>v</sub>', a.reAc ? `−(${out}) / (r<sub>e</sub> + R<sub>E</sub>)` : `−(${out}) / r<sub>e</sub>`, num(a.gain).replace('-', '−')]);
  rows.push(['Centred I<sub>C</sub>', '(V<sub>CC</sub> − 0.2) / (R<sub>DC</sub> + R<sub>AC</sub>)', fmtSI(a.best, 'A')]);
  return rows;
}

function verdict(a) {
  if (a.region === 'cutoff') return 'Cut-off. The base stays below 0.7 V, so no current flows and nothing is amplified.';
  if (a.region === 'saturation') return 'Saturation. VCE is stuck at 0.2 V, so the collector cannot follow the base and nothing is amplified.';
  const top = a.ask > a.up + 1e-9, low = a.ask > a.down + 1e-9;
  return `Active. From Q the output can fall ${V(a.down)} before saturation and rise ${V(a.up)} before cut-off. This input asks for ${V(a.ask)} each way, ${top && low ? 'so both peaks are cut off.' : top ? 'so the tops are cut off.' : low ? 'so the bottoms are cut off.' : 'and fits.'}`;
}

export function mount(host) {
  const diagram = el('div', { class: 'th-diagram' }), table = el('div'), fields = el('div');
  const ui = layout(host, {
    top: seg([['divider', 'Voltage divider'], ['fixed', 'Fixed bias'], ['feedback', 'Collector feedback']], s.bias, (v) => { s.bias = v; if (v !== 'divider') s.rb = v === 'fixed' ? 910000 : 430000; controls(); draw(); }, 'Bias circuit'),
    controls: [fields],
    more: [el('div', {}, diagram, openSchematic(() => circuitOf(s))), el('div', {}, table, el('p', { class: 'hint' }, 'Worked as on paper: VBE = 0.7 V, VCE(sat) = 0.2 V and flat curves. Schematic runs the same circuit with the full transistor model, so its readings differ by a few percent.'))],
  });
  const set = (k) => (v) => { s[k] = v; draw(); };
  const R = (label, k, lo, hi) => slider(label, s[k], lo, hi, 1, ohm, set(k), true);
  function controls() {
    fields.replaceChildren(...(s.bias === 'divider' ? [R('R1', 'r1', 5e3, 2e5), R('R2', 'r2', 1e3, 1e5), R('RE', 're', 100, 5e3), check('RE bypassed by a capacitor', s.bypass, set('bypass'))] : [R('RB', 'rb', 1e5, 3e6)]),
      R('RC', 'rc', 500, 2e4), R('RL', 'rl', 500, 1e5), slider('VCC', s.vcc, 5, 20, 0.5, (v) => V(v, 1), set('vcc')), slider('β', s.beta, 50, 300, 5, String, set('beta')), slider('Input (peak)', s.vin * 1e3, 0, 60, 1, (v) => v + ' mV', (v) => { s.vin = v / 1e3; draw(); }));
  }
  let move = () => {};
  ui.head.append(legend([['k-a', 'DC load line'], ['k-a wide', 'Q for β from 50 to 300'], ['k-b', 'AC load line and output']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth, a = solve(s); if (!W) return;
    const small = W < 520, ph = small ? 176 : 288, wh = small ? 80 : 112, top = 28, under = 44, mA = 1e3;
    const ticks = niceTicks(0, s.vcc / a.rdc * mA * 1.12, 5), ymax = Math.max(ticks.at(-1), s.vcc / a.rdc * mA * 1.12), xmax = s.vcc * 1.04;
    const p = plot(W, top + ph + under + wh + 20, { x: [0, xmax], y: [0, ymax], yTicks: ticks, m: { t: top, r: 56, b: under + wh + 20 }, xLabel: 'VCE (V)', yLabel: 'IC (mA)', label: `Output curves with load lines. Q is at ${V(a.vce)} and ${fmtSI(a.ic, 'A')}.` });
    const { X, Y } = p, y0 = top + ph + under, yt = (f) => y0 + f * wh;
    // the family of curves, one per base current
    for (const ib of niceTicks(0, ymax / s.beta * 1e3, 5).slice(1)) {
      const ic = ib * s.beta / 1e3; if (ic > ymax) continue;
      p.add('path', { d: `M${X(0)},${Y(0)} Q${X(0.06)},${Y(ic)} ${X(0.4)},${Y(ic)} H${X(xmax)}`, class: 'th-curve' }, p.g);
      p.text(W - p.m.r + 6, Y(ic) + 4, +ib.toPrecision(3) + ' µA', 'th-n');
    }
    p.text(W - p.m.r + 6, top - 10, 'IB', 'th-l');
    p.line([[0, s.vcc / a.rdc * mA], [s.vcc, 0]], 'th-a');
    const at = (q) => [X(q.vce), Y(q.ic * mA)], [lx, ly] = at(a.lo), [hx, hy] = at(a.hi), [qx, qy] = at(a);
    p.add('line', { x1: lx, y1: ly, x2: hx, y2: hy, class: 'th-a wide' }, p.g);
    if (Math.hypot(lx - hx, ly - hy) > 72) { if (Math.hypot(lx - qx, ly - qy) > 28) p.text(lx + 8, ly - 8, 'β 50', 'th-t'); if (Math.hypot(hx - qx, hy - qy) > 28) p.text(hx + 8, hy - 8, 'β 300', 'th-t'); }
    // output against time, on the same VCE axis, time running down
    p.add('rect', { x: X(0), y: y0, width: X(xmax) - X(0), height: wh, class: 'th-panel' });
    p.text(X(0) - 8, y0 + 12, 'time', 'th-l', 'end'); p.add('path', { d: `M${X(0) - 20},${y0 + 20} v${wh - 28} m-4,-6 l4,6 l4,-6`, class: 'th-arrow' });
    p.add('line', { x1: qx, x2: qx, y1: qy, y2: y0 + wh, class: 'th-drop' });
    move = () => {};
    if (a.region === 'active') {
      const hiV = a.vce + a.up, lim = (v) => Math.min(hiV, Math.max(VSAT, v)), v = (f) => lim(a.vce - a.ask * Math.sin(f * 4 * Math.PI)), i = (vce) => (a.ic - (vce - a.vce) / a.rac) * mA;
      p.line([[0, i(0)], [hiV, 0]], 'th-b');
      const v0 = lim(a.vce - a.ask), v1 = lim(a.vce + a.ask);
      p.line([[v0, i(v0)], [v1, i(v1)]], 'th-b wide');
      const N = 160, pts = Array.from({ length: N + 1 }, (_, k) => [v(k / N), k / N]), dd = (list) => list.map(([a1, f], k) => (k ? 'L' : 'M') + X(a1).toFixed(1) + ',' + yt(f).toFixed(1)).join(' ');
      p.add('path', { d: dd(pts), class: 'th-b' });
      // flat tops and bottoms are the clipped part
      for (const edge of [VSAT, hiV]) { let run = []; for (const q of [...pts, [NaN, 0]]) if (a.ask > 0 && Math.abs(q[0] - edge) < 1e-9) run.push(q); else { if (run.length > 1) p.add('path', { d: dd(run), class: 'th-bad' }); run = []; } }
      if (a.ask > a.down + 1e-9) p.text(X(VSAT) + 6, y0 + wh + 15, 'clipped at saturation', 'th-t bad'); if (a.ask > a.up + 1e-9) p.text(X(hiV) - 2, y0 + wh + 15, 'clipped at cut-off', 'th-t bad', 'end');
      const link = p.add('line', { class: 'th-drop' }), d1 = p.add('circle', { r: 4, class: 'th-dot b' }), d2 = p.add('circle', { r: 4, class: 'th-dot b' });
      move = (t) => { const f = (t / 5) % 1, x = X(v(f)), y = Y(i(v(f))); for (const [n, o] of [[link, { x1: x, x2: x, y1: y, y2: yt(f) }], [d1, { cx: x, cy: y }], [d2, { cx: x, cy: yt(f) }]]) for (const k in o) n.setAttribute(k, o[k].toFixed(1)); };
      move(0.6);
      p.hover((x) => [`VCE ${V(x)}`, `DC line ${fmtSI(Math.max(0, (s.vcc - x) / a.rdc), 'A')}`, `AC line ${fmtSI(Math.max(0, i(x) / mA), 'A')}`]);
    } else p.hover((x) => [`VCE ${V(x)}`, `DC line ${fmtSI(Math.max(0, (s.vcc - x) / a.rdc), 'A')}`]);
    p.add('circle', { cx: qx, cy: qy, r: 6, class: 'th-dot q' }); p.text(qx + 10, qy - 10, 'Q', 'th-t strong');
    ui.box.replaceChildren(p.root);
    ui.say.textContent = verdict(a); table.replaceChildren(worked(tableRows(a))); diagram.replaceChildren(renderSchematic(circuitOf(s).els));
  }
  controls(); autosize(ui.box, draw);
}
