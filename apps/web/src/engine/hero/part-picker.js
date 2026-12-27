// CPU picking for slot-merged hero meshes: test each visible part's shifted bounds, then its
// triangles. Rays are in the hero-root frame (metres, assembled pose + offsets).
import { Box3, Quaternion, Ray, Vector3 } from 'three/webgpu';

// Per part and per slot geometry, the vertex indices of that part's triangles (a part spanning
// several slots collects triangles from each, so it picks as one part). Indices, not copied
// coordinates: about a third of the memory at the 600 k-triangle budget.
function collectTriangles(geometries, partCount) {
  const each = (geometry, visit) => {
    const ids = geometry.attributes._part.array;
    const index = geometry.index?.array;
    const count = index ? index.length : geometry.attributes.position.count;
    for (let i = 0; i < count; i += 3) {
      const a = index ? index[i] : i;
      visit(ids[a], a, index ? index[i + 1] : i + 1, index ? index[i + 2] : i + 2);
    }
  };
  return geometries.map(geometry => {
    const counts = new Uint32Array(partCount);
    each(geometry, part => counts[part]++);
    const lists = Array.from(counts, count => (count ? new Uint32Array(count * 3) : null));
    const filled = new Uint32Array(partCount);
    each(geometry, (part, a, b, c) => {
      const offset = filled[part]++ * 3;
      lists[part][offset] = a;
      lists[part][offset + 1] = b;
      lists[part][offset + 2] = c;
    });
    return { positions: geometry.attributes.position.array, lists };
  });
}

// One pass over the vertices (not the triangles, which visit each vertex several times).
function partBounds(geometries, partCount) {
  const extents = new Float64Array(partCount * 6);
  for (let part = 0; part < partCount; part++)
    extents.fill(Infinity, part * 6, part * 6 + 3).fill(-Infinity, part * 6 + 3, part * 6 + 6);
  for (const geometry of geometries) {
    const positions = geometry.attributes.position.array;
    const ids = geometry.attributes._part.array;
    for (let vertex = 0; vertex < ids.length; vertex++) {
      const o = ids[vertex] * 6;
      for (let axis = 0; axis < 3; axis++) {
        const value = positions[vertex * 3 + axis];
        if (value < extents[o + axis]) extents[o + axis] = value;
        if (value > extents[o + 3 + axis]) extents[o + 3 + axis] = value;
      }
    }
  }
  return Array.from({ length: partCount }, (_, part) =>
    new Box3().set(new Vector3().fromArray(extents, part * 6), new Vector3().fromArray(extents, part * 6 + 3)),
  );
}

export function createPartPicker(geometries, partCount) {
  let slots = collectTriangles(geometries, partCount);
  let bounds = partBounds(geometries, partCount);
  const local = new Ray();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const hit = new Vector3();
  const pivot = new Vector3();
  const unturn = new Quaternion();

  // Returns the nearest part index hit by `ray`, or -1. `offsets` holds [dx, dy, dz, hidden] per part;
  // `turns`, a unit quaternion and a pivot per part (four numbers each).
  function pick(ray, offsets, turns = null) {
    let best = -1;
    let bestDistance = Infinity;
    for (let part = 0; part < partCount; part++) {
      const offset = part * 4;
      if (offsets[offset + 3] > 0.5) continue;
      const box = bounds[part];
      if (box.isEmpty()) continue;
      // Move the ray instead of the part: same hit, no per-part geometry copies.
      local.copy(ray);
      local.origin.x -= offsets[offset];
      local.origin.y -= offsets[offset + 1];
      local.origin.z -= offsets[offset + 2];
      if (turns && turns.rotations[offset + 3] < 1) {
        unturn.fromArray(turns.rotations, offset).invert();
        pivot.fromArray(turns.pivots, offset);
        local.origin.sub(pivot).applyQuaternion(unturn).add(pivot);
        local.direction.applyQuaternion(unturn);
      }
      // intersectBox returns the exit point when the origin is inside the box, so that is no lower bound.
      if (!box.containsPoint(local.origin)) {
        if (!local.intersectBox(box, hit) || hit.distanceTo(local.origin) >= bestDistance) continue;
      }
      for (const { positions, lists } of slots) {
        const list = lists[part];
        if (!list) continue;
        for (let i = 0; i < list.length; i += 3) {
          a.fromArray(positions, list[i] * 3);
          b.fromArray(positions, list[i + 1] * 3);
          c.fromArray(positions, list[i + 2] * 3);
          if (!local.intersectTriangle(a, b, c, false, hit)) continue;
          const distance = hit.distanceTo(local.origin);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = part;
          }
        }
      }
    }
    return best;
  }

  function dispose() {
    slots = [];
    bounds = [];
  }

  return { pick, dispose };
}
