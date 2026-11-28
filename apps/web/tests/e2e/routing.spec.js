import { expect, test } from '@playwright/test';

// ADR 0008: shell routes resolve on reload, and old links land where their content now lives.
test('old front-wheel links reach the mission at rueda.html', async ({ page }) => {
  await page.goto('/?nivel=desmontaje');
  await expect(page).toHaveURL(/\/rueda\.html\?nivel=desmontaje$/);
  await expect(page.locator('#scene canvas')).toBeVisible();
});

test('the old 3D viewer URL lands on Explore', async ({ page }) => {
  await page.goto('/moto.html');
  await expect(page).toHaveURL(/\/explorar$/);
  await expect(page.locator('.headline')).toBeAttached();
});

test('a deep link into Explore is served the shell', async ({ page }) => {
  const response = await page.goto('/explorar/motor');
  expect(response?.ok()).toBe(true);
  await expect(page.locator('.headline')).toContainText('Desármala.');
});
