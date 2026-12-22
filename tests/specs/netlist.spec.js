// The PSpice netlist page: the numbers against formulas, and the page itself.
const { test, expect } = require('@playwright/test');
const { watchErrors, openWith } = require('./helpers.js');

// runs netlists in the page; at(kind, trace, x) reads a curve of the last one
const solve = async (page, fn) => {
  await page.goto('about.html');
  return page.evaluate(async (src) => {
    const { run, check } = await import('/js/netlist/run.js'), { reader } = await import('/js/netlist/traces.js'); let r;
    const go = (...lines) => { r = run(['test', ...lines, '.END'].join('\n')); const e = r.notes.find(n => n.kind === 'error'); if (e) throw new Error(`${e.line}: ${e.text}`); return r; };
    const at = (kind, text, x, k = 0) => { const c = reader(r, kind).get(text).run(k); let i = 0; while (i < c.x.length - 2 && c.x[i + 1] < x) i++; return c.y[i] + (c.y[i + 1] - c.y[i]) * (x - c.x[i]) / (c.x[i + 1] - c.x[i]); };
    const volt = (n, k = 0) => r.ops[k].volts.find(([m]) => m === n)[1], part = (d, q) => r.ops[0].parts.find(p => p.name === d).rows.find(t => t[0] === q)[1];
    const notes = (...lines) => check(['test', ...lines].join('\n')).notes.map(n => `${n.kind} ${n.line} ${n.text}`);
    return (new Function('go', 'at', 'volt', 'part', 'notes', `return (${src})(go, at, volt, part, notes)`))(go, at, volt, part, notes);
  }, fn.toString());
};
const near = (got, want, tol = 1e-3) => expect(Math.abs(got - want), `${got} should be ${want}`).toBeLessThanOrEqual(tol * Math.abs(want));

test('bias point, .TF, parameters and subcircuits', async ({ page }) => {
  const r = await solve(page, (go, at, volt) => {
    const out = {}; const t = go('VIN 1 0 9', 'R1 1 2 2.2k', 'R2 2 0 3.3k', '.TF V(2) VIN'); out.v = volt('2'); out.i = t.ops[0].sources[0][1]; out.tf = t.tfs[0];
    go('.PARAM A=2 B={A*3} C={SQRT(B+3)}', 'V1 1 0 {B}', 'R1 1 2 {C*1k}', 'R2 2 0 3k'); out.param = volt('2');
    go('.SUBCKT DIV A B PARAMS: R=1k K=1', 'R1 A B {R}', 'R2 B 0 {R*K}', '.ENDS', 'V1 1 0 12', 'X1 1 2 DIV PARAMS: K=2', 'X2 1 3 DIV'); out.sub = [volt('2'), volt('3')];
    go('V1 1 0 2', 'V2 2 0 3', 'R1 1 0 1k', 'R2 2 0 1k', 'E1 4 0 POLY(2) 1 0 2 0 1 2 3 4 5 6', 'R4 4 0 1k', 'VM 5 0 0', 'I1 0 5 2m', 'F1 0 6 VM 10', 'R6 6 0 100', 'H1 7 0 VM 500', 'R7 7 0 1k'); out.ctl = [volt('4'), volt('6'), volt('7')]; return out;
  });
  near(r.v, 5.4); near(r.i, -9 / 5500); near(r.tf.gain, 0.6); near(r.tf.rin, 5500); near(r.tf.rout, 1320); near(r.param, 3); near(r.sub[0], 8); near(r.sub[1], 6);
  near(r.ctl[0], 1 + 2 * 2 + 3 * 3 + 4 * 4 + 5 * 6 + 6 * 9); near(r.ctl[1], 2); near(r.ctl[2], 1);
});

test('MOSFET, JFET and switch follow their equations', async ({ page }) => {
  const r = await solve(page, (go, at, volt, part) => {
    const n = '.MODEL N NMOS(KP=50u VTO=1 LAMBDA=0.02 GAMMA=0.5 PHI=0.6)', out = {};
    go('M1 1 2 0 0 N W=20u L=2u', 'V1 1 0 5', 'V2 2 0 3', n); out.sat = part('M1', 'ID'); out.gm = part('M1', 'GM'); go('M1 1 2 0 0 N W=20u L=2u', 'V1 1 0 1', 'V2 2 0 3', n); out.tri = part('M1', 'ID');
    go('M1 1 2 0 3 N W=20u L=2u', 'V1 1 0 5', 'V2 2 0 3', 'VB 3 0 -2', n); out.body = part('M1', 'ID'); go('M1 1 2 3 3 P W=20u L=2u', 'VDD 3 0 5', 'V1 1 0 0', 'V2 2 0 2', '.MODEL P PMOS(KP=50u VTO=-1)'); out.p = part('M1', 'ID');
    go('J1 1 2 0 J', 'V1 1 0 10', 'V2 2 0 -1', '.MODEL J NJF(BETA=1m VTO=-3 LAMBDA=0.01)'); out.j = part('J1', 'ID');
    const sw = (v) => { go('S1 1 0 2 0 S', 'V1 3 0 10', 'R1 3 1 1k', 'V2 2 0 ' + v, '.MODEL S VSWITCH(RON=10 ROFF=1MEG VON=4 VOFF=1)'); return volt('1'); }; out.sw = [sw(5), sw(0)]; return out;
  });
  const K = 500e-6; near(r.sat, K / 2 * 4 * 1.1); near(r.gm, K * 2 * 1.1); near(r.tri, K * 1.5 * 1.02); near(r.body, K / 2 * (3 - 1 - 0.5 * (Math.sqrt(2.6) - Math.sqrt(0.6))) ** 2 * 1.1); near(r.p, -K / 2 * 4); near(r.j, 4.4e-3); near(r.sw[0], 100 / 1010); near(r.sw[1], 10 / 1.001);
});

test('AC and transient against formulas', async ({ page }) => {
  const r = await solve(page, (go, at) => {
    const out = {}; go('V1 1 0 AC 1 PULSE(0 10 0 1n 1n 1 2)', 'R1 1 2 1k', 'C1 2 0 1u', '.AC DEC 50 1 100k', '.TRAN 10u 5m');
    out.db = at('ac', 'VDB(2)', 1000); out.deg = at('ac', 'P(V(2)/V(1))', 1000); out.z = at('ac', '-V(1)/I(V1)', 1000); out.rc = at('tran', 'V(2)', 1e-3); out.area = at('tran', 'S(I(C1))', 5e-3);
    go('V1 1 0 SIN(1 2 1k)', 'R1 1 0 50', '.TRAN 5u 5m'); out.rms = at('tran', 'RMS(V(1))', 5e-3); out.w = at('tran', 'AVG(W(R1))', 5e-3);
    go('C1 1 0 1u', 'R1 1 0 1k', '.IC V(1)=5', '.TRAN 10u 3m'); out.ic = at('tran', 'V(1)', 1e-3);
    go('V1 1 0 AC 1', 'RS 1 2 1m', 'L1 2 0 1', 'L2 3 0 4', 'K1 L1 L2 0.9999', 'RL 3 0 1MEG', '.AC LIN 2 1k 1.1k'); out.k = at('ac', 'V(3)', 1000); return out;
  });
  const w = 2 * Math.PI; near(r.db, -10 * Math.log10(1 + w * w), 2e-3); near(r.deg, -Math.atan(w) * 180 / Math.PI, 2e-3); near(r.z, Math.hypot(1000, 1000 / w), 2e-3); near(r.rc, 10 * (1 - Math.exp(-1))); near(r.area, 1e-5 * (1 - Math.exp(-5))); near(r.rms, Math.sqrt(3), 2e-3); near(r.w, 3 / 50, 2e-3); near(r.ic, 5 * Math.exp(-1), 2e-3); near(r.k, 2, 2e-3);
});

test('mistakes are named with their line', async ({ page }) => {
  const r = await solve(page, (go, at, volt, part, notes) => [
    notes('V1 1 0 5', 'R1 1 0 1 K'), notes('V1 1 0 5', 'R1 1 0 10M'), notes('V1 1 0 5', 'D1 1 0 XYZ'), notes('V1 1 0 5', 'C1 1 2 1u', 'C2 2 0 1u'), notes('V1 1 0 5', 'V2 1 0 6'), notes('V1 1 2 5', 'R1 1 2 1k'), notes('V1 1 0 5', 'R1 1 2 1k'), notes('V1 1 0 5', 'R1 1 0 1k', 'R1 1 0 2k'), notes('V1 1 0 5', 'R1 1 0 {RX}'), notes('V1 1 0 AC 1', 'R1 1 0 1k', '.AC DEC 10 1k 1M'), notes('V1 1 0 5', 'R1 1 0 1k', '.DC V9 0 5 1')].map(l => l[0]));
  const want = [/^error 3 .*without a space/, /^warn 3 .*MEG/, /^error 3 .*XYZ is not defined/, /^error 3 Node 2 is floating/, /^error 3 V2 closes a loop/, /^error 0 No part is connected to node 0/, /^error 3 Node 2 has only one connection/, /^error 4 R1 is there twice/, /^error 3 .*RX has no value/, /^error 4 .*MEG/, /^error 4 .*V9 is not a source/];
  want.forEach((w, i) => expect(r[i]).toMatch(w));
});

const done = (page) => expect(page.locator('#status')).toHaveText(/^Done/, { timeout: 15000 });

test('every example runs and draws', async ({ page }) => {
  test.setTimeout(60000);
  const w = watchErrors(page); await page.goto('netlist.html'); await done(page);
  const n = await page.locator('#example option').count(); expect(n).toBeGreaterThan(10);
  for (let k = 0; k < n - 1; k++) {
    await page.selectOption('#example', String(k)); await done(page); await expect(page.locator('#notes li')).toHaveCount(0);
    const tabs = page.locator('.nl-tabs button'), many = await tabs.count();
    for (let t = 0; t < Math.max(1, many); t++) { if (many) await tabs.nth(t).click(); await expect(page.locator('#view .nl-line, #view table').first()).toBeVisible(); expect(await page.locator('#view').innerText()).not.toMatch(/NaN|undefined|Infinity/); }
  }
  w.done();
});

test('traces, zoom, steps and the file buttons', async ({ page }) => {
  const w = watchErrors(page); await page.goto('netlist.html'); await done(page);
  const type = async (t) => { await page.fill('#code', t); await page.click('#run'); await done(page); };
  await type('mine\nV1 1 0 SIN(0 5 1k)\nR1 1 2 1k\nR2 2 0 {RX}\n.PARAM RX=1k\n.STEP PARAM RX LIST 1k 3k\n.TRAN 5u 4m\n.PROBE V(2)\n.END');
  await expect(page.locator('.nl-line:not(.dash)').first()).toBeVisible(); await expect(page.locator('.nl-fig text', { hasText: 'RX = 3k' })).toHaveCount(1); await expect(page.locator('#view table').first()).toContainText('3.75 V');
  await page.fill('#traceBox', 'I(R9)'); await page.keyboard.press('Enter'); await expect(page.locator('.nl-problem').first()).toHaveText('There is no part R9.');
  await page.fill('#traceBox', 'I(R1)'); await page.keyboard.press('Enter'); await expect(page.locator('.nl-fig')).toHaveCount(2); await expect(page.locator('.nl-chip')).toHaveCount(2);
  const b = await page.locator('.nl-fig svg').first().boundingBox(); await page.mouse.move(b.x + b.width * 0.3, b.y + 100); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.5, b.y + 110, { steps: 4 }); await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Full range' })).toBeVisible(); await page.mouse.move(b.x + b.width * 0.4, b.y + 120); await expect(page.locator('.th-tip').first()).toContainText('Time'); await page.getByRole('button', { name: 'Full range' }).click(); await expect(page.getByLabel('X axis to')).toHaveValue('4m');
  await page.getByLabel('X axis', { exact: true }).fill('V(1)'); await page.keyboard.press('Enter'); await expect(page.locator('.nl-fig text', { hasText: 'V(1) (V)' })).toHaveCount(2);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as CSV' }).click()]); expect(csv.suggestedFilename()).toBe('mine-tran.csv');

  // an example does not lose the user's own text, and a reload keeps it
  await page.selectOption('#example', '0'); await done(page); await page.click('#back'); await done(page); await expect(page.locator('#code')).toHaveValue(/^mine\n/); await page.reload(); await done(page); await expect(page.locator('#code')).toHaveValue(/^mine\n/);

  // Schematics style: the .cir names the .net beside it
  await page.setInputFiles('#file', [{ name: 'Lab.cir', mimeType: 'text/plain', buffer: Buffer.from('* C:\\lab\\Lab.sch\r\n\r\n.OP\r\n.INC "Lab.net"\r\n.INC "Lab.als"\r\n.probe\r\n.END\r\n') }, { name: 'Lab.net', mimeType: 'text/plain', buffer: Buffer.from('* Schematics Netlist *\r\nR_R1         $N_0001 $N_0002  1k  \r\nR_R2         0 $N_0002  4k  \r\nV_V1         $N_0001 0 10V\r\n') }, { name: 'Lab.als', mimeType: 'text/plain', buffer: Buffer.from('* Schematics Aliases *\r\n.ALIASES\r\n') }]);
  await done(page); await expect(page.locator('#view table').first()).toContainText('8 V');

  await page.fill('#code', 'x\nV1 1 0 5\nR1 1 2 1k\n.END'); await page.click('#run'); await expect(page.locator('#notes li.error')).toContainText('Node 2 has only one connection'); await page.locator('#notes button').first().click(); expect(await page.evaluate(() => { const c = document.querySelector('#code'); return c.value.slice(c.selectionStart, c.selectionEnd); })).toBe('R1 1 2 1k');
  w.done();
});

test('a long run can be stopped', async ({ page }) => {
  await openWith(page, 'netlist.html', { 'bn-netlist': { text: 'long\nV1 1 0 SIN(0 5 1MEG)\nR1 1 2 1k\nD1 2 0 D1N4148\n.TRAN 10n 10m 0 10n\n.END' } });
  await expect(page.locator('#run')).toHaveText('Stop'); await expect(page.locator('#status')).toHaveText(/Transient, \d+%/); await page.click('#run'); await expect(page.locator('#status')).toHaveText('Stopped'); await expect(page.locator('#run')).toHaveText('Run');
});
