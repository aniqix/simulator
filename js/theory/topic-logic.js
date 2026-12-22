// TTL and CMOS: the transistors inside a gate, and how many gates one output can drive.
import { el, svg, fmtSI, slider } from '../shared/site.js';
import { body } from '../analog/schematic.js';
import { seg, legend, worked, sheet, layout, autosize, plot, player, V } from './kit.js';
import { ttlNand, cmos, FAMILIES, interfacing } from './logic.js';

const s = { a: 1, b: 1, loads: 1, gate: 'NAND', driver: '74LS', load: '74LS', n: 10 };

/** A drawing 500 wide with a few helpers. Wires and resistors look as in Schematic. */
function board(H, label) {
  const root = svg('svg', { viewBox: `0 0 500 ${H}`, class: 'schem th-ckt', role: 'img', 'aria-label': label }), under = svg('g'), top = svg('g'); root.append(under, top);
  const add = (tag, a, into = top) => { const n = svg(tag, a); into.append(n); return n; }, text = (x, y, str, cls = 'th-t', anchor = 'start') => { add('text', { x, y, class: cls, 'text-anchor': anchor }).textContent = str; };
  return {
    root, add, text, wire: (...p) => add('path', { d: 'M' + p.map(q => q.join(',')).join(' L'), class: 'sc-w' }), dot: (x, y) => add('circle', { cx: x, cy: y, r: 3, class: 'sc-dot' }),
    part(type, x, y1, y2) { const g = body(type, y2 - y1, {}); g.setAttribute('transform', `translate(${x},${y1}) rotate(90)`); top.append(g); },
    flow: (...p) => add('path', { d: 'M' + p.map(q => q.join(',')).join(' L'), class: 'th-flow' }, under),
    ground: (x, y) => add('path', { d: `M${x - 12},${y} h24 M${x - 7},${y + 5} h14 M${x - 3},${y + 10} h6`, class: 'sc-s' }),
    /** base at (x, y), collector at (x + 24, y - 22), emitter at (x + 24, y + 22) */
    npn(x, y, name, on) { add('circle', { cx: x + 10, cy: y, r: 27, class: 'th-node' + (on ? ' now' : '') }, under); add('path', { d: `M${x},${y - 16} V${y + 16}`, class: 'sc-s thick' }); add('path', { d: `M${x},${y - 7} L${x + 24},${y - 22} M${x},${y + 7} L${x + 24},${y + 22} m-10,-1 l9,0.5 l-4,-8`, class: 'sc-s' }); text(x + 42, y + 5, name, 'th-t strong'); },
  };
}

function drawTtl(box) {
  const r = ttlNand(s.a, s.b, s.loads), { v, on, high } = r, g = board(368, 'Circuit inside a TTL NAND gate'), y2 = 156;
  g.wire([110, 24], [360, 24]); g.text(110, 16, '+5 V', 'th-t strong'); for (const x of [110, 220, 360]) g.dot(x, 24);
  g.part('R', 110, 24, 104); g.text(98, 68, '4 kΩ', 'th-t', 'end'); g.part('R', 220, 24, 110); g.text(208, 68, '1.6 kΩ', 'th-t', 'end'); g.part('R', 360, 24, 88); g.text(374, 60, '130 Ω');
  // Q1 lies on its side: base on top, two emitters to the left, collector to the right
  g.add('circle', { cx: 110, cy: 138, r: 32, class: 'th-node now' }, g.root.firstChild); g.wire([110, 104], [110, 128]); g.add('path', { d: 'M84,128 H136', class: 'sc-s thick' });
  g.add('path', { d: `M92,128 L74,${y2} m-1,-10 l1,10 l8,-5 M108,128 L90,${y2} m-1,-10 l1,10 l8,-5 M128,128 L146,${y2}`, class: 'sc-s' }); g.text(140, 122, 'Q1', 'th-t strong');
  g.wire([74, y2], [28, y2]); g.wire([90, y2], [90, 204], [28, 204]); g.text(4, y2 - 8, `A = ${s.a}`, 'th-t strong'); g.text(4, 196, `B = ${s.b}`, 'th-t strong'); g.wire([146, y2], [196, y2]);
  g.npn(196, y2, 'Q2', on.Q2); g.wire([220, 134], [220, 110], [336, 110]); g.dot(220, 110); g.npn(336, 110, 'Q3', on.Q3); g.wire([360, 132], [360, 146]); g.part('D', 360, 146, 184); g.text(374, 170, 'D1'); g.wire([360, 184], [360, 240]);
  g.wire([360, 212], [440, 212]); g.dot(360, 212); g.wire([220, 178], [220, 262], [336, 262]); g.dot(220, 262); g.npn(336, 262, 'Q4', on.Q4); g.part('R', 220, 262, 334); g.text(208, 302, '1 kΩ', 'th-t', 'end'); g.wire([220, 334], [360, 334], [360, 284]); g.dot(360, 334); g.ground(290, 334);
  const volt = (x, y, n, anchor) => g.text(x, y, V(v[n], 1), 'th-v', anchor); volt(116, 100, 'B1'); volt(181, 184, 'C1', 'end'); volt(228, 104, 'C2'); volt(228, 256, 'E2'); volt(440, 204, 'X', 'end'); g.text(446, 217, `X = ${+high}`, 'th-t strong');
  if (high) {
    const [ey, ex] = s.a ? [204, 90] : [y2, 74]; g.flow([110, 24], [110, 128], ...(s.a ? [[90, y2], [ex, ey]] : [[74, y2]]), [28, ey]); if (!s.a && !s.b) g.flow([110, 128], [90, y2], [90, 204], [28, 204]);
    g.flow([360, 24], [360, 212], [440, 212]);
  } else { g.flow([110, 24], [110, 128], [146, y2], [196, y2], [220, 178], [220, 262], [336, 262], [360, 284], [360, 334]); g.flow([220, 24], [220, 134], [196, y2]); g.flow([440, 212], [360, 212], [360, 334]); }
  box.replaceChildren(g.root);
  const cases = [[0, 0], [0, 1], [1, 0], [1, 1]];
  return {
    root: g.root, say: high ? `A LOW input pulls current out of Q1, so Q2 gets none and Q4 is off. Q3 pulls the output up to ${V(v.X, 1)} and sources current to the gates it drives.` : `With both inputs HIGH the current of Q1 goes to Q2, which turns Q4 on. The output is held near 0 V and sinks the current of the gates it drives. Q3 stays off, because its base is only ${V(v.C2, 1)}.`,
    legend: [['k-flow', 'Current'], ['k-on', 'Conducting']], title: 'All four cases', table: sheet(['A', 'B', 'Q2', 'Q3', 'Q4', 'X'], cases.map(([a, b]) => { const q = ttlNand(a, b, s.loads); return [a, b, ...['Q2', 'Q3', 'Q4'].map(n => (q.on[n] ? 'on' : 'off')), +q.high]; })), row: 2 * s.a + s.b,
    rows: [['Base of Q1', high ? 'low input + one junction' : 'three junctions above ground', V(v.B1)], ['Collector of Q2', high ? 'no current in 1.6 kΩ' : 'V<sub>BE4</sub> + V<sub>CE(sat)</sub>', V(v.C2)], ['Output', high ? '5 V − V<sub>BE3</sub> − V<sub>D1</sub>' : 'V<sub>CE(sat)</sub> of Q4', V(v.X)], [high ? 'Current out of the LOW input' : 'Current into Q4 from the loads', high ? '(5 V − V<sub>B1</sub>) / 4 kΩ' : 'loads × 1.6 mA', fmtSI(high ? r.input : r.load, 'A')]],
    hint: 'The voltages come from the same transistor model as Schematic. Q3 on top of Q4 is the totem-pole output: one of the two always drives the line hard, so the output changes fast both ways.',
  };
}

function drawCmos(box) {
  const one = s.gate === 'NOT', { x, p, n } = cmos(s.gate, s.a, s.b), g = board(376, `CMOS ${s.gate} gate as switches`), val = [s.a, s.b], names = ['A', 'B'];
  const mos = (cx, cy, isP, i, on) => { // drain and source at cy ± 34
    g.add('path', { d: `M${cx},${cy - 34} V${cy - 11} H${cx - 9} M${cx},${cy + 34} V${cy + 11} H${cx - 9} M${cx - 16},${cy - 13} V${cy + 13} M${cx - (isP ? 24 : 16)},${cy} H${cx - 40}`, class: 'sc-s' + (on ? '' : ' faint') });
    g.add('path', { d: `M${cx - 9},${cy - 17} V${cy + 17}`, class: 'sc-s thick' + (on ? ' on' : ' faint') }); if (isP) g.add('circle', { cx: cx - 20, cy, r: 4, class: 'th-bubble' });
    g.text(cx - 44, cy + 5, `${names[i]} = ${val[i]}`, 'th-t strong', 'end'); g.text(cx + 10, cy - 1, (isP ? 'P' : 'N') + (one ? '' : i + 1), 'th-t strong'); g.text(cx + 10, cy + 15, on ? 'on' : 'off');
  };
  const L = 170, M = 270, R = 370, out = one ? 184 : s.gate === 'NAND' ? 140 : 224, end = 460;
  if (one) { mos(M, 90, true, 0, p[0]); mos(M, 278, false, 0, n[0]); g.wire([M, 28], [M, 56]); g.wire([M, 124], [M, 244]); g.wire([M, 312], [M, 344]); if (x) g.flow([M, 28], [M, out], [end - 20, out]); else g.flow([end - 20, out], [M, out], [M, 344]); }
  else if (s.gate === 'NAND') {
    mos(L, 78, true, 0, p[0]); mos(R, 78, true, 1, p[1]); mos(M, 196, false, 0, n[0]); mos(M, 276, false, 1, n[1]);
    g.wire([L, 28], [R, 28]); g.wire([L, 28], [L, 44]); g.wire([R, 28], [R, 44]); g.wire([L, 112], [L, out], [R, out], [R, 112]); g.wire([M, out], [M, 162]); g.wire([M, 230], [M, 242]); g.wire([M, 310], [M, 344]); g.dot(M, out); g.dot(R, out);
    p.forEach((on, i) => { if (on) g.flow([i ? R : L, 28], [i ? R : L, out], [end - 20, out]); }); if (!x) g.flow([end - 20, out], [M, out], [M, 344]);
  } else {
    mos(M, 74, true, 0, p[0]); mos(M, 156, true, 1, p[1]); mos(L, 288, false, 0, n[0]); mos(R, 288, false, 1, n[1]);
    g.wire([M, 28], [M, 40]); g.wire([M, 108], [M, 122]); g.wire([M, 190], [M, out]); g.wire([L, 254], [L, out], [R, out], [R, 254]); g.wire([L, 322], [L, 344], [R, 344], [R, 322]); g.dot(M, out); g.dot(R, out); g.dot(M, 344);
    n.forEach((on, i) => { if (on) g.flow([end - 20, out], [i ? R : L, out], [i ? R : L, 344]); }); if (x) g.flow([M, 28], [M, out], [end - 20, out]);
  }
  g.text(M, 18, 'VDD', 'th-t strong', 'middle'); g.wire([one || s.gate === 'NAND' ? (one ? M : R) : R, out], [end - 20, out]); g.text(end - 14, out + 5, `X = ${x}`, 'th-t strong'); g.ground(M, 344); box.replaceChildren(g.root);
  const cases = one ? [[0], [1]] : [[0, 0], [0, 1], [1, 0], [1, 1]], o = (v) => (v ? 'on' : 'off');
  return {
    root: g.root, say: `${x ? 'A path of P transistors joins the output to VDD' : 'A path of N transistors joins the output to ground'}, so X is ${x}. The other path is open, so no current runs from VDD to ground.`,
    legend: [['k-flow', 'Path that is closed'], ['k-on', 'Transistor that is on']], title: 'All cases', table: sheet([...(one ? ['A', 'P', 'N'] : ['A', 'B', 'P1', 'P2', 'N1', 'N2']), 'X'], cases.map(([a, b = 0]) => { const q = cmos(s.gate, a, b); return [a, ...(one ? [] : [b]), ...q.p.map(o), ...q.n.map(o), q.x]; })), row: one ? s.a : 2 * s.a + s.b,
    rows: [['P transistor', 'on when its gate is 0', 'pulls up'], ['N transistor', 'on when its gate is 1', 'pulls down'], ...(one ? [] : [['P pair', s.gate === 'NAND' ? 'one is enough' : 'both are needed', s.gate === 'NAND' ? 'parallel' : 'series'], ['N pair', s.gate === 'NAND' ? 'both are needed' : 'one is enough', s.gate === 'NAND' ? 'series' : 'parallel']]), ['Transistors', '2 for each input', one ? '2' : '4']],
    hint: 'A CMOS gate takes supply current only while it switches, when it charges the wires and inputs it drives. That is why its power grows with the clock frequency.',
  };
}

function drawLevels(box) {
  const W = box.clientWidth, small = W < 520, { d, l, nmh, nml, high, low, fanout } = interfacing(s.driver, s.load), p = plot(W, small ? 272 : 328, { x: [0, 10], y: [0, 5], m: { t: 28, l: 40, b: 32 }, xTicks: [], yLabel: 'Voltage (V)', label: 'Output levels of the driver next to the input levels of the load' });
  const bar = (x, from, to, cls, str) => { p.add('rect', { x: p.X(x), y: p.Y(to), width: p.X(3) - p.X(0), height: Math.max(2, p.Y(from) - p.Y(to)), class: cls }, p.g); if (p.Y(from) - p.Y(to) > 20) p.text(p.X(x + 1.5), (p.Y(from) + p.Y(to)) / 2 + 4, str, 'th-l th-name', 'middle'); };
  bar(0.4, d.voh, 5, 'th-high', 'HIGH'); bar(0.4, 0, d.vol, 'th-low', 'LOW'); bar(6.6, l.vih, 5, 'th-high', 'HIGH'); bar(6.6, 0, l.vil, 'th-low', 'LOW');
  p.text(p.X(1.9), p.H - 12, small ? `${s.driver} output` : `${s.driver} output, worst case`, 'th-t strong', 'middle'); p.text(p.X(8.1), p.H - 12, small ? `${s.load} input` : `${s.load} input needs`, 'th-t strong', 'middle');
  for (const [a, b, m, n] of [[d.voh, l.vih, nmh, 'VNH'], [l.vil, d.vol, nml, 'VNL']]) {
    p.add('path', { d: `M${p.X(3.4)},${p.Y(n === 'VNH' ? a : b)} H${p.X(5)} M${p.X(6.6)},${p.Y(n === 'VNH' ? b : a)} H${p.X(5)}`, class: 'th-drop' }); p.add('line', { x1: p.X(5), x2: p.X(5), y1: p.Y(a), y2: p.Y(b), class: m < 0 ? 'th-bad' : 'th-b' });
    p.text(p.X(5) + (small ? 0 : 8), (p.Y(a) + p.Y(b)) / 2 + (small ? (n === 'VNH' ? -Math.abs(p.Y(a) - p.Y(b)) / 2 - 6 : Math.abs(p.Y(a) - p.Y(b)) / 2 + 14) : 4), `${n} ${V(m, 1).replace('-', '−')}`, 'th-t' + (m < 0 ? ' bad' : ' strong'), small ? 'middle' : 'start');
  }
  const use = [['Output HIGH, sources', s.n * l.iih, d.ioh], ['Output LOW, sinks', s.n * l.iil, d.iol]], cap = Math.max(1.25, ...use.map(u => Math.min(2, u[1] / u[2] * 1.05))), q = plot(W, 148, { x: [0, cap * 100], y: [0, 2], m: { t: 24, l: 8, b: 36, r: 16 }, yTicks: [], xLabel: 'Share of what the output may carry (%)', label: 'Current used compared with the limit' });
  use.forEach(([str, i, max], k) => { const y = q.m.t + 44 * k; q.add('rect', { x: q.X(0), y: y + 20, width: Math.max(2, q.X(i / max * 100) - q.X(0)), height: 14, rx: 4, class: i > max * 1.0001 ? 'th-over' : 'th-fill' }, q.g); q.text(q.X(0) + 2, y + 13, `${str} ${fmtSI(i, 'A')} of ${fmtSI(max, 'A')}`, 'th-t'); });
  q.add('line', { x1: q.X(100), x2: q.X(100), y1: q.m.t - 8, y2: q.H - q.m.b, class: 'th-limit' }); box.replaceChildren(p.root, q.root);
  const weak = nmh < 0;
  return {
    say: weak ? `A ${s.driver} output may be only ${V(d.voh, 1)} when HIGH, but a ${s.load} input needs ${V(l.vih, 1)}. The two do not work together without a pull-up resistor to 5 V or a 74HCT gate in between.` : s.n > fanout ? `${s.n} gates are too many. One ${s.driver} output can drive ${fanout} ${s.load} inputs, because of the current it ${high < low ? 'sources when HIGH' : 'sinks when LOW'}.` : `One ${s.driver} output can drive up to ${fanout} ${s.load} inputs, so ${s.n} is fine. Noise smaller than ${V(Math.min(nmh, nml), 1)} does no harm.`,
    legend: [['k-hi', 'HIGH'], ['k-lo', 'LOW'], ['k-b', 'Noise margin']], title: 'Data-sheet values at 5 V', table: sheet(['Family', 'V<sub>OH</sub>', 'V<sub>OL</sub>', 'V<sub>IH</sub>', 'V<sub>IL</sub>', 'I<sub>OH</sub>', 'I<sub>OL</sub>', 'I<sub>IH</sub>', 'I<sub>IL</sub>'], Object.entries(FAMILIES).map(([n, f]) => [n, f.voh, f.vol, f.vih, f.vil, ...[f.ioh, f.iol, f.iih, f.iil].map(i => fmtSI(i, 'A'))])), row: Object.keys(FAMILIES).indexOf(s.driver),
    rows: [['V<sub>NH</sub>', 'V<sub>OH(min)</sub> − V<sub>IH(min)</sub>', V(nmh, 1).replace('-', '−')], ['V<sub>NL</sub>', 'V<sub>IL(max)</sub> − V<sub>OL(max)</sub>', V(nml, 1)], ['Fan-out HIGH', 'I<sub>OH</sub> / I<sub>IH</sub>', String(high)], ['Fan-out LOW', 'I<sub>OL</sub> / I<sub>IL</sub>', String(low)], ['Fan-out', 'the smaller one', String(fanout)]],
    hint: s.load.startsWith('74HC') ? 'CMOS inputs take almost no steady current. In practice their capacitance sets the limit: each input makes the edges a little slower.' : 'Worst-case values, so real parts do better.',
  };
}

export function mount(host) {
  const table = el('div'), tableTitle = el('h2', { class: 'th-h' }), work = el('div'), hint = el('p', { class: 'hint' }), fields = el('div'), bits = el('div', { class: 'th-bits two', role: 'group', 'aria-label': 'Inputs' });
  let kind = 'ttl', now = {};
  const ui = layout(host, { top: seg([['ttl', 'TTL NAND'], ['cmos', 'CMOS'], ['levels', 'Levels and fan-out']], kind, (v) => { kind = v; controls(); draw(); }, 'Topic'), controls: [fields], more: [el('div', {}, tableTitle, table), el('div', {}, el('h2', { class: 'th-h' }, 'Worked values'), work, hint)] });
  const btn = player(ui.box, (t) => { for (const f of ui.box.querySelectorAll('.th-flow')) f.style.strokeDashoffset = -t * 26; }), set = (k) => (v) => { s[k] = v; draw(); }, fam = Object.keys(FAMILIES).map(f => [f, f]);
  const paint = () => [...bits.children].forEach((b, i) => { const v = i ? s.b : s.a; b.setAttribute('aria-pressed', String(!!v)); b.lastChild.textContent = v; b.hidden = kind === 'cmos' && s.gate === 'NOT' && i === 1; });
  bits.append(...['a', 'b'].map(k => el('button', { type: 'button', onclick: () => { s[k] = 1 - s[k]; draw(); } }, el('span', {}, k.toUpperCase()), el('b', {}, '0'))));
  function controls() {
    fields.replaceChildren(...{ ttl: () => [bits, slider('Gates it drives', s.loads, 1, 10, 1, String, set('loads'))], cmos: () => [el('div', { class: 'th-pick' }, seg([['NOT', 'NOT'], ['NAND', 'NAND'], ['NOR', 'NOR']], s.gate, set('gate'), 'Gate')), bits],
      levels: () => [el('div', { class: 'th-pick' }, el('p', { class: 'th-lab' }, 'Output of'), seg(fam, s.driver, set('driver'), 'Output of')), el('div', { class: 'th-pick' }, el('p', { class: 'th-lab' }, 'Drives inputs of'), seg(fam, s.load, set('load'), 'Drives inputs of')), slider('Gates it drives', s.n, 1, 40, 1, String, set('n'))] }[kind]());
  }
  function draw() {
    if (!ui.box.clientWidth) return;
    now = { ttl: drawTtl, cmos: drawCmos, levels: drawLevels }[kind](ui.box); paint();
    ui.head.replaceChildren(legend(now.legend), ...(kind === 'levels' ? [] : [btn])); ui.say.textContent = now.say; tableTitle.textContent = now.title; table.replaceChildren(now.table); now.table.querySelectorAll('tbody tr')[now.row]?.classList.add('now'); work.replaceChildren(worked(now.rows)); hint.textContent = now.hint;
  }
  controls(); autosize(ui.box, draw);
}
