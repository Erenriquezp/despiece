import { basename } from 'node:path';
import { expect, test } from '@playwright/test';
import viteConfig from '../../vite.config.js';

// The experience shell and the Memoria page.
const HEADINGS = { 'index.html': 'Desármala.', 'memoria.html': 'en un navegador' };
for (const input of Object.values(viteConfig.build.rollupOptions.input)) {
  const entry = basename(input);

  test(`${entry} loads without browser errors`, { tag: '@smoke' }, async ({ page }) => {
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
    // The story itself is covered by experience.spec.js.
    await expect(page.locator('h1')).toContainText(HEADINGS[entry]);
    await expect(page.locator('body')).not.toContainText('{{');
    expect(errors, `browser errors on ${entry}`).toEqual([]);
  });
}

test('the web is served with its security headers', async ({ request }) => {
  const page = await request.get('/taller');
  expect(page.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(page.headers()['x-content-type-options']).toBe('nosniff');
  const [script] = /\/assets\/[^"]+\.js/.exec(await page.text());
  expect((await request.get(script)).headers()['cache-control']).toContain('immutable');
});
