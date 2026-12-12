import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SYSTEM_CONTENT, SYSTEM_ORDER } from '../src/domain/systems-content.js';

const catalog = async () =>
  JSON.parse(await readFile(new URL('../assets/runtime/hero-parts.json', import.meta.url), 'utf8'));

test('every system that has parts has content, in the reveal order', async () => {
  const used = new Set((await catalog()).parts.map(part => part.system));
  assert.deepEqual([...SYSTEM_ORDER].sort(), [...used].sort());
  for (const id of SYSTEM_ORDER) assert.ok(SYSTEM_CONTENT[id], id);
});

test('colours are valid and clearly distinct from each other', () => {
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const colours = SYSTEM_ORDER.map(id => SYSTEM_CONTENT[id].color);
  colours.forEach(colour => assert.match(colour, /^#[0-9A-F]{6}$/));
  for (let a = 0; a < colours.length; a++)
    for (let b = a + 1; b < colours.length; b++) {
      const distance = Math.hypot(...rgb(colours[a]).map((v, i) => v - rgb(colours[b])[i]));
      assert.ok(distance > 60, `${SYSTEM_ORDER[a]} vs ${SYSTEM_ORDER[b]}: ${distance.toFixed(0)}`);
    }
});

test('one short Spanish sentence per system', () => {
  for (const id of SYSTEM_ORDER) {
    const { summary } = SYSTEM_CONTENT[id];
    assert.ok(summary.length > 20 && summary.length <= 120, `${id}: ${summary.length}`);
    assert.match(summary, /\.$/, id);
  }
});

test('every Explore mission link is a shell route', () => {
  const missions = Object.fromEntries(
    SYSTEM_ORDER.filter(id => SYSTEM_CONTENT[id].mission).map(id => [id, SYSTEM_CONTENT[id].mission]),
  );
  assert.deepEqual(missions, {
    'rueda-delantera': '/taller/rueda',
    'suspension-delantera': '/taller/suspension',
    transmision: '/taller/transmision',
    chasis: '/taller/ensamblaje',
  });
});
