// CPU picking for slot-merged hero meshes: test each part's bounds shifted by its explode offset,
// then only that part's triangles. Rays are in the hero-root frame (metres, assembled pose + offsets).
import { Box3, Ray, Vector3 } from 'three/webgpu';

// Triangles of every part, gathered once from the slot geometries. A part spanning several slots
// collects triangles from each, so it picks as one part.
function collectTriangles(geometries, partCount) {
  const counts = new Uint32Array(partCount);
  const each = (geometry, visit) => {
    const ids = geometry.attributes._part.array;
    const index = geometry.index?.array;
    const triangles = (index ? index.length : geometry.attributes.position.count) / 3;
    for (let t = 0; t < triangles; t++) {
      const a = index ? index[t * 3] : t * 3;
      visit(ids[a], a, index ? index[t * 3 + 1] : a + 1, index ? index[t * 3 + 2] : a + 2);
    }
  };
  for (const geometry of geometries) each(geometry, part => counts[part]++);
  const triangles = Array.from(counts, count => new Float32Array(count * 9));
  const filled = new Uint32Array(partCount);
  for (const geometry of geometries) {
    const position = geometry.attributes.position.array;
    each(geometry, (part, a, b, c) => {
      const target = triangles[part];
      let offset = filled[part]++ * 9;
      for (const vertex of [a, b, c]) {
        target[offset++] = position[vertex * 3];
        target[offset++] = position[vertex * 3 + 1];
        target[offset++] = position[vertex * 3 + 2];
      }
    });
  }
  return triangles;
}

export function createPartPicker(geometries, partCount) {
  const triangles = collectTriangles(geometries, partCount);
  const bounds = triangles.map(list => {
    const box = new Box3();
    for (let i = 0; i < list.length; i += 3) box.expandByPoint(new Vector3(list[i], list[i + 1], list[i + 2]));
    return box;
  });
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
      if (bounds[part].isEmpty()) continue;
      // Move the ray instead of the part: same hit, no per-part geometry copies.
      local.copy(ray);
      local.origin.x -= offsets[part * 4];
      local.origin.y -= offsets[part * 4 + 1];
      local.origin.z -= offsets[part * 4 + 2];
      if (!local.intersectBox(bounds[part], hit) || hit.distanceTo(local.origin) >= bestDistance) continue;
      const list = triangles[part];
      for (let i = 0; i < list.length; i += 9) {
        a.fromArray(list, i);
        b.fromArray(list, i + 3);
        c.fromArray(list, i + 6);
        if (!local.intersectTriangle(a, b, c, false, hit)) continue;
        const distance = hit.distanceTo(local.origin);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = part;
        }
      }
    }
    return best;
  }

  return { pick };
}
