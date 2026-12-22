// Diode circuits: a clipper with its transfer curve, a clamper, a rectifier with its ripple, and a Zener regulator.
import { el, fmtSI, slider } from '../shared/site.js';
import { renderSchematic } from '../analog/schematic.js';
import { seg, check, legend, worked, layout, autosize, plot, player, openSchematic, V, ohm } from './kit.js';
import { VD, limits, clip, clipperCircuit, clamp, clamperCircuit, rectify, rippleByHand, rectifierCircuit, regulate, zenerLimits, zenerCircuit } from './diode.js';

const cl = { vm: 10, r: 1000, top: true, vTop: 3, bottom: true, vBottom: 5 };
const cm = { vm: 10, up: true, bias: 0, wave: 'sine', rc: 100 };
const re = { vm: 12, f: 50, r: 1000, c: 100e-6, cap: true, full: false };
const zn = { vi: 20, r: 470, load: true, rl: 1000, vz: 10, rz: 10, izt: 0.01, izk: 0.001, izm: 0.015, by: 'rl' };
const signed = (v) => (Object.is(+v.toFixed(2), -0) ? 0 : v).toFixed(2).replace('-', '−') + ' V', at = (list, f) => list[Math.min(list.length - 1, Math.round(f * (list.length - 1)))];
const place = (n, o) => { for (const k in o) n.setAttribute(k, o[k].toFixed(1)); };

function drawClipper(box) {
  const W = box.clientWidth, small = W < 520, s = cl, rw = small ? 104 : 220, wh = small ? 76 : 104, ph = small ? 176 : 264, top = 28, under = 44, lim = s.vm * 1.15;
  const p = plot(W, top + ph + under + wh + 8, { x: [-lim, lim], y: [-lim, lim], m: { t: top, r: rw + 24, b: under + wh + 8 }, xLabel: 'Input (V)', yLabel: 'Output (V)', label: 'Transfer curve with the input below it and the output beside it' });
  const { X, Y } = p, y0 = top + ph + under, x0 = W - rw, yt = (f) => y0 + f * wh, xt = (f) => x0 + f * rw, vi = (f) => s.vm * Math.sin(4 * Math.PI * f), { hi, lo } = limits(s);
  const path = (pts) => pts.map(([a, b], i) => (i ? 'L' : 'M') + a.toFixed(1) + ',' + b.toFixed(1)).join(' '), N = 240, all = Array.from({ length: N + 1 }, (_, k) => k / N);
  p.add('rect', { x: X(-lim), y: y0, width: X(lim) - X(-lim), height: wh, class: 'th-panel' }); p.add('rect', { x: x0, y: top, width: rw, height: ph, class: 'th-panel' });
  p.text(X(-lim) - 8, y0 + 12, 'time', 'th-l', 'end'); p.add('path', { d: `M${X(-lim) - 20},${y0 + 20} v${wh - 28} m-4,-6 l4,6 l4,-6`, class: 'th-arrow' });
  p.text(x0, top + ph + 16, 'time', 'th-l'); p.add('path', { d: `M${x0 + 32},${top + ph + 12} h${rw - 40} m-6,-4 l6,4 l-6,4`, class: 'th-arrow' });
  p.add('line', { x1: X(0), x2: X(0), y1: y0, y2: y0 + wh, class: 'th-grid' }); p.add('line', { x1: x0, x2: W, y1: Y(0), y2: Y(0), class: 'th-grid' });
  p.line([[-lim, clip(s, -lim)], ...[lo, hi].filter(v => Math.abs(v) < lim).map(v => [v, v]), [lim, clip(s, lim)]], 'th-ink');
  for (const [v, dy] of [[hi, -8], [lo, 18]]) if (Math.abs(v) < s.vm) { p.add('line', { x1: X(v), x2: W, y1: Y(v), y2: Y(v), class: 'th-drop' }); p.text(W - 4, Y(v) + dy, signed(v), 'th-t', 'end'); }
  p.add('path', { d: path(all.map(f => [X(vi(f)), yt(f)])), class: 'th-a' }); p.add('path', { d: path(all.map(f => [xt(f), Y(clip(s, vi(f)))])), class: 'th-b' });
  const link = p.add('path', { class: 'th-drop th-link' }), d1 = p.add('circle', { r: 4, class: 'th-dot a' }), d2 = p.add('circle', { r: 5, class: 'th-dot' }), d3 = p.add('circle', { r: 4, class: 'th-dot b' });
  const move = (t) => { const f = (t / 6) % 1, x = X(vi(f)), y = Y(clip(s, vi(f))); link.setAttribute('d', path([[x, yt(f)], [x, y], [xt(f), y]])); place(d1, { cx: x, cy: yt(f) }); place(d2, { cx: x, cy: y }); place(d3, { cx: xt(f), cy: y }); };
  p.hover((x) => [`Input ${signed(x)}`, `Output ${signed(clip(s, x))}`]);
  box.replaceChildren(p.root); move(0.9);
  const topCut = hi < s.vm, lowCut = -lo < s.vm, deg = (v) => (Math.asin(v / s.vm) * 180 / Math.PI).toFixed(0) + '°';
  return {
    move, legend: [['k-a', 'Input'], ['k-ink', 'Transfer curve'], ['k-b', 'Output']], circuit: clipperCircuit(s),
    say: topCut || lowCut ? `The output follows the input until a diode turns on, then stays flat at ${[topCut && signed(hi), lowCut && signed(lo)].filter(Boolean).join(' and ')}. The rest of the input drops across R.` : 'No diode turns on, so the output is the same as the input.',
    rows: [...(s.top ? [['Upper limit', 'V<sub>1</sub> + 0.7 V', signed(hi)]] : []), ...(s.bottom ? [['Lower limit', '−(V<sub>2</sub> + 0.7 V)', signed(lo)]] : []),
      ['Slope between', 'both diodes off, v<sub>O</sub> = v<sub>I</sub>', '1'],
      ...(topCut ? [['Clips from', 'sin<sup>−1</sup>((V<sub>1</sub> + 0.7) / V<sub>m</sub>)', deg(hi)], ['Peak I<sub>D1</sub>', '(V<sub>m</sub> − V<sub>1</sub> − 0.7) / R', fmtSI((s.vm - hi) / s.r, 'A')]] : []),
      ...(lowCut ? [['Peak I<sub>D2</sub>', '(V<sub>m</sub> − V<sub>2</sub> − 0.7) / R', fmtSI((s.vm + lo) / s.r, 'A')]] : []),
      ['Output, peak to peak', 'upper limit − lower limit', V(Math.min(hi, s.vm) - Math.max(lo, -s.vm))]],
  };
}

function drawClamper(box) {
  const W = box.clientWidth, s = cm, pts = clamp(s), vs = pts.flatMap(q => [q[1], q[2]]), a = Math.min(...vs), b = Math.max(...vs), pad = (b - a) * 0.08;
  const p = plot(W, W < 520 ? 288 : 400, { x: [0, 4], y: [a - pad, b + pad], m: { t: 28 }, xTicks: [0, 1, 2, 3, 4], xLabel: 'Time (periods)', yLabel: 'Voltage (V)', label: 'Clamper input and output against time' });
  p.line(pts.map(q => [q[0], q[1]]), 'th-a'); p.line(pts.map(q => [q[0], q[2]]), 'th-b');
  const last = pts.slice(-400), o = last.map(q => q[2]), lo = Math.min(...o), hi = Math.max(...o), vc = last.map(q => q[3]), hold = s.up ? Math.min(...vc) : Math.max(...vc), loss = Math.max(...vc) - Math.min(...vc);
  const gap = p.add('line', { class: 'th-drop' }), d1 = p.add('circle', { r: 4, class: 'th-dot a' }), d2 = p.add('circle', { r: 4, class: 'th-dot b' });
  const move = (t) => { const q = at(pts, (t / 9) % 1), x = p.X(q[0]); place(d1, { cx: x, cy: p.Y(q[1]) }); place(d2, { cx: x, cy: p.Y(q[2]) }); place(gap, { x1: x, x2: x, y1: p.Y(q[1]), y2: p.Y(q[2]) }); };
  p.hover((x) => { const q = at(pts, x / 4); return [`Input ${signed(q[1])}`, `Output ${signed(q[2])}`, `Capacitor ${signed(q[3])}`]; });
  box.replaceChildren(p.root); move(3.4);
  const shift = s.up ? s.vm + s.bias - VD : -(s.vm - s.bias - VD), works = s.up ? shift > 0 : shift < 0;
  return {
    move, legend: [['k-a', 'Input'], ['k-b', 'Output']], circuit: clamperCircuit(s),
    say: !works ? 'The battery keeps the diode off all the time, so nothing is clamped.' : loss > 0.1 * s.vm ? `The capacitor loses ${V(loss)} in every period, so the output loses its shape. RC has to be much longer than one period.`
      : `The capacitor charges in the first cycle and then holds its voltage, so the whole waveform moves ${s.up ? 'up' : 'down'} by about ${V(Math.abs(hold))} and keeps its shape.`,
    rows: [[s.up ? 'Lowest output' : 'Highest output', s.up ? 'V<sub>B</sub> − 0.7 V' : 'V<sub>B</sub> + 0.7 V', signed(s.up ? s.bias - VD : s.bias + VD)],
      ['Shift', s.up ? 'V<sub>m</sub> + V<sub>B</sub> − 0.7 V' : '−(V<sub>m</sub> − V<sub>B</sub> − 0.7 V)', works ? signed(shift) : 'none'],
      ['Output range', 'from the curve', `${signed(lo).slice(0, -2)} to ${signed(hi)}`], ['Peak to peak', '2 V<sub>m</sub> when RC is long', V(hi - lo)], ['RC', 'C = 1 µF, input 1 kHz', fmtSI(s.rc * 1e-3, 's')], ['Lost per period', 'about V<sub>C</sub> T / RC', V(loss)]],
  };
}

function drawRectifier(box) {
  const W = box.clientWidth, small = W < 520, s = re, pts = rectify(s), T = 1000 / s.f, h = rippleByHand(s), ms = (v) => +v.toPrecision(3) + '', m = { t: 28, l: 48 };
  const p = plot(W, small ? 208 : 296, { x: [0, 2 * T], y: [Math.min(0, -0.02 * s.vm), s.vm * 1.1], m: { ...m, b: 24 }, xFmt: ms, yLabel: 'Voltage (V)', label: 'Rectifier output against time' });
  const top = Math.max(...pts.map(q => q[3])) * 1e3, q = plot(W, small ? 128 : 160, { x: [0, 2 * T], y: [0, top * 1.12 || 1], m, xFmt: ms, xLabel: 'Time (ms)', yLabel: s.full ? 'Current through the bridge (mA)' : 'Diode current (mA)', label: 'Diode current against time' });
  for (let i = 0, from = -1; i <= pts.length; i++) { // shade while a diode conducts
    if (pts[i]?.[4]) { if (from < 0) from = i; } else if (from >= 0) { for (const f of [p, q]) f.add('rect', { x: f.X(pts[from][0] * T), width: f.X(pts[i - 1][0] * T) - f.X(pts[from][0] * T), y: f.m.t, height: f.H - f.m.t - f.m.b, class: 'th-shade' }, f.g); from = -1; }
  }
  p.line(pts.map(v => [v[0] * T, s.full ? Math.abs(v[1]) : v[1]]), 'th-a'); p.line(pts.map(v => [v[0] * T, v[2]]), 'th-b'); q.line(pts.map(v => [v[0] * T, v[3] * 1e3]), 'th-ink');
  const d1 = p.add('circle', { r: 4, class: 'th-dot b' }), d2 = q.add('circle', { r: 4, class: 'th-dot' }), now = p.text(W - p.m.r, 18, '', 'th-t strong', 'end');
  const move = (t) => {
    const v = at(pts, (t / 8) % 1); place(d1, { cx: p.X(v[0] * T), cy: p.Y(v[2]) }); place(d2, { cx: q.X(v[0] * T), cy: q.Y(v[3] * 1e3) });
    now.textContent = v[4] ? (s.full ? (v[1] > 0 ? 'one diode pair on' : 'other pair on') : 'diode on') : s.cap ? (small ? 'capacitor feeds load' : 'the capacitor feeds the load') : s.full ? 'diodes off' : 'diode off';
  };
  for (const f of [p, q]) f.hover((x) => { const v = at(pts, x / (2 * T)); return [`${ms(x)} ms`, `Output ${signed(v[2])}`, `Current ${fmtSI(v[3], 'A')}`]; });
  box.replaceChildren(p.root, q.root); move(1.2);
  const o = pts.map(v => v[2]), hi = Math.max(...o), lo = Math.min(...o), huge = s.cap && h.vr > h.vp, mean = o.reduce((a, b) => a + b, 0) / o.length, rms = Math.sqrt(o.reduce((a, b) => a + b * b, 0) / o.length), on = pts.filter(v => v[4]).length / (pts.length - 1) * T, each = s.full ? 'V<sub>m</sub> − 1.4 V' : 'V<sub>m</sub> − 0.7 V';
  return {
    move, legend: [['k-a', s.full ? 'Input, both halves turned up' : 'Input'], ['k-b', 'Output'], ['k-shade', 'Diode conducting']], circuit: rectifierCircuit(s),
    say: s.cap ? `The output runs between ${V(lo)} and ${V(hi)}, a ripple of ${V(hi - lo)}. ${s.full ? 'The diodes conduct' : 'The diode conducts'} for only ${ms(on)} ms of every ${ms(T)} ms and refill${s.full ? '' : 's'} the capacitor in that time.` : `Without the capacitor the output falls to zero ${s.full ? 'twice' : 'once'} in every period, so it is not yet a steady DC voltage.`,
    rows: [['V<sub>P</sub>', each, V(h.vp)], ['Ripple frequency', s.full ? '2 f' : 'f', fmtSI(h.fr, 'Hz')],
      // past this point the formulas would give a ripple above the peak, so the numbers come from the curve
      ...(huge ? [['V<sub>r</sub>', 'read from the curve', V(hi - lo)], ['V<sub>DC</sub>', 'mean of the curve', V(mean)], ['Ripple factor', '√((V<sub>rms</sub> / V<sub>DC</sub>)<sup>2</sup> − 1)', (Math.sqrt((rms / mean) ** 2 - 1) * 100).toFixed(0) + ' %']] : s.cap ? [['V<sub>r</sub>', `V<sub>P</sub> / (${s.full ? '2 ' : ''}f R C)`, V(h.vr)], ['V<sub>DC</sub>', 'V<sub>P</sub> − V<sub>r</sub> / 2', V(h.vdc)], ['Ripple factor', 'V<sub>r</sub> / (2√3 V<sub>DC</sub>)', (h.factor * 100).toFixed(1) + ' %']]
        : [['V<sub>DC</sub>', s.full ? '2 V<sub>P</sub> / π' : 'V<sub>P</sub> / π', V(h.vdc)], ['Ripple factor', '√((V<sub>rms</sub> / V<sub>DC</sub>)<sup>2</sup> − 1)', (h.factor * 100).toFixed(0) + ' %']]),
      ['PIV', s.full ? 'V<sub>m</sub> − 0.7 V' : s.cap ? '2 V<sub>m</sub> − 0.7 V' : 'V<sub>m</sub>', V(h.piv)]],
    warn: huge ? 'The capacitor is too small for this load. It nearly empties before the next peak, so the formula V<sub>P</sub> / (f R C) no longer holds.' : s.cap && h.vr > 0.15 * h.vp ? `The formula for V<sub>r</sub> assumes a small ripple. Here it is large, so read it from the curve: ${V(hi - lo)}.` : '',
  };
}

function drawZener(box) {
  const W = box.clientWidth, small = W < 520, s = zn, z = regulate(s), lim = zenerLimits(s), mA = (i) => fmtSI(i, 'A'), any = (r) => (isFinite(r) ? ohm(r) : 'no limit');
  // what runs along the bottom: its range, the part where the Zener regulates, and the state at one place
  const far = isFinite(lim.rlMin) ? Math.min(isFinite(lim.rlMax) ? lim.rlMax * 1.3 : Infinity, lim.rlMin * 12) : 2000;
  const { end, good, here, state, label, unit } = {
    rl: { end: Math.max(far, s.load ? s.rl * 1.15 : 0), good: [lim.rlMin, lim.rlMax], here: s.load ? s.rl : null, state: (x) => regulate(s, { gl: 1 / Math.max(x, 1e-3) }), label: 'Load resistance (kΩ)', unit: 1e3 },
    il: { end: s.vi / s.r * 1.02 || 0.01, good: lim.ilMax > 0 ? [lim.ilMin, lim.ilMax] : [Infinity, Infinity], here: z.il, state: (x) => regulate(s, { gl: 0, il: x }), label: 'Load current (mA)', unit: 1e-3 },
    vi: { end: Math.max(Math.min(60, lim.viMax * 1.2), s.vi * 1.1, 5), good: [lim.viMin, lim.viMax], here: s.vi, state: (x) => regulate(s, { vi: x }), label: 'Supply voltage (V)', unit: 1 },
  }[s.by];
  const pts = Array.from({ length: 301 }, (_, k) => end * k / 300).concat(good.filter(x => x < end)).sort((a, b) => a - b).map(x => [x / unit, state(x)]), top = Math.max(s.vz * 1.35, z.vo * 1.15), iTop = Math.max(s.izm * 1.3, s.izk * 1.3, z.iz * 1.15, z.il * 1.15) * 1e3, m = { t: 28 };
  const p = plot(W, small ? 176 : 248, { x: [0, end / unit], y: [0, top], m: { ...m, b: 24 }, yLabel: 'Output (V)', label: `Output voltage of the regulator, ${V(z.vo)} now` }), q = plot(W, small ? 176 : 232, { x: [0, end / unit], y: [0, iTop], m, xLabel: label, yLabel: 'Current (mA)', label: `Zener and load current, ${mA(z.iz)} and ${mA(z.il)} now` });
  const from = good[0] / unit, to = Math.min(good[1], end) / unit; if (from < to) for (const f of [p, q]) f.add('rect', { x: f.X(from), width: f.X(to) - f.X(from), y: f.m.t, height: f.H - f.m.t - f.m.b, class: 'th-shade' }, f.g);
  p.line(pts.map(([x, v]) => [x, v.open]), 'th-curve dash'); p.line(pts.map(([x, v]) => [x, v.vo]), 'th-b');
  const yM = q.Y(s.izm * 1e3), yK = q.Y(s.izk * 1e3), under = yM + 24 < q.H - q.m.b, near = Math.abs(yK - yM) < 40;
  for (const [i, name, x, y] of [[s.izm, 'IZM', 4, yM + (under ? 17 : -6)], [s.izk, 'IZK', near ? 40 : 4, yK - 6]]) if (i) { q.line([[0, i * 1e3], [end / unit, i * 1e3]], 'th-fermi'); q.text(W - q.m.r - x, y, name, 'th-t', 'end'); }
  q.line(pts.map(([x, v]) => [x, v.il * 1e3]), 'th-ink'); q.line(pts.map(([x, v]) => [x, v.iz * 1e3]), 'th-a');
  if (here !== null) for (const [f, v] of [[p, z.vo], [q, z.iz * 1e3]]) { f.add('line', { x1: f.X(here / unit), x2: f.X(here / unit), y1: f.m.t, y2: f.H - f.m.b, class: 'th-drop' }); f.add('circle', { cx: f.X(here / unit), cy: f.Y(v), r: 6, class: 'th-dot q' }); }
  const d1 = p.add('circle', { r: 4, class: 'th-dot b' }), d2 = q.add('circle', { r: 4, class: 'th-dot a' }), now = p.text(W - p.m.r, 18, '', 'th-t strong', 'end');
  const move = (t) => { const [x, v] = at(pts, (1 - Math.cos(t / 3)) / 2); place(d1, { cx: p.X(x), cy: p.Y(Math.min(top, v.vo)) }); place(d2, { cx: q.X(x), cy: q.Y(Math.min(iTop, v.iz * 1e3)) }); now.textContent = { ok: 'regulates', low: 'Zener current too small', high: 'Zener current too large' }[v.zone]; };
  for (const f of [p, q]) f.hover((x) => { const v = state(x * unit); return [`${label.split(' (')[0]} ${s.by === 'vi' ? V(x) : fmtSI(x * unit, s.by === 'rl' ? 'Ω' : 'A')}`, `Output ${V(v.vo)}`, `Zener ${mA(v.iz)}`, `Load ${mA(v.il)}`]; });
  box.replaceChildren(p.root, q.root); move(4);
  const out = !z.on ? s.load ? 'V<sub>I</sub> R<sub>L</sub> / (R + R<sub>L</sub>), Zener off' : 'V<sub>I</sub>, Zener off' : s.rz ? 'V<sub>Z0</sub> + r<sub>Z</sub> I<sub>Z</sub>' : 'V<sub>Z</sub>';
  return {
    move, legend: [['k-b', 'Output'], ['k-dash', 'Without the Zener'], ['k-a', 'Zener current'], ['k-ink', 'Load current'], ['k-shade', 'Regulates']], circuit: zenerCircuit(s),
    say: z.zone === 'ok' ? `The Zener holds the output at ${V(z.vo)} and carries ${mA(z.iz)}. With this supply the load may be ${isFinite(lim.rlMax) ? `from ${ohm(lim.rlMin)} to ${ohm(lim.rlMax)}` : `anything above ${ohm(lim.rlMin)}`}.`
      : z.zone === 'high' ? `The Zener carries ${mA(z.iz)}, more than its limit of ${mA(s.izm)}, so it overheats. A larger R, a lower supply or a heavier load takes current away from it.`
      : `The Zener gets ${z.on ? `only ${mA(z.iz)}, less than it needs` : 'no current'}, so the output is not held and stands at ${V(z.vo)}. ${isFinite(lim.rlMin) && s.load ? `The load must be at least ${ohm(lim.rlMin)}, or the supply at least ${V(lim.viMin, 1)}.` : `The supply must be at least ${V(lim.viMin, 1)}.`}`,
    rows: [...(s.rz ? [['V<sub>Z0</sub>', 'V<sub>Z</sub> − r<sub>Z</sub> I<sub>ZT</sub>', V(z.vz0)]] : []), ['V<sub>O</sub>', out, V(z.vo)], ['I<sub>R</sub>', '(V<sub>I</sub> − V<sub>O</sub>) / R', mA(z.ir)], ['I<sub>L</sub>', 'V<sub>O</sub> / R<sub>L</sub>', s.load ? mA(z.il) : '0 A'], ['I<sub>Z</sub>', 'I<sub>R</sub> − I<sub>L</sub>', mA(z.iz)], ['P<sub>Z</sub>', 'V<sub>O</sub> I<sub>Z</sub>', fmtSI(z.vo * z.iz, 'W')],
      ['R<sub>L(min)</sub>', 'V<sub>O</sub> / (I<sub>R</sub> − I<sub>ZK</sub>)', isFinite(lim.rlMin) ? ohm(lim.rlMin) : 'none'], ['R<sub>L(max)</sub>', 'V<sub>O</sub> / (I<sub>R</sub> − I<sub>ZM</sub>)', any(lim.rlMax)], ['V<sub>I(min)</sub>', 'V<sub>O</sub> + R (I<sub>ZK</sub> + I<sub>L</sub>)', V(lim.viMin)], ['V<sub>I(max)</sub>', 'V<sub>O</sub> + R (I<sub>ZM</sub> + I<sub>L</sub>)', V(lim.viMax)],
      ['ΔV<sub>O</sub> / ΔV<sub>I</sub>', '(r<sub>Z</sub> ‖ R<sub>L</sub>) / (R + r<sub>Z</sub> ‖ R<sub>L</sub>)', `${+(lim.line * 1e3).toPrecision(3)} mV/V`], ['ΔV<sub>O</sub> / ΔI<sub>L</sub>', '−(R ‖ r<sub>Z</sub>)', `${lim.reg ? '−' : ''}${+lim.reg.toPrecision(3)} mV/mA`]],
    hint: 'The formulas for the limits use V<sub>O</sub> at that limit, V<sub>Z0</sub> + r<sub>Z</sub> I<sub>ZK</sub> or V<sub>Z0</sub> + r<sub>Z</sub> I<sub>ZM</sub>. Schematic uses a Zener set at 10 mA with its own small resistance, so its reading differs a little.',
  };
}

export function mount(host) {
  const draws = { clipper: drawClipper, clamper: drawClamper, rectifier: drawRectifier, zener: drawZener }, diagram = el('div', { class: 'th-diagram' }), table = el('div'), warn = el('p', { class: 'hint' }), hint = el('p', { class: 'hint' }), fields = el('div');
  let kind = 'clipper', now = { move() {} };
  const ui = layout(host, {
    top: seg([['clipper', 'Clipper'], ['clamper', 'Clamper'], ['rectifier', 'Rectifier'], ['zener', 'Zener']], kind, (v) => { kind = v; controls(); draw(); }, 'Circuit'),
    controls: [fields],
    more: [el('div', {}, diagram, openSchematic(() => now.circuit)), el('div', {}, table, warn, hint)],
  });
  const btn = player(ui.box, (t) => now.move(t)), set = (s, k, f = (v) => v) => (v) => { s[k] = f(v); draw(); }, again = (s, k) => (v) => { s[k] = v; controls(); draw(); };
  const volts = (label, s, k, lo, hi) => slider(label, s[k], lo, hi, 0.5, (v) => V(v, 1).replace('-', '−'), set(s, k));
  function controls() {
    fields.replaceChildren(...{
      clipper: () => [volts('Input peak Vm', cl, 'vm', 2, 20), check('D1 cuts the top', cl.top, again(cl, 'top')), ...(cl.top ? [volts('Battery V1', cl, 'vTop', 0, 15)] : []), check('D2 cuts the bottom', cl.bottom, again(cl, 'bottom')), ...(cl.bottom ? [volts('Battery V2', cl, 'vBottom', 0, 15)] : []), slider('R', cl.r, 100, 1e5, 1, ohm, set(cl, 'r'), true)],
      clamper: () => [el('div', { class: 'th-pick' }, seg([[true, 'Shift up'], [false, 'Shift down']], cm.up, set(cm, 'up'), 'Direction')), el('div', { class: 'th-pick' }, seg([['sine', 'Sine'], ['square', 'Square']], cm.wave, set(cm, 'wave'), 'Input wave')), volts('Input peak Vm', cm, 'vm', 2, 20), volts('Battery VB', cm, 'bias', -10, 10), slider('RC in periods', cm.rc, 0.2, 1000, 0.1, (v) => +v.toPrecision(3) + ' T', set(cm, 'rc'), true)],
      rectifier: () => [el('div', { class: 'th-pick' }, seg([[false, 'Half wave'], [true, 'Bridge']], re.full, set(re, 'full'), 'Rectifier')), check('Smoothing capacitor', re.cap, again(re, 'cap')), ...(re.cap ? [slider('C', re.c, 1e-6, 5e-3, 1, (v) => fmtSI(v, 'F'), set(re, 'c'), true)] : []), slider('Load R', re.r, 50, 1e4, 1, ohm, set(re, 'r'), true), volts('Input peak Vm', re, 'vm', 3, 40), slider('Frequency', re.f, 50, 400, 10, (v) => v + ' Hz', set(re, 'f'))],
      zener: () => [el('div', { class: 'th-pick' }, el('p', { class: 'th-lab' }, 'Draw against'), seg([['rl', 'Load R'], ['il', 'Load current'], ['vi', 'Supply']], zn.by, set(zn, 'by'), 'Draw against')), slider('Supply VI', zn.vi, 0, 60, 0.5, (v) => V(v, 1), set(zn, 'vi')), slider('R', zn.r, 50, 5000, 1, ohm, set(zn, 'r'), true), check('Load connected', zn.load, again(zn, 'load')), ...(zn.load ? [slider('RL', zn.rl, 50, 1e5, 1, ohm, set(zn, 'rl'), true)] : []),
        slider('VZ', zn.vz, 2, 30, 0.1, (v) => V(v, 1), set(zn, 'vz')), slider('VZ is given at IZT', zn.izt * 1e3, 1, 50, 1, (v) => v + ' mA', set(zn, 'izt', (v) => v / 1e3)), slider('rZ', zn.rz, 0, 30, 1, (v) => v + ' Ω', set(zn, 'rz')), slider('IZK, least Zener current', zn.izk * 1e3, 0, 10, 0.1, (v) => v + ' mA', set(zn, 'izk', (v) => v / 1e3)), slider('IZM, most Zener current', zn.izm * 1e3, 5, 200, 1, (v) => v + ' mA', set(zn, 'izm', (v) => v / 1e3))],
    }[kind]());
  }
  function draw() {
    if (!ui.box.clientWidth) return;
    now = draws[kind](ui.box);
    ui.head.replaceChildren(legend(now.legend), btn); ui.say.textContent = now.say; warn.innerHTML = now.warn || ''; hint.innerHTML = now.hint || 'Worked as on paper: a conducting diode drops exactly 0.7 V. Schematic runs the same circuit with a real 1N4007, whose drop changes a little with the current.'; table.replaceChildren(worked(now.rows)); diagram.replaceChildren(renderSchematic(now.circuit.els));
  }
  controls(); autosize(ui.box, draw);
}
