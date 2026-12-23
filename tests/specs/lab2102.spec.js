// The circuit simulation lab: rectifiers, clippers, clampers, characteristics, amplifiers and the adapter.
// Every value is worked out by hand from the textbook formula, not copied from the simulator.
const { test, expect } = require('@playwright/test');
const { watchErrors, openWith } = require('./helpers');

// run one experiment for a number of screens and return min, max and mean of each meter over the last screen
async function run(page, id, settings = {}, screens = 3) {
  return page.evaluate(async ([id, settings, screens]) => {
    const { AEXPERIMENTS } = await import('/js/analog/aexperiments.js');
    const { AnalogTrainer, DEFAULT_SETTINGS } = await import('/js/analog/atrainer.js');
    const e = AEXPERIMENTS.find(x => x.id === id), t = new AnalogTrainer();
    t.load({ parts: e.parts, wires: e.wires, settings: { ...DEFAULT_SETTINGS(), ...structuredClone(e.settings), ...settings } });
    t.window = e.window; t.compile();
    const sum = {}, n = 600 * screens;
    for (let i = 0; i < n; i++) {
      if (!t.circuit.step()) throw new Error(t.circuit.error);
      if (i < n - 600) continue;
      for (const [k, v] of Object.entries(t.readings())) if (typeof v === 'number') { const s = sum[k] ??= { min: Infinity, max: -Infinity, sq: 0, avg: 0 }; s.min = Math.min(s.min, v); s.max = Math.max(s.max, v); s.avg += v / 600; s.sq += v * v / 600; }
    }
    return { ...sum, issues: t.liveIssues().map(i => i.text) };
  }, [id, settings, screens]);
}
const near = (x, want, tol) => { expect(x).toBeGreaterThan(want - tol); expect(x).toBeLessThan(want + tol); };

test.beforeEach(async ({ page }) => { await page.goto('about.html'); });

test('every breadboard experiment uses holes that exist, once each, and has an expected result', async ({ page }) => {
  const bad = await page.evaluate(async () => {
    const { AEXPERIMENTS } = await import('/js/analog/aexperiments.js');
    const { AnalogTrainer, partHoles, APADS, parsePoint, railHasHole, RAIL_ROWS } = await import('/js/analog/atrainer.js');
    const out = [];
    for (const e of AEXPERIMENTS) {
      const t = new AnalogTrainer(), seen = new Set();
      t.load({ parts: e.parts, wires: e.wires });
      if (t.parts.length !== e.parts.length || t.wires.length !== e.wires.length) out.push(e.id + ' lost a part or wire');
      if (!e.expect || !e.aim || !e.theory || !e.schematic.length) out.push(e.id + ' has an empty text');
      for (const h of [...t.parts.flatMap(partHoles), ...t.wires.flatMap(w => [w.a, w.b])]) {
        if (APADS[h]) continue;
        const p = parsePoint(h);
        if (RAIL_ROWS.includes(p.row) && !railHasHole(p.col)) out.push(`${e.id}: ${h} does not exist`);
        if (seen.has(h)) out.push(`${e.id}: ${h} used twice`);
        seen.add(h);
      }
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test('rectifiers: peak, average and ripple', async ({ page }) => {
  // centre tap: 9√2 less one diode drop
  let r = await run(page, 'centre-tap');
  near(r.ch2.max, 9 * Math.SQRT2 - 0.7, 0.2); near(r.dmm.avg, 2 * r.ch2.max / Math.PI, 0.4); expect(r.issues).toEqual([]);
  // bridge: 12√2 less two drops; with 100 µF the ripple is a little under I / (2fC)
  r = await run(page, 'bridge');
  near(r.ch2.max, 12 * Math.SQRT2 - 1.4, 0.2); near(Math.sqrt(r.acv.sq), 12, 0.1);
  r = await run(page, 'bridge', { s1: true });
  const ripple = r.ch2.max - r.ch2.min, limit = r.dmm.avg / 1000 / (2 * 50 * 100e-6);
  expect(ripple).toBeLessThan(limit); expect(ripple).toBeGreaterThan(0.7 * limit);
});

test('the adapter holds 5 V at both loads, and a 7805 stands a capacitor on its output', async ({ page }) => {
  for (const s1 of [false, true]) {
    const r = await run(page, 'dc-adapter', { s1 });
    near(r.ch2.min, 5, 0.01); near(r.ch2.max, 5, 0.01); near(r.a1.avg, 5 / 470, 1e-4);
    expect(r.ch1.max - r.ch1.min).toBeGreaterThan(s1 ? 0.6 : 0.1); expect(r.ch1.min).toBeGreaterThan(7);
    expect(r.issues).toEqual([]);
  }
});

test('clippers and clampers cut and shift at the bias plus one diode drop', async ({ page }) => {
  let r = await run(page, 'clipper-series'); near(r.ch2.max, 10 - 3 - 0.7, 0.15); near(r.ch2.min, 0, 0.3);
  r = await run(page, 'clipper-bias'); near(r.ch2.max, 4 + 0.7, 0.15); near(r.ch2.min, -(6 + 0.7), 0.15);
  r = await run(page, 'clipper-bias', { s2: false }); near(r.ch2.min, -10, 0.05);
  r = await run(page, 'clamper', { s1: true, s2: false }); near(r.ch2.min, -0.6, 0.15); near(r.ch2.max - r.ch2.min, 10, 0.1);
  r = await run(page, 'clamper', { s1: true, s2: false, var1: 3 }); near(r.ch2.min, 3 - 0.6, 0.15);
  r = await run(page, 'clamper', { s1: false, s2: true }); near(r.ch2.max, 0.6, 0.15);
});

test('transistor characteristics: IE = IC + IB in all three connections', async ({ page }) => {
  const ce = await run(page, 'bjt-ce', {}, 1), cc = await run(page, 'bjt-cc', {}, 1), cb = await run(page, 'bjt-cb', {}, 1);
  near(ce.a1.avg, (5.7 - ce.dmm.avg) / 100e3, 1e-7);
  near(cc.a2.avg, ce.a2.avg + ce.a1.avg, 1e-5);
  near(cc.dmm.avg, 5 - ce.dmm.avg, 0.01);
  const alpha = cb.a2.avg / cb.a1.avg, beta = ce.a2.avg / ce.a1.avg;
  near(alpha, beta / (beta + 1), 0.002);
});

test('filters and amplifiers: cut-off, resonance and gain', async ({ page }) => {
  const plot = (id, s1) => page.evaluate(async ([id, s1]) => {
    const { AEXPERIMENTS } = await import('/js/analog/aexperiments.js'), { DEFAULT_SETTINGS } = await import('/js/analog/atrainer.js'), { bode } = await import('/js/analog/analyse.js');
    const e = AEXPERIMENTS.find(x => x.id === id), r = bode({ parts: e.parts, wires: e.wires, settings: { ...DEFAULT_SETTINGS(), ...structuredClone(e.settings), s1 } }, { f0: 10, f1: 1e7 });
    return { gain: 10 ** (r.peak.db / 20), f: r.peak.f, cross: r.cross.map(c => c.f) };
  }, [id, s1]);
  let r = await plot('band-pass'); near(r.gain, 1 / 1.011, 0.01); near(Math.sqrt(r.cross[0] * r.cross[1]), 1591.5, 30);
  r = await plot('band-stop'); near(Math.sqrt(r.cross[0] * r.cross[1]), 1591.5, 30);
  r = await plot('tuned-amp'); near(r.f, 1 / (2 * Math.PI * Math.sqrt(1e-3 * 10e-9)), 800); expect(r.f / (r.cross[1] - r.cross[0])).toBeGreaterThan(10);
  r = await plot('ce-design', false); near(r.gain, (1000 * 10000 / 11000) / 565, 0.05);
  r = await plot('ce-design', true); expect(r.gain).toBeGreaterThan(150); expect(r.gain).toBeLessThan((1000 * 10000 / 11000) / (0.02585 / 5.8e-3));
});

test('Check passes the reference build and catches a diode put in backwards', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto('index.html?exp=half-wave&view=reference');
  await page.locator('#refHost').locator('..').getByRole('button', { name: 'Unlock and edit' }).click();
  const check = async (text) => { await page.locator('.topbar [data-mt="check"]').click(); await expect(page.locator('#checkOut')).toContainText(text); };
  await check('Your circuit works');
  await page.evaluate(() => { const k = 'bn-al-half-wave', d = JSON.parse(localStorage.getItem(k)); const p = d.parts.find(x => x.type === 'D'); p.holes.reverse(); localStorage.setItem(k, JSON.stringify(d)); });
  await page.goto('index.html?exp=half-wave&view=practice');
  await check('opposite sign');
  w.done();
});

test('a battery and a transformer can be placed, changed and shared', async ({ page }) => {
  const w = watchErrors(page);
  await openWith(page, 'index.html', { 'bn-tour-done': '1' });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bn-al-free') || '{"parts":[]}').parts);
  const tap = async (hole) => {
    const at = await page.evaluate(async (h) => { const { pointXY } = await import('/js/analog/atrainer.js'); const s = document.querySelector('#myHost svg'), p = pointXY(h), q = new DOMPoint(p.x, p.y).matrixTransform(s.getScreenCTM()); return [q.x, q.y]; }, hole);
    await page.mouse.click(...at);
  };
  for (const [name, hole] of [['Battery', 'c10'], ['Centre-tap transformer', 'e30']]) {
    await page.locator('.part-row', { hasText: name }).first().click();
    await tap(hole);
  }
  await expect.poll(async () => (await saved()).map(p => p.type).sort().join()).toBe('BAT,XFMR');
  await page.keyboard.press('Escape');
  await page.locator('#myHost g.apart').last().click();
  const field = page.locator('.insp input');
  await field.fill('9'); await field.press('Enter');
  await expect.poll(async () => (await saved()).some(p => p.value === 9)).toBe(true);
  await page.reload();
  await expect(page.locator('#myHost g.apart')).toHaveCount(2);
  // the same board through a share link
  const code = await page.evaluate(async () => (await import('/js/shared/share.js')).encodeCircuit(JSON.parse(localStorage.getItem('bn-al-free'))));
  const back = await page.evaluate(async (c) => (await import('/js/shared/share.js')).decodeCircuit(c), code);
  expect(back.parts.map(p => p.type).sort()).toEqual(['BAT', 'XFMR']);
  w.done();
});

test('Find the fault names the part in every explanation', async ({ page }) => {
  await page.goto('index.html?exp=divider');
  await page.getByText('Find the fault').first().click();
  const task = page.locator('#myTask');
  for (let i = 0; i < 12; i++) { // the fault is random, so look at a dozen
    await task.getByRole('button', { name: 'Show me' }).click();
    await expect(task.locator('.note')).toContainText('The fault:');
    await expect(task.locator('.note')).not.toContainText(/undefined|null|NaN/);
    await task.getByRole('button', { name: 'New fault' }).click();
  }
});
