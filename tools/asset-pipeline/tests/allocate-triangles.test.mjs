import assert from 'node:assert/strict';
import test from 'node:test';
import { allocateTriangles } from '../scripts/hero/allocate-triangles.mjs';

test('allocates within budget, preserves small meshes and keeps at least 64 triangles per large mesh', () => {
  const meshes = [{ tris: 29 }, { tris: 99 }, { tris: 100 }, { tris: 1400 }, { tris: 5000 }];
  const targets = allocateTriangles(meshes, 700);
  assert.deepEqual(targets.slice(0, 2), [29, 99]);
  assert.ok(targets.every((target, i) => Number.isInteger(target) && target <= meshes[i].tris));
  assert.ok(targets.slice(2).every(target => target >= 64));
  assert.equal(
    targets.reduce((sum, target) => sum + target, 0),
    700,
  );
});

test('moves triangles away from a mesh that hit the error limit', () => {
  const meshes = [{ tris: 50 }, { tris: 1000 }, { tris: 1000 }, { tris: 1000 }];
  const first = allocateTriangles(meshes, 650);
  assert.deepEqual(first, [50, 200, 200, 200]);
  const next = allocateTriangles(
    meshes.map((mesh, i) => ({ ...mesh, achieved: i === 1 ? 300 : first[i] })),
    650,
  );
  assert.deepEqual(next, [50, 300, 150, 150]);
});
