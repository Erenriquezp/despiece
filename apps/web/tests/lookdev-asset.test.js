import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createModelLoader } from '../src/engine/model-loader.js';

const runtime = new URL('../assets/runtime/', import.meta.url);
const readGlb = async name => {
  const bytes = await readFile(new URL(name, runtime));
  return { bytes, json: JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)).trim()) };
};
const meshNodeNames = json =>
  json.nodes
    .filter(node => node.mesh !== undefined)
    .map(node => node.name)
    .sort();

test('lookdev asset carries vertex AO on every primitive', async () => {
  const baked = await readGlb('moto_completa_ao.glb');
  const original = await readGlb('moto_completa.glb');
  assert.deepEqual(meshNodeNames(baked.json), meshNodeNames(original.json));
  for (const mesh of baked.json.meshes) {
    for (const primitive of mesh.primitives) {
      assert.ok('COLOR_0' in primitive.attributes, `${mesh.name} lacks COLOR_0`);
      assert.ok(!('TEXCOORD_0' in primitive.attributes), `${mesh.name} still has UVs`);
    }
  }
  assert.ok(baked.json.extensionsUsed.includes('EXT_meshopt_compression'));
  assert.ok(baked.bytes.length <= 5 * 1024 * 1024, 'look-dev asset must stay under 5 MB');

  const { bytes } = baked;
  const model = await createModelLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  let colored = 0;
  model.scene.traverse(object => {
    if (!object.isMesh) return;
    if (object.geometry.attributes.color) colored++;
    object.geometry.dispose();
  });
  assert.equal(
    colored,
    baked.json.meshes.reduce((sum, mesh) => sum + mesh.primitives.length, 0),
  );
});
