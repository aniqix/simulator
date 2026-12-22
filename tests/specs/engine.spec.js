// The analog engine against textbook formulas.
const { test, expect } = require('@playwright/test');

// runs fn(kit) in the page; the kit builds small circuits from numbered nodes, 0 is ground
async function run(page, fn) {
  await page.goto('about.html');
  return page.evaluate(async (src) => {
    const { Circuit, acSweep } = await import('/js/analog/engine.js');
    const P = (k) => [k * 20, k * k * 20], two = (type, a, b, o) => ({ type, p: [P(a), P(b)], ...o });
    const kit = {
      P, acSweep, R: (a, b, value) => two('R', a, b, { value }), C: (a, b, value) => two('C', a, b, { value }), L: (a, b, value) => two('L', a, b, { value }), D: (a, b, m) => two('D', a, b, { m }),
      V: (n, p, value) => two('V', n, p, { value }), fg: (n, p, o) => two('AC', n, p, { amp: 1, offset: 0, freq: 1000, wave: 'sine', ...o }),
      Q: (b, c, e, o) => ({ type: 'NPN', beta: 100, p: [P(b)], terms: [P(b), P(c), P(e)], ...o }), OA: (a, b, o) => ({ type: 'OA', vsat: 10.5, p: [P(a)], terms: [P(a), P(b), P(o)] }),
      make: (window, ...els) => { const c = new Circuit(); c.els = [{ type: 'GND', p: [P(0)] }, ...els]; c.dt = window / 600; c.dcOperatingPoint(); return c; },
      play: (c, T, see) => { while (c.t < T - 1e-12) { if (!c.step()) throw new Error(c.error); see(c.t, (k) => c.voltageAt(P(k))); } },
    };
    return (new Function('k', `return (${src})(k)`))(kit);
  }, fn.toString());
}

test('a series RLC rings as the formula says, whatever the time window', async ({ page }) => {
  const worst = await run(page, (k) => [1e-3, 5e-3, 20e-3].map(win => {
    const R = 40, L = 10e-3, C = 100e-9, c = k.make(win, k.fg(0, 1, { wave: 'square', freq: 25 }), k.R(1, 2, R), k.L(2, 3, L), k.C(3, 0, C));
    const al = R / 2 / L, wd = Math.sqrt(1 / L / C - al * al); let w = 0;
    k.play(c, Math.min(2 * win, 0.019), (t, v) => { w = Math.max(w, Math.abs(v(3) - 1 + Math.exp(-al * t) * (Math.cos(wd * t) + al / wd * Math.sin(wd * t)))); });
    return w;
  }));
  for (const w of worst) expect(w).toBeLessThan(0.01);
});

test('an RC driven by a square wave follows its exponentials across the edges', async ({ page }) => {
  const worst = await run(page, (k) => {
    const c = k.make(5e-3, k.fg(0, 1, { wave: 'square' }), k.R(1, 2, 1000), k.C(2, 0, 100e-9)); let y0 = 0, half = 0, w = 0;
    k.play(c, 5e-3, (t, v) => {
      const n = Math.floor(t / 5e-4 + 1e-7), u = (i) => (i % 2 ? -1 : 1); // tau = 0.1 ms, half period = 0.5 ms
      while (half < n) { y0 = u(half) + (y0 - u(half)) * Math.exp(-5); half++; }
      if (Math.abs(t / 5e-4 - Math.round(t / 5e-4)) > 1e-4) w = Math.max(w, Math.abs(v(2) - u(n) - (y0 - u(n)) * Math.exp(-(t - n * 5e-4) / 1e-4)));
    });
    return w;
  });
  expect(worst).toBeLessThan(0.003);
});

test('diode: the exponential law forward, breakdown in reverse', async ({ page }) => {
  const r = await run(page, (k) => {
    const at = (V) => { const d = k.D(2, 0, { is: 1e-9, n: 2, bv: 100, ibv: 1e-3 }), c = k.make(1e-3, k.V(0, 1, V), k.R(1, 2, 1000), d); return [c.voltageAt(k.P(2)), d.cur]; };
    return { on: at(10), blocked: at(-90), broken: at(-150) };
  });
  expect(r.on[0]).toBeCloseTo(2 * 0.0258642 * Math.log(r.on[1] / 1e-9), 4);
  expect(r.on[1]).toBeCloseTo((10 - r.on[0]) / 1000, 6);
  expect(r.blocked[0]).toBeCloseTo(-90, 3);
  expect(r.broken[0]).toBeCloseTo(-100.1, 1);
});

test('transistor: the collector current rises with VCE (Early effect) and gain falls at high frequency', async ({ page }) => {
  const r = await run(page, (k) => {
    const ic = (vce) => { const q = k.Q(1, 2, 0, { m: { is: 1e-14, vaf: 50 } }), c = k.make(1e-3, { type: 'I', value: 1e-5, p: [k.P(0), k.P(1)] }, k.V(0, 2, vce), q); return [q.ic, vce - c.voltageAt(k.P(1))]; };
    const s = k.fg(0, 1, { offset: 0.65 }), amp = k.make(1e-3, s, k.R(1, 2, 1000), k.V(0, 4, 12), k.R(4, 3, 1000), k.Q(2, 3, 0));
    return { a: ic(5), b: ic(25), gain: k.acSweep(amp, s, [1e3, 1e8], [k.P(3)]).map(p => Math.hypot(...p.v[0])) };
  });
  expect(r.a[0]).toBeCloseTo(1e-3 * (1 + r.a[1] / 50), 6);
  expect(r.b[0]).toBeCloseTo(1e-3 * (1 + r.b[1] / 50), 6);
  expect(r.gain[1]).toBeLessThan(r.gain[0] / 20);
});

test('741: slews at 0.5 V/µs and loses gain as 1 MHz / noise gain', async ({ page }) => {
  const r = await run(page, (k) => {
    const f = k.make(4e-4, k.fg(0, 1, { wave: 'square', amp: 5, freq: 5000 }), k.OA(3, 1, 3), k.R(3, 0, 1e4)), s = []; k.play(f, 1.12e-4, (t, v) => { if (t > 1.02e-4) s.push([t, v(3)]); });
    const inv = k.make(5e-5, k.fg(0, 1, { amp: 0.01, freq: 1e5 }), k.R(1, 2, 1e3), k.R(2, 3, 1e4), k.OA(2, 0, 3)); let mx = 0; k.play(inv, 5e-5, (t, v) => { if (t > 2e-5) mx = Math.max(mx, Math.abs(v(3))); });
    return { slew: (s.at(-1)[1] - s[0][1]) / (s.at(-1)[0] - s[0][0]), gain: mx / 0.01 };
  });
  expect(r.slew / 1e6).toBeCloseTo(-0.5, 2);
  expect(r.gain).toBeCloseTo(10 / Math.hypot(1, 11 * 0.1), 1);
});

test('an open switch lets nothing through, and closing it charges the capacitor', async ({ page }) => {
  const r = await run(page, (k) => {
    const sw = { type: 'SW', closed: false, p: [k.P(1), k.P(2)] }, c = k.make(1, k.V(0, 1, 10), sw, k.R(2, 3, 1000), k.C(3, 0, 1e-4)); let open = 0, shut = 0;
    k.play(c, 0.2, (t, v) => { open = v(3); });
    sw.closed = true; c.dirty = true; const t0 = c.t; k.play(c, t0 + 0.1, (t, v) => { shut = v(3); });
    return { open, shut };
  });
  expect(Math.abs(r.open)).toBeLessThan(1e-6);
  expect(r.shut).toBeCloseTo(10 * (1 - Math.exp(-1)), 2);
});

test('oscillators start by themselves and a Schmitt trigger never rests between the rails', async ({ page }) => {
  const r = await run(page, (k) => {
    const osc = k.make(0.02, k.OA(1, 2, 3), k.R(3, 1, 1e4), k.C(1, 0, 1e-7), k.R(3, 2, 1e4), k.R(2, 0, 1e4)), up = []; let was = 0;
    k.play(osc, 0.04, (t, v) => { if (was < 0 && v(3) >= 0) up.push(t); was = v(3); });
    const tr = k.make(0.02, k.fg(0, 1, { amp: 9, freq: 100 }), k.OA(1, 2, 3), k.R(3, 2, 1e4), k.R(2, 0, 1e4)); let between = 0; k.play(tr, 0.02, (t, v) => { if (Math.abs(v(3)) < 10) between++; });
    return { period: (up.at(-1) - up[0]) / (up.length - 1), between };
  });
  expect(r.period * 1e3).toBeGreaterThan(2.19); // 2RC·ln 3 = 2.197 ms, plus the time spent slewing
  expect(r.period * 1e3).toBeLessThan(2.35);
  expect(r.between).toBeLessThan(12); // only while slewing from rail to rail
});
