import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createLinkLoop } from '../src/features/transmission/chain.js';

const runtime = new URL('../assets/runtime/', import.meta.url);

async function gltfJson(file) {
  const bytes = await readFile(new URL(file, runtime));
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
}

/** Bounds of a node's mesh in its parent's space (normalized int16 positions, translation and scale only). */
function nodeBounds(gltf, name) {
  const node = gltf.nodes.find(candidate => candidate.name === name);
  assert.equal(node.rotation, undefined, `${name} carries no rotation`);
  const accessors = gltf.meshes[node.mesh].primitives.map(primitive => gltf.accessors[primitive.attributes.POSITION]);
  const unit = accessors[0].normalized ? 1 / 32767 : 1;
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const min = [0, 1, 2].map(axis => Math.min(...accessors.map(accessor => accessor.min[axis])) * unit);
  const max = [0, 1, 2].map(axis => Math.max(...accessors.map(accessor => accessor.max[axis])) * unit);
  return {
    min: [tx + sx * min[0], ty + sy * min[1], tz + sz * min[2]],
    max: [tx + sx * max[0], ty + sy * max[1], tz + sz * max[2]],
  };
}

test('the link loop lies on the bench chain: every curve point is within the cadena bounds plus one link length', async () => {
  const bench = await gltfJson('bench-transmision.glb');
  const link = await gltfJson('eslabon.glb');
  const linkPosition = link.accessors[link.meshes[0].primitives[0].attributes.POSITION];
  const pad = Math.max(...linkPosition.max.map((value, axis) => value - linkPosition.min[axis]));
  const { min, max } = nodeBounds(bench, 'cadena');
  const { curve } = createLinkLoop();
  for (let i = 0; i < 512; i++) {
    const point = curve.getPointAt(i / 512).toArray();
    point.forEach((value, axis) => {
      assert.ok(value >= min[axis] - pad && value <= max[axis] + pad, `point ${i} axis ${axis}: ${value}`);
    });
  }
});
