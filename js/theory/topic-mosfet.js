// FET amplifier: the Q-point on the transfer curve and on the output curves, and the signal it can carry.
import { el, fmtSI, slider } from '../shared/site.js';
import { niceTicks } from '../analog/plot.js';
import { seg, check, legend, worked, layout, autosize, plot, player, board, V, ohm } from './kit.js';
import { solve, device, drain, kindOf } from './mosfet.js';

const PRESET = {
  enh: { vdd: 20, r1: 3e6, r2: 1e6, rd: 4700, rs: 1000, vin: 0.2 },
  dep: { vdd: 20, r1: 3e6, r2: 5e5, rd: 2200, rs: 1200, vin: 0.5 },
  jfet: { vdd: 20, r1: 9e6, r2: 1e6, rd: 2200, rs: 1500, vin: 0.5 },
};
const s = { kind: 'enh', k: 2, vth: 2, idss: 8, vp: -4, bypass: true, weak: false, ...PRESET.enh };
const num = (v) => String(+v.toPrecision(3)).replace('-', '−'), mS = (g) => `${num(g * 1e3)} mS`;

function rows(a) {
  const enh = s.kind === 'enh', vt = enh ? 'V<sub>TH</sub>' : 'V<sub>P</sub>', law = enh ? 'K (V<sub>GS</sub> − V<sub>TH</sub>)²' : 'I<sub>DSS</sub> (1 − V<sub>GS</sub>/V<sub>P</sub>)²';
  const out = [['V<sub>G</sub>', 'V<sub>DD</sub> R<sub>2</sub> / (R<sub>1</sub> + R<sub>2</sub>)', V(a.vg)], ['V<sub>GS</sub>', 'V<sub>G</sub> − I<sub>D</sub> R<sub>S</sub>', V(a.vgs)], ['I<sub>D</sub>', a.region === 'triode' ? 'K (2 (V<sub>GS</sub> − ' + vt + ') V<sub>DS</sub> − V<sub>DS</sub>²)' : law, fmtSI(a.id, 'A')], ['V<sub>DS</sub>', 'V<sub>DD</sub> − I<sub>D</sub> (R<sub>D</sub> + R<sub>S</sub>)', V(a.vds)], ['Triode below', 'V<sub>GS</sub> − ' + vt, V(Math.max(0, a.ov))]];
  if (a.region === 'sat') out.push(['g<sub>m</sub>', enh ? '2 K (V<sub>GS</sub> − V<sub>TH</sub>)' : '(2 I<sub>DSS</sub> / |V<sub>P</sub>|)(1 − V<sub>GS</sub>/V<sub>P</sub>)', mS(a.gm)], ['A<sub>v</sub>', s.bypass ? '−g<sub>m</sub> R<sub>D</sub>' : '−g<sub>m</sub> R<sub>D</sub> / (1 + g<sub>m</sub> R<sub>S</sub>)', num(a.gain)], ['Small signal', `v<sub>gs</sub> far below 2 (V<sub>GS</sub> − ${vt})`, V(2 * a.ov)]);
  return out;
}

function circuit() {
  const g = board(344, `${kindOf[s.kind]} with voltage-divider bias`), F = 280, y = 176, enh = s.kind === 'enh', jf = s.kind === 'jfet';
  g.wire([170, 28], [F, 28]); g.dot(F, 28); g.text(F + 10, 24, `VDD ${V(s.vdd, 1)}`, 'th-t strong'); g.part('R', 170, 28, 148); g.wire([170, 148], [170, 204]); g.part('R', 170, 204, 316); g.dot(170, y);
  g.part('R', F, 28, 128); g.wire([F, 128], [F, 142]); g.wire([F, 210], [F, 224]); g.part('R', F, 224, 316); g.wire([170, 316], [F, 316]); g.ground(F, 316); g.wire([170, y], [F - (jf ? 9 : 18), y]);
  g.add('path', { d: `M${F},${y - 34} V${y - 13} H${F - 9} M${F},${y + 34} V${y + 13} H${F - 9}${jf ? '' : ` M${F - 18},${y - 16} V${y + 16} M${F - 9},${y} H${F} V${y + 14}`}`, class: 'sc-s' });
  g.add('path', { d: enh ? `M${F - 9},${y - 18} v10 M${F - 9},${y - 5} v10 M${F - 9},${y + 8} v10` : `M${F - 9},${y - 18} V${y + 18}`, class: 'sc-s thick' }); g.add('path', { d: jf ? `M${F - 11},${y} l-9,-5 v10 Z` : `M${F - 7},${y} l7,-4 v8 Z`, class: 'sc-s fill' });
  g.flat('C', y, 100, 170); g.wire([72, y], [100, y]); g.text(66, y + 5, 'vi', 'th-t strong', 'end'); g.dot(F, 134); g.wire([F, 134], [330, 134]); g.flat('C', 134, 330, 400); g.text(408, 139, 'vo', 'th-t strong');
  if (s.bypass) { g.dot(F, 217); g.wire([F, 217], [404, 217], [404, 224]); g.part('C', 404, 224, 316); g.wire([F, 316], [404, 316]); g.dot(F, 316); }
  for (const [x, ty, str, anchor] of [[156, 92, `R1 ${ohm(s.r1)}`, 'end'], [156, 264, `R2 ${ohm(s.r2)}`, 'end'], [F + 14, 82, `RD ${ohm(s.rd)}`, 'start'], [F + 14, 274, `RS ${ohm(s.rs)}`, 'start']]) g.text(x, ty, str, 'th-t', anchor);
  return g.root;
}

export function mount(host) {
  const fields = el('div'), diagram = el('div', { class: 'th-diagram' }), table = el('div'), hint = el('p', { class: 'hint' }), set = (k) => (v) => { s[k] = v; draw(); };
  const ui = layout(host, { top: seg(Object.entries(kindOf), s.kind, (v) => { Object.assign(s, PRESET[v], { kind: v }); controls(); draw(); }, 'Transistor'), controls: [fields], more: [diagram, el('div', {}, table, hint)] });
  const R = (label, k, lo, hi) => slider(label, s[k], lo, hi, 1, ohm, set(k), true);
  function controls() {
    fields.replaceChildren(R('R1', 'r1', 1e5, 1e7), R('R2', 'r2', 1e5, 1e7), R('RS', 'rs', 100, 1e4), check('RS bypassed by a capacitor', s.bypass, set('bypass')), R('RD', 'rd', 100, 2e4), slider('VDD', s.vdd, 5, 30, 0.5, (v) => V(v, 1), set('vdd')),
      ...(s.kind === 'enh' ? [slider('K', s.k, 0.1, 10, 0.1, (v) => `${v} mA/V²`, set('k')), slider('VTH', s.vth, 0.5, 5, 0.1, (v) => V(v, 1), set('vth'))] : [slider('IDSS', s.idss, 1, 20, 0.5, (v) => `${v} mA`, set('idss')), slider('VP', s.vp, -8, -1, 0.1, (v) => V(v, 1), set('vp')), check('Also the weakest part, half of IDSS and VP', s.weak, set('weak'))]),
      slider('Input (peak)', s.vin * 1e3, 0, 2000, 10, (v) => `${v} mV`, (v) => { s.vin = v / 1e3; draw(); }));
  }
  let move = () => {};
  ui.head.append(legend([['k-ink', 'Transistor'], ['k-a', 'Bias and DC load line'], ['k-b', 'AC load line and output']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const a = solve(s), w = s.weak && s.kind !== 'enh' ? solve(s, 0.5) : null, { d } = a, enh = s.kind === 'enh', small = W < 600, wl = small ? W : Math.round(W * 0.37), wr = small ? W : W - wl - 8;
    const top = 28, ph = small ? 168 : 288, wh = small ? 72 : 112, under = 44, mA = 1e3, imax = s.vdd / a.rdc * mA * 1.12, yTicks = niceTicks(0, imax, 5), name = enh ? 'VTH' : 'VP';
    // transfer curve with the bias line
    const right = Math.max(a.vg * 1.1, enh ? d.vt + 1 : 0.5), p = plot(wl, top + ph + 40, { x: [enh ? 0 : s.vp * 1.12, right], y: [0, imax], yTicks, xTicks: niceTicks(enh ? 0 : s.vp * 1.12, right, 4), m: { t: top, r: 8 }, xLabel: 'VGS (V)', yLabel: 'ID (mA)', label: `Transfer curve. Q is at ${V(a.vgs)} and ${fmtSI(a.id, 'A')}.` });
    const transfer = (dv, cls) => { const to = dv.jfet ? 0 : right; p.line(Array.from({ length: 81 }, (_, k) => { const v = dv.vt + (to - dv.vt) * k / 80; return [v, drain(dv, v, 1e3) * mA]; }), cls); };
    if (w) transfer(w.d, 'th-ink dash'); transfer(d, 'th-ink'); p.line([[a.vg, 0], [a.vg - imax / mA * s.rs, imax]], 'th-a'); p.text(p.X(d.vt), p.Y(0) - 8, name, 'th-t', enh ? 'end' : 'start');
    // output curves
    const o = plot(wr, top + ph + under + wh + 20, { x: [0, s.vdd * 1.04], y: [0, imax], yTicks, m: { t: top, r: 56, b: under + wh + 20 }, yLabel: small ? 'ID (mA)' : '', label: `Output curves with load lines. Q is at ${V(a.vds)} and ${fmtSI(a.id, 'A')}.` }), { X, Y } = o, xmax = s.vdd * 1.04;
    const vTop = d.jfet ? 0 : d.vt + Math.sqrt(imax / mA / d.k); let lastY = Infinity;
    for (const v of niceTicks(d.vt, vTop, 6)) { const sat = drain(d, v, 1e3) * mA; if (sat <= 0 || sat > imax * 1.001) continue; o.line(Array.from({ length: 41 }, (_, k) => { const x = (v - d.vt) * k / 40; return [x, drain(d, v, x) * mA]; }).concat([[xmax, sat]]), 'th-curve'); if (lastY - Y(sat) > 13 && Y(0) - Y(sat) > 6) { o.text(wr - o.m.r + 6, Y(sat) + 4, num(v) + ' V', 'th-n'); lastY = Y(sat); } }
    o.text(wr - o.m.r + 6, top - 10, 'VGS', 'th-l');
    const edge = Math.sqrt(imax / mA / d.k), xe = Math.min(edge, xmax); o.line(Array.from({ length: 41 }, (_, k) => { const x = xe * k / 40; return [x, d.k * x * x * mA]; }), 'th-fermi');
    if (X(edge) - X(0) > 56 && edge < xmax) o.text(X(edge) - 8, top + 14, 'triode', 'th-t', 'end'); if (X(xmax) - X(edge) > 88) o.text(X(edge) + 8, top + 14, 'saturation', 'th-t');
    o.line([[0, s.vdd / a.rdc * mA], [s.vdd, 0]], 'th-a');
    const y0 = top + ph + under, yt = (f) => y0 + f * wh; o.add('rect', { x: X(0), y: y0, width: X(xmax) - X(0), height: wh, class: 'th-panel' }); o.text(X(0) - 8, y0 + 12, 'time', 'th-l', 'end'); o.add('path', { d: `M${X(0) - 20},${y0 + 20} v${wh - 28} m-4,-6 l4,6 l4,-6`, class: 'th-arrow' });
    // Q on both, at the same height
    for (const [q, r] of [[a, 6], ...(w ? [[w, 4]] : [])]) { p.add('line', { x1: p.X(q.vgs), x2: wl - p.m.r, y1: p.Y(q.id * mA), y2: p.Y(q.id * mA), class: 'th-drop' }); o.add('line', { x1: X(0), x2: X(q.vds), y1: Y(q.id * mA), y2: Y(q.id * mA), class: 'th-drop' }); if (q === a) o.add('line', { x1: X(q.vds), x2: X(q.vds), y1: Y(q.id * mA), y2: y0 + wh, class: 'th-drop' }); p.add('circle', { cx: p.X(q.vgs), cy: p.Y(q.id * mA), r, class: 'th-dot q' }); o.add('circle', { cx: X(q.vds), cy: Y(q.id * mA), r, class: 'th-dot q' }); }
    let said = ''; move = () => {};
    if (a.region === 'sat') {
      const N = 160, pts = Array.from({ length: N + 1 }, (_, k) => a.at(s.vin * Math.sin(k / N * 4 * Math.PI))), hi = Math.max(...pts.map(q => q.vds)), lo = Math.min(...pts.map(q => q.vds)), path = (list) => list.map(([q, k], n) => (n ? 'L' : 'M') + X(q.vds).toFixed(1) + ',' + yt(k / N).toFixed(1)).join(' ');
      if (s.bypass) o.line([[0, (a.id + a.vds / a.rac) * mA], [a.vds + a.up, 0]], 'th-b'); const cur = (v) => (a.id + (a.vds - v) / a.rac) * mA; o.line([[lo, cur(lo)], [hi, cur(hi)]], 'th-b wide'); o.add('path', { d: path(pts.map((q, k) => [q, k])), class: 'th-b' });
      let run = []; for (const [k, q] of [...pts, {}].entries()) if (q.limit) run.push([q, k]); else { if (run.length > 1) o.add('path', { d: path(run), class: 'th-bad' }); run = []; }
      const hit = (l) => pts.some(q => q.limit === l), faults = [hit('gate') && 'the gate junction conducts on the peaks', hit('triode') && 'the bottoms run into the triode region', hit('off') && 'the tops are cut off'].filter(Boolean);
      said = `Saturation, so it amplifies. From Q, VDS can fall ${V(a.down)} and rise ${V(a.up)}. This input moves it ${V(a.vds - lo)} down and ${V(hi - a.vds)} up${faults.length ? ', and ' + faults.join(' and ') : ''}.`;
      const link = o.add('line', { class: 'th-drop' }), d1 = p.add('circle', { r: 4, class: 'th-dot b' }), d2 = o.add('circle', { r: 4, class: 'th-dot b' }), d3 = o.add('circle', { r: 4, class: 'th-dot b' });
      move = (t) => { const k = Math.floor((t / 5 % 1) * N), q = pts[k], x = X(q.vds), y = Y(q.id * mA); for (const [n, at] of [[link, { x1: x, x2: x, y1: y, y2: yt(k / N) }], [d1, { cx: p.X(q.vgs), cy: p.Y(q.id * mA) }], [d2, { cx: x, cy: y }], [d3, { cx: x, cy: yt(k / N) }]]) for (const c in at) n.setAttribute(c, at[c].toFixed(1)); }; move(0.6);
    } else said = { off: `Cut-off. The gate is not above ${name}, so there is no channel and no current.`, triode: `Triode region. VDS is only ${V(a.vds)}, less than VGS − ${name} = ${V(a.ov)}. The transistor acts as a small resistor, so it is a switch here and not an amplifier.`, gate: 'The gate is above the source, so the gate junction conducts. A JFET needs VGS below 0 V.' }[a.region];
    o.text((X(0) + X(xmax)) / 2, Y(0) + 33, 'VDS (V)', 'th-t', 'middle'); if (w) { p.text(p.X(w.vgs) + 8, p.Y(w.id * mA) + 18, 'Q min', 'th-t'); o.text(X(w.vds) + 10, Y(w.id * mA) - 6, 'Q min', 'th-t'); }
    p.text(p.X(a.vgs) - 10, p.Y(a.id * mA) - 8, 'Q', 'th-t strong', 'end'); o.text(X(a.vds) + 10, Y(a.id * mA) - 10, 'Q', 'th-t strong');
    p.hover((v) => [`VGS ${V(v)}`, `Transistor ${fmtSI(drain(d, v, 1e3), 'A')}`, ...(v <= a.vg ? [`Bias line ${fmtSI((a.vg - v) / s.rs, 'A')}`] : [])]); o.hover((v) => [`VDS ${V(v)}`, `DC line ${fmtSI(Math.max(0, (s.vdd - v) / a.rdc), 'A')}`]);
    const both = el('div', { class: 'th-pair' }, el('div', { class: 'th-pane' }, p.root), el('div', { class: 'th-pane' }, o.root)); ui.box.replaceChildren(both);
    ui.say.textContent = said + (w ? ` The weakest part settles at ${fmtSI(w.id, 'A')} and ${V(w.vds)}.` : ''); diagram.replaceChildren(circuit()); table.replaceChildren(worked(rows(a)));
    hint.innerHTML = (enh ? 'K stands for ½ µ<sub>n</sub> C<sub>ox</sub> W/L. ' : 'The bias line is V<sub>GS</sub> = V<sub>G</sub> − I<sub>D</sub> R<sub>S</sub>. Where it crosses the curve is Q. ') + 'The curves are flat (λ = 0). The output wave follows the square law, so its two halves differ when the input is not small.';
  }
  controls(); autosize(ui.box, draw);
}
