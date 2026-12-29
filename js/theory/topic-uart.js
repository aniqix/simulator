// One character on a serial line: start bit, data from the lowest bit up, parity, stop, and a receiver whose clock may be wrong.
import { el, slider } from '../shared/site.js';
import { seg, legend, worked, layout, autosize, plot, runner, panes, fix, num } from './kit.js';

/** The bits in the order they leave, as [name, value]. */
export function frame(code, parity, stops) {
  const data = Array.from({ length: 8 }, (_, k) => code >> k & 1), odd = data.reduce((a, b) => a ^ b, 0);
  return [['start', 0], ...data.map((b, k) => ['D' + k, b]), ...(parity === 'none' ? [] : [['parity', parity === 'even' ? odd : 1 - odd]]), ...Array.from({ length: stops }, () => ['stop', 1])];
}
/** What a receiver reads whose clock is fast by err (0.02 is 2 %). It samples the middle of each bit, counted from the start edge. */
export function receive(bits, err, parity) {
  const at = bits.map((_, k) => (k + 0.5) / (1 + err)), got = at.map(t => bits[Math.floor(t)]?.[1] ?? 1), code = got.slice(1, 9).reduce((a, b, k) => a | b << k, 0), ones = got.slice(1, 9).reduce((a, b) => a + b, 0);
  return { at, got, code, parityBad: parity !== 'none' && (ones + got[9]) % 2 !== (parity === 'even' ? 0 : 1), stopBad: got[bits.length - 1] !== 1 || got[parity === 'none' ? 9 : 10] !== 1 };
}
const show8 = (c) => c.toString(2).padStart(8, '0'), hex = (c) => '0x' + c.toString(16).toUpperCase().padStart(2, '0'), glyph = (c) => (c > 32 && c < 127 ? `“${String.fromCharCode(c)}”` : c === 32 ? 'a space' : 'no printable character');

export function mount(host) {
  const s = { code: 65, parity: 'none', stops: 1, baud: 9600, err: 0 }, table = el('div'), set = (k) => (v) => { s[k] = v; draw(); }; let show = () => {};
  const key = el('input', { class: 'input mono', value: 'A', maxlength: 1, autocomplete: 'off', 'aria-label': 'Character to send', onfocus: (e) => e.target.select(), oninput: (e) => { const c = e.target.value.charCodeAt(0); if (c >= 32 && c < 127) { s.code = c; run.v = -1; draw(); } else if (e.target.value) e.target.value = String.fromCharCode(s.code); e.target.select(); } });
  const ui = layout(host, { controls: [el('label', { class: 'field th-pick' }, el('span', {}, 'Character to send'), key), el('p', { class: 'th-lab' }, 'Parity'), el('div', { class: 'th-pick' }, seg([['none', 'None'], ['even', 'Even'], ['odd', 'Odd']], s.parity, set('parity'), 'Parity')), el('p', { class: 'th-lab' }, 'Stop bits'), el('div', { class: 'th-pick' }, seg([[1, '1'], [2, '2']], s.stops, set('stops'), 'Stop bits')), el('p', { class: 'th-lab' }, 'Baud rate'), el('div', { class: 'th-pick' }, seg([[9600, '9600'], [19200, '19200'], [115200, '115200']], s.baud, set('baud'), 'Baud rate')), slider('Receiver clock error', 0, -10, 10, 0.5, (v) => `${num(v)} %`, (v) => { s.err = v / 100; draw(); })],
    more: [table, el('div', {}, el('p', { class: 'hint' }, 'There is no clock wire. The line rests at 1, the start bit pulls it to 0, and from that edge the receiver counts half a bit and then whole bits. It starts afresh with every character, so small errors never add up from one character to the next.'), el('p', { class: 'hint' }, 'These are logic levels, as at the pin of a chip. On an RS-232 cable they are turned over and larger: a 1 is about −5 to −15 V and a 0 is +5 to +15 V. The FPGA board on this site has such a port to try.'))] });
  const run = runner(ui, 'Time', [-1, 13, 0.1], 4, (v) => `${fix(v, 1)} bits`, 1.6, (v) => show(v)); ui.side.append(ui.side.firstChild); ui.head.append(legend([['k-hi', '1'], ['k-lo', '0'], ['k-point', 'Where the receiver looks']]), run.btn);

  function draw() {
    const W = ui.box.clientWidth; if (!W) return;
    const bits = frame(s.code, s.parity, s.stops), n = bits.length, got = receive(bits, s.err, s.parity), small = W < 520, H = small ? 184 : 224, p = plot(W, H, { x: [-1, 13], y: [-0.55, 1.6], m: { l: 28, r: 8, t: 8 }, xTicks: [0, 2, 4, 6, 8, 10, 12], yTicks: [0, 1], xLabel: 'Time in bits', label: `Frame of ${glyph(s.code)}: ${bits.map(b => b[1]).join(' ')}` });
    const levels = [['', 1, -1, 0], ...bits.map(([name, v], k) => [name, v, k, k + 1]), ['', 1, n, 13]]; const past = [];
    levels.forEach(([name, v, a, b], k) => {
      const before = k ? levels[k - 1][1] : v; if (before !== v) p.add('line', { x1: p.X(a), x2: p.X(a), y1: p.Y(0), y2: p.Y(1), class: 'th-idle' }); p.line([[a, v], [b, v]], 'th-idle'); past.push([p.add('path', { class: v ? 'th-hi' : 'th-lo' }), a, b, v]);
      if (name) { p.text(p.X((a + b) / 2), p.Y(1.38), String(v), 'th-code', 'middle'); p.text(p.X((a + b) / 2), p.Y(1.14), small && name.length > 2 ? { start: 'S', stop: 'end', parity: 'par' }[name] : name, 'th-n', 'middle'); p.add('line', { x1: p.X(b), x2: p.X(b), y1: p.Y(1.6), y2: p.Y(0), class: 'th-grid' }); }
    });
    const eyes = got.at.map((t, k) => { const wrong = got.got[k] !== bits[k][1], y = p.Y(-0.3); p.add('path', { d: `M${p.X(t)},${y + 8} V${p.Y(got.got[k] ? 0.92 : 0.08)}`, class: wrong ? 'th-bad' : 'th-drop' }); return [p.add('circle', { cx: p.X(t), cy: y + 8, r: small ? 4 : 5, class: 'th-point' }), t]; }), hair = p.add('line', { y1: p.m.t, y2: H - p.m.b, class: 'th-hair' });
    panes(ui.box, p);
    show = (t) => { for (const [node, a, b, v] of past) node.setAttribute('d', t > a ? p.d([[a, v], [Math.min(b, t), v]]) : ''); for (const [node, at] of eyes) node.setAttribute('class', at <= t ? 'th-point on' : 'th-point'); hair.setAttribute('x1', p.X(t)); hair.setAttribute('x2', p.X(t)); }; show(run.v);

    const bad = got.code !== s.code || got.parityBad || got.stopBad, faults = [got.parityBad && 'the parity does not fit', got.stopBad && 'the stop bit is not 1'].filter(Boolean), bit = 1e6 / s.baud, limit = 0.5 / (n - 0.5) * 100;
    ui.say.textContent = `${glyph(s.code).replace(/^./, c => c.toUpperCase())} is ${show8(s.code)}, and its bits leave from the right: ${bits.slice(1, 9).map(b => b[1]).join(' ')}. ` + (!s.err ? 'The receiver looks at the middle of every bit and reads them all correctly.' : !bad ? `The receiver’s clock is ${num(Math.abs(s.err) * 100)} % ${s.err > 0 ? 'fast' : 'slow'}. Its looks slide away from the middle, but every one is still inside its bit.` : `The receiver’s clock is ${num(Math.abs(s.err) * 100)} % ${s.err > 0 ? 'fast' : 'slow'}, so its last looks fall in the wrong bit. It reads ${got.code === s.code ? 'the right data' : glyph(got.code)}${faults.length ? `, and notices that ${faults.join(' and ')}` : ', and notices nothing'}.`);
    table.replaceChildren(worked([['Sent', `ASCII code ${s.code}`, `${hex(s.code)} = ${show8(s.code)}`], ['One bit', '1 / baud rate', `${num(bit)} µs`], ['Frame', `${n} bits`, `${num(bit * n / 1000)} ms`], ['Characters per second', 'baud rate / bits in a frame', num(s.baud / n, 4)], ['Useful part', '8 / bits in a frame', `${fix(800 / n, 0)} %`], ['Clock error allowed', 'half a bit at the last sample', `about ±${fix(limit, 1)} %`], ['Received', bad ? 'with an error' : 'correct', `${hex(got.code)} = ${show8(got.code)}`]]));
  }
  autosize(ui.box, draw);
}
