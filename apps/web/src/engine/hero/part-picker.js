// CPU picking for slot-merged hero meshes: test each part's bounds shifted by its explode offset,
// then only that part's triangles. Rays are in the hero-root frame (metres, assembled pose + offsets).
import { Box3, Ray, Vector3 } from 'three/webgpu';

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

function partBounds(slots, partCount) {
  const bounds = Array.from({ length: partCount }, () => new Box3());
  const point = new Vector3();
  for (const { positions, lists } of slots) {
    lists.forEach((list, part) => {
      if (!list) return;
      for (const vertex of list) bounds[part].expandByPoint(point.fromArray(positions, vertex * 3));
    });
  }
  return bounds;
}

export function createPartPicker(geometries, partCount) {
  let slots = collectTriangles(geometries, partCount);
  let bounds = partBounds(slots, partCount);
  const local = new Ray();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const hit = new Vector3();

  // Returns the nearest part index hit by `ray`, or -1. `offsets` holds [dx, dy, dz, 0] per part.
  function pick(ray, offsets) {
    let best = -1;
    let bestDistance = Infinity;
    for (let part = 0; part < partCount; part++) {
      const box = bounds[part];
      if (box.isEmpty()) continue;
      // Move the ray instead of the part: same hit, no per-part geometry copies.
      local.copy(ray);
      local.origin.x -= offsets[part * 4];
      local.origin.y -= offsets[part * 4 + 1];
      local.origin.z -= offsets[part * 4 + 2];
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
