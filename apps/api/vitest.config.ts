import { join } from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// The tests run inside workerd with a real (local) D1, so SQL, limits and headers are the real ones.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(join(import.meta.dirname, 'migrations'));
  return {
    plugins: [
      cloudflareTest({
        main: './src/index.ts',
        miniflare: {
          compatibilityDate: '2026-12-01',
          d1Databases: ['DB'],
          ratelimits: { WRITES: { namespace_id: '1001', simple: { limit: 60, period: 60 } } },
          bindings: { TEST_MIGRATIONS: migrations },
        },
      }),
    ],
    test: { setupFiles: ['./tests/setup.ts'] },
  };
});
