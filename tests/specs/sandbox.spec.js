// Schematic page: circuits open from the sheet and the drawing is redrawn cleanly.
const { test, expect } = require('@playwright/test');
const { watchErrors } = require('./helpers');

test('a circuit opens from the sheet, with one marker per scope channel after a redraw', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto('sandbox.html');
  await page.locator('#sideBtn').click();
  await page.locator('#search').fill('low-pass');
  await page.locator('#presetList').getByText('RC low-pass filter', { exact: true }).click();
  await expect(page.locator('#side')).toBeHidden();
  await expect(page.locator('#about')).toContainText('RC low-pass filter');
  await page.locator('#voltBtn').click(); // redraws the circuit
  await page.locator('#voltBtn').click();
  await expect(page.locator('#schHost .probe.ch1')).toHaveCount(1);
  await expect(page.locator('#schHost .probe.ch2')).toHaveCount(1);
  w.done();
});
