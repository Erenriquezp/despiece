import { expect, test } from '@playwright/test';

// window.__sound() is a read-only view of the sound: the switch, cues heard, voices running.
const sound = page => page.evaluate(() => window.__sound());
const placeOne = async page => {
  await page.waitForFunction(() => window.__mission?.phase === 'playing' && !window.__mission.busy);
  await page.getByRole('button', { name: 'Colocar pieza' }).click();
};
/** The mission's switch; below 960 px it is folded with the other options. */
async function missionSwitch(page) {
  const more = page.getByRole('button', { name: 'Opciones de la misión' });
  if ((await more.isVisible()) && (await more.getAttribute('aria-expanded')) === 'false') await more.click();
  return page.locator('.mission').getByRole('button', { name: 'Sonido' });
}

test.use({ reducedMotion: 'reduce' });

test('a mission is silent until the visitor turns the sound on, and the choice is remembered', async ({ page }) => {
  test.slow();
  await page.goto('/taller/rueda');
  await placeOne(page);
  await expect.poll(() => page.evaluate(() => window.__mission.run.done.length)).toBe(1);
  expect(await sound(page)).toMatchObject({ enabled: false, context: null, counts: { snap: 0 } });

  const toggle = await missionSwitch(page);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  await placeOne(page);
  await expect.poll(async () => (await sound(page)).counts.snap).toBe(2); // the confirmation and the part

  await page.reload();
  await page.waitForFunction(() => window.__mission?.phase === 'playing');
  await expect(await missionSwitch(page)).toHaveAttribute('aria-pressed', 'true');
});

test('the bike sounds while it runs and goes quiet when it stops or the visitor leaves', async ({ page }) => {
  test.slow();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/showroom');
  await page.waitForFunction(() => window.__showroom && !window.__showroom.flying);
  const bar = page.locator('.showroom-bar').first();
  await bar.getByRole('button', { name: 'Arrancar' }).click();
  await page.waitForFunction(() => window.__showroom.drive.state === 'running');
  expect((await sound(page)).voices).toBe(0);
  // Turning it on half way joins in.
  await bar.getByRole('button', { name: 'Sonido' }).click();
  await expect.poll(async () => (await sound(page)).voices).toBe(1);
  await bar.getByRole('button', { name: 'Parar' }).click();
  await expect.poll(async () => (await sound(page)).voices).toBe(0);

  await bar.getByRole('button', { name: 'Arrancar' }).click();
  await expect.poll(async () => (await sound(page)).voices).toBe(1);
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Armar' }).click();
  await expect.poll(async () => (await sound(page)).voices).toBe(0);
  expect(errors).toEqual([]);
});
