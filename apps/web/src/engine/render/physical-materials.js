// TSL physical materials for the material slots — docs/design/visual-and-render-design.md §4.2.
import { DoubleSide, FrontSide, MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  abs,
  clamp,
  faceDirection,
  float,
  mix,
  normalGeometry,
  normalLocal,
  normalView,
  positionLocal,
  positionViewDirection,
  texture,
  transformNormalToView,
  varying,
  vec3,
  vertexColor,
} from 'three/tsl';
import { MATERIAL_SLOTS } from './material-slots.js';
import { acquireSurface } from './surface-textures.js';

// One tileable map projected along the three axes and blended by the surface's own direction.
// Returns the local-space normal offset and the smudge value.
function surfaceDetail(map, position, tile) {
  const p = position.div(tile);
  const sharp = abs(normalGeometry).pow(4);
  const weight = sharp.div(sharp.x.add(sharp.y).add(sharp.z).max(1e-4));
  const x = texture(map, p.zy);
  const y = texture(map, p.xz);
  const z = texture(map, p.xy);
  const tilt = sample => sample.xy.mul(2).sub(1);
  const offset = vec3(0, tilt(x).y, tilt(x).x)
    .mul(weight.x)
    .add(vec3(tilt(y).x, 0, tilt(y).y).mul(weight.y))
    .add(vec3(tilt(z).x, tilt(z).y, 0).mul(weight.z));
  // The smudges read better broad: the alpha channel already holds the low frequencies.
  const smudge = x.a.mul(weight.x).add(y.a.mul(weight.y)).add(z.a.mul(weight.z));
  return { offset, smudge };
}

// Anisotropy needs tangents, which three derives from UVs; the kit meshes ship without UVs.
// surfacePosition: where the surface maps are projected. The hero passes positionGeometry so the
// relief stays attached to parts that its vertex function moves.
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
    sheenRoughness: 0.6,
    anisotropy: hasUV ? (slot.anisotropy ?? 0) : 0,
    side: slot.doubleSided ? DoubleSide : FrontSide,
  });
  if (slot.surface) {
    const surface = acquireSurface(slot.surface);
    material.addEventListener('dispose', surface.release);
    const { offset, smudge } = surfaceDetail(surface.texture, surfacePosition, slot.tile);
    material.roughnessNode = clamp(float(slot.roughness).add(smudge.sub(0.5).mul(2 * slot.roughnessJitter)), 0.04, 1);
    // normalLocal, not normalGeometry: parts and chain links that turn must turn their highlights too.
    // The relief itself tilts the normal by a degree or two, so its own direction is left unturned.
    const relief = transformNormalToView(varying(normalLocal, 'vNormalLocal').add(offset.mul(slot.relief)).normalize());
    // A custom normal replaces three's own back-face flip, so double-sided slots do it here.
    material.normalNode = slot.doubleSided ? relief.mul(faceDirection) : relief;
  }
  if (slot.emissive) {
    material.emissive.set(slot.emissive);
    material.emissiveIntensity = slot.emissiveIntensity;
  }
  if (slot.opacity) {
    // Clear plastic: almost invisible head on, reflective toward the silhouette.
    const [facing, grazing] = slot.opacity;
    const edge = float(1)
      .sub(abs(normalView.dot(positionViewDirection)))
      .pow(3);
    material.transparent = true;
    material.depthWrite = false;
    material.opacityNode = mix(float(facing), float(grazing), edge);
  }
  if (vertexAO) {
    // aoStrength < 1 blends the baked occlusion towards none, so dark slots keep their small pieces.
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
