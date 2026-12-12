import { expect, test } from '@playwright/test';

// This case leaves its page in the middle of an animated exit. Headless Chromium with software GL can
// stop servicing frames there, and the stalled browser then held up whichever test came next. Launch
// options set per file give it a worker, and so a browser, of its own.
test.use({
  reducedMotion: 'no-preference',
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
});

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

test('a drag released while the mission leaves places and saves nothing', async ({ page }) => {
  test.slow();
  const errors = collectErrors(page);
  await page.goto('/taller/suspension');
  await page.waitForFunction(() => window.__mission?.phase === 'playing', null, { timeout: 60_000 });
  await page.waitForFunction(() => window.__mission?.busy === false);
  const { start, end } = await page.evaluate(() => window.__mission.pathOnScreen());
  // Synthetic pointer events; each reports the act's phase in the same task as its dispatch, so
  // the release provably lands while the act is leaving.
  const fire = (type, point) =>
    page.evaluate(
      ([type, [clientX, clientY]]) => {
        const phase = window.__mission?.phase;
        document.querySelector('#scene canvas').dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true,
            button: 0,
            buttons: type === 'pointerup' ? 0 : 1,
            clientX,
            clientY,
          }),
        );
        return phase;
      },
      [type, point],
    );
  await fire('pointerdown', start);
  await fire('pointermove', end); // past the snap point
  // Leave with the spring still held (as a Back gesture would), then let go during the exit.
  await page.evaluate(() => document.querySelector('nav a[href="/taller"]').click());
  await page.waitForFunction(() => window.__mission?.phase === 'leaving');
  expect(await fire('pointerup', end)).toBe('leaving');
  // Released at the end of its path, the spring would be placed and saved at once (no animation
  // left to play), so a short wait is enough to see that nothing was. The test does not wait for
  // the exit to finish: headless Chromium with software GL can stop servicing animation frames
  // during it, which says nothing about the game.
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__mission?.run.done ?? [])).toEqual([]);
  const saved = await page.evaluate(() => localStorage.getItem('taller-moto:mision:suspension:run:guiado:v2'));
  expect(saved === null ? [] : JSON.parse(saved).done).toEqual([]);
  expect(errors).toEqual([]);
});
