// An RC circuit as an LTI system: impulse response, step response, and a pulse made of two steps.
import { el, fmtSI, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, runner, panes, board, ohm, fix, num } from './kit.js';

/** t and tau in ms. h is per ms, so its area has no unit. */
export const impulse = (tau, t) => (t < 0 ? 0 : Math.exp(-t / tau) / tau), step = (tau, t) => (t < 0 ? 0 : 1 - Math.exp(-t / tau));
const END = 10;

function circuit(s) {
  const g = board(196, 'Series resistor, then a capacitor to ground'), y = 56, x = 320, end = 152;
  g.text(74, y + 5, 'x', 'th-t strong', 'end'); g.wire([80, y], [140, y]); g.flat('R', y, 140, 240); g.wire([240, y], [420, y]); g.dot(x, y); g.part('C', x, y, end); g.ground(x, end); g.text(430, y + 5, 'y', 'th-t strong');
  g.text(190, y - 18, `R ${ohm(s.r)}`, 'th-t', 'middle'); g.text(x + 22, (y + end) / 2 + 5, `C ${fmtSI(s.c, 'F')}`);
  return g.root;
}

export function mount(host) {
  const s = { r: 2000, c: 0.5e-6, kind: 'step', len: 3 }; let show = () => {};
  const table = el('div'), diagram = el('div', { class: 'th-diagram' }), length = slider('Pulse length', s.len, 0.5, 8, 0.1, (v) => `${v} ms`, (v) => { s.len = v; draw(); }), set = (k) => (v) => { s[k] = v; draw(); };
  const ui = layout(host, { top: seg([['step', 'Step input'], ['pulse', 'Pulse input']], s.kind, set('kind'), 'Input'), controls: [slider('R', s.r, 1000, 10000, 100, ohm, set('r')), slider('C', s.c * 1e6, 0.1, 1, 0.05, (v) => `${v} µF`, (v) => { s.c = v / 1e6; draw(); }), length], more: [diagram, table] });
  const run = runner(ui, 'Time', [0, END, 0.05], 1, (v) => `${fix(v)} ms`, 1.2, (v, touched) => show(v, touched));
  ui.head.append(legend([['k-a', 'Input'], ['k-b', 'Output'], ['k-ink', 'Impulse response'], ['k-shade', 'Area that makes the output']]), run.btn);

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const tau = s.r * s.c * 1e3, small = W < 520, pulse = s.kind === 'pulse', out = (t) => step(tau, t) - (pulse ? step(tau, t - s.len) : 0), into = (t) => (t >= 0 && !(pulse && t >= s.len) ? 1 : 0); length.hidden = !pulse;
    const ts = Array.from({ length: 551 }, (_, k) => -1 + k * 0.02), x = [-1, END], p = plot(W, small ? 152 : 200, { x, y: [0, 1.15], yTicks: [0, 0.5, 1], xLabel: 'Time (ms)', yLabel: 'Input and output (V)', label: 'Input and output' }), q = plot(W, small ? 144 : 184, { x, y: [0, 1.15 / tau], xLabel: 'Time since the impulse (ms)', yLabel: 'Impulse response h (per ms)', label: 'Impulse response' });
    p.add('line', { x1: p.X(0), x2: p.X(tau), y1: p.Y(0), y2: p.Y(1), class: 'th-curve dash' }); p.line(ts.map(t => [t, into(t)]), 'th-a'); p.line(ts.map(t => [t, out(t)]), 'th-b');
    if (tau < END) { p.add('circle', { cx: p.X(tau), cy: p.Y(step(tau, tau)), r: 4, class: 'th-dot b' }); if (!pulse || tau < s.len) p.text(p.X(tau) + 8, p.Y(step(tau, tau)) + 16, `63.2 % at τ = ${num(tau)} ms`); }
    const shade = q.add('path', { class: 'th-shade' }, q.g); q.line([[-1, 0], [0, 0], ...ts.filter(t => t >= 0).map(t => [t, impulse(tau, t)])], 'th-ink');
    const hair = [p, q].map(v => v.add('line', { y1: v.m.t, y2: v.H - v.m.b, class: 'th-drop' })), dot = p.add('circle', { r: 5, class: 'th-dot q' });
    p.hover((t) => [`${fix(t)} ms`, `Output ${fix(out(t), 3)} V`]); q.hover((t) => [`${fix(t)} ms`, `h = ${num(impulse(tau, t))} per ms`]);
    panes(ui.box, p, q); diagram.replaceChildren(circuit(s));

    let last;
    show = (t, touched) => {
      const from = pulse ? Math.max(0, t - s.len) : 0, part = ts.filter(u => u > from && u < t);
      shade.setAttribute('d', q.d([[from, 0], [from, impulse(tau, from)], ...part.map(u => [u, impulse(tau, u)]), [t, impulse(tau, t)], [t, 0]]) + 'Z');
      hair.forEach((n, i) => { const at = [p, q][i].X(t); n.setAttribute('x1', at); n.setAttribute('x2', at); }); dot.setAttribute('cx', p.X(t)); dot.setAttribute('cy', p.Y(out(t)));
      if (t.toFixed(1) === last && !touched) return; last = t.toFixed(1);
      ui.say.textContent = pulse && t > s.len ? `The pulse ended at ${num(s.len)} ms. It is a step up and a later step down, so at ${fix(t, 1)} ms the output is s(t) − s(t − ${num(s.len)}) = ${fix(out(t), 3)} V, the shaded area under h.` : `After ${fix(t, 1)} ms the area under h so far is ${fix(out(t), 3)}, and that is the output for a 1 V step. ${t < 5 * tau ? `It settles after about 5τ = ${num(5 * tau)} ms.` : 'It has settled.'}`;
      table.replaceChildren(worked([['τ', 'R C', `${num(tau)} ms`], ['h(t)', '(1/RC) e<sup>−t/RC</sup> u(t)', `${num(impulse(tau, t))} per ms`], ['s(t)', '(1 − e<sup>−t/RC</sup>) u(t), the integral of h', fix(step(tau, t), 3)], ...(pulse ? [['y(t)', 's(t) − s(t − T)', `${fix(out(t), 3)} V`]] : []), ['10 % to 90 %', '2.2 R C', `${num(Math.log(9) * tau)} ms`], ['−3 dB frequency', '1 / (2π R C)', fmtSI(1e3 / (2 * Math.PI * tau), 'Hz')]]));
    }; show(run.v);
  }
  autosize(ui.box, draw);
}
