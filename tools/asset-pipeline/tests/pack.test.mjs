import assert from 'node:assert/strict';
import test from 'node:test';
import { Document } from '@gltf-transform/core';
import { mergeSlots } from '../scripts/hero/merge-slots.mjs';
import { heroIO, pack } from '../scripts/hero/pack.mjs';
import { addTriangle } from './hero-fixtures.mjs';

test('keeps low part indices as unnormalized UNSIGNED_SHORT after GLB compression', async () => {
  const document = new Document();
  const scene = document.createScene();
  const buffer = document.createBuffer();
  addTriangle(document, scene, buffer, 'p-001|absRed');
  addTriangle(document, scene, buffer, 'p-002|absRed', 0.03);
  const io = await heroIO();
  const compressed = await io.writeBinary(await pack(mergeSlots(document)));
  const decoded = await io.readBinary(compressed);
  assert.ok(decoded.hasExtension('EXT_meshopt_compression'));
  const [mesh] = decoded.getRoot().listMeshes();
  const [primitive] = mesh.listPrimitives();
  const part = primitive.getAttribute('_PART');
  assert.equal(part.getType(), 'SCALAR');
  assert.equal(part.getComponentType(), 5123);
  assert.equal(part.getNormalized(), false);
  assert.deepEqual(Array.from(part.getArray()).sort(), [0, 0, 0, 1, 1, 1]);
  assert.notEqual(primitive.getAttribute('POSITION').getComponentType(), 5126);
  assert.notEqual(primitive.getAttribute('NORMAL').getComponentType(), 5126);
});
