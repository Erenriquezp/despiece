import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';
import { BLOCKS, blockParts, blockPath, blockPose, layoutFor } from '../src/domain/final-assembly.js';

const catalog = parseHeroCatalog(
  JSON.parse(await readFile(new URL('../assets/runtime/hero-parts.json', import.meta.url), 'utf8')),
);
const LAYOUT_NAMES = ['wide', 'tall'];
const FLOOR = -0.0283; // the shell's floor: the exploded hero's lowest point

test('every part belongs to exactly one block', () => {
  const blocks = blockParts(catalog);
  assert.deepEqual(Object.fromEntries([...blocks].map(([id, parts]) => [id, parts.length])), {
    chasis: 89,
    direccion: 115,
    rueda: 10,
    motor: 83,
    trasera: 23,
    transmision: 10,
    escape: 8,
    carroceria: 61,
  });
  assert.equal(new Set([...blocks.values()].flat()).size, 399);
});

test('every added part and mount exists, and no mount moves with its own block', () => {
  const blocks = blockParts(catalog);
  for (const [id, { add, mounts }] of Object.entries(BLOCKS)) {
    for (const part of [...add, ...mounts]) assert.ok(catalog.byId.has(part), `${id}: ${part}`);
    assert.ok(mounts.length > 0, `${id}: no mounts`);
    const own = new Set(blocks.get(id));
    for (const mount of mounts) assert.ok(!own.has(catalog.byId.get(mount).index), `${id}: ${mount} is its own part`);
  }
});

test('an unknown part in the block data is reported', () => {
  const broken = { ...catalog, byId: new Map([...catalog.byId].filter(([id]) => id !== 'p-267')) };
  assert.throws(() => blockParts(broken), /p-267/);
});

test('no block starts below the floor', () => {
  const blocks = blockParts(catalog);
  for (const layout of LAYOUT_NAMES)
    for (const [id, [, dy]] of Object.entries(blockPose(layout, [], null))) {
      const bottom = Math.min(...blocks.get(id).map(index => catalog.byIndex[index].bounds[1]));
      assert.ok(bottom + dy >= FLOOR, `${layout} ${id}: ${bottom + dy}`);
    }
});

test('a path starts loose, ends seated and arrives along its approach', () => {
  for (const layout of LAYOUT_NAMES)
    for (const id of Object.keys(BLOCKS)) {
      const path = blockPath(id, layout);
      assert.deepEqual([path[0].at, path.at(-1).at], [0, 1]);
      assert.deepEqual(path[0].offset, blockPose(layout, [], null)[id]);
      assert.deepEqual(path.at(-2).offset, BLOCKS[id].approach);
      assert.deepEqual(path.at(-1).offset, [0, 0, 0]);
      for (let i = 1; i < path.length; i++) assert.ok(path[i].at > path[i - 1].at, `${layout} ${id} advances`);
    }
});

test('done blocks are seated, pending ones loose, the active one on its path', () => {
  const loose = blockPose('wide', [], null);
  const pose = blockPose('wide', ['motor'], { move: 'escape', amount: 1 });
  assert.deepEqual(pose.motor, [0, 0, 0]);
  assert.deepEqual(pose.escape, [0, 0, 0]);
  assert.deepEqual(pose.rueda, loose.rueda);

  // Half way through the first leg lies half way between the loose place and the approach point.
  const [start, approach] = blockPath('rueda', 'wide');
  const halfway = blockPose('wide', [], { move: 'rueda', amount: approach.at / 2 }).rueda;
  halfway.forEach((value, axis) =>
    assert.ok(Math.abs(value - (start.offset[axis] + approach.offset[axis]) / 2) < 1e-12, `axis ${axis}`),
  );
});

test('the layout is tall only on portrait screens', () => {
  assert.equal(layoutFor(390 / 844), 'tall');
  assert.equal(layoutFor(0.79), 'tall');
  assert.equal(layoutFor(0.8), 'wide');
  assert.equal(layoutFor(1280 / 800), 'wide');
});
