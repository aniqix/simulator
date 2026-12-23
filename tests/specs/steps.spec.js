// The procedure steps and the theory values on the overview pages: the numbers must agree with the
// circuits, and the changes that the steps ask for must do what the text says.
const { test, expect } = require('@playwright/test');
const { watchErrors } = require('./helpers');

test.beforeEach(async ({ page }) => { await page.goto('about.html'); });

// [experiment, settings, screens, [row of the table, how to read it, allowed error in %]...]
const VALUES = [
  ['rc-pulse', { fg: { wave: 'sine', freq: 100, amp: 2.5, offset: 0 } }, 4, ['Sine, 100 Hz: peak of CH2', 'ch2.max', 1]],
  ['rc-lowpass', { fg: { wave: 'sine', freq: 1061, amp: 5, offset: 0 } }, 4, ['CH2 at fc', 'ch2.max', 1]],
  ['rc-highpass', { fg: { wave: 'sine', freq: 1061, amp: 5, offset: 0 } }, 4, ['CH2 at fc', 'ch2.max', 1]],
  ['diode-vi', { var1: 3 }, 1, ['Id at VAR 1 = 3 V', 'a1.avg', 3], ['Static resistance there', 'dmm.avg/a1.avg', 3]],
  ['zener-vi', { var1: 10 }, 1, ['Iz at VAR 1 = 10 V', 'a1.avg', 2], ['Static resistance at 10 V', 'dmm.avg/a1.avg', 2]],
  ['half-wave', { s1: false }, 3, ['Peak output Vp', 'ch2.max', 2], ['Mean (DC) output', 'ch2.avg', 4], ['RMS output', 'ch2.rms', 3], ['Form factor', 'ch2.rms/ch2.avg', 3]],
  ['half-wave', { s1: true }, 8, ['Mean with S1 closed', 'ch2.avg', 3], ['Ripple with S1 closed', 'ch2.vpp', 15]],
  ['centre-tap', { s1: false }, 3, ['Peak output Vp', 'ch2.max', 2], ['Mean (DC) output', 'ch2.avg', 5], ['RMS output', 'ch2.rms', 3]],
  ['centre-tap', { s1: true }, 8, ['Mean with S1 closed', 'ch2.avg', 3], ['Ripple with S1 closed', 'ch2.vpp', 22]],
  ['bridge', { s1: false }, 3, ['Peak output Vp', 'ch2.max', 2], ['Mean (DC) output', 'ch2.avg', 5], ['RMS output', 'ch2.rms', 3]],
  ['bridge', { s1: true }, 8, ['Mean with S1 closed', 'ch2.avg', 3], ['Ripple with S1 closed', 'ch2.vpp', 22]],
  ['clipper-series', {}, 3, ['Peak output', 'ch2.max', 3]],
  ['clipper-bias', { s1: true, s2: true }, 3, ['Positive level, S1', 'ch2.max', 3], ['Negative level, S2', 'ch2.min', 3]],
  ['clamper', { s1: true, s2: false }, 20, ['S1: highest level', 'ch2.max', 3], ['S1: DC shift', 'ch2.avg', 4]],
  ['bjt-ce', {}, 1, ['Base current', 'a1.avg', 3], ['Collector current', 'a2.avg', 7]],
  ['bjt-cb', {}, 1, ['Collector current', 'a2.avg', 1], ['Current gain α', 'a2.avg/a1.avg', 1]],
  ['bjt-cc', {}, 1, ['Emitter current', 'a2.avg', 7], ['VCB', 'dmm.avg', 2]],
  ['ce-amp', {}, 40, ['Gain', '-ch2.vpp/ch1.vpp', 12]],
  ['ce-design', { s1: false }, 40, ['Collector voltage VC', 'dmm.avg', 2], ['Gain, S1 open', '-ch2.vpp/ch1.vpp', 3]],
  ['dc-adapter', { s1: true }, 8, ['Peak after the diodes', 'ch1.max', 4], ['Ripple, S1 closed', 'ch1.vpp', 25]],
];

test('theory values agree with the readings', async ({ page }) => {
  test.setTimeout(120000);
  const bad = await page.evaluate(async (VALUES) => {
    const { AEXPERIMENTS } = await import('/js/analog/aexperiments.js');
    const { AnalogTrainer, DEFAULT_SETTINGS } = await import('/js/analog/atrainer.js');
    const num = (t) => { const m = /^([+−]?[\d.]+)\s*([kmµM])?(Hz|V|A|Ω|s|H)?/.exec(t); return parseFloat(m[1].replace('−', '-')) * (m[2] && m[3] ? { k: 1e3, m: 1e-3, 'µ': 1e-6, M: 1e6 }[m[2]] : 1); };
    const out = [];
    for (const [id, set, screens, ...rows] of VALUES) {
      const e = AEXPERIMENTS.find(x => x.id === id), t = new AnalogTrainer(), s = {};
      t.load({ parts: e.parts, wires: e.wires, settings: { ...DEFAULT_SETTINGS(), ...structuredClone(e.settings), ...set } });
      t.window = e.window;
      for (let i = 0; i < 600 * screens; i++) {
        if (!t.step()) throw new Error(t.circuit.error);
        if (i < 600 * (screens - 1)) continue;
        for (const [k, v] of Object.entries(t.readings())) if (typeof v === 'number') { const x = s[k] ??= { min: Infinity, max: -Infinity, avg: 0, sq: 0 }; x.min = Math.min(x.min, v); x.max = Math.max(x.max, v); x.avg += v / 600; x.sq += v * v / 600; }
      }
      const get = (p) => { const [k, w] = p.split('.'), x = s[k]; return w === 'vpp' ? x.max - x.min : w === 'rms' ? Math.sqrt(x.sq) : x[w]; };
      for (const [name, how, tol] of rows) {
        const [a, b] = how.replace(/^-/, '').split('/'), got = (how[0] === '-' ? -1 : 1) * get(a) / (b ? get(b) : 1), want = num(e.compare.find(r => r[0] === name)[2]);
        if (!(Math.abs(got - want) <= Math.abs(want) * tol / 100)) out.push(`${id}: ${name} is ${want} on the page, the circuit gives ${got}`);
      }
    }
    return out;
  }, VALUES);
  expect(bad).toEqual([]);
});

test('closing a switch on a DC circuit charges the capacitor along the curve', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const { AEXPERIMENTS } = await import('/js/analog/aexperiments.js');
    const { AnalogTrainer, DEFAULT_SETTINGS } = await import('/js/analog/atrainer.js');
    const e = AEXPERIMENTS.find(x => x.id === 'rc-charge'), t = new AnalogTrainer(), out = [];
    t.load({ parts: e.parts, wires: e.wires, settings: { ...DEFAULT_SETTINGS(), ...e.settings } });
    t.window = e.window; t.step(10);
    const flip = (set, tau) => { const t0 = t.circuit.t; Object.assign(t.settings, set); t.dirty = true; while (t.circuit.t < t0 + tau * 0.1 - 1e-9) t.step(); out.push(t.readings().ch1); };
    flip({ s1: true }, 1); flip({}, 1); flip({}, 8);
    flip({ s1: false }, 3); flip({ s2: true }, 1);
    // a circuit with a generator still starts settled, and so does a freshly loaded board
    t.load({ parts: e.parts, wires: e.wires, settings: { ...DEFAULT_SETTINGS(), ...e.settings, s1: true } }); t.step(); out.push(t.readings().ch1);
    return out;
  });
  [3.161, 4.323, 5, 5, 1.839, 5].forEach((v, i) => expect(Math.abs(r[i] - v)).toBeLessThan(0.03));
});

test('the changes that the digital steps ask for work', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const { EXPERIMENTS } = await import('/js/digital/experiments.js');
    const { Trainer, pinHole } = await import('/js/digital/model.js');
    const other = (w) => { const k = /^[tb][np]\d/.test(w.b) ? 'b' : 'a'; w[k] = w[k][0] + (w[k][1] === 'p' ? 'n' : 'p') + w[k].slice(2); };
    const open = (id, change = () => 0) => {
      const e = EXPERIMENTS.find(x => x.id === id), d = structuredClone(e.build()), used = new Set(d.wires.flatMap(w => [w.a, w.b]));
      const at = (note) => d.wires.find(w => w.note === note);
      // a free hole in the same column as a pin
      const pin = (c, n) => { const h = pinHole(d.chips[c], n), rows = 'abcde'.includes(h[0]) ? 'abcde' : 'fghij', f = [...rows].map(x => x + h.slice(1)).find(x => x !== h && !used.has(x)); used.add(f); return f; };
      change({ d, at, pin });
      const t = new Trainer(); t.load({ chips: d.chips, wires: d.wires, segMode: e.segMode || 'cc' });
      if (t.wires.length !== d.wires.length) throw new Error(id + ': wire refused');
      t.power = true; t.solve();
      t.leds = (n) => Array.from({ length: n }, (_, i) => t.result.read('led' + (i + 1))).join('');
      t.set = (...v) => { v.forEach((x, i) => { t.switches[i] = x; }); t.solve(); };
      t.down = () => { t.pulsers[0] = 1; t.solve(); }; t.up = () => { t.pulsers[0] = 0; t.solve(); };
      t.press = () => { t.down(); t.up(); };
      t.digit = () => ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '0011111', '1110000', '1111111', '1110011'].indexOf([...'abcdefg'].map(s => t.result.read('seg' + s)).join('').replace(/./g, (x) => (e.segMode === 'ca' ? 1 - x : x)));
      return t;
    };
    const out = {}; let t;
    const count = (t, n, f) => Array.from({ length: n }, () => { t.press(); return f(); }).join(' ');
    t = open('comparator-7485', ({ at }) => { other(at('IA=B HIGH')); other(at('IA>B LOW')); }); t.set(1, 0, 1, 0, 1, 0, 1, 0); out.cascade = t.leds(3);
    t = open('mux-function', ({ d }) => { for (let i = 0; i < 8; i++) other(d.wires.find(w => w.note.startsWith(`D${i} `))); }); out.inverse = Array.from({ length: 8 }, (_, n) => { t.set(n >> 2 & 1, n >> 1 & 1, n & 1); return t.leds(1); }).join('');
    t = open('mux-16', ({ at }) => other(at('I4 LOW'))); t.set(0, 1, 0, 0); out.prime4 = t.leds(1);
    t = open('mod-n-74293', ({ at, pin }) => { at('QC to R0(2)').a = pin(0, 8); }); out.mod10 = count(t, 11, t.digit);
    t = open('mod-n-74293', ({ at, pin }) => { at('QB to R0(1)').a = pin(0, 9); at('QC to R0(2)').a = pin(0, 8); }); out.mod9 = count(t, 10, t.digit);
    t = open('johnson-7474', ({ at, pin }) => { at('Q4′ back to D1').a = pin(1, 6); }); t.set(0); t.set(1); out.johnson6 = count(t, 7, () => t.leds(3));
    t = open('sr-latch'); t.set(0, 0); out.both = t.leds(2); t.set(1, 0); t.set(1, 1); out.resetLast = t.leds(2); t.set(0, 0); t.set(0, 1); t.set(1, 1); out.setLast = t.leds(2);
    t = open('sr-clocked'); t.set(0, 1); t.press(); t.set(1, 0); out.closed = t.leds(2); t.down(); out.follows = t.leds(2); t.set(0, 1); out.follows += t.leds(2);
    t = open('jk-gates'); t.set(0, 1); t.press(); t.set(1, 1); t.down(); out.held = t.leds(1); t.up(); out.held += t.leds(1);
    t = open('jk-74112', ({ d }) => { for (const w of d.wires) for (const k of ['a', 'b']) if (w[k] === 'pb1') w[k] = 'clk1'; }); t.set(1, 1, 1, 0); t.set(1, 1, 1, 1); out.half = Array.from({ length: 8 }, (_, i) => { t.clock = i & 1 ? 0 : 1; t.solve(); return t.leds(1); }).join('');
    t = open('d-ff'); t.set(1); t.down(); out.rising = t.leds(1); t.up(); t.set(0); out.rising += t.leds(1);
    return out;
  });
  expect(r).toEqual({ cascade: '100', inverse: '10010110', prime4: '1', mod10: '1 2 3 4 5 6 7 8 9 0 1', mod9: '1 2 3 4 5 6 7 8 0 1', johnson6: '100 110 111 011 001 000 100',
    both: '11', resetLast: '01', setLast: '10', closed: '01', follows: '1001', held: '01', half: '01100110', rising: '11' });
});

test('overview pages show the steps and the table, and Hold stops the scope', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('index.html?exp=bridge');
  await expect(page.locator('#overview ol li').filter({ hasText: 'ripple factor' })).toHaveCount(1);
  await expect(page.locator('#overview .table tbody tr')).toHaveCount(10);
  await page.goto('digital.html?exp=comparator-7485');
  await expect(page.locator('#overview .roles').first()).toContainText('A<B (7)');
  await page.goto('digital.html?exp=johnson-7474');
  await expect(page.locator('#overview ol li').filter({ hasText: 'mod-6' })).toHaveCount(1);
  await page.goto('index.html?exp=rc-pulse&view=reference');
  await page.locator('[data-rt="scope"]').click();
  const scope = page.locator('#refScope'), shot = () => scope.locator('canvas').evaluate(c => c.toDataURL());
  await expect(scope.locator('.scope-info')).toContainText('triggered', { timeout: 20000 });
  await scope.getByRole('button', { name: 'Hold' }).click();
  const a = await shot(); await page.waitForTimeout(400); expect(await shot()).toBe(a);
  await scope.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(shot).not.toBe(a);
  errors.done();
});
