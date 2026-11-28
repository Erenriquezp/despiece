import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';
import { boundsAt, boundsTable, clusterBounds, fitView } from '../src/domain/framing.js';

const catalog = async () =>
  parseHeroCatalog(JSON.parse(await readFile(new URL('./fixtures/hero-parts.sample.json', import.meta.url), 'utf8')));
const near = (actual, expected, tolerance = 1e-6) =>
  [...actual].forEach((v, i) => assert.ok(Math.abs(v - expected[i]) <= tolerance, `[${i}] ${v} ≉ ${expected[i]}`));

test('assembled bounds are the union of the part bounds', async () => {
  const out = new Float32Array(6);
  boundsAt(boundsTable(await catalog()), 0, out);
  near(out, [-0.01, 0, -0.01, 0.07, 0.02, 0.01]);
});

test('exploded bounds include where every part ends up', async () => {
  const out = new Float32Array(6);
  boundsAt(boundsTable(await catalog()), 1, out);
  near(out, [-0.01, 0, -0.01, 0.07, 0.07, 0.01]);
});

test('between samples the table stays within 1 mm of the exact union', async () => {
  const out = new Float32Array(6);
  boundsAt(boundsTable(await catalog(), 33), 0.13, out);
  // Exact at t = 0.13: part 2 has risen 0.04 · 0.13 / 0.25 = 20.8 mm, so max y = 40.8 mm.
  near(out, [-0.01, 0, -0.01, 0.07, 0.0408, 0.01], 0.001);
});

test('a portrait screen needs the camera further away than a landscape one', () => {
  const bounds = [-0.1, 0, -0.05, 0.2, 0.2, 0.1];
  const direction = [0.6, 0.3, 0.75];
  const portrait = fitView(bounds, { fovDeg: 38, aspect: 390 / 844, direction });
  const landscape = fitView(bounds, { fovDeg: 38, aspect: 1.6, direction });
  assert.ok(portrait.distance > landscape.distance);
  assert.deepEqual(portrait.target, [0.05, 0.1, 0.025]);
  // The bounding sphere fits inside both the vertical and the horizontal field of view.
  const radius = Math.hypot(0.3, 0.2, 0.15) / 2;
  for (const { distance, aspect } of [
    { ...portrait, aspect: 390 / 844 },
    { ...landscape, aspect: 1.6 },
  ]) {
    const vertical = (38 * Math.PI) / 360;
    const horizontal = Math.atan(Math.tan(vertical) * aspect);
    assert.ok(distance * Math.sin(Math.min(vertical, horizontal)) >= radius - 1e-9);
  }
  const offset = portrait.position.map((v, i) => v - portrait.target[i]);
  assert.ok(Math.abs(Math.hypot(...offset) - portrait.distance) < 1e-9, 'position sits at the fitted distance');
});

test('a system cluster contains only that system’s parts', async () => {
  const out = new Float32Array(6);
  clusterBounds(await catalog(), 'rueda-delantera', 0, out);
  near(out, [0.02, 0, -0.01, 0.07, 0.02, 0.01]);
  clusterBounds(await catalog(), 'rueda-delantera', 1, out);
  near(out, [0.04, 0.04, -0.01, 0.07, 0.07, 0.01]);
});

test('an unknown system has empty bounds', async () => {
  const out = new Float32Array(6);
  clusterBounds(await catalog(), 'motor', 0, out);
  assert.ok(out[0] > out[3], 'min > max marks an empty box');
});
