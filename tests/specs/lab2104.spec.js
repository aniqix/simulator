// The digital electronics laboratory: logic from gates to counters, gates from diodes and transistors, DAC and ADC.
const { test, expect } = require('@playwright/test');
const { watchErrors } = require('./helpers');

test.beforeEach(async ({ page }) => { await page.goto('about.html'); });

// readings of one breadboard experiment, averaged over the last screen, for a list of settings
const read = (page, id, list, screens = 2) => page.evaluate(async ([id, list, screens]) => {
  const { AEXPERIMENTS } = await import('/js/analog/aexperiments.js');
  const { AnalogTrainer, DEFAULT_SETTINGS } = await import('/js/analog/atrainer.js');
  const e = AEXPERIMENTS.find(x => x.id === id);
  return list.map((set) => {
    const t = new AnalogTrainer();
    t.load({ parts: e.parts, wires: e.wires, settings: { ...DEFAULT_SETTINGS(), ...structuredClone(e.settings), ...set } });
    t.window = e.window; t.compile();
    const ch2 = [];
    for (let i = 0; i < 600 * screens; i++) { if (!t.circuit.step()) throw new Error(t.circuit.error); if (i >= 600 * (screens - 1)) ch2.push(t.readings().ch2); }
    return { y: t.readings().dmm, ch2, leds: t.parts.filter(p => p.type === 'LED').map(p => (t.partState(p).I > 0.001 ? 1 : 0)), issues: t.liveIssues().map(i => i.text) };
  });
}, [id, list, screens]);

test('every digital experiment is wired in free holes and gives its own table without a warning', async ({ page }) => {
  const bad = await page.evaluate(async () => {
    const { EXPERIMENTS } = await import('/js/digital/experiments.js');
    const { Trainer, PADS, pinHole, parsePoint, railHasHole, RAIL_ROWS } = await import('/js/digital/model.js');
    const { CHIPS } = await import('/js/digital/chips.js');
    const out = [];
    for (const e of EXPERIMENTS) {
      const d = e.build(), t = new Trainer(), seen = new Set(), say = (x) => out.push(`${e.id}: ${x}`);
      t.load({ chips: d.chips, wires: d.wires, segMode: e.segMode || 'cc' });
      t.power = true;
      for (const h of [...d.chips.flatMap(c => Array.from({ length: CHIPS[c.type].pins }, (_, i) => pinHole(c, i + 1))), ...d.wires.flatMap(w => [w.a, w.b])]) {
        if (PADS[h]) continue;
        const p = parsePoint(h);
        if (!p || (RAIL_ROWS.includes(p.row) && !railHasHole(p.col))) say('no hole ' + h);
        if (seen.has(h)) say('hole used twice ' + h);
        seen.add(h);
      }
      const look = (want, note) => { for (const o of e.outputs) if (t.result.read(o.pad) !== want[o.name]) say(`${note}: ${o.name}`); };
      const solve = () => { t.solve(); if (t.result.oscillating) say('oscillates'); };
      if (e.fn) {
        const k = e.inputs.length;
        for (let n = 0; n < 1 << k; n++) {
          const v = {};
          e.inputs.forEach((x, i) => { v[x.name] = t.switches[x.sw - 1] = (n >> (k - 1 - i)) & 1; });
          solve(); look(e.fn(v), 'row ' + n);
        }
      } else {
        solve();
        for (const s of e.script) {
          for (const [a, b] of Object.entries(s.set || {})) t.switches[a - 1] = b;
          solve();
          if (s.pulse) { t.pulsers[0] = 1; solve(); t.pulsers[0] = 0; solve(); }
          look(s.expect, s.note);
        }
      }
      for (const i of t.result.issues) if (i.level !== 'info') say(i.text);
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test('BCD adder, 8-bit comparator, 16-to-1 MUX and decimal encoder against plain arithmetic', async ({ page }) => {
  const bad = await page.evaluate(async () => {
    const { EXPERIMENTS } = await import('/js/digital/experiments.js');
    const { Trainer } = await import('/js/digital/model.js');
    const out = [], open = (id) => { const e = EXPERIMENTS.find(x => x.id === id), d = e.build(), t = new Trainer(); t.load({ chips: d.chips, wires: d.wires, segMode: 'cc' }); t.power = true; return t; };
    const set = (t, bits) => { bits.forEach((b, i) => { t.switches[i] = b; }); t.solve(); };
    const led = (t, n) => t.result.read('led' + n);
    let t = open('bcd-adder');
    for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) {
      set(t, [0, 1, 2, 3].map(i => (a >> i) & 1).concat([0, 1, 2, 3].map(i => (b >> i) & 1)));
      const got = led(t, 1) + 2 * led(t, 2) + 4 * led(t, 3) + 8 * led(t, 4) + 10 * led(t, 5);
      if (got !== a + b) out.push(`${a}+${b}=${got}`);
    }
    t = open('comparator-8bit'); // S1-S4 are A7 A4 A3 A0, S5-S8 are B7 B4 B3 B0
    for (let n = 0; n < 256; n++) {
      const s = Array.from({ length: 8 }, (_, i) => (n >> i) & 1), A = 128 * s[0] + 16 * s[1] + 8 * s[2] + s[3], B = 128 * s[4] + 16 * s[5] + 8 * s[6] + s[7];
      set(t, s);
      if (led(t, 1) !== +(A > B) || led(t, 2) !== +(A === B) || led(t, 3) !== +(A < B)) out.push(`${A}?${B}`);
    }
    t = open('mux-16');
    for (let n = 0; n < 16; n++) { set(t, [3, 2, 1, 0].map(i => (n >> i) & 1)); if (led(t, 1) !== +[2, 3, 5, 7, 11, 13].includes(n)) out.push('mux ' + n); }
    t = open('encoder-74147');
    for (let key = 0; key < 10; key++) {
      t.pulsers[0] = key === 9 ? 1 : 0; // key 9 is on the inverted pulser
      set(t, Array.from({ length: 8 }, (_, i) => +(i + 1 !== key)));
      const got = led(t, 1) + 2 * led(t, 2) + 4 * led(t, 3) + 8 * led(t, 4);
      if (got !== key) out.push(`key ${key}: ${got}`);
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test('power-up is not a clock pulse, a latch settles by itself and a real loop is still reported', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const { EXPERIMENTS } = await import('/js/digital/experiments.js');
    const { Trainer } = await import('/js/digital/model.js');
    const run = (d, s) => { const t = new Trainer(); t.load({ ...d, segMode: 'cc' }); t.power = true; t.switches.fill(s); t.solve(); return t; };
    const of = (id, s = 0) => { const e = EXPERIMENTS.find(x => x.id === id), t = run(e.build(), s); return { loop: t.result.oscillating, out: e.outputs.map(o => t.result.read(o.pad)) }; };
    return { counter: of('counter-7493'), latch: of('sr-latch', 1), jk: of('jk-gates'), ring: run({ chips: [{ type: '7404', col: 10 }], wires: [{ a: 'vcc1', b: 'a11' }, { a: 'gnd1', b: 'j17' }, { a: 'j11', b: 'j12' }] }, 0).result.oscillating };
  });
  expect(r.counter).toEqual({ loop: false, out: [0, 0, 0, 0] });
  for (const x of [r.latch, r.jk]) { expect(x.loop).toBe(false); expect(x.out[0] + x.out[1]).toBe(1); } // Q and Q′ are opposite
  expect(r.ring).toBe(true);
});

test('gates from diodes and transistors follow their truth tables', async ({ page }) => {
  const rows = [[0, 0], [0, 5], [5, 0], [5, 5]].map(([var1, var2]) => ({ var1, var2 }));
  for (const [id, table] of [['diode-or', [0, 1, 1, 1]], ['diode-and', [0, 0, 0, 1]], ['bjt-or', [0, 1, 1, 1]], ['bjt-and', [0, 0, 0, 1]]]) {
    const r = await read(page, id, rows);
    expect(r.map(x => x.leds[0]), id).toEqual(table);
    for (const x of r) { expect(x.issues, id).toEqual([]); if (x.leds[0]) expect(x.y).toBeGreaterThan(2); else expect(x.y).toBeLessThan(0.8); } // TTL input levels
  }
  const not = await read(page, 'bjt-not', [{ var2: 0 }, { var2: 5 }]);
  expect(not.map(x => x.leds[0])).toEqual([1, 0]);
});

test('DAC: eight equal steps, Vout = −Rf (Q2 / 10k + Q1 / 20k + Q0 / 40k)', async ({ page }) => {
  const [r] = await read(page, 'dac-3bit', [{}], 3);
  expect(r.issues).toEqual([]);
  const levels = [...new Set(r.ch2.map(v => v.toFixed(1)))].map(Number);
  for (let n = 0; n < 8; n++) {
    const bit = (k) => ((n >> k) & 1 ? 4.4 : 0.15), want = -(bit(2) + bit(1) / 2 + bit(0) / 4);
    expect(r.ch2.filter(v => Math.abs(v - want) < 0.05).length, `code ${n}: ${want} V in ${levels}`).toBeGreaterThan(50); // 600 samples, 16 steps on the screen
  }
});

test('flash ADC: the code is the number of whole 0.5 V steps in the input', async ({ page }) => {
  const v = [0.2, 0.45, 0.55, 1.2, 1.6, 2.2, 2.7, 3.4, 3.6, 4.8];
  const r = await read(page, 'flash-adc', v.map(x => ({ pot: { r: 10000, pos: x / 5 } })));
  r.forEach((x, i) => { expect(x.y).toBeCloseTo(v[i], 1); expect(4 * x.leds[0] + 2 * x.leds[1] + x.leds[2], v[i] + ' V').toBe(Math.min(7, Math.floor(v[i] / 0.5))); expect(x.issues).toEqual([]); });
});

test('open TTL inputs tied only to each other read HIGH on the breadboard', async ({ page }) => {
  const y = await page.evaluate(async () => {
    const { AnalogTrainer, DEFAULT_SETTINGS } = await import('/js/analog/atrainer.js');
    const t = new AnalogTrainer(); // 7408 at column 10: pins 1 and 2 joined, nothing else on them
    t.load({ parts: [{ type: 'IC', chip: '7408', col: 9 }], wires: [{ a: 'var1', b: 'a10' }, { a: 'g1', b: 'j16' }, { a: 'j10', b: 'j11' }, { a: 'dmmV', b: 'j12' }, { a: 'dmmC', b: 'i16' }], settings: { ...DEFAULT_SETTINGS(), var1: 5 } });
    t.compile(); for (let i = 0; i < 20; i++) t.circuit.step();
    return t.readings().dmm;
  });
  expect(y).toBeGreaterThan(4);
});

test('Check tries every input: a gate that is right for one row only does not pass', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('index.html?exp=bjt-not&view=reference');
  await page.getByRole('button', { name: 'Unlock and edit' }).click();
  await page.locator('[data-mt="check"]').click();
  await expect(page.locator('.verdict')).toHaveClass(/pass/);
  // with the input wire missing every part is still right for A = 0, so that row alone would not show it
  await page.evaluate(() => { const k = Object.keys(localStorage).find(k => k.includes('bjt-not') && localStorage[k].includes('"parts"')), d = JSON.parse(localStorage[k]); d.wires = d.wires.filter(w => w.a !== 'var2'); localStorage[k] = JSON.stringify(d); });
  await page.goto('index.html?exp=bjt-not&view=practice');
  await page.locator('[data-mt="check"]').click();
  await expect(page.locator('.verdict')).toHaveClass(/fail/);
  await expect(page.locator('.issue-list').first()).toContainText('VAR 1 = 5 V, VAR 2 = 5 V');
  errors.done();
});

test('a wide truth table scrolls inside its card on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('digital.html?exp=bcd-adder');
  await expect(page.locator('.tt-wrap .tt').first()).toBeVisible();
  expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, innerWidth))).toBe(390);
});
