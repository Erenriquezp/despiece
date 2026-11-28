import assert from 'node:assert/strict';
import test from 'node:test';
import { registerPalette } from '../scripts/hero/register-palette.mjs';

test('recovers a translated, uniformly scaled cloud with 10 percent outliers', () => {
  const palette = new Float32Array(600 * 3);
  const source = new Float32Array(palette.length);
  const translation = [0.064, 0.044, 0.052];
  let state = 54;
  for (let i = 0; i < palette.length; i++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    palette[i] = (state / 2 ** 32 - 0.5) * [0.35, 0.23, 0.11][i % 3];
    source[i] = 1.01 * palette[i] + translation[i % 3] + (i >= 540 * 3 ? 0.5 : 0);
  }
  const { matrix, rmsMetres, inlierRatio } = registerPalette(source, palette);
  assert.ok(matrix instanceof Float64Array);
  assert.ok(rmsMetres < 1e-4, `RMS ${rmsMetres}`);
  assert.ok(inlierRatio >= 0.85, `inliers ${inlierRatio}`);
  for (let axis = 0; axis < 3; axis++) {
    assert.ok(Math.abs(matrix[axis * 5] - 1.01) < 1e-4, `scale ${matrix[axis * 5]}`);
    assert.ok(Math.abs(matrix[12 + axis] - translation[axis]) < 1e-4, `translation ${matrix[12 + axis]}`);
  }
});
