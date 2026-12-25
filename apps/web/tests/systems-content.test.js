import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SYSTEM_CONTENT, SYSTEM_HIGHLIGHTS, SYSTEM_ORDER } from '../src/domain/systems-content.js';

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

test('every highlighted piece exists in its own system', async () => {
  const { parts } = await catalog();
  for (const id of SYSTEM_ORDER) {
    const names = new Set(parts.filter(part => part.system === id).map(part => part.name));
    assert.equal(SYSTEM_HIGHLIGHTS[id].length, 4, id);
    for (const { label, names: covered } of SYSTEM_HIGHLIGHTS[id])
      for (const name of covered) assert.ok(names.has(name), `${id}, ${label}: ${name}`);
  }
});

test('the tint of every system stands out from the dimmed bike', () => {
  const backdrop = [0xd3, 0xd7, 0xdc];
  for (const id of SYSTEM_ORDER) {
    const rgb = [1, 3, 5].map(i => parseInt(SYSTEM_CONTENT[id].color.slice(i, i + 2), 16));
    const distance = Math.hypot(...rgb.map((v, i) => v - backdrop[i]));
    assert.ok(distance > 120, `${id}: ${distance.toFixed(0)}`);
    assert.ok(Math.max(...rgb) - Math.min(...rgb) > 50, `${id} is too grey to tell from dimmed parts`);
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
