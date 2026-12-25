import test from 'node:test';
import assert from 'node:assert/strict';
import { SURFACES, acquireSurface, surfacePixels } from '../src/engine/render/surface-textures.js';

const SIZE = 64;

test('surface maps repeat without a seam', () => {
  for (const kind of SURFACES) {
    const pixels = surfacePixels(kind, SIZE);
    const smudge = (x, y) => pixels[(y * SIZE + x) * 4 + 3];
    let inside = 0;
    let across = 0;
    for (let i = 0; i < SIZE; i++) {
      for (let k = 0; k < SIZE - 1; k++) inside = Math.max(inside, Math.abs(smudge(k, i) - smudge(k + 1, i)));
      across = Math.max(across, Math.abs(smudge(SIZE - 1, i) - smudge(0, i)));
    }
    assert.ok(across <= inside * 1.5, `${kind}: a step of ${across} at the border, ${inside} inside`);
  }
});

test('surface maps are the same on every load and reject unknown kinds', () => {
  assert.deepEqual(surfacePixels('leather', SIZE), surfacePixels('leather', SIZE));
  assert.throws(() => surfacePixels('velvet'), /Unknown surface/);
});

test('materials share a surface texture until the last one releases it', () => {
  const a = acquireSurface('moulded');
  const b = acquireSurface('moulded');
  assert.ok(a.texture === b.texture);
  let disposed = 0;
  a.texture.addEventListener('dispose', () => disposed++);
  a.release();
  a.release();
  assert.equal(disposed, 0);
  b.release();
  assert.equal(disposed, 1);
});
