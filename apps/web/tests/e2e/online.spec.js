import { expect, test } from '@playwright/test';

// Against the real Worker and a local database, except where a test breaks the API on purpose.
test.use({ reducedMotion: 'reduce' });

const ready = page => page.waitForFunction(() => window.__mission?.phase === 'playing' && !window.__mission.busy);
async function playReto(page) {
  await page.addInitScript(() => localStorage.setItem('taller-moto:mision:suspension:modo:v2', 'reto'));
  await page.goto('/taller/suspension');
  await ready(page);
  for (const [move, target] of [
    ['resorte_izquierdo', 'pata izquierda'],
    ['resorte_derecho', 'pata derecha'],
  ]) {
    await ready(page);
    await page.locator(`[data-focus-key="move:${move}"]`).click();
    await page.getByRole('button', { name: `Colocar en ${target}` }).click();
  }
  await page.waitForFunction(() => window.__mission.run.completed);
}
const pending = page => page.evaluate(() => JSON.parse(localStorage.getItem('taller-moto:envios:v1') ?? '[]').length);

test('a finished Reto run is counted by the server', { tag: '@smoke' }, async ({ page }) => {
  const answered = page.waitForResponse('**/api/runs');
  await playReto(page);
  const response = await answered;
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ hints: 0, attempts: 2 });
  await expect.poll(() => pending(page)).toBe(0);
});

test('with the API down the mission ends as always and the run goes out on the next visit', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', route => route.abort());
  await playReto(page);
  await expect(page.locator('.mission-done')).toBeVisible();
  expect(await pending(page)).toBe(1);

  await page.unroute('**/api/**');
  const answered = page.waitForResponse('**/api/runs');
  await page.goto('/taller?nogl');
  expect((await answered).status()).toBe(201);
  await expect.poll(() => pending(page)).toBe(0);
  expect(errors).toEqual([]);
});

/** Playwright does not see what a page sends while it closes: keep the beacons where a test can read them. */
const recordBeacons = page =>
  page.addInitScript(() => {
    const send = navigator.sendBeacon.bind(navigator);
    window.__beacons = [];
    navigator.sendBeacon = (url, body) => {
      window.__beacons.push(body.text());
      return send(url, body);
    };
  });
const beaconsAfterHiding = page =>
  page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    return Promise.all(window.__beacons);
  });

test('steps are counted without anything about the visitor', async ({ page }) => {
  await recordBeacons(page);
  await playReto(page);
  const [report, ...more] = (await beaconsAfterHiding(page)).map(text => JSON.parse(text));
  expect(more).toEqual([]);
  const placed = move => ({ mission: 'suspension', mode: 'reto', move, outcome: 'placed', count: 1 });
  expect(report).toEqual({ steps: [placed('resorte_izquierdo'), placed('resorte_derecho')] });
});

test('a visitor who asks not to be tracked is not counted', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'globalPrivacyControl', { value: true }));
  await recordBeacons(page);
  await playReto(page);
  expect(await beaconsAfterHiding(page)).toEqual([]);
});
