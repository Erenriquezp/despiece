import assert from 'node:assert/strict';
import test from 'node:test';
import { Document } from '@gltf-transform/core';
import { mergeSlots } from '../scripts/hero/merge-slots.mjs';
import { addTriangle, addVertexAO } from './hero-fixtures.mjs';

test('merges three parts across two slots while keeping each triangle in one part', () => {
  const document = new Document();
  const scene = document.createScene();
  const buffer = document.createBuffer();
  addVertexAO(document, addTriangle(document, scene, buffer, 'p-001|absRed'));
  addVertexAO(document, addTriangle(document, scene, buffer, 'p-002|absRed', 0.01));
  addVertexAO(document, addTriangle(document, scene, buffer, 'p-002|steel', 0.02));
  addVertexAO(document, addTriangle(document, scene, buffer, 'p-003|steel', 0.03));
  const meshes = mergeSlots(document).getRoot().listMeshes();
  assert.deepEqual(
    meshes.map(mesh => [mesh.getName(), mesh.getExtras().slot]),
    [
      ['hero_absRed', 'absRed'],
      ['hero_steel', 'steel'],
    ],
  );
  const histogram = [0, 0, 0];
  for (const mesh of meshes) {
    const [primitive] = mesh.listPrimitives();
    const parts = primitive.getAttribute('_PART').getArray();
    assert.ok(parts instanceof Uint16Array);
    const indices = primitive.getIndices().getArray();
    for (let i = 0; i < indices.length; i += 3) {
      const part = parts[indices[i]];
      assert.equal(parts[indices[i + 1]], part);
      assert.equal(parts[indices[i + 2]], part);
      histogram[part]++;
    }
  }
  assert.deepEqual(histogram, [1, 2, 1]);
});

test('repairs zero source normals from their incident faces', () => {
  const document = new Document();
  const scene = document.createScene();
  const primitive = addTriangle(document, scene, document.createBuffer(), 'p-001|absRed');
  addVertexAO(document, primitive);
  primitive.getAttribute('NORMAL').getArray().fill(0);
  const [mesh] = mergeSlots(document).getRoot().listMeshes();
  const [output] = mesh.listPrimitives();
  assert.deepEqual(Array.from(output.getAttribute('NORMAL').getArray()), [0, 0, 1, 0, 0, 1, 0, 0, 1]);
});

test('preserves each vertex AO value when merging parts into one slot', () => {
  const document = new Document();
  const scene = document.createScene();
  const buffer = document.createBuffer();
  const first = addTriangle(document, scene, buffer, 'p-001|absRed');
  const second = addTriangle(document, scene, buffer, 'p-002|absRed', 0.03);
  const expected = [0, 31, 97, 136, 210, 255];
  addVertexAO(document, first, expected.slice(0, 3));
  addVertexAO(document, second, expected.slice(3));

  const [mesh] = mergeSlots(document).getRoot().listMeshes();
  const [primitive] = mesh.listPrimitives();
  const ao = primitive.getAttribute('COLOR_0');
  assert.deepEqual(Array.from(primitive.getAttribute('_PART').getArray()), [0, 0, 0, 1, 1, 1]);
  assert.deepEqual(
    expected.map((_, index) => Math.round(ao.getElement(index, [])[0] * 255)),
    expected,
  );
});

test('rejects a slot whose parts are missing baked vertex AO', () => {
  const document = new Document();
  addTriangle(document, document.createScene(), document.createBuffer(), 'p-001|absRed');
  assert.throws(() => mergeSlots(document), /missing COLOR_0/i);
});
