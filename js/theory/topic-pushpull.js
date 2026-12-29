// A complementary push-pull output stage, from class B with its crossover gap to class AB.
import { el, fmtSI, slider } from '../shared/site.js';
import { niceTicks } from '../analog/plot.js';
import { legend, worked, layout, autosize, plot, player, panes, pair, board, V, fix, num } from './kit.js';

const IS = 1e-13, VT = 0.026, LEFT = 0.2; // LEFT: what a fully driven transistor keeps for itself
/** Output voltage and both collector currents for one input voltage. vb is the bias of each transistor. */
export function output({ vb, vcc, rl }, vi) {
  const top = vcc - LEFT, up = (v) => IS * Math.exp(Math.min(700, (vb + vi - v) / VT)), down = (v) => IS * Math.exp(Math.min(700, (vb - vi + v) / VT)); let lo = -top, hi = top;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (up(m) - down(m) > m / rl) lo = m; else hi = m; }
  const v = (lo + hi) / 2; return { v, i1: v >= 0 ? v / rl + down(v) : up(v), i2: v >= 0 ? down(v) : up(v) - v / rl, clip: Math.abs(v) > top - 1e-6 };
}
/** One period of a sine input, with distortion, powers and efficiency. */
export function period(s) {
  const N = 256, pts = Array.from({ length: N }, (_, k) => output(s, s.vin * Math.sin(2 * Math.PI * k / N))), mean = (f) => pts.reduce((a, q) => a + f(q), 0) / N, amp = (n) => { let a = 0, b = 0; pts.forEach((q, k) => { a += q.v * Math.sin(2 * Math.PI * n * k / N); b += q.v * Math.cos(2 * Math.PI * n * k / N); }); return Math.hypot(a, b) * 2 / N; };
  const first = amp(1); let rest = 0; for (let n = 2; n < 40; n++) rest += amp(n) ** 2;
  const load = mean(q => q.v ** 2) / s.rl, supply = s.vcc * mean(q => q.i1 + q.i2); return { pts, thd: Math.sqrt(rest) / first, load, supply, eff: load / supply, peak: Math.max(...pts.map(q => q.v)), clip: pts.some(q => q.clip), idle: output(s, 0).i1 };
}

function circuit(s) {
  const g = board(280, 'Complementary push-pull stage'), X = 290, mid = 140, a = 80, b = 200;
  g.text(X + 10, 22, `+${s.vcc} V`, 'th-t strong'); g.text(X + 10, 266, `−${s.vcc} V`, 'th-t strong'); g.wire([X, 18], [X, a - 22]); g.wire([X, b + 22], [X, 262]); g.npn(X - 24, a, 'Q1', false); g.wire([X, a + 22], [X, b - 22]);
  const x = X - 24; g.add('circle', { cx: x + 10, cy: b, r: 27, class: 'th-node' }); g.add('path', { d: `M${x},${b - 16} V${b + 16}`, class: 'sc-s thick' }); g.add('path', { d: `M${x},${b - 7} L${X},${b - 22} M${x},${b + 7} L${X},${b + 22} M${x + 14},${b - 9.5} l-9,-0.5 l4,-8`, class: 'sc-s' }); g.text(x + 42, b + 5, 'Q2', 'th-t strong');
  g.text(74, mid + 5, 'vi', 'th-t strong', 'end'); g.wire([80, mid], [170, mid]); g.dot(170, mid); g.wire([170, a], [170, b]); for (const y of [a, b]) g.wire([170, y], [x, y]); for (const y of [110, 170]) { g.add('rect', { x: 140, y: y - 13, width: 60, height: 26, rx: 6, class: 'th-node now' }); g.text(170, y + 5, V(s.vb), 'th-t strong', 'middle').style.stroke = 'none'; }
  g.dot(X, mid); g.wire([X, mid], [400, mid]); g.text(410, mid + 5, 'vo', 'th-t strong'); g.dot(380, mid); g.part('R', 380, mid, 226); g.text(394, 190, `RL ${s.rl} Ω`); g.ground(380, 226); return g.root;
}

export function mount(host) {
  const s = { vb: 0, vin: 4, vcc: 12, rl: 8 }, table = el('div'), diagram = el('div', { class: 'th-diagram' }), set = (k) => (v) => { s[k] = v; draw(); }; let move = () => {};
  const ui = layout(host, { controls: [slider('Bias of each transistor', s.vb, 0, 0.7, 0.01, (v) => V(v), set('vb')), slider('Input (peak)', s.vin, 0.5, 15, 0.1, (v) => V(v, 1), set('vin')), slider('Supply ±VCC', s.vcc, 5, 20, 1, (v) => V(v, 0), set('vcc')), slider('RL', s.rl, 4, 100, 1, (v) => `${v} Ω`, set('rl'))], more: [diagram, el('div', {}, table, el('p', { class: 'hint' }, 'Both transistors are followers, so the voltage gain is a little under 1 and only the current grows. In practice the bias comes from two diodes or a VBE multiplier that sits on the heat sink, because the right voltage falls as the transistors warm up. Heating is left out here.'))] });
  ui.head.append(legend([['k-dash', 'Input'], ['k-ink', 'Output'], ['k-a', 'Current in Q1'], ['k-b', 'Current in Q2']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const r = period(s), small = W < 520, wl = small ? W : Math.round(W * 0.38), wr = small ? W : W - wl - 8, H = small ? 168 : 248, top = s.vin * 1.1, N = r.pts.length, at = (k) => s.vin * Math.sin(2 * Math.PI * k / N), wave = (f) => Array.from({ length: 2 * N + 1 }, (_, k) => [k / N, f(k % N)]);
    const marks = niceTicks(-top, top, 5), c = plot(wl, H, { x: [-top, top], y: [-top, top], xTicks: marks, yTicks: marks, xLabel: 'Input (V)', yLabel: 'Output (V)', label: 'Transfer curve' }), p = plot(wr, H, { x: [0, 2], y: [-top, top], yTicks: marks, xLabel: 'Periods', yLabel: 'Input and output (V)', label: 'Input and output' }), imax = Math.max(...r.pts.map(q => Math.max(q.i1, q.i2))) * 1.15, q = plot(W, small ? 136 : 160, { x: [0, 2], y: [0, imax * 1e3], xLabel: 'Periods', yLabel: 'Collector currents (mA)', label: 'Collector currents' });
    c.line([[-top, -top], [top, top]], 'th-curve dash'); c.line(Array.from({ length: 161 }, (_, k) => { const v = -top + 2 * top * k / 160; return [v, output(s, v).v]; }), 'th-ink'); p.line(wave(at), 'th-curve dash'); p.line(wave(k => r.pts[k].v), 'th-ink'); q.line(wave(k => r.pts[k].i1 * 1e3), 'th-a'); q.line(wave(k => r.pts[k].i2 * 1e3), 'th-b');
    const dots = [c, p, q, q].map((v, k) => v.add('circle', { r: 5, class: 'th-dot ' + ['q', 'q', 'a', 'b'][k] })), put = (n, v, x, y) => { n.setAttribute('cx', v.X(x)); n.setAttribute('cy', v.Y(y)); }; move = (t) => { const x = t / 4 % 2, k = Math.floor(x * N) % N, o = r.pts[k]; put(dots[0], c, at(k), o.v); put(dots[1], p, x, o.v); put(dots[2], q, x, o.i1 * 1e3); put(dots[3], q, x, o.i2 * 1e3); }; move(0.8);
    c.hover((v) => { const o = output(s, v); return [`Input ${V(v)}`, `Output ${V(o.v)}`]; }); q.hover((x) => { const o = r.pts[Math.floor(x * N) % N]; return [`Q1 ${fmtSI(o.i1, 'A')}`, `Q2 ${fmtSI(o.i2, 'A')}`]; }); panes(ui.box, ...(small ? [p, c] : [pair(c, p)]), q);

    const gap = 0.6 - s.vb, pc = (v) => `${fix(v * 100, 1)} %`, waste = 2 * s.vcc * r.idle;
    ui.say.textContent = (gap > 0.15 ? `Too little bias. Neither transistor conducts until the input has moved about ${V(gap, 1)} away from 0, so the output rests there twice in every period. This is crossover distortion.` : r.idle < 0.012 ? `Class AB. Both transistors conduct a little around 0, so one takes over from the other smoothly. That costs ${fmtSI(r.idle, 'A')} with no signal.` : `Too much bias. The curve is straight, but ${fmtSI(r.idle, 'A')} flows through both transistors with no signal and turns ${num(waste)} W into heat.`) + (r.clip ? ' The input is larger than the supply allows, so the peaks are cut.' : '');
    diagram.replaceChildren(circuit(s)); table.replaceChildren(worked([['Class', 'how long each one conducts', gap > 0.15 ? 'B' : 'AB'], ['Idle current', 'I<sub>S</sub> e<sup>V<sub>B</sub>/V<sub>T</sub></sup>', fmtSI(r.idle, 'A')], ['Output peak', 'about the input peak, less the gap', V(r.peak)], ['Distortion', 'all harmonics / the first', pc(r.thd)], ['Load power', 'mean of v<sub>o</sub>² / R<sub>L</sub>', fmtSI(r.load, 'W')], ['Supply power', 'V<sub>CC</sub> × both average currents', fmtSI(r.supply, 'W')], ['Efficiency', 'load power / supply power', pc(r.eff)], ['Ideal class B', '(π/4) × output peak / V<sub>CC</sub>', pc(Math.PI / 4 * r.peak / s.vcc)], ['Heat in each transistor', 'half of what is left', fmtSI((r.supply - r.load) / 2, 'W')]]));
  }
  autosize(ui.box, draw);
}
