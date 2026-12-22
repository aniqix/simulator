// Every page loads and runs its scripts without errors.
const { test, expect } = require('@playwright/test');
const { watchErrors, expectCleanText } = require('./helpers');

const PAGES = ['index.html', 'analog.html', 'practice.html', 'digital.html', 'kmap.html', 'sandbox.html',
  'breadboard.html', 'revision.html', 'toolkit.html', 'about.html', 'hardware.html'];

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

test('navigation reaches every section', async ({ page }) => {
  await page.goto('index.html');
  for (const name of ['Breadboard', 'Digital', 'Schematic', 'Tools', 'Reference']) await expect(page.locator('nav').getByText(name, { exact: true }).first()).toBeVisible();
  await page.goto('breadboard.html');
  for (const name of ['Revision sheet', 'Transformer and DC machines', 'About']) await expect(page.locator('nav').getByText(name, { exact: true }).first()).toBeVisible();
});

test('the chosen theme is applied again on every page', async ({ page }) => {
  await page.goto('index.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: /dark/i }).click();
  await page.goto('digital.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
