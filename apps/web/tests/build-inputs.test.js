import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import config from '../vite.config.js';

test('lookdev page is dev-only', () => {
  assert.ok(existsSync(new URL('../lookdev.html', import.meta.url)), 'lookdev.html must exist for npm run dev');
  const inputs = Object.values(config.build.rollupOptions.input);
  assert.equal(inputs.length, 4, 'only the four product pages are built');
  assert.ok(!inputs.some(input => input.endsWith('lookdev.html')), 'lookdev.html must not ship in production builds');
});
