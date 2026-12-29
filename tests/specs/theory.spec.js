// Theory pictures: the worked numbers agree with the simulator, and every topic opens and reacts.
const { test, expect } = require('@playwright/test');
const { watchErrors, expectCleanText } = require('./helpers');

const at = async (page, topic) => { await page.goto('theory.html#' + topic); await expect(page.locator('.th-svg:visible').first()).toBeVisible(); };
const slide = (page, label, v) => page.locator('section:visible').getByRole('slider', { name: label, exact: true }).evaluate((i, x) => { i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const say = (page) => page.locator('.th-say:visible');

test('bias: hand calculation and simulator agree on Q and gain', async ({ page }) => {
  await page.goto('theory.html');
  const rows = await page.evaluate(async () => {
    const { solve, circuitOf } = await import('/js/theory/bias.js'), { Circuit, TYPES, G, acSweep } = await import('/js/analog/engine.js');
    const base = { bias: 'divider', vcc: 12, rc: 4700, rl: 1e4, beta: 100, vin: 0.002, r1: 47e3, r2: 1e4, re: 1000, bypass: true };
    return [{}, { bypass: false }, { bias: 'fixed', rb: 910e3 }, { bias: 'feedback', rb: 430e3 }, { r2: 47e3 }, { r2: 1000 }].map(o => {
      const s = { ...base, ...o }, a = solve(s), k = circuitOf(s), c = new Circuit(); c.els = k.els.map(e => ({ ...structuredClone(TYPES[e.type].def || {}), ...structuredClone(e) })); c.dt = k.dt; c.dcOperatingPoint();
      return { region: a.region, ic: a.ic, gain: a.gain, sim: c.els.find(e => e.type === 'NPN').ic, simGain: acSweep(c, c.els.find(e => e.type === 'AC'), [1000], [[22 * G, 5 * G]])[0].v[0][0] };
    });
  });
  expect(rows.map(r => r.region)).toEqual(['active', 'active', 'active', 'active', 'saturation', 'cutoff']);
  for (const r of rows.slice(0, 4)) { expect(Math.abs(r.ic / r.sim - 1)).toBeLessThan(0.08); expect(Math.abs(r.gain / r.simGain - 1)).toBeLessThan(0.08); }
  expect(Math.abs(rows[4].ic / rows[4].sim - 1)).toBeLessThan(0.05); expect(rows[5].sim).toBeLessThan(1e-6);
});

test('bias: sliders move the picture, and the circuit opens in Schematic without losing the old one', async ({ page }) => {
  const w = watchErrors(page);
  await at(page, 'bias');
  await expect(say(page)).toContainText('and fits');
  await slide(page, 'Input (peak)', 40); await expect(say(page)).toContainText('both peaks');
  await page.getByRole('button', { name: 'Fixed bias' }).click(); await slide(page, 'β', 300); await expect(say(page)).toContainText('Saturation');
  await page.getByRole('button', { name: 'Voltage divider' }).click();
  await expectCleanText(page);
  await page.evaluate(() => localStorage.setItem('bn-sandbox-v1', JSON.stringify({ v: 1, els: [{ type: 'R', p: [[0, 0], [80, 0]], value: 123 }], probes: [null, null] })));
  await page.getByRole('button', { name: 'Open in Schematic' }).click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bn-sandbox-v1')).els.length);
  await expect.poll(saved).toBeGreaterThan(20);
  await page.locator('#undoBtn').click();
  await expect.poll(saved).toBe(1);
  w.done();
});

test('diode: hand calculation and simulator agree', async ({ page }) => {
  await page.goto('theory.html');
  const rows = await page.evaluate(async () => {
    const T = await import('/js/theory/diode.js'), { Circuit, TYPES } = await import('/js/analog/engine.js');
    const run = (k, time, from) => { const c = new Circuit(); c.els = k.els.map(e => ({ ...structuredClone(TYPES[e.type].def || {}), ...structuredClone(e) })); c.dt = k.dt; c.reset(); let lo = 1e9, hi = -1e9; while (c.t < time) { c.step(); if (c.t > from) { const v = c.voltageAt(k.probes.at(-1)); lo = Math.min(lo, v); hi = Math.max(hi, v); } } return [lo, hi]; };
    const span = (list) => [Math.min(...list), Math.max(...list)], cl = { vm: 10, r: 1000, top: true, vTop: 3, bottom: true, vBottom: 5 }, cm = { vm: 10, up: true, bias: 2, wave: 'sine', rc: 100 }, re = { vm: 12, f: 50, r: 1000, c: 1e-4, cap: true, full: false };
    return [[[T.clip(cl, -10), T.clip(cl, 10)], run(T.clipperCircuit(cl), 3e-3, 1e-3)],
      ...[cm, { ...cm, up: false, bias: -3, wave: 'square' }].map(s => [span(T.clamp(s).slice(-400).map(q => q[2])), run(T.clamperCircuit(s), 4e-3, 3e-3)]),
      ...[re, { ...re, full: true }, { ...re, full: true, cap: false }].map(s => [span(T.rectify(s).map(q => q[2])), run(T.rectifierCircuit(s), 0.1, 0.08)])];
  });
  for (const [hand, sim] of rows) for (const i of [0, 1]) expect(Math.abs(hand[i] - sim[i])).toBeLessThan(0.3);
});

test('diode: the three circuits open and react', async ({ page }) => {
  const w = watchErrors(page);
  await at(page, 'diode');
  await expect(say(page)).toContainText('3.70 V and −5.70 V');
  await page.getByLabel('D2 cuts the bottom').uncheck(); await expect(say(page)).not.toContainText('−5.70');
  await page.getByRole('button', { name: 'Clamper' }).click(); await expect(say(page)).toContainText('moves up by about 9.30 V');
  await slide(page, 'RC in periods', 0); await expect(say(page)).toContainText('loses its shape');
  await page.getByRole('button', { name: 'Rectifier' }).click(); await expect(say(page)).toContainText('a ripple of 1.87 V');
  await page.getByRole('button', { name: 'Bridge' }).click(); await expect(say(page)).toContainText('a ripple of 0.88 V');
  await page.getByLabel('Smoothing capacitor').uncheck(); await expect(say(page)).toContainText('twice');
  await expectCleanText(page); w.done();
});

test('converters: DAC agrees with the simulator, the three ADCs agree with each other', async ({ page }) => {
  await page.goto('theory.html');
  const [far, bad] = await page.evaluate(async () => {
    const T = await import('/js/theory/convert.js'), { Circuit, TYPES } = await import('/js/analog/engine.js'); let far = 0; const bad = [];
    for (const s of [{ ladder: true, vref: 5, err: 0 }, { ladder: false, vref: 5, err: 0 }, { ladder: false, vref: 4, err: 0.18 }]) for (let code = 0; code < 16; code++) {
      const k = T.dacCircuit({ ...s, code }), c = new Circuit(); c.els = k.els.map(e => ({ ...structuredClone(TYPES[e.type].def || {}), ...structuredClone(e) })); c.dt = k.dt; c.dcOperatingPoint(); far = Math.max(far, Math.abs(-c.voltageAt(k.probes[0]) - T.dac(s, code)));
    }
    for (let va = 0; va <= 10; va += 0.37) for (let n = 2; n <= 8; n++) { const a = { va, n, vref: 10 }, s = T.sar(a).at(-1).code, f = T.flash(a), r = T.ramp(a); if (s !== f || r < f || r > f + 1) bad.push([va, n, s, f, r]); }
    return [far, bad];
  });
  expect(far).toBeLessThan(0.01); expect(bad).toEqual([]);
});

test('converters: bits, methods and sliders work', async ({ page }) => {
  const w = watchErrors(page);
  await at(page, 'convert');
  const vo = page.locator('.th-table:visible tr').first();
  await page.getByRole('button', { name: 'D3' }).click(); const v1 = await vo.innerText(); await page.waitForTimeout(900); expect(await vo.innerText()).toBe(v1); // choosing a bit stops the count
  await page.getByRole('button', { name: 'D3' }).click(); expect(await vo.innerText()).not.toBe(v1);
  await page.getByRole('button', { name: 'Weighted' }).click(); await slide(page, 'Error of the top bit resistor', 18); await expect(say(page)).toContainText('from 7 to 8 goes down');
  await page.getByRole('button', { name: 'ADC', exact: true }).click(); await expect(say(page)).toContainText('always takes 4 clocks');
  await page.getByRole('button', { name: 'Ramp' }).click(); await expect(say(page)).toContainText('after 11 clocks'); await slide(page, 'Bits n', 8); await expect(say(page)).toContainText('up to 255');
  await page.getByRole('button', { name: 'Flash' }).click(); await expect(say(page)).toContainText('All 15 comparators'); await expect(say(page)).toContainText('1010');
  await expectCleanText(page); w.done();
});

test('timing: flip-flops and counters follow their rules', async ({ page }) => {
  await page.goto('theory.html');
  const r = await page.evaluate(async () => {
    const T = await import('/js/theory/timing.js'), b = (s) => [...s].map(Number), base = { kind: 'ripple', n: 4, mod: 16, down: false, f: 1, tp: 50 }, show = (c, n) => T.count(c, n).map(s => s.v + (s.wrong ? '!' : '')).join(' ');
    const ff = (o) => T.flipflop({ type: 'JK', trigger: 'rise', x: b('01110001110011100'), y: b('00011100110011110'), ...o });
    return {
      up: show(base, 9), down: show({ ...base, down: true }, 2), mod10: show({ ...base, mod: 10 }, 10).slice(-8), sync: show({ ...base, kind: 'sync', mod: 10, down: true }, 3), ring: show({ ...base, kind: 'ring' }, 4), johnson: show({ ...base, kind: 'johnson' }, 8), fmax: T.fmax(base),
      jk: ff({}).notes.map(n => n.words.split(',')[0]), latch: ff({ type: 'D', trigger: 'level', x: b('01011001001100110') }).q.join('').slice(0, 12), clr: ff({ async: true, pre: Array(17).fill(1), clr: Array(17).fill(0) }).q.includes(1), bad: ff({ type: 'SR', x: Array(17).fill(1), y: Array(17).fill(1) }).q.at(-1),
    };
  });
  expect(r).toEqual({ up: '0 1 0! 2 3 2! 0! 4 5 4! 6 7 6! 4! 0! 8 9', down: '0 1! 3! 7! 15 14', mod10: '8! 10! 0', sync: '0 9 8 7', ring: '1 2 4 8 1', johnson: '0 1 3 7 15 14 12 8 0', fmax: 5, jk: ['set', 'Q toggles', 'reset', 'set', 'Q toggles', 'Q stays', 'Q toggles', 'reset'], latch: '001000111100', clr: false, bad: null });
});

test('timing: input waves can be changed, and the counters explain themselves', async ({ page }) => {
  const w = watchErrors(page);
  await at(page, 'timing');
  const cell = page.locator('[data-at="0.2"]'), was = await cell.getAttribute('aria-label');
  await cell.click(); await expect(cell).not.toHaveAttribute('aria-label', was);
  await page.keyboard.press('Enter'); await expect(cell).toHaveAttribute('aria-label', was);
  await page.keyboard.press('ArrowRight'); await expect(page.locator('[data-at="0.3"]')).toBeFocused();
  await page.getByRole('button', { name: 'SR', exact: true }).click(); await page.getByRole('button', { name: 'Latch' }).click(); await expect(say(page)).toContainText('latch is open');
  await page.getByRole('button', { name: 'Counter' }).click(); await expect(say(page)).toContainText('From 7 to 8 the outputs pass through 6, 4 and 0');
  await slide(page, 'Clock', 10); await expect(say(page)).toContainText('too fast');
  await page.getByRole('button', { name: 'Johnson' }).click(); await expect(say(page)).toContainText('8 states');
  await expectCleanText(page);
  await page.getByRole('link', { name: 'Open on the breadboard' }).click(); await expect(page).toHaveURL(/digital\.html\?.*exp=johnson-7474/);
  w.done();
});

test('state machines: every pattern is found, and the equations rebuild the table', async ({ page }) => {
  await page.goto('theory.html');
  const bad = await page.evaluate(async () => {
    const T = await import('/js/theory/fsm.js'), bad = [], val = (str, env) => +str.split(' + ').some(t => t === '1' || (t !== '0' && [...t.matchAll(/(y\d|w)(′?)/g)].every(([, v, p]) => env[v] === (p ? 0 : 1))));
    const w = Array.from({ length: 200 }, (_, i) => (i * i * 7 + (i >> 2) * 5 + (i >> 4)) >> 1 & 1);
    for (let len = 2; len <= 4; len++) for (let v = 0; v < 2 ** len; v++) for (const overlap of [true, false]) for (const mealy of [true, false]) {
      const p = v.toString(2).padStart(len, '0'), mc = T.machine({ pattern: p, overlap, mealy }), r = T.run(mc, w); let str = '';
      const want = w.map(b => { str += b; const hit = str.endsWith(p); if (hit && !overlap) str = ''; return +hit; }), got = mealy ? r.z : r.z.slice(1);
      if (got.some((z, i) => z !== want[i])) bad.push([p, overlap, mealy]);
      for (const ff of ['D', 'JK', 'T']) for (const gray of [true, false]) { const y = T.synth(mc, ff, gray), eq = Object.fromEntries(y.eqs); for (const q of y.rows) { const env = { w: q.b }; for (let j = 0; j < y.n; j++) env['y' + j] = q.from >> j & 1; let to = 0; for (let j = 0; j < y.n; j++) { const c = env['y' + j]; to |= (ff === 'D' ? val(eq['D' + j], env) : ff === 'T' ? c ^ val(eq['T' + j], env) : c ? 1 - val(eq['K' + j], env) : val(eq['J' + j], env)) << j; } if (to !== q.to || val(eq.z, env) !== q.z) bad.push([p, ff, gray]); } }
    }
    return bad;
  });
  expect(bad).toEqual([]);
});

test('state machines: the page follows the pattern, the machine and the input', async ({ page }) => {
  const w = watchErrors(page);
  await at(page, 'fsm');
  await expect(page.locator('.th-node')).toHaveCount(4); await expect(say(page)).toContainText('one clock after 101');
  await page.getByRole('button', { name: 'Mealy' }).click(); await expect(page.locator('.th-node')).toHaveCount(3); await expect(say(page)).toContainText('same clock');
  const field = page.getByLabel('Pattern to find'); await field.fill('12'); await expect(field).toHaveAttribute('aria-invalid', 'true'); await expect(page.locator('.th-node')).toHaveCount(3);
  await field.fill('1101'); await expect(page.locator('.th-node')).toHaveCount(4);
  await page.getByRole('button', { name: 'JK', exact: true }).click(); await expect(page.locator('.th-table:visible')).toContainText('J1');
  const cell = page.locator('[data-at="0.6"]'); await cell.click(); await expect(cell).toHaveAttribute('aria-label', /: 0$/); await expect(say(page)).toContainText('never contains 1101');
  await expectCleanText(page); w.done();
});

test('gates: TTL works as in the book, CMOS paths never fight, fan-out follows the data sheet', async ({ page }) => {
  await page.goto('theory.html');
  const r = await page.evaluate(async () => {
    const T = await import('/js/theory/logic.js'), fan = (d, l) => { const i = T.interfacing(d, l); return [i.fanout, +i.nmh.toFixed(2), +i.nml.toFixed(2)]; };
    const cmos = []; for (const g of ['NOT', 'NAND', 'NOR']) for (const a of [0, 1]) for (const b of [0, 1]) { const { x, p, n } = T.cmos(g, a, b), up = g === 'NAND' ? p.some(Boolean) : p.every(Boolean), down = g === 'NAND' ? n.every(Boolean) : n.some(Boolean); if (up === down || up !== !!x) cmos.push([g, a, b]); }
    return { low: [T.ttlNand(1, 1, 10)].map(q => [q.v.B1, q.v.C2, q.v.X, q.on.Q2, q.on.Q3, q.on.Q4])[0], high: [[0, 0], [0, 1], [1, 0]].map(([a, b]) => { const q = T.ttlNand(a, b, 10); return [q.v.X, q.on.Q2, q.on.Q3, q.on.Q4]; }), cmos, fan: [fan('74', '74'), fan('74LS', '74LS'), fan('74LS', '74'), fan('74LS', '74HC')] };
  });
  expect(r.low[0]).toBeGreaterThan(1.8); expect(r.low[0]).toBeLessThan(2.2); expect(r.low[1]).toBeLessThan(0.9); expect(r.low[2]).toBeLessThan(0.4); expect(r.low.slice(3)).toEqual([true, false, true]);
  for (const h of r.high) { expect(h[0]).toBeGreaterThan(2.4); expect(h.slice(1)).toEqual([false, true, false]); }
  expect(r.cmos).toEqual([]); expect(r.fan).toEqual([[10, 0.4, 0.4], [20, 0.7, 0.3], [5, 0.7, 0.3], [400, -0.8, 0.5]]);
});

test('gates: inputs, gates and families change the page', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto('theory.html#logic'); await expect(page.locator('.th-ckt:visible')).toBeVisible();
  await expect(say(page)).toContainText('turns Q4 on'); await page.getByRole('button', { name: /^A/ }).click(); await expect(say(page)).toContainText('Q3 pulls the output up');
  await page.getByRole('button', { name: 'CMOS' }).click(); await expect(say(page)).toContainText('X is 1'); await page.getByRole('button', { name: 'NOR' }).click(); await expect(say(page)).toContainText('X is 0');
  await page.getByRole('button', { name: 'NOT' }).click(); await expect(page.locator('.th-bits:visible button:visible')).toHaveCount(1);
  await page.getByRole('button', { name: 'Levels and fan-out' }).click(); await expect(say(page)).toContainText('up to 20'); await slide(page, 'Gates it drives', 25); await expect(say(page)).toContainText('too many');
  await page.getByRole('group', { name: 'Drives inputs of' }).getByRole('button', { name: '74HC', exact: true }).click(); await expect(say(page)).toContainText('do not work together');
  await expectCleanText(page); w.done();
});

test('PLA: the connections make the functions asked for', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto('theory.html#pla'); await expect(page.locator('.th-ckt:visible')).toBeVisible();
  const bad = await page.evaluate(async () => {
    const T = await import('/js/theory/pla.js'), bad = [], bits = (m) => [m >> 2 & 1, m >> 1 & 1, m & 1], ones = (f) => Array.from({ length: 8 }, (_, m) => m).filter(m => f >> m & 1);
    for (let f = 0; f < 256; f++) for (const g of [0, 255, f ^ 255, (f * 37 + 11) & 255]) { const t = T.program(ones(f), ones(g)); for (let m = 0; m < 8; m++) if (T.outputOf(t, 0, bits(m)) !== (f >> m & 1) || T.outputOf(t, 1, bits(m)) !== (g >> m & 1)) bad.push([f, g, m]); }
    if (T.program([0], [0, 1, 3]).length !== 2) bad.push('A′B′C′ is not shared');
    return bad;
  });
  expect(bad).toEqual([]);
  await expect(say(page)).toContainText('4 product terms, 2 of them shared');
  await page.getByLabel('F1', { exact: true }).fill('A ^ B'); await expect(say(page)).toContainText("F1 = A′B + AB′"); await expect(page.getByLabel('F1', { exact: true })).toHaveValue('A ^ B');
  await page.getByLabel('F1', { exact: true }).fill('A +'); await expect(page.getByText('not a complete expression')).toBeVisible();
  await page.getByLabel('F1', { exact: true }).fill('D'); await expect(page.getByText('Use only A, B and C.')).toBeVisible();
  await page.getByLabel('F1', { exact: true }).fill('A'); const spot = page.locator('[data-at="5.4"]'); await spot.click(); await page.locator('[data-at="5.6"]').click(); await expect(say(page)).toContainText('F1 = A + C'); await expect(page.getByLabel('F1', { exact: true })).toHaveValue('A + C');
  await expectCleanText(page); w.done();
});

test('junction: charge, field, barrier and current belong together', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto('theory.html#junction');
  const r = await page.evaluate(async () => {
    const { junction, inside, VT, NI } = await import('/js/theory/junction.js'), bad = [], near = (a, b, e = 1e-3) => Math.abs(a - b) <= e * Math.abs(b);
    for (const na of [1e15, 3e16, 1e18]) for (const nd of [1e15, 2e17]) for (const v of [-5, -1, 0, 0.4, 0.55]) {
      const j = junction({ na, nd, v }), h = 1e-5, slope = (junction({ na, nd, v: v + h }).i - junction({ na, nd, v: v - h }).i) / (2 * h); let sum = 0;
      for (let k = 0; k < 2000; k++) sum += inside(j, -j.xp + j.w * (k + 0.5) / 2000).e * j.w / 2000 / 1e4;
      if (!near(sum, j.barrier) || !near(j.xp * na, j.xn * nd) || !near(j.v0, VT * Math.log(na * nd / NI / NI)) || (v >= 0.4 && !near(1 / slope, j.n * VT / j.i))) bad.push([na, nd, v]);
    }
    const at = (v) => junction({ na: 2e16, nd: 5e15, v });
    return { bad, zero: at(0).i, wider: at(-5).w > at(0).w && at(0).w > at(0.5).w, tenfold: junction({ na: 2e17, nd: 5e15, v: 0 }).v0 - at(0).v0 };
  });
  expect(r.bad).toEqual([]); expect(r.zero).toBe(0); expect(r.wider).toBe(true); expect(r.tenfold).toBeCloseTo(0.0599, 3);
  await expect(say(page)).toContainText('No bias'); await slide(page, 'Bias', -3); await expect(say(page)).toContainText('Reverse bias raises'); await slide(page, 'Bias', 0.6); await expect(say(page)).toContainText('diffusion wins');
  for (const view of ['Field', 'Energy bands', 'Potential']) { await page.getByRole('button', { name: view, exact: true }).click(); await expect(page.locator('.th-svg:visible')).toHaveCount(2); await expectCleanText(page); }
  await page.getByLabel('NA, acceptors in P value').fill('4e17'); await page.getByLabel('NA, acceptors in P value').press('Enter'); await expect(page.getByText('4 × 10¹⁷ cm⁻³')).toBeVisible();
  w.done();
});

test('FET: the Q-point fits the hand formula and the gain fits the slope', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto('theory.html#mosfet');
  const r = await page.evaluate(async () => {
    const { solve, device, drain } = await import('/js/theory/mosfet.js'), bad = []; let sat = 0;
    for (const kind of ['enh', 'dep', 'jfet']) for (const bypass of [true, false]) for (const r2 of [2e5, 5e5, 1e6, 3e6]) for (const rs of [300, 1000, 3000]) for (const rd of [500, 2200, 6800]) {
      const s = { kind, k: 2, vth: 2, idss: 8, vp: -4, bypass, vdd: 20, r1: 4e6, r2, rs, rd }, a = solve(s), d = device(s), tag = [kind, bypass, r2, rs, rd].join();
      if (Math.abs(drain(d, a.vgs, a.vds) - a.id) > 1e-9) bad.push('current ' + tag); if (a.region !== 'sat') continue; sat++;
      const A = d.k * rs * rs, B = 2 * d.k * (a.vg - d.vt) * rs + 1, i = (B - Math.sqrt(B * B - 4 * A * d.k * (a.vg - d.vt) ** 2)) / (2 * A); if (Math.abs(i / a.id - 1) > 1e-6) bad.push('hand ' + tag);
      const h = 1e-4, g = -(a.at(h).id - a.at(-h).id) * rd / (2 * h); if (a.vds - a.ov > 0.01 && !(d.jfet && a.vgs > -h) && Math.abs(g / a.gain - 1) > 0.002) bad.push('gain ' + tag);
    }
    return { bad, sat };
  });
  expect(r.bad).toEqual([]); expect(r.sat).toBeGreaterThan(50);
  await expect(say(page)).toContainText('fall 7.27 V and rise 9.40 V'); await slide(page, 'Input (peak)', 900); await expect(say(page)).toContainText('triode region');
  await slide(page, 'RD', 4.3); await expect(say(page)).toContainText('acts as a small resistor'); await slide(page, 'R2', 5); await expect(say(page)).toContainText('Cut-off');
  await page.getByRole('button', { name: 'JFET', exact: true }).click(); await expect(say(page)).toContainText('Saturation'); await page.getByLabel('Also the weakest part').check(); await expect(say(page)).toContainText('weakest part settles at'); await slide(page, 'R2', 7); await expect(say(page)).toContainText('gate junction conducts');
  await expectCleanText(page); w.done();
});

test('diode: a load too small for the formula is read from the curve', async ({ page }) => {
  await page.goto('theory.html#diode'); await page.getByRole('button', { name: 'Rectifier' }).click();
  for (const type of ['Bridge', 'Half wave']) { await page.getByRole('button', { name: type }).click(); await slide(page, 'Load R', 1.7); await expect(page.locator('.th-more:visible')).toContainText('mean of the curve'); await expectCleanText(page); }
});

test('zener: hand answers, the limits and the simulator agree', async ({ page }) => {
  await page.goto('theory.html');
  const r = await page.evaluate(async () => {
    const T = await import('/js/theory/diode.js'), { Circuit, TYPES } = await import('/js/analog/engine.js'), bad = [], base = { vi: 20, r: 470, load: true, rl: 1000, vz: 10, rz: 0, izt: 0.01, izk: 0, izm: 0.03 };
    for (const vi of [8, 15, 25, 50]) for (const r of [100, 470, 2000]) for (const rl of [100, 470, 2000, 5e4]) for (const rz of [0, 15]) for (const load of [true, false]) {
      const s = { ...base, vi, r, rl, rz, load, izk: 0.001 }, z = T.regulate(s), l = T.zenerLimits(s), zone = vi < l.viMin ? 'low' : vi > l.viMax ? 'high' : 'ok', byLoad = (load ? rl : Infinity) < l.rlMin || l.rlMin === Infinity ? 'low' : (load ? rl : Infinity) > l.rlMax ? 'high' : 'ok';
      if (z.zone !== zone || z.zone !== byLoad || Math.abs(z.ir - z.il - z.iz) > 1e-9) bad.push([vi, r, rl, rz, load, z.zone, zone, byLoad].join());
    }
    const sim = [{}, { rl: 300 }, { vi: 30, r: 1000, rl: 2000, vz: 15 }].map(o => { const s = { ...base, rz: 10, ...o }, k = T.zenerCircuit(s), c = new Circuit(); c.els = k.els.map(e => ({ ...structuredClone(TYPES[e.type].def || {}), ...structuredClone(e) })); c.dt = k.dt; c.dcOperatingPoint(); return Math.abs(c.voltageAt(k.probes[0]) - T.regulate(s).vo); });
    const l = T.zenerLimits({ ...base, vi: 40, r: 1000, izm: 0.024 }), g = T.zenerLimits({ ...base, vi: 12, r: 500, vz: 8, rz: 20, load: false });
    return { bad, far: Math.max(...sim), rl: [l.rlMin, l.rlMax], il: [l.ilMin * 1e3, l.ilMax * 1e3], line: g.line * 1e3, reg: g.reg };
  });
  expect(r.bad).toEqual([]); expect(r.far).toBeLessThan(0.05);
  expect(r.rl[0]).toBeCloseTo(333.33, 1); expect(r.rl[1]).toBeCloseTo(1666.67, 1); expect(r.il[0]).toBeCloseTo(6, 6); expect(r.il[1]).toBeCloseTo(30, 6); expect(r.line).toBeCloseTo(38.46, 1); expect(r.reg).toBeCloseTo(19.23, 1);
});

test('zener: the page follows the load and the supply', async ({ page }) => {
  const w = watchErrors(page);
  await at(page, 'diode'); await page.getByRole('button', { name: 'Zener', exact: true }).click(); await expect(say(page)).toContainText('from 484 Ω to 1.63 kΩ');
  await slide(page, 'RL', 2); await expect(say(page)).toContainText('gets no current'); await page.getByLabel('Load connected').uncheck(); await expect(say(page)).toContainText('overheats');
  for (const by of ['Load current', 'Supply', 'Load R']) { await page.getByRole('button', { name: by, exact: true }).click(); await expect(page.locator('.th-svg:visible')).toHaveCount(2); await expectCleanText(page); }
  await slide(page, 'Supply VI', 0); await expect(say(page)).toContainText('The supply must be at least'); await expectCleanText(page); w.done();
});

test('response: poles, exact curve and the simulator agree', async ({ page }) => {
  await page.goto('theory.html');
  const r = await page.evaluate(async () => {
    const { stage, analyse, outputFirst } = await import('/js/theory/response.js'), { Circuit, TYPES, G, acSweep } = await import('/js/analog/engine.js'), bad = [], far = [];
    for (const rl of [100, 1000, 1e4]) for (const rs of [50, 500, 5000]) for (const cmu of [1e-15, 2e-14, 1e-12]) for (const ccs of [1e-15, 1e-12]) {
      const q = stage('ce', { ic: 1e-3, beta: 100, rs, rl, cpi: 1e-13, cmu, ccs }), a = analyse(q), o = outputFirst(q), yes = o === 'always' || (o.above ? rl > o.above : o.below ? rl < o.below : false); if (yes !== a.pout < a.pin || a.p1 > Math.min(a.pin, a.pout) * 1.0001 || (a.f3 && Math.abs(a.mag(a.f3) / a.a0 - Math.SQRT1_2) > 1e-6)) bad.push([rl, rs, cmu, ccs].join());
    }
    const P = (y) => [0, y * G], two = (type, a, b, o) => ({ type, p: [P(a), P(b)], ...o }); // ground 0, supply 1, source 2, gate 3, drain 4
    for (const t of [{ kind: 'load', gm: 2e-3, rd: 5000, cl: 1e-12 }, { kind: 'miller', gm: 4e-3, rd: 3000, rs: 1000, cf: 5e-13 }]) {
      const vov = 0.2, k = t.gm / 0.4, id = k * vov * vov, c = new Circuit();
      c.els = [{ type: 'GND', p: [P(0)] }, two('V', 0, 1, { value: id * t.rd + 4 }), two('AC', 0, 2, { amp: 1e-3, freq: 1e6, offset: 1 + vov, wave: 'sine' }), two('R', 2, 3, { value: t.rs || 1e-3 }), two('R', 1, 4, { value: t.rd }), { type: 'NMOS', k, vt: 1, p: [P(3)], terms: [P(3), P(4), P(0)] }, ...(t.cl ? [two('C', 4, 0, { value: t.cl })] : []), ...(t.cf ? [two('C', 3, 4, { value: t.cf })] : [])].map(e => ({ ...structuredClone(TYPES[e.type]?.def || {}), ...e }));
      c.dt = 1e-9; c.dcOperatingPoint(); const ro = 1 / (0.01 * id), a = analyse(stage(t.kind, { ...t, gm: t.gm * (1 + 0.01 * c.voltageAt(P(4))), rd: t.rd * ro / (t.rd + ro) })), fs = [0.01, 1, 10, 300].map(x => x * a.p1); // the simulator's FET has λ = 0.01
      acSweep(c, c.els.find(e => e.type === 'AC'), fs, [P(4)]).forEach((q, i) => far.push(Math.abs(Math.hypot(...q.v[0]) / a.mag(fs[i]) - 1)));
    }
    const m = analyse(stage('miller', { gm: 1e-3, rd: 1e4, rs: 1000, cf: 1e-12 })); return { bad, far: Math.max(...far), m: [m.cIn * 1e12, m.cOut * 1e12, m.pin / 1e6, m.pout / 1e6, m.p1 / 1e6] };
  });
  expect(r.bad).toEqual([]); expect(r.far).toBeLessThan(0.001); [11, 1.1, 14.4686, 14.4686, 7.5788].forEach((v, i) => expect(r.m[i]).toBeCloseTo(v, 3));
});

test('response: the page follows the capacitors', async ({ page }) => {
  const w = watchErrors(page);
  await at(page, 'response'); await expect(say(page)).toContainText('up to the pole at 31.8 MHz'); await slide(page, 'CL', -11); await expect(say(page)).toContainText('pole at 3.18 MHz');
  const box = page.getByLabel('CL value'); await expect(box).toHaveValue('10p'); await box.fill('80f'); await box.press('Enter'); await expect(say(page)).toContainText('pole at 398 MHz');
  await page.getByRole('button', { name: 'Miller effect' }).click(); await expect(say(page)).toContainText('loads the input like 1.1 pF'); await page.getByRole('button', { name: 'After Miller' }).click(); await expect(page.locator('.th-diagram:visible')).toContainText('110 fF');
  await slide(page, 'gm', -4); await slide(page, 'RD', 2); await slide(page, 'RS', 1); await expect(say(page)).toContainText('never falls by 3 dB'); await expectCleanText(page);
  await page.getByRole('button', { name: 'CE stage' }).click(); await expect(say(page)).toContainText('the base node limits'); await slide(page, 'RS', 1); await expect(say(page)).toContainText('the collector node limits'); await expectCleanText(page); w.done();
});

test('Theory opens on cards by course, and every card opens its topic @phone', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto('theory.html');
  await expect(page.locator('h1:visible')).toHaveText('Theory');
  await expect(page.locator('.th-course h2')).toHaveText([/Analog Electronics I.*EEE 2101/, /Digital Electronics.*EEE 2103/, /Solid State Physics.*EEE 2105/, /Electromechanical Energy Conversion I.*EEE 2107/, /Signals and Systems.*EEE 2109/, /Differential Equations.*MAT 2111/]);
  const cards = await page.locator('.th-course .pick').evaluateAll((a) => a.map((x) => [x.getAttribute('href'), x.querySelector('b').textContent]));
  expect(cards).toHaveLength(31);
  for (const [href, title] of cards) {
    await page.goto('theory.html');
    await page.locator(`.pick[href="${href}"]`).click();
    await expect(page.locator('h1:visible')).toHaveText(title);
    await expect(page.locator(href.startsWith('#') ? '#topic section:visible svg' : '#hwView h2, #hwView h3, #hwView svg').first()).toBeVisible();
  }
  await page.goto('theory.html#pla');
  await page.getByRole('link', { name: 'All topics' }).click();
  await expect(page.locator('h1:visible')).toHaveText('Theory');
  w.done();
});
