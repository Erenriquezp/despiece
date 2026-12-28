import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import config from '../vite.config.js';

test('the build has only the experience shell and the Memoria, and lookdev stays dev-only', () => {
  assert.ok(existsSync(new URL('../lookdev.html', import.meta.url)), 'lookdev.html must exist for npm run dev');
  const inputs = Object.values(config.build.rollupOptions.input);
  assert.deepEqual(
    inputs.map(input => basename(input)),
    ['index.html', 'memoria.html'],
  );
  for (const input of inputs) assert.ok(existsSync(input), input);
});
