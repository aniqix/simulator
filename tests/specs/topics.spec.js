// The topics for solid state, machines, signals, differential equations, amplifiers and the UART:
// their numbers agree with known answers, and every control can be moved from end to end.
const { test, expect } = require('@playwright/test');
const { watchErrors, expectCleanText } = require('./helpers');

const IDS = ['model', 'pushpull', 'uart', 'crystal', 'zone', 'drude', 'heatcap', 'load', 'three', 'convolve', 'step', 'delay', 'fourier', 'phasor', 'field', 'damping', 'heat', 'special'];
const at = async (page, topic) => { await page.goto('theory.html#' + topic); await expect(page.locator('#topic section:visible svg').first()).toBeVisible(); };
const slide = (page, label, v) => page.locator('section:visible').getByRole('slider', { name: label, exact: true }).evaluate((i, x) => { i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const say = (page) => page.locator('.th-say:visible');
// runs in the page with the topic's own module
const sums = async (page, topic, f) => { await page.goto('theory.html'); return page.evaluate(`import('/js/theory/topic-${topic}.js').then(${f})`); };
const close = (list, digits = 6) => { for (const [got, want] of list) expect(got).toBeCloseTo(want, digits); };

for (const id of IDS) test(`${id}: every control from end to end @phone`, async ({ page }) => {
  const w = watchErrors(page);
  await at(page, id);
  const bad = await page.evaluate(async () => {
    const sec = [...document.querySelectorAll('#topic section')].find((x) => !x.hidden), out = new Set(), wait = () => new Promise((r) => setTimeout(r, 4));
    const look = (what) => { if (/\b(NaN|Infinity|undefined|null)\b|<\/?su[bp]>/.test(sec.innerText)) out.add('text: ' + what); for (const n of sec.querySelectorAll('svg *')) for (const a of n.attributes) if (/NaN|Infinity|undefined/.test(a.value)) out.add(`${n.tagName} ${a.name}: ${what}`); if (document.documentElement.scrollWidth > innerWidth) out.add('too wide: ' + what); };
    const tops = [...sec.querySelectorAll('.th-top button')];
    for (const top of tops.length ? tops : [null]) {
      top?.click(); await wait(); look(top?.textContent);
      for (const b of [...sec.querySelectorAll('.th-side button, .th-side input[type=checkbox]')]) if (b.isConnected) { b.click(); await wait(); look(b.textContent); }
      for (const end of ['min', 'max']) for (const r of [...sec.querySelectorAll('input[type=range]')]) if (r.offsetParent) { r.value = r[end]; r.dispatchEvent(new Event('input', { bubbles: true })); await wait(); look(`${top?.textContent} ${r.ariaLabel} ${end}`); }
    }
    return [...out];
  });
  expect(bad).toEqual([]); await expectCleanText(page); w.done();
});

test('convolution: known shapes, the area rule and the discrete sum', async ({ page }) => {
  close(await sums(page, 'convolve', `(m) => { const p = (w) => ({ kind: 'pulse', w }), d = (w) => ({ kind: 'decay', w }), r = { kind: 'ramp', w: 2 }; let area = 0; for (let k = 0; k < 2000; k++) area += m.integral(r, p(1.5), (k + 0.5) * 0.002) * 0.002 + 0;
    return [[m.integral(p(2), p(1), 0.4), 0.4], [m.integral(p(2), p(1), 1.7), 1], [m.integral(p(2), p(1), 2.75), 0.25], [m.integral(p(2), d(1), 3.5), Math.exp(-1.5) - Math.exp(-3.5)], [m.integral(d(2), d(2), 3), 3 * Math.exp(-1.5)], [m.integral(p(2), p(1), -1), 0], [m.total(p(4), p(3), 2), 3], [m.total(p(4), p(3), 5), 1], [m.total(p(4), p(3), 6), 0], [m.total(d(1), d(3), 2), 4 / 9]]; }`));
  close(await sums(page, 'step', `(m) => { let a = 0; for (let k = 0; k < 4000; k++) a += m.impulse(1.3, (k + 0.5) * 0.001) * 0.001; return [[a, m.step(1.3, 4)], [m.step(1, 1), 0.6321205588], [m.step(1, -1), 0]]; }`));
});

test('difference equation: closed forms and poles', async ({ page }) => {
  close(await sums(page, 'delay', `(m) => { const y = m.run(2, 0.8, 0, (n) => (n ? 0 : 1)), s = m.run(1, 0.5, 0.2, () => 1), f = m.run(1, 1, 1, (n) => (n ? 0 : 1)), z = m.poles(1.2, -0.5); return [[y[5], 2 * 0.8 ** 5], [s[20], 1 / 0.3], [f[10], 89], [z[0][0] ** 2 + z[0][1] ** 2, 0.5], [m.poles(0.5, 0.2)[0][0] * m.poles(0.5, 0.2)[1][0], -0.2]]; }`), 1);
});

test('Fourier: coefficients match the integral of the wave, and phasors add', async ({ page }) => {
  const far = await sums(page, 'fourier', `(m) => { let far = 0; for (const w of Object.values(m.WAVES)) { let power = 0; for (let n = 1; n <= 7; n++) { let b = 0; for (let k = 0; k < 20000; k++) { const t = (k + 0.5) / 20000; b += 2 * w.at(t) * Math.sin(2 * Math.PI * n * t) / 20000; } far = Math.max(far, Math.abs(b - w.b(n))); } for (let n = 1; n < 20000; n++) power += w.b(n) ** 2 / 2; far = Math.max(far, Math.abs(power - w.power)); } return far; }`);
  expect(far).toBeLessThan(1e-4);
  close(await sums(page, 'phasor', `(m) => { const c = m.add({ v: 3, p: 0 }, { v: 4, p: 90 }), z = m.add({ v: 5, p: 10 }, { v: 5, p: -170 }); return [[c.v, 5], [c.p, 53.130102], [z.v, 0], [z.p, 0]]; }`));
});

test('transformer: regulation, best load and three-phase power', async ({ page }) => {
  const r = await sums(page, 'load', `(m) => { const s = { pf: 0.8, lead: false, r: 0.03, x: 0.08, fe: 0.01 }, full = m.transformer({ ...s, load: 1 }), effs = Array.from({ length: 126 }, (_, k) => m.transformer({ ...s, load: k / 100 }).eff); return { reg: full.reg, eff: full.eff, best: full.best, top: effs.indexOf(Math.max(...effs)) / 100, lead: m.transformer({ ...s, lead: true, load: 1 }).reg, none: m.transformer({ ...s, load: 0 }) }; }`);
  close([[r.reg, Math.hypot(1 + 0.024 + 0.048, 0.064 - 0.018) - 1], [r.eff, 0.8 / 0.84], [r.none.reg, 0], [r.none.eff, 0]]); expect(Math.abs(r.best - r.top)).toBeLessThan(0.011); expect(r.lead).toBeLessThan(0);
  const b = await sums(page, 'three', `(m) => ['YY', 'YD', 'DY', 'DD', 'VV'].map((kind) => { const s = { kind, vl: 11000, a: 25, load: 90 }, q = m.bank(s), units = kind === 'VV' ? Math.sqrt(3) : 3; return [q.vl2, units * q.vp * q.ip / 9e4, units * q.vs * q.is / 9e4, q.shift, q.most]; })`);
  close(b.map((q, i) => [q[0], [440, 254.034, 762.102, 440, 440][i]]), 2); for (const q of b) close([[q[1], 1], [q[2], 1]]); expect(b.map((q) => q[3])).toEqual([0, -30, -30, 0, 0]); expect(b[4][4] / b[3][4]).toBeCloseTo(0.57735, 5);
});

test('differential equations: every solution satisfies its equation', async ({ page }) => {
  const far = await sums(page, 'field', `(m) => { let far = 0; for (const e of Object.values(m.EQS)) for (const [a, b] of [[-1, 0.5], [0.5, 1.5], [1, -0.4]]) { far = Math.max(far, Math.abs(e.y(a, a, b) - b)); for (const x of [a - 0.3, a + 0.4]) far = Math.max(far, Math.abs((e.y(x + 1e-4, a, b) - e.y(x - 1e-4, a, b)) / 2e-4 - e.f(x, e.y(x, a, b)))); } return far; }`);
  expect(far).toBeLessThan(1e-5);
  const d = await sums(page, 'damping', `(m) => { let far = 0; for (const z of [0, 0.2, 0.999, 1, 1.7]) for (const v of [0, -4, 3]) { const w = 3, x = m.motion(z, w, v).x, h = 1e-3; far = Math.max(far, Math.abs(x(0) - 1), Math.abs((x(h) - x(-h)) / 2 / h - v) / 10); for (const t of [0.3, 1.1, 2.5]) far = Math.max(far, Math.abs((x(t + h) - 2 * x(t) + x(t - h)) / h / h + 2 * z * w * (x(t + h) - x(t - h)) / 2 / h + w * w * x(t)) / 100); } return far; }`);
  expect(d).toBeLessThan(1e-5);
  const h = await sums(page, 'heat', `(m) => { const f = Array.from({ length: 101 }, (_, j) => (j % 100 ? Math.sin(2 * Math.PI * j / 100) : 0)), b = m.modes(f), u = m.heat(b, 0.02, 1.5), top = (q) => Math.max(...q.map(Math.abs)), back = m.wave(f, 0.2, 10), still = m.wave(f, 0.2, 1.25); return [[b[1], 1], [b[0], 0], [u[25], Math.exp(-0.02 * 4 * Math.PI ** 2 * 1.5)], [top(back.map((v, j) => v - f[j])), 0], [top(still), 0]]; }`);
  close(h);
  close(await sums(page, 'special', `(m) => { const z = m.zeros((x) => m.bessel(0, x), 1e-6, 20), p = m.zeros((x) => m.legendre(3, x), -1, 1); return [[m.bessel(0, 1), 0.7651976866], [m.bessel(1, 2), 0.5767248078], [m.bessel(6, 20), -0.0550860496], [z[0], 2.4048255577], [z[1], 5.5200781103], [p.length, 3], [p[2], Math.sqrt(0.6)], [m.legendre(6, 0.5), 0.3232421875], [m.overlap(3, 2), 0], [m.overlap(4, 4), 2 / 9]]; }`));
});

test('solid state: copper, Debye’s limits, packing and zones', async ({ page }) => {
  const c = await sums(page, 'drude', `(m) => m.drude({ e: 1, tau: 2.5e-14, n: 8.5e28 })`); expect(c.sigma / 5.99e7).toBeCloseTo(1, 2); expect(c.v).toBeCloseTo(0.0044, 4);
  close(await sums(page, 'heatcap', `(m) => [[m.debye(100, 100), 0.9517], [m.debye(100, 1) / (4 * Math.PI ** 4 / 5 * 1e-6), 1], [m.debye(100, 1e4), 1], [m.einstein(100, 100), 0.9207], [m.einstein(100, 0.1), 0]]`), 4);
  close(await sums(page, 'crystal', `(m) => [[m.packing(m.LATTICES.sc), Math.PI / 6], [m.packing(m.LATTICES.bcc), Math.PI * Math.sqrt(3) / 8], [m.packing(m.LATTICES.fcc), Math.PI / Math.sqrt(18)]]`));
  const z = await sums(page, 'zone', `(m) => [[3, 3, 90], [3, 3, 120], [4, 2.6, 90], [3.6, 2.8, 70], [6, 2, 45], [6, 2, 135]].map(([a, b, g]) => { const r = g * Math.PI / 180, u = [a, 0], v = [b * Math.cos(r), b * Math.sin(r)], [p, q] = m.reciprocal(u, v), zone = m.nearest(m.points(p, q)); return [zone.length, m.area(zone) * a * b * Math.sin(r) / (4 * Math.PI ** 2), m.area(m.nearest(m.points(u, v))) / (a * b * Math.sin(r)), u[0] * p[0] + u[1] * p[1], v[0] * p[0] + v[1] * p[1]]; })`);
  expect(z.map((q) => q[0])).toEqual([4, 6, 4, 6, 6, 6]); for (const q of z) close([[q[1], 1], [q[2], 1], [q[3], 2 * Math.PI], [q[4], 0]]);
});

test('amplifiers and UART: currents balance, gains agree, frames are right', async ({ page }) => {
  const p = await sums(page, 'pushpull', `(m) => { let far = 0; for (const vb of [0, 0.5, 0.65]) for (const vi of [-14, -3, -0.2, 0, 0.7, 5]) { const s = { vb, vcc: 12, rl: 8 }, o = m.output(s, vi); far = Math.max(far, Math.abs(o.i1 - o.i2 - o.v / 8)); } const run = (vb) => m.period({ vb, vcc: 12, rl: 8, vin: 11 }); return { far, b: run(0).thd, ab: run(0.62).thd, eff: run(0).eff, ideal: Math.PI / 4 * run(0).peak / 12, dead: m.output({ vb: 0, vcc: 12, rl: 8 }, 0.3).v, clip: m.output({ vb: 0.6, vcc: 5, rl: 8 }, 9).v }; }`);
  expect(p.far).toBeLessThan(1e-6); expect(p.ab).toBeLessThan(p.b / 4); expect(Math.abs(p.eff - p.ideal)).toBeLessThan(0.02); expect(Math.abs(p.dead)).toBeLessThan(0.001); expect(p.clip).toBeCloseTo(4.8, 5);
  close(await sums(page, 'model', `(m) => { const s = { ie: 1e-3, beta: 100, rb: 470e3, rc: 4700, rl: 1e4, re: 1000 }, a = m.small({ ...s, bypass: true }), b = m.small({ ...s, bypass: false }), load = 4700 * 1e4 / 14700; return [[a.av, -load / 26], [a.av, -a.gm * a.load], [b.av, -load / 1026], [b.zb, 102600], [a.ai, -a.av * a.zi / 1e4]]; }`));
  const u = await sums(page, 'uart', `(m) => { const f = (...a) => m.frame(...a).map((b) => b[1]).join(''), a = m.frame(65, 'none', 1), e = m.frame(67, 'even', 2); return [f(65, 'none', 1), f(67, 'even', 2), f(67, 'odd', 1), m.receive(a, 0, 'none').code, m.receive(e, 0, 'even').parityBad, m.receive(a, 0.05, 'none').stopBad, m.receive(a, -0.06, 'none').code === 65 && !m.receive(a, -0.06, 'none').stopBad]; }`);
  expect(u).toEqual(['0100000101', '011000010111', '01100001001', 65, false, false, false]);
});

test('a slider stops the picture that moves by itself, and the pen and the point can be dragged', async ({ page }) => {
  const w = watchErrors(page);
  await at(page, 'convolve'); await slide(page, 'Shift', 2); await expect(say(page)).toContainText('t = 2.0 s'); await page.waitForTimeout(300); await expect(say(page)).toContainText('y = 0.865'); await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await at(page, 'field'); const box = await page.locator('.th-svg:visible').boundingBox(), dot = await page.locator('.th-svg:visible .th-dot.q').boundingBox();
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.7, { steps: 4 }); await page.mouse.up(); await expect(say(page)).not.toContainText('At (−2.00, 1.00)'); await expect(page.getByLabel('Start x value')).not.toHaveValue('-2');
  await at(page, 'heat'); await page.getByRole('button', { name: 'Wave equation' }).click(); const s = await page.locator('.th-svg:visible').first().boundingBox(), before = await page.locator('.th-svg:visible .dash').first().getAttribute('d');
  await page.mouse.move(s.x + s.width * 0.3, s.y + s.height * 0.4); await page.mouse.down(); await page.mouse.move(s.x + s.width * 0.6, s.y + s.height * 0.7, { steps: 5 }); await page.mouse.up(); expect(await page.locator('.th-svg:visible .dash').first().getAttribute('d')).not.toBe(before);
  await at(page, 'uart'); await page.getByLabel('Character to send').fill('C'); await expect(say(page)).toContainText('“C” is 01000011'); await slide(page, 'Receiver clock error', 8); await expect(say(page)).toContainText('fall in the wrong bit'); w.done();
});

test('the filter leaves one course, and remembers it on the way back @phone', async ({ page }) => {
  await page.goto('theory.html'); await expect(page.locator('.th-course:visible')).toHaveCount(6);
  await page.getByRole('group', { name: 'Semester' }).getByRole('button', { name: '2-1' }).click(); await page.getByRole('button', { name: 'Signals and Systems' }).click(); await expect(page.locator('.th-course:visible h2')).toHaveText([/Signals and Systems/]);
  await page.locator('.pick:visible', { hasText: 'Phasors' }).click(); await expect(page.locator('#thNav .tk-link')).toHaveCount(6); await page.getByRole('link', { name: 'All topics' }).click(); await expect(page.locator('.th-course:visible')).toHaveCount(1);
  await page.getByRole('group', { name: 'Course' }).getByRole('button', { name: 'All' }).click(); await expect(page.locator('.th-course:visible')).toHaveCount(6);
});
