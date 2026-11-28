import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// The wheel's disassembly level was retired with rueda.html: `?nivel=` now opens the wheel mission,
// so a «Desmontar» link on the remaining legacy pages would open assembly instead.
test('the legacy mission pages offer no link to the retired disassembly level', async () => {
  for (const page of ['transmision.html', 'suspension.html']) {
    const html = await readFile(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /nivel=desmontaje|>Desmontar</, page);
  }
});
