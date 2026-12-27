import { applyD1Migrations, type D1Migration } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach } from 'vitest';
import type { Env } from '../src/env.js';

export const testEnv = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[] };
await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);

beforeEach(async () => {
  await testEnv.DB.batch(['runs', 'shares', 'step_counts'].map(table => testEnv.DB.prepare(`DELETE FROM ${table}`)));
});
