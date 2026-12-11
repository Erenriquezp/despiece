// A mission bench in hero space: the bench GLB with the hero palette, registered onto the hero's
// matching parts (domain/registration.js), with its nodes posed by the mission's pose function.
import { Box3, Group, Matrix4, Vector3 } from 'three/webgpu';
import { createModelLoader } from '../../engine/model-loader.js';
import { applySlots } from '../../engine/render/physical-materials.js';
import { slotForSourceMaterial } from '../../engine/render/material-slots.js';
import { registerBench } from '../../domain/registration.js';

const unionBounds = (catalog, ids) => {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const id of ids) {
    const b = catalog.byId.get(id).bounds;
    for (let axis = 0; axis < 3; axis++) {
      box[axis] = Math.min(box[axis], b[axis]);
      box[axis + 3] = Math.max(box[axis + 3], b[axis + 3]);
    }
  }
  return box;
};

/**
 * @param {string} url
 * @param {{ fit: Record<string, string[]>, catalog: object }} options
 */
export async function loadBench(url, { fit, catalog }) {
  const gltf = await createModelLoader().loadAsync(url);
  const model = gltf.scene;
  // Each node's first slot, read before the slots replace the source materials (rewards reuse it).
  const slots = new Map();
  for (const child of model.children)
    child.traverse(object => {
      if (object.isMesh && !slots.has(child.name)) {
        const material = Array.isArray(object.material) ? object.material[0] : object.material;
        slots.set(child.name, slotForSourceMaterial(material.name));
      }
    });
  const materials = applySlots(model, name => slotForSourceMaterial(name));
  const nodes = new Map();
  for (const child of model.children) nodes.set(child.name, { object: child, rest: child.position.clone() });
  model.updateMatrixWorld(true);
  const pairs = Object.entries(fit).map(([name, ids]) => {
    const box = new Box3().setFromObject(nodes.get(name).object);
    return { bench: [...box.min.toArray(), ...box.max.toArray()], hero: unionBounds(catalog, ids) };
  });
  const { rotation: r, scale: s, translation: t } = registerBench(pairs);
  const root = new Group();
  root.name = 'bench';
  root.matrixAutoUpdate = false;
  root.matrix.set(
    r[0] * s,
    r[1] * s,
    r[2] * s,
    t[0],
    r[3] * s,
    r[4] * s,
    r[5] * s,
    t[1],
    r[6] * s,
    r[7] * s,
    r[8] * s,
    t[2],
    0,
    0,
    0,
    1,
  );
  root.add(model);
  root.updateMatrixWorld(true);

  const meshes = [];
  model.traverse(object => object.isMesh && meshes.push(object));
  const owner = new Map();
  for (const [name, { object }] of nodes) object.traverse(child => owner.set(child, name));

  return {
    root,
    meshes,
    names: [...nodes.keys()],
    /** Node name of a raycast hit object. */
    nodeOf: object => owner.get(object) ?? null,
    /** @param {Record<string, number[]>} pose offsets from the assembled position, bench units */
    setPose(pose) {
      for (const [name, { object, rest }] of nodes) {
        const [x, y, z] = pose[name] ?? [0, 0, 0];
        object.position.set(rest.x + x, rest.y + y, rest.z + z);
      }
      root.updateMatrixWorld(true);
    },
    /** World (hero-space) centre of a node for a given pose offset. */
    centreOf(name, offset = [0, 0, 0], out = new Vector3()) {
      const { object, rest } = nodes.get(name);
      const saved = object.position.clone();
      object.position.set(rest.x + offset[0], rest.y + offset[1], rest.z + offset[2]);
      object.updateMatrixWorld(true);
      new Box3().setFromObject(object).getCenter(out);
      object.position.copy(saved);
      object.updateMatrixWorld(true);
      return out;
    },
    /** World bounds of the whole bench as posed now. */
    bounds: () => new Box3().setFromObject(root),
    nodeObject: name => nodes.get(name)?.object ?? null,
    /** Material slot of a node (its first primitive). */
    slotOf: name => slots.get(name) ?? null,
    restOf: name => nodes.get(name).rest.clone(),
    matrix: new Matrix4().copy(root.matrix),
    dispose() {
      root.removeFromParent();
      for (const mesh of meshes) mesh.geometry.dispose();
      for (const material of materials.values()) material.dispose();
    },
  };
}
