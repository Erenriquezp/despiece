import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the content policy lets every inline script run, and no other', async () => {
  const headers = await read('public/_headers');
  const allowed = [...headers.matchAll(/'sha256-([^']+)'/g)].map(([, hash]) => hash);
  const used = [];
  for (const page of ['index.html', 'memoria.html', 'public/moto.html']) {
    // Browsers hash the script with its line ends as \n.
    const html = (await read(page)).replaceAll('\r\n', '\n');
    for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))
      used.push(createHash('sha256').update(code).digest('base64'));
  }
  assert.deepEqual(allowed.sort(), [...new Set(used)].sort());
  assert.doesNotMatch(headers, /script-src[^;]*'unsafe-(inline|eval)'/);
});
