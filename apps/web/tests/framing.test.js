import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';
import { boundsAt, boundsTable, clusterBounds, fitBoxes, fitView } from '../src/domain/framing.js';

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

test('fitBoxes keeps every corner inside the free part of the screen, with some touching it', () => {
  const direction = [0.95, 0.38, 1.25];
  const boxes = [
    [-0.1, -0.025, 0, 0.23, 0.17, 0.115],
    [0.2, -0.028, 0.3, 0.4, 0.08, 0.5],
    [-0.4, 0.2, -0.1, -0.2, 0.35, 0.05],
  ];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const { aspect, free } of [
    { aspect: 1280 / 800, free: { left: -0.94, right: 0.94, bottom: -0.75, top: 0.8 } },
    { aspect: 390 / 844, free: { left: -0.95, right: 0.95, bottom: -0.44, top: 0.6 } },
    { aspect: 1, free: { left: -0.2, right: 0.9, bottom: -0.9, top: 0.9 } },
  ]) {
    const { position, target, distance } = fitBoxes(boxes, { fovDeg: 38, aspect, direction, free });
    const length = Math.hypot(...direction);
    const d = direction.map(v => v / length);
    near(
      position,
      target.map((v, i) => v + d[i] * distance),
      1e-9,
    );
    const level = Math.hypot(d[2], d[0]);
    const r = [d[2] / level, 0, -d[0] / level];
    const u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
    const tan = Math.tan((38 * Math.PI) / 360);
    const gap = { left: Infinity, right: Infinity, bottom: Infinity, top: Infinity };
    for (const box of boxes)
      for (let k = 0; k < 8; k++) {
        const corner = [box[k & 1 ? 3 : 0], box[k & 2 ? 4 : 1], box[k & 4 ? 5 : 2]];
        const q = corner.map((v, i) => v - position[i]);
        const depth = -dot(q, d);
        const x = dot(q, r) / (depth * tan * aspect);
        const y = dot(q, u) / (depth * tan);
        gap.left = Math.min(gap.left, x - free.left);
        gap.right = Math.min(gap.right, free.right - x);
        gap.bottom = Math.min(gap.bottom, y - free.bottom);
        gap.top = Math.min(gap.top, free.top - y);
      }
    for (const [edge, value] of Object.entries(gap)) assert.ok(value >= -1e-9, `${aspect} ${edge}: ${value}`);
    // As close as it can be: one pair of opposite edges is touched on both sides.
    const slack = Math.min(gap.left + gap.right, gap.bottom + gap.top);
    assert.ok(slack < 1e-9, `${aspect}: ${JSON.stringify(gap)}`);
  }
});
