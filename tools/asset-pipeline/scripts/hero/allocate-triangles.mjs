import { simplifyPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { partMeshes, triangleCount } from './geometry.mjs';

// The reference meshes are simplified to the budget; the modelled detail parts add to it, and the
// limit covers both.
export const TRIANGLE_BUDGET = 560_000;
export const TRIANGLE_LIMIT = 700_000;
const MAX_ERROR = 0.002;

// Target and source counts from the inventory's mesh-size buckets.
const BUCKETS = [
  { upper: 100, share: 1 },
  { upper: 1000, share: 100_000 / 254_722 },
  { upper: 5000, share: 145_000 / 795_298 },
  { upper: 20_000, share: 280_000 / 2_321_960 },
  { upper: 100_000, share: 25_000 / 136_022 },
  { upper: Infinity, share: 30_000 / 328_850 },
];

function bucket(tris) {
  return BUCKETS.find(entry => tris < entry.upper);
}

function distribute(meshes, budget, fixed) {
  const entries = meshes.map(({ tris }, i) => ({
    minimum: fixed[i] ?? (tris < 100 ? tris : 64),
    maximum: fixed[i] ?? tris,
    weight: tris * bucket(tris).share,
  }));
  const minimum = entries.reduce((sum, entry) => sum + entry.minimum, 0);
  if (minimum >= budget) return entries.map(entry => entry.minimum);
  const maximum = entries.reduce((sum, entry) => sum + entry.maximum, 0);
  if (maximum <= budget) return entries.map(entry => entry.maximum);
  const targetAt = ({ minimum, maximum, weight }, factor) => Math.min(maximum, Math.max(minimum, weight * factor));
  let low = 0;
  let high = 1 / Math.min(...BUCKETS.map(entry => entry.share));
  for (let i = 0; i < 45; i++) {
    const mid = (low + high) / 2;
    const total = entries.reduce((sum, entry) => sum + targetAt(entry, mid), 0);
    if (total > budget) high = mid;
    else low = mid;
  }
  const targets = entries.map(entry => targetAt(entry, low));
  const result = targets.map(Math.floor);
  let remaining = budget - result.reduce((sum, target) => sum + target, 0);
  const order = targets.map((target, i) => [i, target - result[i]]).sort((a, b) => b[1] - a[1]);
  for (const [i] of order) {
    if (remaining === 0) break;
    if (result[i] < entries[i].maximum) {
      result[i]++;
      remaining--;
    }
  }
  return result;
}

export function allocateTriangles(meshes, budget = TRIANGLE_BUDGET) {
  const base = distribute(meshes, budget, []);
  if (base.reduce((sum, target) => sum + target, 0) > budget) {
    throw new Error('Triangle budget is below the small-mesh and 64-triangle minima.');
  }
  const fixed = meshes.map(({ achieved }, i) => (achieved > base[i] ? achieved : undefined));
  const targets = fixed.some(value => value !== undefined) ? distribute(meshes, budget, fixed) : base;
  if (targets.reduce((sum, target) => sum + target, 0) > budget) {
    throw new Error('Triangle budget is below the achieved counts and protected minima.');
  }
  return targets;
}

function snapshot(primitive) {
  const accessors = new Map(primitive.listSemantics().map(semantic => [semantic, primitive.getAttribute(semantic)]));
  return { accessors, indices: primitive.getIndices() };
}

function restore(primitive, base) {
  const old = snapshot(primitive);
  for (const [semantic, accessor] of base.accessors) primitive.setAttribute(semantic, accessor.clone());
  primitive.setIndices(base.indices.clone());
  for (const accessor of [...old.accessors.values(), old.indices]) {
    if (accessor.listParents().every(parent => parent.propertyType === 'Root')) accessor.dispose();
  }
}

export async function simplifyParts(parts, budget = TRIANGLE_BUDGET) {
  await MeshoptSimplifier.ready;
  const meshes = new Set(partMeshes(parts).map(item => item.mesh));
  const entries = [...meshes]
    .flatMap(mesh => mesh.listPrimitives())
    .map(primitive => {
      const tris = triangleCount(primitive);
      for (const semantic of primitive.listSemantics()) {
        if (semantic !== 'POSITION' && semantic !== 'NORMAL') primitive.setAttribute(semantic, null);
      }
      weldPrimitive(primitive, {});
      const { accessors, indices } = snapshot(primitive);
      const base = {
        accessors: new Map([...accessors].map(([key, value]) => [key, value.clone()])),
        indices: indices.clone(),
      };
      return { primitive, tris, base };
    });
  const fixed = [];
  const passes = [];
  let targets = allocateTriangles(entries, budget);
  for (let pass = 0; pass < 3; pass++) {
    for (const [i, entry] of entries.entries()) {
      if (targets[i] === entry.target) continue;
      if (entry.target !== undefined) restore(entry.primitive, entry.base);
      entry.target = targets[i];
      if (entry.target < entry.tris) {
        simplifyPrimitive(entry.primitive, {
          simplifier: MeshoptSimplifier,
          ratio: (entry.target + 0.001) / entry.tris,
          error: MAX_ERROR,
        });
      }
      entry.achieved = triangleCount(entry.primitive);
      // Meshoptimizer can overshoot a target by a triangle when collapsing an edge.
      if (entry.achieved > entry.target + 1) fixed[i] = entry.achieved;
    }
    const achieved = entries.reduce((sum, entry) => sum + entry.achieved, 0);
    passes.push({ target: targets.reduce((sum, target) => sum + target, 0), achieved });
    if (achieved <= budget || pass === 2) break;
    targets = distribute(entries, budget, fixed);
  }
  for (const { base } of entries) {
    for (const accessor of [...base.accessors.values(), base.indices]) accessor.dispose();
  }
  const achieved = passes.at(-1).achieved;
  if (achieved > TRIANGLE_LIMIT) {
    throw new Error(
      `Hero triangle budget exceeded: ${achieved} > ${TRIANGLE_LIMIT} after ${passes.length} passes (${passes.map(pass => pass.achieved).join(', ')}).`,
    );
  }
  const buckets = BUCKETS.map(({ upper }, i) => {
    const selected = entries.filter(entry => bucket(entry.tris) === BUCKETS[i]);
    return {
      minInclusive: i === 0 ? 0 : BUCKETS[i - 1].upper,
      maxExclusive: Number.isFinite(upper) ? upper : null,
      source: selected.reduce((sum, entry) => sum + entry.tris, 0),
      target: selected.reduce((sum, entry) => sum + entry.target, 0),
      achieved: selected.reduce((sum, entry) => sum + entry.achieved, 0),
    };
  });
  return { achieved, passes, buckets };
}
