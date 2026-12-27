import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { BENCHES } from '../src/domain/bench-crosswalk.js';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';
import { registerBench } from '../src/domain/registration.js';

const assets = new URL('../assets/runtime/', import.meta.url);
const benchFiles = { rueda: 'rueda_delantera.glb', transmision: 'transmision.glb', suspension: 'suspension.glb' };
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];

async function loadCatalog() {
  return parseHeroCatalog(JSON.parse(await readFile(new URL('hero-parts.json', assets), 'utf8')));
}

async function loadBench(name) {
  const bytes = await readFile(new URL(benchFiles[name], assets));
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
}

function meshBounds(gltf) {
  const bounds = new Map();
  function visit(index, parent) {
    const { name, mesh, children = [], matrix, translation, rotation, scale } = gltf.nodes[index];
    const world = matrix
      ? new Matrix4().fromArray(matrix)
      : new Matrix4().compose(
          new Vector3(...(translation ?? [0, 0, 0])),
          new Quaternion(...(rotation ?? [0, 0, 0, 1])),
          new Vector3(...(scale ?? [1, 1, 1])),
        );
    world.premultiply(parent);
    if (mesh !== undefined) {
      const box = new Box3();
      for (const { attributes } of gltf.meshes[mesh].primitives) {
        const { min, max } = gltf.accessors[attributes.POSITION];
        box.union(new Box3(new Vector3(...min), new Vector3(...max)).applyMatrix4(world));
      }
      bounds.set(name, [...box.min, ...box.max]);
    }
    for (const child of children) visit(child, world);
  }
  const root = new Matrix4();
  for (const index of gltf.scenes[gltf.scene ?? 0].nodes) visit(index, root);
  return bounds;
}

async function wheelPairs(fit) {
  const [gltf, catalog] = await Promise.all([loadBench('rueda'), loadCatalog()]);
  const bounds = meshBounds(gltf);
  return Object.entries(fit).map(([node, ids]) => {
    const bench = bounds.get(node);
    assert.ok(bench, node);
    const hero = new Box3();
    for (const id of ids) {
      const part = catalog.byId.get(id);
      assert.ok(part, id);
      hero.union(new Box3(new Vector3(...part.bounds.slice(0, 3)), new Vector3(...part.bounds.slice(3))));
    }
    return { bench, hero: [...hero.min, ...hero.max] };
  });
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-9, `expected ${actual} within 1e-9 of ${expected}`);
}

function describeFit({ rotation, scale, residual }) {
  return `rotation [${rotation}], scale ${scale}, residual ${residual * 1000} mm`;
}

test('recovers a known rotation, scale and translation from synthetic boxes', () => {
  const pairs = [
    { bench: [0, 1, 2, 2, 4, 7], hero: [-9.5, -3, -6, 3, 2, 1.5] },
    { bench: [4, -3, 2, 7, 3, 6], hero: [-7, 7, -3.5, 3, 14.5, 11.5] },
    { bench: [1, 5, -3, 5, 6, 0], hero: [8, -0.5, -11, 15.5, 9.5, -8.5] },
    { bench: [-5, 0, -4, 1, 5, -2], hero: [13, -15.5, -8.5, 18, -0.5, 4] },
  ];
  const result = registerBench(pairs);
  assert.deepEqual(result.rotation, [0, 0, -1, 1, 0, 0, 0, -1, 0]);
  near(result.scale, 2.5);
  [8, -3, 4].forEach((expected, axis) => near(result.translation[axis], expected));
  near(result.residual, 0);
});

test('breaks a centre residual tie by matching the box extents', () => {
  const result = registerBench([{ bench: [-1, -2, -3, 1, 2, 3], hero: [-6, -2, -4, 6, 2, 4] }]);
  assert.deepEqual(result.rotation.map(Math.abs), [0, 0, 1, 1, 0, 0, 0, 1, 0]);
  near(result.scale, 2);
  near(result.residual, 0);
});

test('the shipped wheel bench registers with identity rotation, scale within 1.03–1.08 and residual ≤ 6 mm', async () => {
  const result = registerBench(await wheelPairs(BENCHES.rueda.fit));
  const measured = describeFit(result);
  assert.deepEqual(result.rotation, identity, measured);
  assert.ok(result.scale >= 1.03 && result.scale <= 1.08, measured);
  assert.ok(result.residual <= 0.006, measured);
});

test('swapping neumatico and horquilla raises the residual above 12 mm', async () => {
  const fit = BENCHES.rueda.fit;
  const result = registerBench(await wheelPairs({ ...fit, neumatico: fit.horquilla, horquilla: fit.neumatico }));
  assert.ok(result.residual > 0.012, describeFit(result));
});

test('every bench node has a palette source or a fallback slot', async () => {
  const catalog = await loadCatalog();
  for (const name of Object.keys(benchFiles)) {
    const { fit, palette, fallbackSlot } = BENCHES[name];
    const gltf = await loadBench(name);
    const nodes = gltf.nodes.filter(node => node.mesh !== undefined).map(node => node.name);
    assert.deepEqual([...Object.keys(palette), ...Object.keys(fallbackSlot)].sort(), nodes.sort(), name);
    for (const [node, ids] of [...Object.entries(palette), ...Object.entries(fit)]) {
      assert.ok(nodes.includes(node) && ids.length > 0, `${name}: ${node}`);
      for (const id of ids) assert.ok(catalog.byId.has(id), `${name}: unknown part ${id}`);
    }
    for (const slot of Object.values(fallbackSlot)) assert.ok(catalog.slots.includes(slot), `${name}: ${slot}`);
  }
});

test('every lift id exists in the catalog', async () => {
  const catalog = await loadCatalog();
  for (const name of Object.keys(benchFiles)) {
    const { lift } = BENCHES[name];
    assert.ok(lift.length > 0, name);
    for (const id of lift) assert.ok(catalog.byId.has(id), `${name}: unknown lift part ${id}`);
  }
  const wheelParts = catalog.parts.filter(part => part.system === 'rueda-delantera').map(part => part.id);
  assert.deepEqual(
    [...BENCHES.rueda.lift].sort(),
    [...wheelParts, 'p-291', 'p-292', ...BENCHES.rueda.attached.horquilla].sort(),
  );
});
