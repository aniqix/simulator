// Frequency response: a Bode plot that follows the capacitors, and Miller's theorem next to the exact answer.
import { el, fmtSI, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, player, board, ohm } from './kit.js';
import { stage, analyse, outputFirst } from './response.js';

const S = {
  load: { gm: 2e-3, rd: 5000, cl: 1e-12 },
  miller: { gm: 2e-3, rd: 5000, rs: 5000, cf: 1e-13 },
  ce: { ic: 1e-3, beta: 100, rs: 500, rl: 2000, cpi: 1.5e-13, cmu: 2.5e-14, ccs: 4e-14 },
};
const cap = (c) => (c < 0.9995e-12 ? +(c * 1e15).toPrecision(3) + ' fF' : fmtSI(c, 'F')), hz = (f) => (!isFinite(f) ? 'none' : f < 1e12 ? fmtSI(f, 'Hz') : +(f / 1e12).toPrecision(3) + ' THz'), num = (v) => String(+v.toPrecision(3)).replace('-', '−'), db = (v) => 20 * Math.log10(v), dB = (v) => `${db(v).toFixed(1).replace('-', '−')} dB`;
const decade = (e) => { const [d, u] = e >= 15 ? [15, 'P'] : e >= 12 ? [12, 'T'] : e >= 9 ? [9, 'G'] : e >= 6 ? [6, 'M'] : e >= 3 ? [3, 'k'] : [0, '']; return 10 ** (e - d) + u; };

/** The stage with its capacitors, as drawn or with the bridging one split in two. */
function circuit(kind, q, r, split) {
  const g = board(312, split ? 'The stage after Miller’s theorem' : 'The stage with its capacitors'), X = 290, y = 176, o = 122, end = 272, ce = kind === 'ce', load = kind === 'load', In = 176, Out = 392, s = S[kind];
  g.text(X + 10, 24, ce ? 'VCC' : 'VDD', 'th-t strong'); g.dot(X, 28); g.part('R', X, 28, 104); g.text(X + 14, 70, `${ce ? 'RL' : 'RD'} ${ohm(q.rl)}`);
  if (ce) { g.npn(X - 24, y, '', false); g.wire([X, 104], [X, y - 22]); g.wire([X, y + 22], [X, end]); } else { g.fet(X, y, 'enh'); g.wire([X, 104], [X, y - 34]); g.wire([X, y + 34], [X, end]); }
  g.text(66, y + 5, 'vi', 'th-t strong', 'end'); if (load) g.wire([72, y], [X - 18, y]); else { g.flat('R', y, 72, 152); g.text(112, y - 16, `RS ${ohm(s.rs)}`, 'th-t', 'middle'); g.wire([152, y], [X - (ce ? 24 : 18), y]); }
  g.dot(X, o); g.wire([X, o], [440, o]); g.text(448, o + 5, 'vo', 'th-t strong'); g.ground(X, end);
  const down = (x, from, str) => { g.dot(x, from); g.part('C', x, from, end); g.ground(x, end); g.text(x + 20, (from + end) / 2 + 5, str); };
  if (split) { down(In, y, cap(r.cIn)); down(Out, o, cap(r.cOut)); } else {
    if (q.cf) { g.dot(In, y); g.dot(X, o); g.wire([In, y], [In, o]); g.flat('C', o, In, X); g.text((In + X) / 2, o - 20, `${ce ? 'Cµ' : 'CF'} ${cap(q.cf)}`, 'th-t', 'middle'); }
    if (q.cin) down(In, y, `Cπ ${cap(q.cin)}`); if (q.cout) down(Out, o, `${ce ? 'CCS' : 'CL'} ${cap(q.cout)}`);
  }
  return g.root;
}

function rows(kind, q, r) {
  const gain = (v) => `−${num(v)}, ${dB(v)}`;
  if (kind === 'load') return [['Low-frequency gain', '−g<sub>m</sub> R<sub>D</sub>', gain(r.a0)], ['Pole', '1 / (2π R<sub>D</sub> C<sub>L</sub>)', hz(r.p1)], ['Gain at the pole', '3 dB below', dB(r.a0 / Math.SQRT2)], ...(r.unity ? [['Gain of 1 at', 'about g<sub>m</sub> / (2π C<sub>L</sub>)', hz(r.unity)]] : [])];
  const first = outputFirst(q), when = first.above ? `R<sub>L</sub> above ${ohm(first.above)}` : first.below ? `R<sub>L</sub> below ${ohm(first.below)}` : 'for any R<sub>L</sub>', f = kind === 'ce' ? 'C<sub>µ</sub>' : 'C<sub>F</sub>', plus = kind === 'ce' ? ['C<sub>π</sub> + ', 'C<sub>CS</sub> + '] : ['', ''], rin = kind === 'ce' ? '(R<sub>S</sub> ‖ r<sub>π</sub>)' : 'R<sub>S</sub>', rl = kind === 'ce' ? 'R<sub>L</sub>' : 'R<sub>D</sub>';
  return [...(kind === 'ce' ? [['g<sub>m</sub>', 'I<sub>C</sub> / 26 mV', `${num(q.gm * 1e3)} mS`], ['r<sub>π</sub>', 'β / g<sub>m</sub>', ohm(q.rpi)]] : []), ['A', `g<sub>m</sub> ${rl}`, num(r.a)], ...(kind === 'ce' ? [['Low-frequency gain', '−A r<sub>π</sub> / (R<sub>S</sub> + r<sub>π</sub>)', gain(r.a0)]] : []),
    ['C<sub>in</sub>', `${plus[0]}${f} (1 + A)`, cap(r.cIn)], ['C<sub>out</sub>', `${plus[1]}${f} (1 + 1/A)`, cap(r.cOut)], ['Input pole', `1 / (2π ${rin} C<sub>in</sub>)`, hz(r.pin)], ['Output pole', `1 / (2π ${rl} C<sub>out</sub>)`, hz(r.pout)],
    ...(kind === 'ce' ? [['Exact poles', 'both nodes solved together', `${hz(r.p1)}, ${hz(r.p2)}`], ['Output pole first', when, first === 'never' ? 'not possible' : first === 'always' ? 'always' : r.pout < r.pin ? 'yes' : 'no']] : [['Exact pole', '1 / (2π C<sub>F</sub> (R<sub>S</sub> (1 + A) + R<sub>D</sub>))', hz(r.p1)]]), ['Zero', `g<sub>m</sub> / (2π ${f})`, hz(r.zero)], ['−3 dB', 'from the exact curve', r.f3 ? hz(r.f3) : 'none']];
}

const RULES = 'Bode’s rules: start at the low-frequency gain. At each pole the slope drops by 20 dB per decade, at each zero it rises by 20 dB per decade. ';
export function mount(host) {
  let kind = 'load', split = false, move = () => {};
  const fields = el('div'), diagram = el('div', { class: 'th-diagram' }), pick = el('div', { class: 'th-pick' }, seg([[false, 'As drawn'], [true, 'After Miller']], split, (v) => { split = v; draw(); }, 'Circuit')), table = el('div'), hint = el('p', { class: 'hint' });
  const ui = layout(host, { top: seg([['load', 'Load capacitor'], ['miller', 'Miller effect'], ['ce', 'CE stage']], kind, (v) => { kind = v; controls(); draw(); }, 'Circuit'), controls: [fields], more: [el('div', {}, pick, diagram), el('div', {}, table, hint)] });
  function controls() {
    const s = S[kind], one = (label, k, lo, hi, fmt) => slider(label, s[k], lo, hi, 1, fmt, (v) => { s[k] = v; draw(); }, true), gm = (v) => `${num(v * 1e3)} mS`;
    fields.replaceChildren(...{ load: () => [one('gm', 'gm', 1e-4, 0.05, gm), one('RD', 'rd', 100, 1e5, ohm), one('CL', 'cl', 1e-14, 1e-7, cap)], miller: () => [one('gm', 'gm', 1e-4, 0.05, gm), one('RD', 'rd', 100, 1e5, ohm), one('RS', 'rs', 10, 1e5, ohm), one('CF', 'cf', 1e-15, 1e-9, cap)],
      ce: () => [one('IC', 'ic', 5e-5, 0.01, (v) => fmtSI(v, 'A')), one('RL', 'rl', 50, 2e4, ohm), one('RS', 'rs', 10, 1e4, ohm), slider('β', s.beta, 50, 300, 5, String, (v) => { s.beta = v; draw(); }), one('Cπ', 'cpi', 1e-15, 1e-10, cap), one('Cµ', 'cmu', 1e-15, 1e-11, cap), one('CCS', 'ccs', 1e-15, 1e-11, cap)] }[kind]()); pick.hidden = kind === 'load';
  }
  const btn = player(ui.box, (t) => move(t));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const q = stage(kind, S[kind]), r = analyse(q), small = W < 520, one = kind === 'load', ps = [r.pin, r.pout].filter(isFinite).sort((a, b) => a - b), m = { t: 28, l: 48 };
    const x0 = Math.floor(Math.log10(Math.min(r.p1, ps[0])) - 1.5), x1 = Math.min(x0 + 9, Math.max(x0 + 5, Math.ceil(Math.log10(Math.max(r.unity || 0, ps.at(-1)) * 4)))), xTicks = Array.from({ length: x1 - x0 + 1 }, (_, k) => x0 + k).filter((_, k) => !(small && x1 - x0 > 5 && k % 2));
    const all = Array.from({ length: 241 }, (_, k) => x0 + (x1 - x0) * k / 240), hi = Math.max(20, Math.ceil((db(r.a0) + 4) / 20) * 20), lo = Math.max(hi - 120, Math.min(-20, Math.floor(db(Math.min(r.mag(10 ** x1), r.straight(10 ** x1))) / 20) * 20)), low = -90 * Math.max(1, Math.ceil(-r.phase(10 ** x1) / 90 - 0.02));
    const p = plot(W, small ? 216 : 288, { x: [x0, x1], y: [lo, hi], m: { ...m, b: 24 }, xTicks, xFmt: decade, yTicks: Array.from({ length: (hi - lo) / 20 + 1 }, (_, k) => lo + 20 * k).filter((_, k, all) => all.length < 6 || !((hi - lo - 20 * k) % 40)), yLabel: 'Gain (dB)', label: `Bode plot. The gain is ${dB(r.a0)} at low frequency and 3 dB less at ${r.f3 ? hz(r.f3) : 'no frequency'}.` });
    const ph = plot(W, small ? 128 : 144, { x: [x0, x1], y: [low, 0], m, xTicks, xFmt: decade, yTicks: Array.from({ length: low / -45 + 1 }, (_, k) => -45 * k).filter((_, k) => low === -90 || k % 2 === 0), xLabel: 'Frequency (Hz)', yLabel: 'Phase lag added to the inversion (°)', label: 'Phase against frequency' });
    // poles, then the straight lines and the true curve
    ps.forEach((f, k) => { const x = p.X(Math.log10(f)), near = k && x - p.X(Math.log10(ps[0])) < 84; for (const v of [p, ph]) v.add('line', { x1: x, x2: x, y1: v.m.t, y2: v.H - v.m.b, class: 'th-drop' }); p.text(x - 6, p.H - p.m.b - (near ? 24 : 8), one ? 'pole' : f === r.pin ? 'input pole' : 'output pole', 'th-t', 'end'); });
    const lx = [x0, ...ps.map(Math.log10), x1], ly = lx.map(x => db(r.straight(10 ** x))); p.line(lx.map((x, k) => [x, ly[k]]), 'th-ink dash'); p.line(all.map(x => [x, db(r.mag(10 ** x))]), 'th-b'); ph.line(all.map(x => [x, r.phase(10 ** x)]), 'th-b');
    // slope labels: between two poles above the line, after the last pole on the side the true curve leaves free
    for (let k = 1; k < lx.length - 1; k++) {
      const run = (ly[k] - Math.max(lo, ly[k + 1])) / (20 * k), mid = p.X(lx[k] + run / 2), y = p.Y(ly[k] - 10 * k * run), from = p.X(lx[k]), word = `−${20 * k} dB/decade`; if (ly[k] <= lo) continue;
      if (one) { if (mid - from > 28 && mid + 104 < W) p.text(mid + 10, y - 4, word); } else if (k === 1) { if (p.X(lx[2]) - from > 104 && p.Y(ly[1]) > p.m.t + 20) p.text(from + 8, p.Y(ly[1]) - 8, word); } else if (mid - from > 112) p.text(mid - 14, y + 12, word, 'th-t', 'end');
    }
    if (r.f3 && r.f3 <= 10 ** x1) { const x = p.X(Math.log10(r.f3)), y = p.Y(db(r.a0 / Math.SQRT2)); p.add('circle', { cx: x, cy: y, r: 6, class: 'th-dot q' }); p.text(x - 10, y + 20, x - 150 > p.m.l ? `−3 dB, ${hz(r.f3)}` : '−3 dB', 'th-t strong', 'end'); }
    // the signal itself at a frequency that sweeps along
    const w = plot(W, small ? 88 : 104, { x: [0, 2], y: [-1.15, 1.15], m: { ...m, b: 8 }, xTicks: [], yTicks: [0], yFmt: () => '', yLabel: 'Two periods of the signal', label: 'Input and output at the marked frequency' }), wi = w.line([[0, 0]], 'th-a'), wo = w.line([[0, 0]], 'th-b'), d1 = p.add('circle', { r: 4, class: 'th-dot b' }), d2 = ph.add('circle', { r: 4, class: 'th-dot b' }), now = p.text(W - p.m.r, 18, '', 'th-t strong', 'end');
    const path = (f) => Array.from({ length: 81 }, (_, k) => (k ? 'L' : 'M') + w.X(k / 40).toFixed(1) + ',' + w.Y(f(k / 40 * 2 * Math.PI)).toFixed(1)).join(' '); wi.setAttribute('d', path(Math.sin));
    move = (t) => { const x = x0 + (x1 - x0) * (1 - Math.cos(t / 4)) / 2, f = 10 ** x, a = r.mag(f), lag = r.phase(f); d1.setAttribute('cx', p.X(x)); d1.setAttribute('cy', p.Y(Math.max(lo, db(a)))); d2.setAttribute('cx', ph.X(x)); d2.setAttribute('cy', ph.Y(lag)); wo.setAttribute('d', path(u => -a / r.a0 * Math.sin(u + lag * Math.PI / 180))); now.textContent = `${hz(f)}, ${dB(a)}`; }; move(4.6);
    for (const v of [p, ph]) v.hover((x) => { const f = 10 ** x; return [hz(f), `Gain ${dB(r.mag(f))}`, `Straight lines ${dB(r.straight(f))}`, `Phase lag ${(-r.phase(f)).toFixed(0)}°`]; });
    ui.box.replaceChildren(...[p, ph, w].map(v => el('div', { class: 'th-pane' }, v.root)));

    const inFirst = r.pin <= r.pout, off = Math.abs(ps[0] / r.f3 - 1) * 100;
    ui.head.replaceChildren(legend([['k-b', one ? 'True curve and output' : 'Exact curve and output'], ['k-inkdash', one ? 'Straight lines (Bode)' : 'Straight lines from Miller’s poles'], ['k-a', 'Input']]), btn);
    ui.say.textContent = one ? `The gain stays at ${dB(r.a0)} up to the pole at ${hz(r.p1)}. Above it CL takes the signal current, and the gain falls by 20 dB per decade${r.unity ? `, down to 1 at ${hz(r.unity)}` : ''}.`
      : !r.f3 ? `The gain never falls by 3 dB here, because at high frequency ${kind === 'ce' ? 'Cµ' : 'CF'} passes the input straight to the output. A gain of only ${num(r.a)} is too small for Miller’s estimate.`
      : kind === 'miller' ? `The drain moves ${num(r.a)} times as far as the gate, the other way, so CF loads the input like ${cap(r.cIn)}. ${inFirst ? 'The input' : 'The output'} pole comes first, at ${hz(ps[0])}. The exact −3 dB point is ${hz(r.f3)}, so the estimate is ${off.toFixed(0)} % off.`
      : `The ${inFirst ? 'input' : 'output'} pole at ${hz(ps[0])} comes before the ${inFirst ? 'output' : 'input'} pole at ${hz(ps[1])}, so the ${inFirst ? 'base' : 'collector'} node limits the bandwidth. The exact −3 dB point is ${hz(r.f3)}.`;
    diagram.replaceChildren(circuit(kind, q, r, split && !one)); table.replaceChildren(worked(rows(kind, q, r)));
    hint.innerHTML = RULES + (one ? 'At a pole that stands alone the true curve is 3 dB below the corner.' : kind === 'miller' ? 'Miller’s theorem uses the low-frequency gain everywhere, so it gives two poles. One capacitor can only make one pole and here a zero, which the exact curve shows.' : 'The poles are Miller’s estimate. The straight lines leave out the zero.');
  }
  controls(); autosize(ui.box, draw);
}
