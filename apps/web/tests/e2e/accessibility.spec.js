import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// WCAG 2.2 A and AA, as far as a machine can tell, in every view with its controls on screen.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const playing = page => page.waitForFunction(() => window.__mission?.phase === 'playing');
const VIEWS = [
  { name: 'the opening', path: '/', ready: page => page.waitForSelector('.stage.ready') },
  { name: 'Explorar', path: '/explorar', ready: page => page.locator('.system').first().waitFor() },
  { name: 'a system', path: '/explorar/motor', ready: page => page.waitForSelector('.stage.ready') },
  { name: 'Armar', path: '/taller', ready: page => page.waitForSelector('.stage.ready') },
  { name: 'a mission', path: '/taller/rueda', ready: playing },
  { name: 'the final assembly', path: '/taller/ensamblaje', ready: playing },
  {
    name: 'a finished mission and its bench',
    path: '/taller/transmision',
    async ready(page) {
      for (let step = 0; step < 3; step++) {
        await page.waitForFunction(() => window.__mission?.phase === 'playing' && !window.__mission.busy);
        await page.getByRole('button', { name: 'Colocar pieza' }).click();
      }
      await page.getByRole('button', { name: 'Iniciar prueba' }).waitFor();
    },
  },
  {
    name: 'Vitrina',
    path: '/showroom',
    ready: page => page.waitForFunction(() => window.__showroom && !window.__showroom.flying),
  },
  {
    name: 'photo mode',
    path: '/showroom',
    async ready(page) {
      await page.waitForFunction(() => window.__showroom && !window.__showroom.flying);
      await page.getByRole('button', { name: 'Modo foto' }).click();
    },
  },
  {
    name: 'a shared view',
    path: '/v/1YfzLvAm9T',
    before: page =>
      page.route('**/api/shares/*', route =>
        route.fulfill({ json: { position: [-0.3, 0.2, 0.5], target: [0, 0.08, 0], aspect: 1.6 } }),
      ),
    ready: page => page.getByRole('button', { name: 'Ver la moto' }).waitFor(),
  },
  {
    name: 'the Memoria',
    path: '/memoria',
    before: page =>
      page.route('**/api/events', route =>
        route.fulfill({ json: { steps: [{ mission: 'rueda', move: 'eje', attempts: 40, failed: 9 }] } }),
      ),
    ready: page => page.getByRole('table').waitFor(),
  },
  {
    name: 'a mission without 3D',
    path: '/taller/rueda?nogl',
    ready: page => page.waitForFunction(() => document.documentElement.dataset.gl === 'off'),
  },
];

test.use({ reducedMotion: 'reduce' });

for (const { name, path, ready, before } of VIEWS) {
  test(`${name} has no accessibility violations`, async ({ page }) => {
    await before?.(page);
    await page.goto(path);
    await ready(page);
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const found = violations.map(({ id, nodes }) => `${id}: ${nodes.map(node => node.target.join(' ')).join(', ')}`);
    expect(found).toEqual([]);
  });
}
