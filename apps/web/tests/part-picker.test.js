import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Quaternion, Ray, Vector3 } from 'three/webgpu';
import { createPartPicker } from '../src/engine/hero/part-picker.js';

// Indexed geometry: one quad (two triangles) per part, facing +z, at the given z and x range.
function quads(parts) {
  const positions = [];
  const ids = [];
  const index = [];
  parts.forEach(({ part, x, z, size = 1 }) => {
    const base = positions.length / 3;
    positions.push(x, 0, z, x + size, 0, z, x + size, size, z, x, size, z);
    ids.push(part, part, part, part);
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('_part', new BufferAttribute(new Uint32Array(ids), 1));
  geometry.setIndex(index);
  return geometry;
}

const NO_OFFSETS = new Float32Array(8);

// three's Ray.intersectBox returns the exit point when the origin is inside the box; using it as the
// part's distance bound once discarded nearer triangles of that part.
test('a part whose box exit lies beyond a farther hit still wins with the nearer triangle', () => {
  // Part 1 (processed second) has a quad 1 away and a quad 3 away behind it; part 0 a quad 2 away.
  const geometry = quads([
    { part: 0, x: 0, z: -1 },
    { part: 1, x: 0, z: 0.5 },
    { part: 1, x: 0, z: 2 },
    { part: 1, x: 0, z: -2 },
  ]);
  const picker = createPartPicker([geometry], 2);
  const ray = new Ray(new Vector3(0.5, 0.5, 1.5), new Vector3(0, 0, -1));
  assert.equal(picker.pick(ray, NO_OFFSETS), 1);
});

test('indexed geometry spread over two slot geometries picks by part', () => {
  const picker = createPartPicker([quads([{ part: 0, x: 0, z: 0 }]), quads([{ part: 1, x: 2, z: 0 }])], 2);
  const down = x => new Ray(new Vector3(x, 0.5, 1), new Vector3(0, 0, -1));
  assert.equal(picker.pick(down(0.5), NO_OFFSETS), 0);
  assert.equal(picker.pick(down(2.5), NO_OFFSETS), 1);
  assert.equal(picker.pick(down(1.5), NO_OFFSETS), -1);
});

test('offsets move what is picked', () => {
  const picker = createPartPicker([quads([{ part: 0, x: 0, z: 0 }])], 1);
  const offsets = new Float32Array([5, 0, 0, 0]);
  assert.equal(picker.pick(new Ray(new Vector3(5.5, 0.5, 1), new Vector3(0, 0, -1)), offsets), 0);
  assert.equal(picker.pick(new Ray(new Vector3(0.5, 0.5, 1), new Vector3(0, 0, -1)), offsets), -1);
});

test('hidden parts are skipped and can be picked again once shown', () => {
  const picker = createPartPicker(
    [
      quads([
        { part: 0, x: 0, z: -1 },
        { part: 1, x: 0, z: 0 },
      ]),
    ],
    2,
  );
  const ray = new Ray(new Vector3(0.5, 0.5, 1), new Vector3(0, 0, -1));
  const offsets = NO_OFFSETS.slice();
  assert.equal(picker.pick(ray, offsets), 1);
  offsets[7] = 1;
  assert.equal(picker.pick(ray, offsets), 0);
  offsets[3] = 1;
  assert.equal(picker.pick(ray, offsets), -1);
  offsets[7] = 0;
  assert.equal(picker.pick(ray, offsets), 1);
});

test('a turned part is picked where it is drawn', () => {
  // A 3 × 1 bar turned a quarter about its corner: it now stands up instead of lying along x.
  const picker = createPartPicker([quads([{ part: 0, x: 0, z: 0 }]), quads([{ part: 0, x: 2, z: 0 }])], 1);
  const quarter = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  const turns = { rotations: new Float32Array(quarter.toArray()), pivots: new Float32Array(4) };
  const down = (x, y) => new Ray(new Vector3(x, y, 1), new Vector3(0, 0, -1));
  const offsets = new Float32Array(4);
  assert.equal(picker.pick(down(-0.5, 2.5), offsets, turns), 0);
  assert.equal(picker.pick(down(2.5, 0.5), offsets, turns), -1);
});
