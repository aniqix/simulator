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
