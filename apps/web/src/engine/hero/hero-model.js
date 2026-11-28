// The whole bike as one mesh per material slot, each vertex tagged with its part (`_part`).
// Parts move by the per-part offset textures; picking resolves a part on the CPU. ADR 0005.
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  Ray,
  Sphere,
  Vector3,
} from 'three/webgpu';
import { positionGeometry } from 'three/tsl';
import { createPartOffsets } from './part-offsets.js';
import { createPartPicker } from './part-picker.js';

const SLOT_NAME = /^hero_([A-Za-z]+)$/;

const slotOf = mesh => mesh.userData.slot ?? SLOT_NAME.exec(mesh.name)?.[1];

// Bake the node transform (quantize() puts its dequantization scale and offset there) into Float32
// positions and normals, so geometry, offsets, bounds and picking share one frame: hero-root metres.
function bakeGeometry(mesh, toRoot) {
  const source = mesh.geometry;
  const geometry = new BufferGeometry();
  const matrix = new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
  const normalMatrix = new Matrix3().getNormalMatrix(matrix);
  const vector = new Vector3();
  const { position, normal, color, _part: part } = source.attributes;
  if (!position || !normal || !part) throw new TypeError(`Hero mesh "${mesh.name}" lacks position, normal or _part`);

  const positions = new Float32Array(position.count * 3);
  const normals = new Float32Array(position.count * 3);
  const ids = new Uint32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    vector
      .fromBufferAttribute(position, i)
      .applyMatrix4(matrix)
      .toArray(positions, i * 3);
    vector
      .fromBufferAttribute(normal, i)
      .applyMatrix3(normalMatrix)
      .normalize()
      .toArray(normals, i * 3);
    ids[i] = part.getX(i);
  }
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('_part', new BufferAttribute(ids, 1));
  if (color) geometry.setAttribute('color', color);
  if (source.index) geometry.setIndex(source.index);
  return geometry;
}

// Culling bounds over every key of every part in this mesh, so a moving part is never culled.
function explodedBounds(geometry, catalog) {
  const ids = new Set(geometry.attributes._part.array);
  const box = new Box3();
  const corner = new Vector3();
  for (const id of ids) {
    const { bounds, path } = catalog.byIndex[id];
    for (const [, dx, dy, dz] of path) {
      box.expandByPoint(corner.set(bounds[0] + dx, bounds[1] + dy, bounds[2] + dz));
      box.expandByPoint(corner.set(bounds[3] + dx, bounds[4] + dy, bounds[5] + dz));
    }
  }
  geometry.boundingBox = box;
  geometry.boundingSphere = box.getBoundingSphere(new Sphere());
}

/**
 * @param {import('three').Object3D} gltfScene  scene from the hero.glb load
 * @param {object} catalog  parsed hero-parts.json (domain/hero-catalog.js)
 * @param {{ createMaterial: (slot: string, options: object) => import('three').Material,
 *           writeOffsets: (t: number, out: Float32Array) => void }} options
 */
export function createHeroModel(gltfScene, catalog, { createMaterial, writeOffsets }) {
  const partCount = catalog.byIndex.length;
  const offsets = createPartOffsets(partCount);
  const data = new Float32Array(partCount * 4);
  const root = new Group();
  root.name = 'hero';

  gltfScene.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(gltfScene.matrixWorld).invert();
  const sources = [];
  gltfScene.traverse(object => {
    if (object.isMesh) sources.push(object);
  });
  for (const source of sources) {
    const slot = slotOf(source);
    if (!slot) throw new TypeError(`Hero mesh "${source.name}" has no material slot`);
    const geometry = bakeGeometry(source, toRoot);
    explodedBounds(geometry, catalog);
    // Micro-surface noise is sampled on the assembled position, so it stays attached to a moving part.
    const material = createMaterial(slot, {
      vertexAO: Boolean(geometry.attributes.color),
      surfacePosition: positionGeometry,
    });
    material.positionNode = offsets.positionFn;
    const mesh = new Mesh(geometry, material);
    mesh.name = `hero_${slot}`;
    mesh.userData.slot = slot;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }

  const picker = createPartPicker(
    root.children.map(mesh => mesh.geometry),
    partCount,
  );
  const toLocal = new Matrix4();
  const ray = new Ray();

  return {
    root,
    partOffsets: offsets,
    setExplode(t) {
      writeOffsets(t, data);
    },
    // Run before every hero render (including TRAA convergence and profiler frames), even when the
    // explode did not change, so the previous-frame offsets catch up and motion vectors settle to zero.
    update() {
      offsets.commit(data);
    },
    pickPart(raycaster) {
      // An ancestor may have moved since the last render.
      root.updateWorldMatrix(true, false);
      ray.copy(raycaster.ray).applyMatrix4(toLocal.copy(root.matrixWorld).invert());
      const index = picker.pick(ray, data);
      return index < 0 ? null : catalog.byIndex[index].id;
    },
    dispose() {
      offsets.dispose();
      picker.dispose();
      for (const mesh of root.children) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      root.clear();
    },
  };
}
