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
import { materialColor, materialEmissive, positionGeometry } from 'three/tsl';
import { nextTask } from '../next-task.js';
import { createPartOffsets } from './part-offsets.js';
import { createPartTints } from './part-tints.js';
import { createPartPicker } from './part-picker.js';

const SLOT_NAME = /^hero_([A-Za-z]+)$/;

const slotOf = mesh => mesh.userData.slot ?? SLOT_NAME.exec(mesh.name)?.[1];

// Scale that maps a normalized integer component to [-1, 1] / [0, 1], as three's denormalize() does.
const NORMALIZED_SCALE = new Map([
  [Int8Array, 127],
  [Uint8Array, 255],
  [Int16Array, 32767],
  [Uint16Array, 65535],
]);

// Components of an attribute as numbers in `out`, normalized and interleaved storage included.
// Direct array access with everything hoisted out of the loop: per-vertex getX() calls cost hundreds
// of milliseconds at the hero's ~600 k vertices.
function readComponents(attribute, out) {
  const { count, itemSize, normalized } = attribute;
  const interleaved = attribute.isInterleavedBufferAttribute;
  const array = interleaved ? attribute.data.array : attribute.array;
  const stride = interleaved ? attribute.data.stride : itemSize;
  const offset = interleaved ? attribute.offset : 0;
  const divisor = normalized ? NORMALIZED_SCALE.get(array.constructor) : 1;
  if (!divisor) throw new TypeError(`Unsupported normalized ${array.constructor.name} attribute`);
  const scale = 1 / divisor;
  for (let i = 0, o = 0; i < count; i++) {
    const base = i * stride + offset;
    for (let k = 0; k < itemSize; k++, o++) {
      const value = array[base + k] * scale;
      out[o] = normalized && value < -1 ? -1 : value;
    }
  }
  return out;
}

// Bake the node transform (quantize() puts its dequantization scale and offset there) into Float32
// positions and normals, so geometry, offsets, bounds and picking share one frame: hero-root metres.
function bakeGeometry(mesh, toRoot) {
  const source = mesh.geometry;
  const geometry = new BufferGeometry();
  const { position, normal, color, _part: part } = source.attributes;
  if (!position || !normal || !part) throw new TypeError(`Hero mesh "${mesh.name}" lacks position, normal or _part`);
  const m = new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld).elements;
  const n = new Matrix3().getNormalMatrix(new Matrix4().fromArray(m)).elements;

  const positions = readComponents(position, new Float32Array(position.count * 3));
  const normals = readComponents(normal, new Float32Array(position.count * 3));
  const ids = readComponents(part, new Uint32Array(position.count));
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    positions[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    positions[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    positions[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    const nx = n[0] * normals[i] + n[3] * normals[i + 1] + n[6] * normals[i + 2];
    const ny = n[1] * normals[i] + n[4] * normals[i + 1] + n[7] * normals[i + 2];
    const nz = n[2] * normals[i] + n[5] * normals[i + 1] + n[8] * normals[i + 2];
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; // Math.hypot is several times slower
    normals[i] = nx / length;
    normals[i + 1] = ny / length;
    normals[i + 2] = nz / length;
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
  const present = new Uint8Array(catalog.byIndex.length);
  for (const id of geometry.attributes._part.array) present[id] = 1;
  const box = new Box3();
  const corner = new Vector3();
  for (let id = 0; id < present.length; id++) {
    if (!present[id]) continue;
    const { bounds, path } = catalog.byIndex[id];
    for (const [, dx, dy, dz] of path) {
      box.expandByPoint(corner.set(bounds[0] + dx, bounds[1] + dy, bounds[2] + dz));
      box.expandByPoint(corner.set(bounds[3] + dx, bounds[4] + dy, bounds[5] + dz));
    }
  }
  geometry.boundingBox = box;
  geometry.boundingSphere = box.getBoundingSphere(new Sphere());
}

function meshesOf(gltfScene) {
  gltfScene.updateMatrixWorld(true);
  const meshes = [];
  gltfScene.traverse(object => {
    if (object.isMesh) meshes.push(object);
  });
  return meshes;
}

function heroGeometry(mesh, gltfScene, catalog) {
  const geometry = bakeGeometry(mesh, new Matrix4().copy(gltfScene.matrixWorld).invert());
  explodedBounds(geometry, catalog);
  return geometry;
}

/** The slow part of createHeroModel, one mesh per task so the page stays responsive. */
export async function prepareHeroGeometries(gltfScene, catalog) {
  const geometries = new Map();
  for (const mesh of meshesOf(gltfScene)) {
    geometries.set(mesh, heroGeometry(mesh, gltfScene, catalog));
    await nextTask();
  }
  return geometries;
}

/**
 * @param {import('three').Object3D} gltfScene  scene from the hero.glb load
 * @param {object} catalog  parsed hero-parts.json (domain/hero-catalog.js)
 * @param {{ geometries?: Map<object, BufferGeometry>, createMaterial: (slot: string, options: object) => import('three').Material,
 *           writeOffsets: (t: number, out: Float32Array) => void }} options
 */
export function createHeroModel(gltfScene, catalog, { createMaterial, writeOffsets, geometries }) {
  const partCount = catalog.byIndex.length;
  const offsets = createPartOffsets(partCount, index => catalog.byIndex[index].bounds);
  const tints = createPartTints(partCount);
  const data = new Float32Array(partCount * 4);
  const hiddenParts = new Uint8Array(partCount);
  const root = new Group();
  root.name = 'hero';

  // One node shared by every slot material: each keeps its own slot colour (materialColor).
  const tintedColor = tints.colorNode(materialColor);
  for (const source of meshesOf(gltfScene)) {
    const slot = slotOf(source);
    if (!slot) throw new TypeError(`Hero mesh "${source.name}" has no material slot`);
    const geometry = geometries?.get(source) ?? heroGeometry(source, gltfScene, catalog);
    // Micro-surface noise is sampled on the assembled position, so it stays attached to a moving part.
    const material = createMaterial(slot, {
      vertexAO: Boolean(geometry.attributes.color),
      surfacePosition: positionGeometry,
    });
    material.positionNode = offsets.positionFn;
    material.colorNode = tintedColor;
    if (material.emissive?.getHex()) material.emissiveNode = tints.glowNode(materialEmissive);
    const mesh = new Mesh(geometry, material);
    mesh.name = `hero_${slot}`;
    mesh.userData.slot = slot;
    mesh.castShadow = mesh.receiveShadow = !material.transparent;
    root.add(mesh);
  }

  // Built on the first pick: its triangle lists cost more than the rest of the load together.
  let picker = null;
  const toLocal = new Matrix4();
  const ray = new Ray();

  /** @param {(out: Float32Array) => void} write */
  function setPose(write) {
    write(data);
  }

  // Pose writers own xyz. Restore visibility before each upload or pick, since writers can clear w.
  function applyVisibility() {
    for (let index = 0; index < partCount; index++) data[index * 4 + 3] = hiddenParts[index];
  }

  return {
    root,
    partOffsets: offsets,
    tints,
    setPose,
    setExplode(t) {
      setPose(out => writeOffsets(t, out));
    },
    /** @param {Iterable<number>} indices @param {boolean} hidden */
    setHidden(indices, hidden) {
      const flag = hidden ? 1 : 0;
      for (const index of indices) hiddenParts[index] = flag;
    },
    /** Turn a part about its pivot. @param {number} index @param {import('three').Quaternion} quaternion */
    setRotation: offsets.setRotation,
    /** @param {number} index @param {number[]} point The pivot in hero-root metres (the part's centre by default). */
    setPivot: offsets.setPivot,
    resetRotations: offsets.resetRotations,
    /** @param {Box3} box Additional bounds in hero-root metres. */
    expandBounds(box) {
      for (const { geometry } of root.children) {
        geometry.boundingBox.union(box).getBoundingSphere(geometry.boundingSphere);
      }
    },
    // Run before every hero render (including TRAA convergence and profiler frames), even when the
    // explode did not change, so the previous-frame offsets catch up and motion vectors settle to zero.
    update() {
      applyVisibility();
      offsets.commit(data);
      tints.commit();
    },
    pickPart(raycaster) {
      // An ancestor may have moved since the last render.
      root.updateWorldMatrix(true, false);
      ray.copy(raycaster.ray).applyMatrix4(toLocal.copy(root.matrixWorld).invert());
      picker ??= createPartPicker(
        root.children.map(mesh => mesh.geometry),
        partCount,
      );
      applyVisibility();
      const index = picker.pick(ray, data, { rotations: offsets.nextRotations, pivots: offsets.pivots.image.data });
      return index < 0 ? null : catalog.byIndex[index].id;
    },
    dispose() {
      offsets.dispose();
      tints.dispose();
      picker?.dispose();
      for (const mesh of root.children) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      root.clear();
    },
  };
}
