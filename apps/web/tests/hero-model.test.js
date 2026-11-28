import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  Raycaster,
  Vector3,
} from 'three/webgpu';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';
import { writeExplodeOffsets } from '../src/domain/explode-path.js';
import { createHeroModel } from '../src/engine/hero/hero-model.js';

const catalog = async () =>
  parseHeroCatalog(JSON.parse(await readFile(new URL('./fixtures/hero-parts.sample.json', import.meta.url), 'utf8')));

// One triangle per part in the x/y plane at z = 0, inside the part's assembled bounds.
const TRIANGLES = {
  0: [-0.005, 0.005, 0, 0.005, 0.005, 0, 0, 0.015, 0],
  1: [0.025, 0.005, 0, 0.035, 0.005, 0, 0.03, 0.015, 0],
  // p-003's red half; its steel half sits next to it (STEEL_HALF), so each slot is hit separately.
  2: [0.051, 0.005, 0, 0.059, 0.005, 0, 0.055, 0.015, 0],
};
const STEEL_HALF = [0.061, 0.005, 0, 0.069, 0.005, 0, 0.065, 0.015, 0];

// What GLTFLoader returns after quantize(): normalized Int16 positions with the dequantization
// transform on the node, and _PART as a padded interleaved Uint16 stream (stride 2).
function quantizedMesh(parts, slot) {
  const SCALE = 0.1;
  const positions = parts.flatMap(part => TRIANGLES[part]);
  const int16 = new Int16Array(positions.map(value => Math.round((value / SCALE) * 32767)));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(int16, 3, true));
  geometry.setAttribute(
    'normal',
    new BufferAttribute(
      new Int8Array(int16.length).fill(0).map((_, i) => (i % 3 === 2 ? 127 : 0)),
      3,
      true,
    ),
  );
  const ids = new Uint16Array(parts.length * 3 * 2);
  parts.forEach((part, t) => [0, 1, 2].forEach(v => (ids[(t * 3 + v) * 2] = part)));
  geometry.setAttribute('_part', new InterleavedBufferAttribute(new InterleavedBuffer(ids, 2), 1, 0));
  const mesh = new Mesh(geometry, new MeshBasicNodeMaterial());
  mesh.scale.setScalar(SCALE);
  mesh.userData.slot = slot;
  return mesh;
}

function plainMesh(parts, slot) {
  const geometry = new BufferGeometry();
  const triangle = part => (part === 2 ? STEEL_HALF : TRIANGLES[part]);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(parts.flatMap(triangle)), 3));
  geometry.setAttribute(
    'normal',
    new BufferAttribute(
      new Float32Array(parts.length * 9).map((_, i) => (i % 3 === 2 ? 1 : 0)),
      3,
    ),
  );
  geometry.setAttribute('_part', new BufferAttribute(new Uint16Array(parts.flatMap(part => [part, part, part])), 1));
  const mesh = new Mesh(geometry, new MeshBasicNodeMaterial());
  mesh.name = `hero_${slot}`;
  return mesh;
}

// Part 2 ("p-003") spans both slots: half of it is red ABS, half steel.
function gltfScene() {
  const scene = new Group();
  scene.add(quantizedMesh([0, 2], 'absRed'), plainMesh([1, 2], 'steel'));
  return scene;
}

// The engine may not import the domain layer, so the page injects path evaluation.
const options = parts => {
  const calls = [];
  const createMaterial = (slot, materialOptions) => {
    calls.push({ slot, options: materialOptions });
    return new MeshBasicNodeMaterial();
  };
  return { calls, createMaterial, writeOffsets: (t, out) => writeExplodeOffsets(parts, t, out) };
};
const createHero = async () => {
  const parts = await catalog();
  const opts = options(parts);
  return { hero: createHeroModel(gltfScene(), parts, opts), calls: opts.calls };
};

const rayDown = (x, y) => new Raycaster(new Vector3(x, y, 1), new Vector3(0, 0, -1));

test('one mesh per slot with part ids as Uint32 and positions in hero-root metres', async () => {
  const { hero, calls } = await createHero();
  const meshes = hero.root.children.filter(child => child.isMesh);
  assert.deepEqual(
    meshes.map(mesh => mesh.userData.slot),
    ['absRed', 'steel'],
  );
  const red = meshes[0].geometry;
  assert.ok(red.attributes._part.array instanceof Uint32Array);
  assert.deepEqual([...red.attributes._part.array], [0, 0, 0, 2, 2, 2]);
  const expected = [...TRIANGLES[0], ...TRIANGLES[2]];
  red.attributes.position.array.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 5e-6, `${i}`));
  assert.ok(red.attributes.position.array instanceof Float32Array);
  assert.ok(Math.abs(red.attributes.normal.getZ(0) - 1) < 1e-6);
  assert.ok(meshes.every(mesh => mesh.scale.x === 1 && mesh.position.length() === 0));
  assert.ok(
    calls.every(call => call.options.surfacePosition),
    'micro-surface must follow the moving part',
  );
});

test('every slot material is displaced by the part offset node', async () => {
  const { hero } = await createHero();
  for (const mesh of hero.root.children) assert.ok(mesh.material.positionNode, mesh.userData.slot);
  assert.equal(hero.root.children[0].material.positionNode, hero.root.children[1].material.positionNode);
});

test('setExplode then update uploads the offsets and the previous frame catches up', async () => {
  const { hero } = await createHero();
  const { current, previous } = hero.partOffsets;
  hero.setExplode(1);
  hero.update();
  assert.deepEqual(
    [...current.image.data.slice(0, 12)].map(v => Math.round(v * 1e4) / 1e4),
    [0, 0, 0, 0, 0.02, 0.04, 0, 0, 0, 0.05, 0, 0],
  );
  assert.deepEqual([...previous.image.data.slice(0, 12)], new Array(12).fill(0));
  hero.update();
  assert.deepEqual([...previous.image.data], [...current.image.data]);
});

test('culling bounds cover the fully exploded pose', async () => {
  const { hero } = await createHero();
  const red = hero.root.children[0].geometry;
  assert.ok(red.boundingBox.max.y >= 0.02 + 0.05, `max.y ${red.boundingBox.max.y}`);
  assert.ok(red.boundingSphere.containsPoint(new Vector3(0.06, 0.065, 0)));
});

test('an exploded part is picked where it is drawn, through either of its slots', async () => {
  const { hero } = await createHero();
  hero.setExplode(1); // p-003 moves +5 cm in y, p-002 +2 cm in x and +4 cm in y
  assert.equal(hero.pickPart(rayDown(0.055, 0.059)), 'p-003', 'red half');
  assert.equal(hero.pickPart(rayDown(0.065, 0.059)), 'p-003', 'steel half');
  assert.equal(hero.pickPart(rayDown(0.055, 0.009)), null, 'the spot it left is empty');
  assert.equal(hero.pickPart(rayDown(0.05, 0.049)), 'p-002');
  assert.equal(hero.pickPart(rayDown(0, 0.009)), 'p-001', 'static part');
});

test('picking follows the hero root transform', async () => {
  const { hero } = await createHero();
  hero.root.position.set(1, 0, 0);
  hero.root.scale.setScalar(10);
  hero.root.updateMatrixWorld(true);
  assert.equal(hero.pickPart(rayDown(1 + 0.3, 0.09)), 'p-002');
  assert.equal(hero.pickPart(rayDown(0.03, 0.009)), null);
});

test('dispose releases textures, materials and geometries', async () => {
  const { hero } = await createHero();
  const disposed = [];
  const track = (object, label) => object.addEventListener('dispose', () => disposed.push(label));
  track(hero.partOffsets.current, 'current');
  track(hero.partOffsets.previous, 'previous');
  track(hero.tints.texture, 'tints');
  hero.root.children.forEach((mesh, i) => {
    track(mesh.geometry, `geometry${i}`);
    track(mesh.material, `material${i}`);
  });
  hero.dispose();
  assert.deepEqual(disposed.sort(), [
    'current',
    'geometry0',
    'geometry1',
    'material0',
    'material1',
    'previous',
    'tints',
  ]);
});

test('tints are set per part, uploaded on update and shared by every slot material', async () => {
  const { hero } = await createHero();
  hero.tints.set(2, 1, 0, 0, 0.5);
  hero.update();
  assert.deepEqual([...hero.tints.texture.image.data.slice(8, 12)], [1, 0, 0, 0.5]);
  assert.deepEqual([...hero.tints.texture.image.data.slice(0, 4)], [0, 0, 0, 0], 'untinted parts keep amount 0');
  const [red, steel] = hero.root.children;
  assert.ok(red.material.colorNode, 'slot colour goes through the tint');
  assert.equal(red.material.colorNode, steel.material.colorNode);
});
