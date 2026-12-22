// Boards and links made on the old Practice and Analog Lab pages open on the Breadboard page.
const { test, expect } = require('@playwright/test');
const { watchErrors, openWith, DIVIDER } = require('./helpers');

const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const OLD = { ...DIVIDER, parts: DIVIDER.parts.slice(0, 1), wires: [] };

test('a board from the old Practice page moves to an empty free board', async ({ page }) => {
  const w = watchErrors(page);
  await openWith(page, 'practice.html', { 'bn-wb': DIVIDER });
  await expect(page).toHaveURL(/index\.html$/);
  await expect(page.locator('#myHost g.apart')).toHaveCount(2);
  await expect(page.locator('#myHost .a-digits.big')).toContainText('2.500');
  expect(await store(page, 'bn-wb')).toBeNull();
  await page.reload();
  await expect(page.locator('#myHost g.apart')).toHaveCount(2);
  w.done();
});

test('with the free board in use, the old Practice board goes to Projects', async ({ page }) => {
  await openWith(page, 'index.html', { 'bn-wb': OLD, 'bn-al-free': DIVIDER });
  await expect(page.locator('#myHost g.apart')).toHaveCount(2);
  expect(await store(page, 'bn-wb')).toBeNull();
  page.on('dialog', (d) => d.accept());
  await page.locator('#myTools .tb-proj').click();
  const item = page.locator('dialog.proj-dlg .proj-item', { hasText: 'Practice board' });
  await item.getByRole('button', { name: 'Open' }).click();
  await expect(page.locator('#myHost g.apart')).toHaveCount(1);
});

test('the old Practice board stays where it is when it cannot be stored', async ({ page }) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (window.__full && /proj/.test(k)) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };
    window.__full = true;
  });
  await openWith(page, 'index.html', { 'bn-wb': OLD, 'bn-al-free': DIVIDER });
  await expect(page.locator('#myHost g.apart')).toHaveCount(2);
  expect((await store(page, 'bn-wb')).parts).toHaveLength(1);
});

test('old experiment and shared-circuit links still open', async ({ page }) => {
  await page.goto('analog.html?exp=divider&view=reference');
  await expect(page).toHaveURL(/index\.html\?exp=divider&view=reference$/);
  await expect(page.locator('#refHost g.apart').first()).toBeAttached();
  await page.goto('index.html');
  const hash = await page.evaluate(async (d) => (await import('./js/shared/share.js')).encodeCircuit(d), DIVIDER);
  page.on('dialog', (d) => d.accept());
  await page.goto('practice.html#c=' + hash);
  await expect(page.locator('#myHost g.apart')).toHaveCount(2);
});
