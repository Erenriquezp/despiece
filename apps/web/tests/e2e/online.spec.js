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

const answerRank = (page, betterThan) =>
  page.route('**/api/runs', route =>
    route.fulfill({ status: 201, json: { hints: 0, attempts: 2, timeMs: 9000, betterThan } }),
  );

test('the end of a Reto says how the run compares, also after a reload', async ({ page }) => {
  await answerRank(page, 72);
  await playReto(page);
  const rank = page.locator('.mission-rank');
  await expect(rank).toHaveText('Mejor que el 72\u00a0% de las partidas.');
  await page.reload();
  await expect(rank).toHaveText('Mejor que el 72\u00a0% de las partidas.');
});

test('with too few runs the end of a Reto says nothing about others', async ({ page }) => {
  await answerRank(page, null);
  const answered = page.waitForResponse('**/api/runs');
  await playReto(page);
  await answered;
  await expect(page.locator('.mission-done')).toBeVisible();
  await expect(page.locator('.mission-rank')).toBeEmpty();
});

const arrived = page =>
  page.waitForFunction(() => window.__showroom && !window.__showroom.flying, null, { timeout: 60_000 });
const viewOf = page => page.evaluate(() => window.__showroom.view);
const copyLink = page => page.getByRole('button', { name: 'Copiar enlace' });
async function openPhotoMode(page) {
  await page.goto('/showroom');
  await arrived(page);
  await page.getByRole('button', { name: 'Modo foto' }).click();
  await page.getByRole('button', { name: 'Perfil' }).click();
  await arrived(page);
}

test(
  'a copied link opens the same view, alone, and leads into the showroom',
  { tag: '@smoke' },
  async ({ page, context }) => {
    test.slow(); // the 3D loads twice
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openPhotoMode(page);
    const seen = await viewOf(page);
    await copyLink(page).click();
    await expect(page.getByRole('status').filter({ hasText: 'Enlace copiado.' })).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).pathname).toMatch(/^\/v\/[\w-]{10}$/);

    await page.goto(link);
    await arrived(page);
    await expect(page.getByRole('heading', { name: 'Alguien ha compartido esta vista contigo.' })).toBeVisible();
    await expect(page.locator('.showroom-panel')).toBeHidden();
    await expect(page.locator('.navbar')).toHaveAttribute('data-visible', 'false');
    const opened = await viewOf(page);
    for (const point of ['position', 'target'])
      opened[point].forEach((value, axis) => expect(value).toBeCloseTo(seen[point][axis], 2));

    await page.getByRole('button', { name: 'Ver la moto' }).click();
    await expect(page).toHaveURL(/\/showroom$/);
    await expect(page.locator('.showroom-panel')).toBeVisible();
    await expect(page.locator('.navbar')).toHaveAttribute('data-visible', 'true');
    await expect(page.getByRole('button', { name: 'Arrancar' })).toBeFocused();
  },
);

test('a link that leads nowhere opens the showroom and says so', async ({ page }) => {
  await page.goto('/v/aaaaaaaaaa');
  await arrived(page);
  await expect(
    page.getByRole('status').filter({ hasText: 'No hemos podido abrir la vista compartida.' }),
  ).toBeVisible();
  await expect(page.locator('.showroom-panel')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Arrancar' })).toBeVisible();
  await page.goto('/v/roto');
  await expect(page).toHaveURL(/\/showroom$/);
});

test('without 3D a shared link shows the summary and the navbar', async ({ page }) => {
  await page.goto('/v/aaaaaaaaaa?nogl');
  await expect(page.locator('.showroom-static')).toContainText('La vitrina necesita 3D');
  await expect(page.locator('.showroom-panel')).toBeVisible();
  await expect(page.locator('.navbar')).toHaveAttribute('data-visible', 'true');
});

test('with the API down the link is not made and photo mode goes on', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await openPhotoMode(page);
  await copyLink(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'No hemos podido crear el enlace.' })).toBeVisible();
  await expect(copyLink(page)).toBeEnabled();
});
