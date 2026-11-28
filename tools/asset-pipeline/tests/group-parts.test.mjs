import assert from 'node:assert/strict';
import test from 'node:test';
import { Document } from '@gltf-transform/core';
import { groupParts, roundPath, simplifyPath } from '../scripts/hero/group-parts.mjs';

test('assigns stable ordinals and groups shared motion only within each scene root', () => {
  const document = new Document();
  const rootA = document.createNode('A');
  const rootB = document.createNode('B');
  const positions = document
    .createAccessor()
    .setType('VEC3')
    .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]));
  const mesh = document.createMesh().addPrimitive(document.createPrimitive().setAttribute('POSITION', positions));
  const a1 = document.createNode('a1').setMesh(mesh);
  const still = document.createNode('static').setMesh(mesh);
  const a2 = document.createNode('a2').setMesh(mesh);
  const b1 = document.createNode('b1').setMesh(mesh);
  document.createScene().addChild(rootA.addChild(a2).addChild(still).addChild(a1)).addChild(rootB.addChild(b1));
  const sampler = document
    .createAnimationSampler()
    .setInput(document.createAccessor().setArray(new Float32Array([0, 1])))
    .setOutput(
      document
        .createAccessor()
        .setType('VEC3')
        .setArray(new Float32Array([0, 0, 0, 1, 0, 0])),
    );
  const animation = document.createAnimation().addSampler(sampler);
  for (const node of [a1, a2, b1]) {
    animation.addChannel(
      document.createAnimationChannel().setTargetNode(node).setTargetPath('translation').setSampler(sampler),
    );
  }
  const parts = groupParts(document, { clipSeconds: 1 });
  assert.deepEqual(
    parts.map(p => [p.ordinal, p.root, p.meshNodes]),
    [
      [1, 'A', [a1, a2]],
      [2, 'A', [still]],
      [3, 'B', [b1]],
    ],
  );
  assert.equal(new Set(parts.flatMap(p => p.meshNodes)).size, 4);
  for (const part of parts) {
    assert.deepEqual(part.path[0], [0, 0, 0, 0]);
    assert.equal(part.path.at(-1)[0], 1);
    assert.deepEqual(part.boundsAssembled, [0, 0, 0, 1, 1, 0]);
  }
  assert.deepEqual(parts[0].path.at(-1), [1, 1, 0, 0]);
  assert.deepEqual(parts[1].path, [
    [0, 0, 0, 0],
    [1, 0, 0, 0],
  ]);
});

test('drops a collinear key and keeps a corner', () => {
  const path = [
    [0, 0, 0, 0],
    [0.25, 1, 0, 0],
    [0.5, 2, 0, 0],
    [1, 2, 1, 0],
  ];
  assert.deepEqual(simplifyPath(path), [path[0], path[2], path[3]]);
});

test('roundPath stores micrometre offsets and drops keys whose rounded times collide', () => {
  const rounded = roundPath([
    [0, 0, 0, 0],
    [0.1234567891, 0.0123456789, -0.00000049, 0.3],
    [0.12345679, 0.02, 0, 0.3],
    [1, 0.02, 0, 0.3],
  ]);
  assert.deepEqual(rounded, [
    [0, 0, 0, 0],
    [0.123457, 0.02, 0, 0.3],
    [1, 0.02, 0, 0.3],
  ]);
});
