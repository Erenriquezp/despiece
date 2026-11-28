import { basename } from 'node:path';
import { expect, test } from '@playwright/test';
import viteConfig from '../../vite.config.js';

// The pages enable these controls once their models are loaded and set up.
const modelControls = {
  'rueda.html': '#camera',
  'transmision.html': '#camera',
  'suspension.html': '#camera',
  'evaluacion.html': '#camera',
};

for (const input of Object.values(viteConfig.build.rollupOptions.input)) {
  const entry = basename(input);

  test(`${entry} loads without browser errors`, async ({ page }) => {
    const errors = [];
    page.on('console', message => {
      if (message.type() === 'error') {
        const { url, lineNumber } = message.location();
        errors.push(`${url}:${lineNumber + 1} ${message.text()}`);
      }
    });
    page.on('pageerror', error => errors.push(error.stack ?? error.message));

    const response = await page.goto(`/${entry}`);
    expect(response?.ok()).toBe(true);

    if (entry === 'index.html') {
      // The experience shell: its own spec covers the story (experience.spec.js).
      await expect(page.locator('.headline')).toContainText('Desármala.');
      await expect(page.locator('.headline')).not.toContainText('{{');
    } else if (entry === 'taller.html') {
      await expect(page.locator('#studio-photo')).toBeVisible();
      await expect(page.locator('#workshop-progress')).toHaveText(/niveles completados$/);
      await expect
        .poll(() =>
          page
            .locator('#studio-photo, img[data-image]')
            .evaluateAll(images =>
              images.filter(image => !image.complete || image.naturalWidth === 0).map(image => image.alt),
            ),
        )
        .toEqual([]);
    } else {
      const control = modelControls[entry];
      expect(control, `model readiness selector for ${entry}`).toBeDefined();
      await expect(page.locator('#scene canvas')).toBeVisible();
      await expect(page.locator(control)).toBeEnabled();
      // Allow the render scheduled on model setup to report any browser errors.
      await page.evaluate(
        () =>
          new Promise(resolve => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
      );
    }

    expect(errors, `browser errors on ${entry}`).toEqual([]);
  });
}
