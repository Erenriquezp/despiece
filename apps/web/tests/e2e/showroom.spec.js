import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// window.__showroom is a read-only view of the act: the drive's state and who holds the camera.
const ready = page =>
  page.waitForFunction(() => window.__showroom && !window.__showroom.flying, null, { timeout: 60_000 });
const driveState = (page, state) =>
  page.waitForFunction(wanted => window.__showroom?.drive.state === wanted, state, { timeout: 60_000 });
const hiddenParts = page =>
  page.evaluate(() => window.__hero().offsets.filter((value, i) => i % 4 === 3 && value > 0.5).length);

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

// Software rendering makes animated frames slow, and the turntable never stops: reduced motion keeps
// it still unless a test asks for it.
test.use({ reducedMotion: 'reduce' });

test('the bike starts and stops', { tag: '@smoke' }, async ({ page }) => {
  test.slow();
  const errors = collectErrors(page);
  await page.goto('/taller');
  await page.getByRole('link', { name: 'Ver la moto: Vitrina' }).click();
  await expect(page).toHaveURL(/\/showroom$/);
  await ready(page);
  await expect(page.getByRole('heading', { name: 'Vitrina' })).toBeVisible();
  await expect(page.locator('.showroom-panel')).toContainText('Todavía no has armado ninguna parte.');
  expect(await page.evaluate(() => [window.__showroom.turning, window.__showroom.drive.state])).toEqual([
    false,
    'stopped',
  ]);

  await page.getByRole('button', { name: 'Arrancar' }).click();
  await driveState(page, 'running');
  await expect.poll(() => hiddenParts(page)).toBe(3);
  await page.getByRole('button', { name: 'Parar' }).click();
  await driveState(page, 'stopped');
  expect(errors).toEqual([]);
});

test('leaving while it runs puts the bike back', async ({ page }) => {
  test.slow();
  const errors = collectErrors(page);
  await page.goto('/showroom');
  await ready(page);
  await page.getByRole('button', { name: 'Arrancar' }).click();
  await driveState(page, 'running');
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Explorar' }).click();
  await expect(page.locator('.system').first()).toBeVisible();
  await expect.poll(() => hiddenParts(page)).toBe(0);
  await page.goBack();
  await ready(page);
  await expect(page.getByRole('button', { name: 'Arrancar' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('photo mode hides the interface, frames the bike and downloads a PNG', async ({ page }) => {
  test.slow();
  const errors = collectErrors(page);
  await page.goto('/showroom');
  await ready(page);
  await page.getByRole('button', { name: 'Modo foto' }).click();
  await expect(page.locator('.showroom-panel')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Tres cuartos' })).toBeFocused();
  for (const name of ['Perfil', 'Transmisión']) {
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  }
  await ready(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Descargar foto' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('despiece.png');
  const png = readFileSync(await download.path());
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.length).toBeGreaterThan(50_000); // a blank frame compresses to almost nothing
  await expect(page.getByRole('status').filter({ hasText: 'Foto descargada.' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Modo foto' })).toBeFocused();
  await expect(page.locator('.showroom-panel')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the summary shows the last completed run and survives without 3D', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('taller-moto:mision:rueda:ultima:v2', '{"version":2,"hints":1,"timeMs":92000,"at":1}');
    localStorage.setItem('taller-moto:rueda-delantera:record:v1', '{"attempts":7,"assists":4}');
    localStorage.setItem('taller-moto:suspension:montaje:v1', '3');
  });
  await page.goto('/showroom?nogl');
  await expect(page.locator('.showroom-static')).toContainText('La vitrina necesita 3D');
  const panel = page.locator('.showroom-panel');
  await panel.getByText('2 de 4 misiones hechas').waitFor();
  if (!(await panel.locator('details').evaluate(node => node.open))) await panel.locator('summary').click();
  await expect(panel.locator('li', { hasText: 'Rueda' })).toContainText('1:32 · 1 pista');
  await expect(panel.locator('li', { hasText: 'Suspensión' })).toContainText('—');
  await panel.locator('li', { hasText: 'Transmisión' }).getByRole('link', { name: 'Armar' }).click();
  await expect(page).toHaveURL(/\/taller\/transmision$/);
});

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('the turntable turns on its own until the visitor takes the camera', async ({ page }) => {
    await page.goto('/showroom');
    await page.waitForFunction(() => window.__showroom?.turning, null, { timeout: 60_000 });
    await expect(page.getByRole('button', { name: 'Pausar giro' })).toBeVisible();
    const box = await page.locator('.scene canvas').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 3 });
    await page.mouse.up();
    await expect(page.getByRole('button', { name: 'Girar', exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.__showroom.turning)).toBe(false);
  });
});
