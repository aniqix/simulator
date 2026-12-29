// A transformer from no load to full load, from the equivalent circuit referred to the secondary.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, runner, panes, pair, V, fix, num } from './kit.js';

const KVA = 10, V1 = 2400, V2 = 240, A1 = KVA * 1e3 / V1, A2 = KVA * 1e3 / V2, IM = 0.03;
/** Everything per unit: load, resistance r, reactance x, core loss fe, magnetising current im. The secondary voltage is the reference, 1 at 0°. */
export function transformer({ load, pf, lead, r, x, fe, im = IM }) {
  const th = Math.acos(pf) * (lead ? 1 : -1), i = [load * Math.cos(th), load * Math.sin(th)], e = [1 + i[0] * r - i[1] * x, i[0] * x + i[1] * r], size = Math.hypot(...e), d = Math.atan2(e[1], e[0]);
  const i0 = [fe * Math.cos(d) + im * Math.sin(d), fe * Math.sin(d) - im * Math.cos(d)], i1 = [i[0] + i0[0], i[1] + i0[1]], cu = load * load * r, out = load * pf;
  return { i, e, size, angle: d, reg: size - 1, i0, i1, cu, out, eff: out / (out + cu + fe), best: Math.sqrt(fe / r), iAngle: th };
}
const pc = (v, d = 2) => `${fix(v * 100, d)} %`, amp = (v) => `${num(v)} A`, deg = (v) => `${fix(v * 180 / Math.PI, 1)}°`;

export function mount(host) {
  const s = { pf: 0.8, lead: false, r: 0.03, x: 0.08, fe: 0.01 }, table = el('div'); let show = () => {};
  const per = (label, k, lo, hi, step) => slider(label, +(s[k] * 100).toFixed(2), lo, hi, step, (v) => `${num(v)} %`, (v) => { s[k] = v / 100; draw(); });
  const ui = layout(host, { top: seg([[false, 'Lagging load'], [true, 'Leading load']], s.lead, (v) => { s.lead = v; draw(); }, 'Power factor'), controls: [slider('Power factor', s.pf, 0.2, 1, 0.05, num, (v) => { s.pf = v; draw(); }), per('Resistance', 'r', 0.5, 10, 0.5), per('Leakage reactance', 'x', 1, 20, 0.5), per('Core loss', 'fe', 0.2, 3, 0.1)],
    more: [table, el('div', {}, el('p', { class: 'hint' }, `The transformer is rated ${KVA} kVA, ${V1}/${V2} V. The secondary is held at ${V2} V, and the primary supplies whatever that needs. Percentages are of the rated values, and both windings are lumped together on the secondary side.`), el('p', { class: 'hint' }, 'Regulation here is (no-load voltage − load voltage) / load voltage. Some books divide by the no-load voltage instead, which gives a slightly smaller number.'))] });
  const run = runner(ui, 'Load', [0, 125, 1], 100, (v) => `${Math.floor(v)} %`, 14, (v, touched) => show(v / 100, touched)); ui.head.append(legend([['k-ink', 'Voltages'], ['k-a', 'Drops in R and X'], ['k-b', 'Load current']]), run.btn);

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const small = W < 520, side = small ? 12 : 24, scale = (W - 2 * side) / 1.42, far = transformer({ ...s, load: 1.25 }), ys = [0, far.e[1], far.i[1] * 0.3], range = [Math.min(...ys) - 0.07, Math.max(...ys) + 0.07], H = (range[1] - range[0]) * scale + 32;
    const p = plot(W, H, { x: [-0.04, 1.38], y: range, m: { l: side, r: side, t: 16, b: 16 }, xTicks: [], yTicks: [], label: 'Phasor diagram' });
    p.add('line', { x1: p.X(-0.04), x2: p.X(1.38), y1: p.Y(0), y2: p.Y(0), class: 'th-axis' }); const O = [0, 0];
    const parts = { i: 'th-b', v2: 'th-ink', drop: 'th-a', e: 'th-ink' }; for (const k in parts) parts[k] = p.add('path', { class: parts[k] }); const word = (str) => p.text(0, 0, str, 'th-t strong'), t = { i: word('I2'), v2: word('V2'), r: word('I2 R'), x: word('I2 X'), e: word('V1 / a') };
    const put = (n, [x, y], dx, dy) => { n.setAttribute('x', p.X(x) + dx); n.setAttribute('y', p.Y(y) + dy); };
    const wl = small ? W : Math.floor((W - 8) / 2), ls = Array.from({ length: 126 }, (_, k) => k / 100), at = (load) => transformer({ ...s, load }), all = ls.map(at), regs = all.map(a => a.reg * 100), lo = Math.min(0, ...regs), hi = Math.max(1, ...regs), pad = (hi - lo) * 0.12;
    const q = plot(wl, small ? 136 : 168, { x: [0, 1.25], y: [80, 100], xTicks: [0, 0.25, 0.5, 0.75, 1, 1.25], xFmt: (v) => fix(v * 100, 0), xLabel: 'Load (%)', yLabel: 'Efficiency (%)', label: 'Efficiency against load' }), u = plot(wl, small ? 136 : 168, { x: [0, 1.25], y: [lo < 0 ? lo - pad : 0, hi + pad], xTicks: [0, 0.25, 0.5, 0.75, 1, 1.25], xFmt: (v) => fix(v * 100, 0), xLabel: 'Load (%)', yLabel: 'Voltage regulation (%)', label: 'Regulation against load' });
    q.line(ls.map((l, k) => [l, all[k].eff * 100]), 'th-ink'); u.line(ls.map((l, k) => [l, regs[k]]), 'th-ink'); const best = Math.sqrt(s.fe / s.r); if (best <= 1.25) { q.add('line', { x1: q.X(best), x2: q.X(best), y1: q.m.t, y2: q.H - q.m.b, class: 'th-drop' }); q.text(q.X(best) + (best > 0.8 ? -6 : 6), q.H - q.m.b - 8, 'copper loss = core loss', 'th-t', best > 0.8 ? 'end' : 'start'); }
    const dots = [q, u].map(v => v.add('circle', { r: 5, class: 'th-dot q' })); q.hover((l) => [`${fix(l * 100, 0)} % load`, `Efficiency ${pc(at(l).eff)}`]); u.hover((l) => [`${fix(l * 100, 0)} % load`, `Regulation ${pc(at(l).reg)}`]);
    panes(ui.box, p, ...(small ? [q, u] : [pair(q, u)]));

    let last;
    show = (load, touched) => {
      const a = at(load), k = 0.3, i = [a.i[0] * k, a.i[1] * k], mid = [1 + a.i[0] * s.r, a.i[1] * s.r], none = load < 0.005;
      parts.v2.setAttribute('d', p.vec(O, [1, 0])); parts.e.setAttribute('d', none ? '' : p.vec(O, a.e)); parts.drop.setAttribute('d', none ? '' : p.d([[1, 0], mid, a.e])); parts.i.setAttribute('d', none ? '' : p.vec(O, i));
      const up = a.e[1] >= 0 ? 1 : -1; put(t.v2, [0.55, 0], 0, up * 18 + 4); put(t.e, [a.e[0] * 0.55, a.e[1] * 0.55], 0, -up * 12 + 4); put(t.i, i, 8, s.lead ? 0 : 12); put(t.r, mid, 6, up * 18 + 4); put(t.x, [(mid[0] + a.e[0]) / 2, (mid[1] + a.e[1]) / 2], 10, 4); for (const n of ['e', 'i', 'r', 'x']) t[n].setAttribute('visibility', load < (n === 'i' ? 0.15 : 0.3) ? 'hidden' : 'visible');
      [[q, a.eff], [u, a.reg]].forEach(([v, y], n) => { dots[n].setAttribute('cx', v.X(load)); dots[n].setAttribute('cy', Math.min(v.H - v.m.b, v.Y(y * 100))); });
      const step = Math.floor(load * 100 + 1e-6); if (step === last && !touched) return; last = step;
      ui.say.textContent = none ? `No load. The primary still draws ${amp(Math.hypot(...a.i0) * A1)} to magnetise the core and feed its loss, almost 90° behind the voltage. The efficiency is 0.` : `At ${last} % load the primary needs ${V(a.size * V1, 0)} to keep ${V2} V at the load, so the regulation is ${pc(a.reg)}. ${a.reg < 0 ? 'It is negative, because a leading current through the leakage reactance lifts the output.' : `The efficiency is ${pc(a.eff, 1)}${Math.abs(load / a.best - 1) < 0.06 ? ', the best it can be at this power factor' : ''}.`}`;
      table.replaceChildren(worked([['I<sub>2</sub>', 'load × rated current', `${amp(load * A2)} ∠ ${deg(a.iAngle)}`], ['V<sub>1</sub> / a', 'V<sub>2</sub> + I<sub>2</sub> (R + jX)', `${V(a.size * V2, 1)} ∠ ${deg(a.angle)}`], ['Regulation', '(V<sub>1</sub>/a − V<sub>2</sub>) / V<sub>2</sub>', pc(a.reg)], ['About', `I<sub>2</sub> (R cos θ ${s.lead ? '−' : '+'} X sin θ) / V<sub>2</sub>`, pc(a.i[0] * s.r - a.i[1] * s.x)], ['No-load current', 'core loss part and magnetising part', amp(Math.hypot(...a.i0) * A1)], ['I<sub>1</sub>', 'I<sub>2</sub> / a + no-load current', amp(Math.hypot(...a.i1) * A1)], ['Copper loss', 'I<sub>2</sub>² R', `${num(a.cu * KVA * 1e3)} W`], ['Core loss', 'the same at every load', `${num(s.fe * KVA * 1e3)} W`], ['Efficiency', 'output / (output + losses)', pc(a.eff)], ['Best load', '√(core loss / full-load copper loss)', `${fix(a.best * 100, 0)} %`]]));
    }; show(run.v / 100);
  }
  autosize(ui.box, draw);
}
