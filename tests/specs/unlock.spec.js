// A locked reference circuit can be opened for editing, and nothing of the user's is lost.
const { test, expect } = require('@playwright/test');
const { watchErrors } = require('./helpers');

const saved = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);
const slide = (page, box, v) => page.locator(`${box} input[type=range]`).first().evaluate((i, x) => { i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); }, v);

test('breadboard: unlocking copies the circuit and its instrument settings to Practice', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('index.html?exp=divider&view=reference');
  await page.getByRole('button', { name: 'Back' }).click(); // stepping used to cut the sliders off
  await page.getByRole('button', { name: 'Next' }).click();
  await slide(page, '#refTry', 6);
  await expect(page.locator('#refLive')).toContainText('4.000 V');
  await page.locator('#refHost').locator('..').getByRole('button', { name: 'Unlock and edit' }).click();
  await expect(page).toHaveURL(/view=practice/);
  await expect(page.locator('#myLive')).toContainText('4.000 V');
  const mine = await saved(page, 'bn-al-divider');
  expect(mine.parts.length).toBe(2);
  expect(mine.settings.var1).toBe(6);
  // it can be changed now, and the sliders still work after an undo
  await page.locator('#myTools').getByRole('button', { name: /Remove every/ }).click();
  await expect.poll(async () => (await saved(page, 'bn-al-divider')).parts.length).toBe(0);
  await page.locator('#myTools').getByRole('button', { name: /^Undo/ }).click();
  await slide(page, '#myMeters', 9);
  await expect(page.locator('#myLive')).toContainText('6.000 V');
  errors.done();
});

for (const [name, url, key, count] of [['breadboard', 'index.html?exp=divider', 'bn-al-divider', (d) => d.parts.length], ['digital', 'digital.html?exp=half-adder', 'bn-dl-half-adder', (d) => d.chips.length]]) {
  test(`${name}: a circuit of your own is replaced only after a yes, and Undo returns it`, async ({ page }) => {
    const own = name === 'digital' ? { v: 1, chips: [{ type: '7404', col: 5, ref: 'U1' }], wires: [], switches: [], segMode: 'cc' } : { v: 1, parts: [{ ref: 'R1', type: 'R', holes: ['a1', 'a6'], value: 470 }], wires: [] };
    await page.goto(url); await page.evaluate(([k, d]) => localStorage.setItem(k, JSON.stringify(d)), [key, own]);
    await page.goto(url + '&view=reference');
    const unlock = page.locator('#refHost').locator('..').getByRole('button', { name: 'Unlock and edit' });
    page.once('dialog', d => d.dismiss()); await unlock.click();
    expect(count(await saved(page, key))).toBe(1);
    await expect(page).toHaveURL(/view=reference/);
    page.once('dialog', d => d.accept()); await unlock.click();
    await expect.poll(async () => count(await saved(page, key))).toBe(2);
    await page.locator('#myTools').getByRole('button', { name: /^Undo/ }).click();
    await expect.poll(async () => count(await saved(page, key))).toBe(1);
  });
}
