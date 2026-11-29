import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import config from '../vite.config.js';

test('the build has only the shell and look-dev inputs', () => {
  const inputs = Object.values(config.build.rollupOptions.input);
  assert.deepEqual(inputs.map(input => basename(input)).sort(), ['index.html', 'lookdev.html']);
  for (const input of inputs) assert.ok(existsSync(input), input);
});
