import assert from 'node:assert/strict';
import test from 'node:test';
import { Document } from '@gltf-transform/core';
import { simplifyPath } from '../scripts/hero/group-parts.mjs';
import { sampleTrack, worldMatrices } from '../scripts/hero/sample-motion.mjs';

function sampler(document, interpolation, values) {
  return document
    .createAnimationSampler()
    .setInterpolation(interpolation)
    .setInput(document.createAccessor().setArray(new Float32Array([0, 2])))
    .setOutput(document.createAccessor().setArray(new Float32Array(values)));
}

test('samples linear, step and cubic Hermite tracks at keys and between them', () => {
  const document = new Document();
  assert.deepEqual(sampleTrack(sampler(document, 'LINEAR', [2, 6]), 1), [4]);
  const step = sampler(document, 'STEP', [2, 6]);
  assert.deepEqual(sampleTrack(step, 1), [2]);
  assert.deepEqual(sampleTrack(step, 2), [6]);
  const cubic = sampler(document, 'CUBICSPLINE', [0, 0, 2, 0, 1, 0]);
  assert.deepEqual(sampleTrack(cubic, 0.5), [0.71875]);
  assert.deepEqual(sampleTrack(cubic, -1), [0]);
  assert.deepEqual(sampleTrack(cubic, 4), [1]);
});

test('keeps a resampled cubic within 0.1 mm of the analytic curve', () => {
  const track = sampler(new Document(), 'CUBICSPLINE', [0, 0, 0.25, 0, 0.125, 0]);
  const path = simplifyPath(
    Array.from({ length: 1001 }, (_, i) => [i / 1000, sampleTrack(track, i / 500)[0], 0, 0]),
    9e-5,
  );
  for (let i = 0; i < 100; i++) {
    const t = i / 99;
    const right = path.findIndex(key => key[0] >= t);
    const b = path[right];
    const a = path[Math.max(0, right - 1)];
    const x = a === b ? a[1] : a[1] + ((t - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
    const exact = 0.25 * t ** 3 - 0.625 * t ** 2 + 0.5 * t;
    assert.ok(Math.abs(x - exact) <= 1e-4, `t=${t}`);
  }
});

test('composes world transforms through a scaled parent', () => {
  const document = new Document();
  const parent = document.createNode().setTranslation([1, 2, 3]).setScale([2, 3, 4]);
  const child = document.createNode().setTranslation([3, 4, 5]);
  document.createScene().addChild(parent.addChild(child));
  const matrix = worldMatrices(document, 0).get(child);
  assert.ok(matrix instanceof Float64Array);
  assert.deepEqual(Array.from(matrix.slice(12, 15)), [7, 14, 23]);
});
