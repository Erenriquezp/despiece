import { expect, test } from '@playwright/test';

// The experience shell (docs/design/2026-11-27-experience-shell-design.md). The software renderer in
// CI is slow, so waits are generous and the checks look at the DOM the story drives.

function collectErrors(page) {
  const errors = [];
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(error.stack ?? error.message));
  return errors;
}

const scrollToProgress = (page, p) =>
  page.evaluate(value => window.scrollTo(0, value * (document.documentElement.scrollHeight - window.innerHeight)), p);
/** A system's name in the Explore overview. */
const system = (page, name) => page.getByRole('group', { name: 'Sistemas de la moto' }).getByRole('button', { name });
const opacityOf = (page, beat) =>
  page.locator(`.beat[data-beat="${beat}"]`).evaluate(element => Number(getComputedStyle(element).opacity));

test('the story reaches its end: navbar shown, both calls to action visible', { tag: '@smoke' }, async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.locator('.headline')).toContainText('Desármala.');
  await expect(page.locator('.navbar')).toHaveAttribute('data-visible', 'false');
  await scrollToProgress(page, 1);
  await expect(page.locator('.navbar')).toHaveAttribute('data-visible', 'true');
  await expect.poll(() => opacityOf(page, 'explorar')).toBeGreaterThan(0.9);
  await expect(page.getByRole('heading', { name: 'La 400 eres tú.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Explorar la moto' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Armar la moto' })).toBeVisible();
  await expect(page).toHaveTitle('Despiece · Una moto de 399 piezas');
  await expect(page.locator('.navbar').getByRole('link', { name: 'Despiece', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a reload at the bottom lands on the end state without replaying the story', async ({ page }) => {
  await page.goto('/');
  await scrollToProgress(page, 1);
  await expect.poll(() => opacityOf(page, 'explorar')).toBeGreaterThan(0.9);
  await page.reload();
  await expect.poll(() => opacityOf(page, 'explorar')).toBeGreaterThan(0.9);
  await expect(page.locator('.navbar')).toHaveAttribute('data-visible', 'true');
});

test('Explorar la moto switches act without reloading, and Back returns', { tag: '@smoke' }, async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await scrollToProgress(page, 1);
  await page.getByRole('link', { name: 'Explorar la moto' }).click();
  await expect(page).toHaveURL(/\/explorar$/);
  await expect(system(page, 'Motor')).toBeVisible();
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('html')).toHaveAttribute('data-act', 'intro');
  await expect(page.locator('.systems')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a deep link opens the system card after a reload', async ({ page }) => {
  await page.goto('/explorar/motor');
  await expect(page.locator('.system-card')).toContainText('Motor');
  await expect(page.locator('.system-card')).toContainText('piezas');
  await expect(page.getByRole('button', { name: 'Toda la moto' })).toBeVisible();
  await expect(system(page, 'Motor')).toBeHidden(); // the card takes the place of the names
});

test('a system with a mission links to its mission in the shell', async ({ page }) => {
  await page.goto('/explorar/transmision');
  const link = page.locator('.system-card').getByRole('link', { name: 'Armar esta parte' });
  await expect(link).toHaveAttribute('href', '/taller/transmision');
  await expect(link).toHaveAttribute('data-route', '/taller/transmision');
});

test('an unknown system falls back to the Explore overview', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/explorar/foo');
  await expect(system(page, 'Motor')).toBeVisible();
  await expect(page.locator('.system-card')).toBeHidden();
  expect(errors).toEqual([]);
});

test('without 3D the story text and the calls to action still work', { tag: '@smoke' }, async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/?nogl');
  await expect(page.locator('html')).toHaveAttribute('data-gl', 'off');
  await expect(page.locator('.poster')).toBeVisible();
  await scrollToProgress(page, 1);
  await expect.poll(() => opacityOf(page, 'explorar')).toBeGreaterThan(0.9);
  await page.getByRole('link', { name: 'Explorar la moto' }).click();
  await expect(page).toHaveURL(/\/explorar$/);
  expect(errors).toEqual([]);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('reaches the end state with no animation in the way', async ({ page }) => {
    await page.goto('/');
    await scrollToProgress(page, 1);
    await expect.poll(() => opacityOf(page, 'explorar')).toBeGreaterThan(0.9);
    await expect(page.locator('.navbar')).toHaveAttribute('data-visible', 'true');
  });
});

test('closing a card goes back instead of stacking history, and Back/Forward stay consistent', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/explorar');
  await system(page, 'Motor').click();
  await expect(page).toHaveURL(/\/explorar\/motor$/);
  await page.getByRole('button', { name: 'Siguiente: Transmisión' }).click();
  await expect(page).toHaveURL(/\/explorar\/transmision$/);
  await page.getByRole('button', { name: 'Toda la moto' }).click();
  await expect(page).toHaveURL(/\/explorar$/);
  await expect(page.locator('.system-card')).toBeHidden();
  await expect(system(page, 'Transmisión')).toBeFocused();
  // Switching systems replaced the entry and closing went back: Forward reopens the last card.
  await page.goForward();
  await expect(page.locator('.system-card')).toContainText('Transmisión');
  await page.goBack();
  await expect(page).toHaveURL(/\/explorar$/);
  await expect(page.locator('.systems')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('keyboard focus survives the 3D arriving while Explore is already in use', async ({ page }) => {
  const errors = collectErrors(page);
  // Hold the hero back so the visitor reaches the names before the 3D remounts the act.
  let release;
  const held = new Promise(resolve => (release = resolve));
  await page.route('**/hero*.glb', async route => {
    await held;
    await route.continue();
  });
  await page.goto('/explorar');
  await system(page, 'Transmisión').focus();
  release();
  await expect(page.locator('#stage')).toHaveClass(/ready/, { timeout: 60_000 });
  await expect(system(page, 'Transmisión')).toBeFocused();
  expect(errors).toEqual([]);
});

test('«Tu progreso» stays open when the 3D arrives, and closes on leaving the view', async ({ page }) => {
  const errors = collectErrors(page);
  let release;
  const held = new Promise(resolve => (release = resolve));
  await page.route('**/hero*.glb', async route => {
    await held;
    await route.continue();
  });
  await page.goto('/taller');
  await page.getByRole('button', { name: /Tu progreso/ }).click();
  release();
  await expect(page.locator('#stage')).toHaveClass(/ready/, { timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Descargar copia' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Explorar' }).click();
  await expect(page).toHaveURL(/\/explorar$/);
  await expect(page.locator('.progress-panel')).toBeHidden();
  expect(errors).toEqual([]);
});

test('if the 3D model fails to load the story still plays and nothing throws', async ({ page }) => {
  const errors = collectErrors(page);
  await page.route('**/hero*.glb', route => route.abort());
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-gl', 'off');
  await scrollToProgress(page, 0.2);
  await expect.poll(() => opacityOf(page, 'desarma')).toBeGreaterThan(0.9);
  await expect(page.locator('[data-count]')).not.toHaveText('0');
  // The aborted request itself is logged by the browser; nothing else may fail.
  expect(errors.filter(error => !/Failed to load resource/.test(error))).toEqual([]);
});
