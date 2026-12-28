import { expect, test } from '@playwright/test';

const answer = (page, response) => page.route('**/api/events', route => route.fulfill(response));

test('the Memoria is reached from the story and leads back to the bike', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/?nogl');
  await page.evaluate(() => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * 0.73));
  await page.getByRole('link', { name: 'Cómo está hecha' }).click();
  await expect(page).toHaveURL(/\/memoria$/);
  await expect(page).toHaveTitle('Cómo está hecha · Despiece');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cómo cabe una moto de 399 piezas en un navegador');
  // The database of the tests has too few runs, or enough: never an error.
  await expect(page.locator('.failures')).toContainText(/pocas partidas|Fallos de cada 100/);
  await page.getByRole('link', { name: 'Ver la moto' }).click();
  await expect(page).toHaveURL(/\/showroom$/);
});

test('the table shows the steps that fail most', async ({ page }) => {
  await answer(page, {
    json: {
      steps: [
        { mission: 'transmision', move: 'corona', attempts: 1240, failed: 470 },
        { mission: 'rueda', move: 'eje', attempts: 100, failed: 17 },
      ],
    },
  });
  await page.goto('/memoria');
  const rows = page.getByRole('table', { name: 'En qué paso se falla más' }).getByRole('row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('Transmisión');
  await expect(rows.nth(1).getByRole('cell').first()).toHaveText('38');
  await expect(rows.nth(1).getByRole('cell').last()).toHaveText('1240');
});

test('with few runs or without the API the page says so and reads as always', async ({ page }) => {
  await answer(page, { json: { steps: [] } });
  await page.goto('/memoria');
  await expect(page.locator('.failures')).toContainText('Todavía hay pocas partidas');
  await answer(page, { status: 503, json: { error: 'unavailable' } });
  await page.reload();
  await expect(page.locator('.failures')).toContainText('Los datos no están disponibles ahora');
  await expect(page.getByRole('heading', { name: 'Cómo se comprueba' })).toBeAttached();
});

test('each section shows its own picture, and no 3D is loaded', async ({ page }, { project }) => {
  const loaded = [];
  page.on('request', request => loaded.push(request.url()));
  await page.goto('/memoria');
  const figures = page.locator('main > section > figure');
  await expect(figures).toHaveCount(7);
  if (project.name === 'desktop') {
    await page
      .getByRole('heading', { name: 'Lo que salió mal' })
      .evaluate(node => node.closest('section').scrollIntoView({ block: 'center' }));
    await expect(page.locator('main > section.current h2')).toHaveText('Lo que salió mal');
    await expect(figures.nth(5)).toHaveCSS('opacity', '1');
    await expect(figures.nth(0)).toHaveCSS('opacity', '0');
  } else {
    for (const figure of await figures.all()) await expect(figure).toHaveCSS('opacity', '1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  }
  expect(loaded.filter(url => /three|\.glb/.test(url))).toEqual([]);
});

test('the image shown when the web is shared exists and is an image', async ({ page, request }) => {
  for (const path of ['/', '/memoria', '/v/aaaaaaaaaa']) {
    const html = await (await request.get(path)).text();
    const [, address] = /property="og:image" content="([^"]+)"/.exec(html);
    const image = await request.get(new URL(address).pathname);
    expect(image.headers()['content-type'], path).toBe('image/jpeg');
  }
  await page.goto('/memoria');
  expect((await request.get(await page.locator('link[rel=icon]').getAttribute('href'))).headers()['content-type']).toBe(
    'image/svg+xml',
  );
});
