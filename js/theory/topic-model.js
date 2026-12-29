// The small-signal model of a CE amplifier: the circuit, the re model and the hybrid-π model give one and the same gain.
import { el, fmtSI, slider } from '../shared/site.js';
import { seg, check, legend, worked, layout, autosize, plot, player, panes, board, ohm, fix, num } from './kit.js';

/** β + 1 is taken as β, as the re model does. re is the part of the emitter resistor without a capacitor across it. */
export function small({ ie, beta, rb, rc, rl, re, bypass }) {
  const r = 0.026 / ie, ze = bypass ? 0 : re, zb = beta * (r + ze), load = rc * rl / (rc + rl), zi = rb * zb / (rb + zb), av = -load / (r + ze); return { r, rpi: beta * r, gm: 1 / r, zb, zi, zo: rc, load, av, ai: -av * zi / rl };
}
const VIEWS = { ckt: 'Circuit', re: 'rₑ model', pi: 'Hybrid-π' };

function circuit(s) {
  const g = board(272, 'Common-emitter amplifier'), Q = 280, y = 136, end = 240;
  g.wire([170, 28], [400, 28]); g.wire([170, 28], [Q, 28]); g.text(408, 33, 'VCC', 'th-t strong'); g.dot(Q, 28); g.part('R', 170, 28, y); g.text(156, 86, `RB ${ohm(s.rb)}`, 'th-t', 'end'); g.part('R', Q, 28, 100); g.text(Q + 14, 66, `RC ${ohm(s.rc)}`);
  g.npn(Q - 24, y, '', false); g.wire([Q, 100], [Q, y - 22]); g.wire([Q, y + 22], [Q, 166]); g.part('R', Q, 166, end); g.text(Q - 14, 208, `RE ${ohm(s.re)}`, 'th-t', 'end'); g.ground(Q, end);
  g.dot(170, y); g.flat('C', y, 100, 170); g.wire([72, y], [100, y]); g.wire([170, y], [Q - 24, y]); g.text(66, y + 5, 'vi', 'th-t strong', 'end');
  g.dot(Q, 108); g.wire([Q, 108], [330, 108]); g.flat('C', 108, 330, 400); g.wire([400, 108], [440, 108]); g.text(448, 113, 'vo', 'th-t strong'); g.dot(420, 108); g.wire([420, 108], [420, 160]); g.part('R', 420, 160, end); g.text(434, 204, 'RL'); g.text(434, 222, ohm(s.rl)); g.ground(420, end);
  if (s.bypass) { g.dot(Q, 162); g.wire([Q, 162], [346, 162]); g.part('C', 346, 162, end); g.ground(346, end); }
  return g;
}
function model(s, m, pi) {
  const g = board(272, pi ? 'Hybrid-π equivalent circuit' : 're equivalent circuit'), top = 72, E = 152, end = 224, open = !s.bypass;
  g.text(40, top + 5, 'vi', 'th-t strong', 'end'); g.wire([46, top], [196, top]); g.dot(100, top); g.part('R', 100, top, end); g.text(114, 152, 'RB'); g.text(114, 168, ohm(s.rb)); g.ground(100, end);
  g.wire([196, top], [196, 80]); g.part('R', 196, 80, E); g.text(210, 112, pi ? 'rπ' : 'β re'); g.text(210, 128, ohm(m.rpi)); g.text(196, top - 14, 'B', 'th-t strong', 'middle'); g.wire([196, E], [310, E]); g.dot(253, E); g.text(253, E - 10, 'E', 'th-t strong', 'middle');
  if (open) { g.part('R', 253, E, end); g.text(267, 192, `RE ${ohm(s.re)}`); } else g.wire([253, E], [253, end]); g.ground(253, end);
  g.wire([310, top], [310, 90]); g.add('circle', { cx: 310, cy: 111, r: 21, class: 'th-node now' }); g.add('path', { d: 'M310,99 v24 m-5,-7 l5,7 l5,-7', class: 'sc-w' }); g.wire([310, 132], [310, E]); g.text(338, 116, pi ? 'gm vπ' : 'β ib', 'th-t strong'); g.text(310, top - 14, 'C', 'th-t strong', 'middle');
  g.wire([310, top], [462, top]); g.dot(386, top); g.part('R', 386, 124, end); g.wire([386, top], [386, 124]); g.dot(444, top); g.part('R', 444, 124, end); g.wire([444, top], [444, 124]); g.text(374, 168, 'RC', 'th-t', 'end'); g.text(374, 184, ohm(s.rc), 'th-t', 'end'); g.text(458, 168, 'RL'); g.text(458, 184, ohm(s.rl)); g.text(468, top + 5, 'vo', 'th-t strong'); g.ground(386, end); g.ground(444, end);
  return g;
}

export function mount(host) {
  const s = { view: 'ckt', ie: 1e-3, beta: 100, rb: 470e3, rc: 4700, rl: 10e3, re: 1000, bypass: true, vi: 5 }, table = el('div'), set = (k) => (v) => { s[k] = v; draw(); }, R = (name, k, lo, hi) => slider(name, s[k], lo, hi, 1, ohm, set(k), true); let move = () => {};
  const ui = layout(host, { top: seg(Object.entries(VIEWS), s.view, set('view'), 'Drawing'), controls: [slider('IE', s.ie, 1e-4, 1e-2, 1, (v) => fmtSI(v, 'A'), set('ie'), true), slider('β', s.beta, 50, 300, 5, String, set('beta')), R('RC', 'rc', 500, 2e4), R('RL', 'rl', 500, 1e5), R('RB', 'rb', 1e5, 2e6), R('RE', 're', 50, 5000), check('RE bypassed by a capacitor', s.bypass, set('bypass')), slider('Input (peak)', s.vi, 1, 20, 1, (v) => `${v} mV`, set('vi'))],
    more: [table, el('div', {}, el('p', { class: 'hint' }, 'To get the model, every capacitor becomes a wire and the DC supply becomes ground, because neither lets a signal voltage appear across it. That is why RB and RC end up connected to ground. The transistor becomes a resistor and a current source.'), el('p', { class: 'hint' }, 'Here β + 1 is taken as β, and the transistor’s own output resistance is left out. The model holds only while the voltage between base and emitter changes by about 10 mV or less. The emitter current is set by the bias, so it is a slider here. The page Transistor bias finds it.'))] });
  ui.head.append(legend([['k-a', 'Input'], ['k-b', 'Output, on its own scale']]), player(ui.box, (t) => move(t)));

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const m = small(s), H = W < 520 ? 144 : 168, volt = (mv) => (Math.abs(mv) >= 1000 ? `${num(mv / 1000)} V` : `${num(mv)} mV`), p = plot(W, H, { x: [0, 2], y: [-1.15, 1.15], yTicks: [-1, 0, 1], yFmt: (v) => (v ? (v > 0 ? 'peak' : '−peak') : '0'), m: { l: 52 }, xLabel: 'Periods', yLabel: '', label: 'Input and output' }), ts = Array.from({ length: 161 }, (_, k) => k / 80), w = (t) => Math.sin(2 * Math.PI * t);
    p.line(ts.map(t => [t, w(t)]), 'th-a'); p.line(ts.map(t => [t, -w(t)]), 'th-b'); p.text(p.m.l, 14, `Peaks: input ${volt(s.vi)}, output ${volt(s.vi * -m.av)}`, 'th-l'); const dots = ['a', 'b'].map(c => p.add('circle', { r: 5, class: 'th-dot ' + c })); move = (t) => { const x = t / 3 % 2; dots.forEach((n, k) => { n.setAttribute('cx', p.X(x)); n.setAttribute('cy', p.Y(k ? -w(x) : w(x))); }); }; move(0.7); p.hover((t) => [`Input ${volt(s.vi * w(t))}`, `Output ${volt(s.vi * m.av * w(t))}`]);
    panes(ui.box, s.view === 'ckt' ? circuit(s) : model(s, m, s.view === 'pi'), p); const vbe = s.vi * m.r / (m.r + (s.bypass ? 0 : s.re));
    ui.say.textContent = `The gain is ${num(m.av)}: ${s.bypass ? 'the load over the emitter’s own small resistance re.' : 'the load over re + RE. Without the capacitor RE takes most of the input, so the gain is smaller but hardly depends on the transistor.'} The minus sign means that the output falls when the input rises.${vbe > 10 ? ` This input puts ${num(vbe)} mV on the junction, too much for a small-signal model, so a real output would be distorted.` : ''}`;
    const pi = s.view === 'pi', re = s.bypass ? 'r<sub>e</sub>' : '(r<sub>e</sub> + R<sub>E</sub>)'; table.replaceChildren(worked([['r<sub>e</sub>', '26 mV / I<sub>E</sub>', ohm(m.r)], ...(pi ? [['g<sub>m</sub>', '1 / r<sub>e</sub>', `${num(m.gm * 1e3)} mS`], ['r<sub>π</sub>', 'β / g<sub>m</sub>', ohm(m.rpi)]] : [['β r<sub>e</sub>', 'seen from the base', ohm(m.rpi)]]), ['Z<sub>b</sub>', `β ${re}`, ohm(m.zb)], ['Z<sub>i</sub>', 'R<sub>B</sub> ‖ Z<sub>b</sub>', ohm(m.zi)], ['Z<sub>o</sub>', 'R<sub>C</sub>', ohm(m.zo)], ['R<sub>L</sub>′', 'R<sub>C</sub> ‖ R<sub>L</sub>', ohm(m.load)], ['A<sub>v</sub>', pi && s.bypass ? '−g<sub>m</sub> R<sub>L</sub>′' : `−R<sub>L</sub>′ / ${re}`, num(m.av)], ['A<sub>i</sub>', '−A<sub>v</sub> Z<sub>i</sub> / R<sub>L</sub>', num(m.ai)]]));
  }
  autosize(ui.box, draw);
}
