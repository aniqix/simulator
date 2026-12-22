// State machines: a sequence detector drawn as Moore or Mealy, run on inputs you choose, and built from flip-flops.
import { el, svg } from '../shared/site.js';
import { seg, check, legend, worked, sheet, layout, autosize, plot, player, inputWave } from './kit.js';
import { machine, nameOf, run, synth } from './fsm.js';

const s = { pattern: '101', overlap: true, mealy: false, ff: 'D', gray: false }, w = [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1];
const bin = (v, n) => v.toString(2).padStart(n, '0'), sub = (str) => str.replace(/([A-Za-z])(\d)/g, '$1<sub>$2</sub>');

/** The state diagram. Forward steps run straight, steps back bend below, loops sit on top. */
function diagram(W, mc) {
  const small = W < 520, r = small ? 19 : 24, pad = r + 20, y = 92, gap = (W - 2 * pad) / Math.max(1, mc.count - 1), X = (k) => pad + k * gap, edges = [];
  for (let k = 0; k < mc.count; k++) for (const b of [0, 1]) { const to = mc.next[k][b], lab = mc.mealy ? `${b}/${mc.out[k][b]}` : String(b), old = edges.find(e => e.k === k && e.to === to); if (old) { old.lab += ', ' + lab; old.on.push(b); } else edges.push({ k, to, lab, on: [b] }); }
  const deep = Math.max(0, ...edges.map(e => e.k - e.to)), bend = (d) => 28 + 24 * d, H = y + r + bend(deep) + 24;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'th-svg', role: 'img', 'aria-label': `State diagram with ${mc.count} states` }), add = (tag, a, str) => { const n = svg(tag, a); if (str) n.textContent = str; root.append(n); return n; };
  for (const e of edges) {
    const x1 = X(e.k), x2 = X(e.to); let d, tip, dir, lx, ly;
    if (e.to > e.k) { d = `M${x1 + r},${y} H${x2 - r - 2}`; tip = [x2 - r - 2, y]; dir = 0; lx = (x1 + x2) / 2; ly = y - 8; }
    else if (e.to === e.k) { d = `M${x1 - r * 0.5},${y - r * 0.87} C${x1 - r * 1.3},${y - r - 40} ${x1 + r * 1.3},${y - r - 40} ${x1 + r * 0.5},${y - r * 0.87 - 2}`; tip = [x1 + r * 0.5, y - r * 0.87 - 2]; dir = 1.95; lx = x1; ly = y - r - 36; }
    else { const h = bend(e.k - e.to), a = x1 - r * 0.45, b = x2 + r * 0.45, y0 = y + r * 0.9; d = `M${a},${y0} Q${(a + b) / 2},${y0 + 2 * h} ${b},${y0 + 2}`; tip = [b, y0 + 2]; dir = Math.atan2(-2 * h, (b - a) / 2); lx = (a + b) / 2; ly = y0 + h + 16; }
    const wing = (o) => `${(tip[0] - 9 * Math.cos(dir + o)).toFixed(1)},${(tip[1] - 9 * Math.sin(dir + o)).toFixed(1)}`;
    e.path = add('path', { d: `${d} M${wing(0.45)} L${tip} L${wing(-0.45)}`, class: 'th-edge' }); e.at = { x: lx, y: ly, class: 'th-t', 'text-anchor': 'middle' };
  }
  for (const e of edges) e.text = add('text', e.at, e.lab); // after every line, so no line runs through a label
  const nodes = Array.from({ length: mc.count }, (_, k) => { const c = add('circle', { cx: X(k), cy: y, r, class: 'th-node' }); add('text', { x: X(k), y: y + 5, class: 'th-l th-name', 'text-anchor': 'middle' }, nameOf(k) + (mc.mealy ? '' : ' / ' + mc.out[k])); return c; });
  add('path', { d: `M2,${y} H${pad - r - 2} m-7,-4 l7,4 l-7,4`, class: 'th-edge' });
  const mark = (k, b) => { nodes.forEach((n, i) => n.classList.toggle('now', i === k)); for (const e of edges) { const on = e.k === k && e.on.includes(b); e.path.classList.toggle('now', on); e.text.classList.toggle('strong', on); } };
  return { root, mark };
}

function timeline(box, mc, r, toggle) {
  const W = box.clientWidth, small = W < 520, N = w.length, other = run(machine({ ...s, mealy: !s.mealy }), w), rh = small ? 34 : 40, R = 5, moore = s.mealy ? other.z : r.z, mealy = s.mealy ? r.z : other.z;
  const p = plot(W, 32 + R * rh + 28, { x: [0, N], y: [R, 0], m: { t: 32, l: small ? 56 : 64, b: 28, r: 8 }, xTicks: Array.from({ length: N }, (_, k) => k + 1), yTicks: [], label: 'Input, state and output against time' });
  const lev = (row, v) => row + (v ? 0.22 : 0.78), name = (row, str) => p.text(p.m.l - 8, p.Y(row + 0.5) + 4, str, 'th-t strong', 'end'), line = (row, vals, cls) => p.line(vals.flatMap((v, k) => [[k, lev(row, v)], [k + 1, lev(row, v)]]), cls);
  name(0, 'CLK'); p.line(Array.from({ length: N }, (_, k) => [[k, 1], [k + 0.5, 1], [k + 0.5, 0], [k + 1, 0]]).flat().map(([t, v]) => [t, lev(0, v)]), 'th-ink');
  name(1, 'w'); line(1, w, 'th-a'); inputWave(p, box, { row: 0, y: 1, h: rh, name: 'w', values: w, span: (k) => [k, k + 1], toggle });
  name(2, 'State'); r.states.forEach((k, i) => { p.add('rect', { x: p.X(i), width: p.X(1) - p.X(0), y: p.Y(2.2), height: rh * 0.6, class: 'th-state' }, p.g); p.text(p.X(i + 0.5), p.Y(2.5) + 4, nameOf(k), 'th-l', 'middle'); });
  name(3, small ? 'Moore' : 'z Moore'); line(3, moore, s.mealy ? 'th-curve' : 'th-b'); name(4, small ? 'Mealy' : 'z Mealy'); line(4, mealy, s.mealy ? 'th-b' : 'th-curve');
  const hair = p.add('line', { y1: p.m.t, y2: p.H - p.m.b, class: 'th-hair' }), now = p.text(W - p.m.r, 20, '', 'th-t strong', 'end');
  return { root: p.root, at(t) { const k = Math.floor(t); hair.setAttribute('x1', p.X(t)); hair.setAttribute('x2', p.X(t)); const str = `in ${nameOf(r.states[k])}, w = ${w[k]}: next is ${nameOf(mc.next[r.states[k]][w[k]])}`; if (now.textContent !== str) now.textContent = str; return k; } };
}

export function mount(host) {
  const states = el('div'), codes = el('div'), eqs = el('div'), hint = el('p', { class: 'hint' }), fields = el('div');
  let move = () => {};
  const ui = layout(host, {
    top: seg([[false, 'Moore'], [true, 'Mealy']], s.mealy, (v) => { s.mealy = v; draw(); }, 'Kind of machine'), controls: [fields],
    more: [el('div', {}, el('h2', { class: 'th-h' }, 'State table'), states, el('h2', { class: 'th-h' }, 'Equations'), eqs), el('div', {}, el('h2', { class: 'th-h' }, 'State-assigned table'), codes, hint)],
  });
  ui.head.append(legend([['k-ink', 'Clock'], ['k-a', 'Input, click to change'], ['k-b', 'Output of this machine'], ['k-curve', 'Output of the other']]), player(ui.box, (t) => move(t)));
  const bad = el('p', { class: 'hint', role: 'status' }), field = el('input', { class: 'input mono', value: s.pattern, maxlength: 4, inputmode: 'numeric', 'aria-label': 'Pattern to find', oninput: (e) => { const ok = /^[01]{2,4}$/.test(e.target.value); bad.textContent = ok ? '' : 'Use two to four digits, each 0 or 1.'; e.target.setAttribute('aria-invalid', String(!ok)); if (ok) { s.pattern = e.target.value; draw(); } } });
  const set = (k) => (v) => { s[k] = v; draw(); };
  fields.append(el('div', { class: 'th-pick' }, el('label', { class: 'th-lab' }, el('span', {}, 'Pattern to find in w'), field), bad), check('Patterns may overlap', s.overlap, set('overlap')),
    el('div', { class: 'th-pick' }, el('p', { class: 'th-lab' }, 'Flip-flops'), seg([['D', 'D'], ['JK', 'JK'], ['T', 'T']], s.ff, set('ff'), 'Flip-flops')), el('div', { class: 'th-pick' }, el('p', { class: 'th-lab' }, 'State codes'), seg([[false, 'Binary'], [true, 'Gray']], s.gray, set('gray'), 'State codes')));
  const toggle = (vals, k, at) => { vals[k] = 1 - vals[k]; draw(); ui.box.querySelector(`[data-at="${at}"]`)?.focus({ preventScroll: true }); };
  let clock = 3.5;
  function draw() {
    if (!ui.box.clientWidth) return;
    const mc = machine(s), r = run(mc, w), g = diagram(ui.box.clientWidth, mc), tl = timeline(ui.box, mc, r, toggle), sy = synth(mc, s.ff, s.gray), n = sy.n;
    ui.box.replaceChildren(g.root, tl.root);
    let last = -1; const step = (t) => { clock = t; const k = tl.at(t % w.length); if (k !== last) { last = k; g.mark(r.states[k], w[k]); } }; const from = clock; move = (t) => step(from + t - (move.t0 ??= t)); step(from);
    const ends = w.map((_, k) => k + 1).filter(k => k >= s.pattern.length && w.slice(k - s.pattern.length, k).join('') === s.pattern), size = [machine({ ...s, mealy: false }).count, machine({ ...s, mealy: true }).count];
    ui.say.textContent = `${s.mealy ? `The Mealy output looks at the state and at w, so z is 1 in the same clock in which ${s.pattern} is completed. It needs ${size[1]} states, the Moore machine ${size[0]}.` : `The Moore output depends on the state alone, so z is 1 one clock after ${s.pattern} is completed. It needs ${size[0]} states, the Mealy machine ${size[1]}.`}${ends.length ? '' : ` This input never contains ${s.pattern}.`}`;
    const all = Array.from({ length: mc.count }, (_, k) => k);
    states.replaceChildren(sheet(['State', 'Seen so far', 'Next, w = 0', 'Next, w = 1', ...(s.mealy ? ['z, w = 0', 'z, w = 1'] : ['z'])], all.map(k => [nameOf(k), mc.seen[k] || 'nothing', ...mc.next[k].map(nameOf), ...(s.mealy ? mc.out[k] : [mc.out[k]])])));
    const ys = Array.from({ length: n }, (_, i) => n - 1 - i), feeds = s.ff === 'D' ? [] : ys.flatMap(j => sy.pins.map(p => p + j));
    codes.replaceChildren(sheet(['State', ys.map(j => 'y' + j).join(' '), 'w', ys.map(j => 'Y' + j).join(' '), ...feeds, 'z'].map(sub), sy.rows.map(q => [q.b ? '' : nameOf(q.k), bin(q.from, n), q.b, bin(q.to, n), ...(s.ff === 'D' ? [] : q.feed.flat().map(v => v ?? 'x')), q.z])));
    eqs.replaceChildren(worked(sy.eqs.map(([pin, str]) => [sub(pin), sub(str), ''])));
    hint.innerHTML = `${n} flip-flop${n > 1 ? 's' : ''}. ${s.ff === 'D' ? 'With D flip-flops D is simply the next state Y.' : 'x means the input does not matter.'}${mc.count < 2 ** n ? ' Codes that no state uses count as don’t-cares, which makes the equations shorter.' : ''}`;
  }
  autosize(ui.box, draw);
}
