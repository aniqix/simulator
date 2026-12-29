// Every page loads and runs its scripts without errors.
const { test, expect } = require('@playwright/test');
const { watchErrors, expectCleanText, DIVIDER } = require('./helpers');

const PAGES = ['index.html', 'bench.html', 'analog.html', 'practice.html', 'digital.html', 'fpga.html', 'kmap.html', 'netlist.html', 'sandbox.html',
  'breadboard.html', 'revision.html', 'theory.html', 'toolkit.html', 'about.html', 'hardware.html'];

for (const p of PAGES) {
  test(`${p} loads cleanly @phone`, async ({ page }) => {
    const w = watchErrors(page);
    await page.goto(p);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).toBeVisible();
    await page.waitForTimeout(400);
    await expectCleanText(page);
    w.done();
  });
}

test('navigation reaches every section, and the home page does not repeat it', async ({ page }) => {
  await page.goto('index.html');
  await expect(page.locator('.rail__nav')).toHaveCount(0);
  await expect(page.locator('footer')).toContainText('Created by Anik');
  await expect(page.getByRole('link', { name: 'About' })).toBeVisible();
  await page.goto('bench.html');
  for (const name of ['Breadboard', 'Digital', 'Schematic', 'Tools', 'Theory']) await expect(page.locator('nav').getByText(name, { exact: true }).first()).toBeVisible();
  await page.goto('breadboard.html');
  for (const name of ['Topics', 'Revision sheet', 'Transformer and DC machines']) await expect(page.locator('nav').getByText(name, { exact: true }).first()).toBeVisible();
});

test('the home page leads to electronics, digital and theory @phone', async ({ page }) => {
  for (const [name, h] of [['Electronics', 'Breadboard'], ['Digital', 'Digital breadboard'], ['Theory', 'Theory']]) {
    await page.goto('index.html');
    await page.locator('.picks--main .pick', { hasText: name }).first().click();
    await expect(page.locator('h1:visible')).toHaveText(h);
  }
});

test('links shared while the breadboard was the home page still open it', async ({ page }) => {
  await page.goto('index.html?exp=divider&view=reference');
  await expect(page).toHaveURL(/bench\.html\?exp=divider&view=reference$/);
  await expect(page.locator('#refHost g.apart').first()).toBeAttached();
  const hash = await page.evaluate(async (d) => (await import('./js/shared/share.js')).encodeCircuit(d), DIVIDER);
  page.on('dialog', (d) => d.accept());
  await page.goto('index.html#c=' + hash);
  await expect(page.locator('#myHost g.apart')).toHaveCount(2);
});

test('the chosen theme is applied again on every page', async ({ page }) => {
  await page.goto('index.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: /dark/i }).click();
  await page.goto('digital.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the phone status bar has the colour of the app bar, in both themes', async ({ page, request }) => {
  const same = async () => {
    const [meta, bar] = await page.evaluate(() => {
      const d = document.createElement('i'); d.style.color = document.querySelector('meta[name="theme-color"]').content; document.body.append(d);
      return [getComputedStyle(d).color, getComputedStyle(document.querySelector('.rail')).backgroundColor];
    });
    expect(meta).toBe(bar);
    return bar;
  };
  await page.goto('index.html');
  const light = await same();
  await page.getByRole('button', { name: /dark/i }).click();
  const dark = await same();
  expect(dark).not.toBe(light);
  for (const p of PAGES) { await page.goto(p); expect(await same(), p).toBe(dark); }
  // before the page's own script runs too, or the bar flashes on every page change
  for (const p of PAGES.filter(p => !['analog.html', 'practice.html'].includes(p))) expect(await (await request.get(p)).text(), p).toContain("content = '#1a1d16'");
  expect(dark).toBe('rgb(26, 29, 22)');
  // Android paints the bottom bar with the manifest's colour in every theme; with none it follows the phone
  expect((await (await request.get('manifest.webmanifest')).json()).theme_color).toBeUndefined();
});

test('every page has a link preview with a real picture', async ({ request }) => {
  const LIVE = 'https://simulator.aniqix.workers.dev/';
  for (const p of PAGES.filter(p => !['analog.html', 'practice.html'].includes(p))) {
    const html = await (await request.get(p)).text(), og = (k) => new RegExp(`property="og:${k}" content="([^"]+)"`).exec(html)?.[1];
    expect(og('title'), p).toBeTruthy(); expect(og('description'), p).toBeTruthy();
    expect(og('url'), p).toBe(LIVE + p.replace(/^index\.html$|\.html$/, '')); // Cloudflare sends /theory.html to /theory, and a preview must not point at a redirect
    const png = await (await request.get(og('image').replace(LIVE, ''))).body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)], p).toEqual([1200, 630]);
  }
});
