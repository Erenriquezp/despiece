import assert from 'node:assert/strict';
import test from 'node:test';
import { Document } from '@gltf-transform/core';
import { applyDetails, followPath } from '../scripts/hero/detail-parts.mjs';
import { addTriangle } from './hero-fixtures.mjs';

const PATH = [
  [0, 0, 0, 0],
  [0.5, 0.01, 0, 0],
  [1, 0.02, 0, 0],
];
const kit = () =>
  [1, 2].map(ordinal => ({
    ordinal,
    id: `p-00${ordinal}`,
    name: 'Pieza',
    system: 'motor',
    path: PATH,
    meshNodes: [{}],
  }));

function modelled(...names) {
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene();
  for (const name of names) addTriangle(document, scene, buffer, name);
  return document;
}

const spec = {
  replaced: ['p-001'],
  extended: ['p-002'],
  parts: [{ id: 'p-003', name: 'Faro', system: 'direccion', follow: 'p-001', extra: [0, 0.1, 0] }],
};
const nodes = ['p-001|absRed', 'p-002|steel', 'p-003|lampWhite', 'p-003|absBlack'];

test('replaced parts lose their meshes, extended ones keep them and new parts join at the end', () => {
  const parts = applyDetails(kit(), modelled(...nodes), spec);
  assert.deepEqual(
    parts.map(({ id, ordinal, meshNodes, details }) => [id, ordinal, meshNodes.length, details.map(d => d.slot)]),
    [
      ['p-001', 1, 0, ['absRed']],
      ['p-002', 2, 1, ['steel']],
      ['p-003', 3, 0, ['lampWhite', 'absBlack']],
    ],
  );
  assert.equal(parts[0].path, PATH);
});

test('a new part leaves with the part it follows and drifts from it in proportion to time', () => {
  assert.deepEqual(followPath(PATH, [0, 0.1, 0]), [
    [0, 0, 0, 0],
    [0.5, 0.01, 0.05, 0],
    [1, 0.02, 0.1, 0],
  ]);
});

test('geometry and data that do not match each other fail the build', () => {
  const apply =
    (names, changes = {}) =>
    () =>
      applyDetails(kit(), modelled(...names), { ...spec, ...changes });
  assert.throws(apply(nodes.slice(0, 2)), /"p-003" has no modelled geometry/);
  assert.throws(apply([...nodes, 'p-009|steel']), /without a part: p-009/);
  assert.throws(apply([...nodes.slice(0, 3), 'p-003|velvet']), /Invalid detail node/);
  assert.throws(apply(nodes, { replaced: ['p-404'] }), /unknown part "p-404"/);
  assert.throws(apply(nodes, { parts: [{ ...spec.parts[0], id: 'p-002' }] }), /already exists/);
});
