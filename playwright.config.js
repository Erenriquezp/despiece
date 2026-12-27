import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: 'apps/web/tests/e2e',
  // The scale model takes seconds per frame on a software renderer: a mission alone needs about 45 s.
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    launchOptions: {
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: '390px', use: { viewport: { width: 390, height: 844 } } },
  ],
  // The Worker that is deployed: the built web and the API with a local database.
  webServer: {
    env: { CI: '1' }, // the migration must not ask
    command: 'npm run build && npm run preview --workspace @despiece/api -- --port 4173',
    url: `${baseURL}/index.html`,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
