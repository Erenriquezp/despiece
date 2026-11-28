// TSL physical materials for the material slots — docs/design/visual-and-render-design.md §4.2.
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { float, mix, mx_noise_float, mx_noise_vec3, normalView, positionLocal, vertexColor } from 'three/tsl';
import { MATERIAL_SLOTS } from './material-slots.js';

// Amplitude of the rubber grain normal perturbation (view-space units).
const RUBBER_GRAIN = 0.12;

// Anisotropy needs tangents, which three derives from UVs; the kit meshes ship without UVs.
// surfacePosition: where the micro-surface noise is sampled. The hero passes positionGeometry so the
// noise stays attached to parts that its vertex function moves.
export function createPhysicalMaterial(slotId, { vertexAO, hasUV = false, surfacePosition = positionLocal }) {
  const slot = MATERIAL_SLOTS[slotId];
  if (!slot) throw new RangeError(`Unknown material slot: ${slotId}`);
  const material = new MeshPhysicalNodeMaterial({
    color: slot.color,
    metalness: slot.metalness,
    roughness: slot.roughness,
    clearcoat: slot.clearcoat ?? 0,
    clearcoatRoughness: slot.clearcoatRoughness ?? 0,
    sheen: slot.sheen ?? 0,
    anisotropy: hasUV ? (slot.anisotropy ?? 0) : 0,
  });
  // Procedural micro-surface: 3D noise in local space, so it needs no UVs and moves with the part.
  const noise = mx_noise_float(surfacePosition.mul(slot.noiseScale));
  material.roughnessNode = float(slot.roughness).add(noise.mul(slot.roughnessJitter));
  if (slotId === 'rubber') {
    const grain = mx_noise_vec3(surfacePosition.mul(slot.noiseScale * 4));
    material.normalNode = normalView.add(grain.mul(RUBBER_GRAIN)).normalize();
  }
  if (vertexAO) {
    // aoStrength < 1 blends the baked occlusion towards none (dark slots, owner review 2026-11-27).
    const strength = slot.aoStrength ?? 1;
    material.aoNode = strength < 1 ? mix(float(1), vertexColor().r, float(strength)) : vertexColor().r;
  }
  material.userData.slot = slotId;
  return material;
}

// Replace every mesh material under root with its slot material. Materials are shared per
// slot + vertex-AO combination; meshes without a `color` attribute never sample vertex AO.
export function applySlots(root, resolveSlot) {
  const created = new Map();
  root.traverse(object => {
    if (!object.isMesh) return;
    const vertexAO = Boolean(object.geometry.attributes.color);
    const hasUV = Boolean(object.geometry.attributes.uv);
    const swap = source => {
      const slotId = resolveSlot(source.name);
      const key = `${slotId}|${vertexAO}|${hasUV}`;
      if (!created.has(key)) {
        const material = createPhysicalMaterial(slotId, { vertexAO, hasUV });
        material.name = source.name;
        created.set(key, material);
      }
      return created.get(key);
    };
    object.material = Array.isArray(object.material) ? object.material.map(swap) : swap(object.material);
  });
  return created;
}
