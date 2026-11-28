import assert from 'node:assert/strict';
import test from 'node:test';
import { Document } from '@gltf-transform/core';
import { transferSlots } from '../scripts/hero/transfer-slots.mjs';

const identity = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const red = [0, 0, 0, 1, 0, 0, 0, 1, 0];
const steel = [8, 0, 0, 9, 0, 0, 8, 1, 0];

function meshWithVertices(document, positions, material) {
  const accessor = document.createAccessor().setType('VEC3').setArray(new Float32Array(positions));
  const primitive = document.createPrimitive().setAttribute('POSITION', accessor);
  if (material) primitive.setMaterial(document.createMaterial(`Referencia | ${material}`));
  return document.createMesh().addPrimitive(primitive);
}

test('votes by nearest palette triangle and uses a root colour for an uncertain mesh', () => {
  const palette = new Document();
  palette
    .createScene()
    .addChild(palette.createNode().setMesh(meshWithVertices(palette, red, 'rojo')))
    .addChild(palette.createNode().setMesh(meshWithVertices(palette, steel, 'metal')));
  const source = new Document();
  const same = meshWithVertices(source, [0.2, 0.2, 0, 0.6, 0.2, 0, 0.2, 0.6, 0]);
  const mixed = meshWithVertices(source, [...red, ...steel.slice(0, 6), 0.25, 0.25, 0]);
  const uncertain = meshWithVertices(source, [...red, ...steel]);
  const slots = transferSlots(
    [
      { mesh: same, matrix: identity, root: 'A' },
      { mesh: mixed, matrix: identity, root: 'B' },
      { mesh: uncertain, matrix: identity, root: 'Carcasa azul' },
    ],
    palette,
    { matrix: identity },
    { samples: 64 },
  );
  assert.deepEqual(slots.get(same), { slot: 'absRed', confidence: 1, via: 'spatial' });
  assert.deepEqual(slots.get(mixed), { slot: 'absRed', confidence: 4 / 6, via: 'spatial' });
  assert.deepEqual(slots.get(uncertain), { slot: 'absBlue', confidence: 0.5, via: 'name' });
});
